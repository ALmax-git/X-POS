import { AuthClient } from "./auth-client.js";

export class AuthStore {
  constructor(options = {}) {
    this.storage = options.storage || localStorage;
    this.is_online = typeof navigator !== "undefined" ? navigator.onLine : true;
    this.sync_status = "synced"; // 'synced' | 'syncing' | 'offline' | 'reauth_required'
    this.session_status = "logged_out"; // 'authenticated' | 'expired' | 'reauth_required' | 'logged_out' | 'locked'
    this.token = null;
    this.user = null;
    this.abilities = [];
    this.terminal_name = null;
    this.device_id = null;
    this.is_locked = false;
    this.is_registered = false;
    this.is_registering_otp = false;
    this.devices = [];
    this.syncCallback = options.onOfflineSync || null;
    this.registrationAttempted = false;

    this.client = new AuthClient({
      baseUrl: options.baseUrl,
      getToken: () => this.token,
      fetchFn: options.fetchFn,
      onUnauthorized: (err) => this.handleUnauthorized(err),
    });

    this.init();
  }

  /**
   * Initialize state from storage & set up network listeners
   */
  init() {
    // 1. Device Identification
    this.device_id = this.storage.getItem("pos_device_id");
    if (!this.device_id) {
      this.device_id =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID().slice(0, 8)
          : Math.random().toString(36).substring(2, 10);
      this.storage.setItem("pos_device_id", this.device_id);
    }

    this.terminal_name =
      this.storage.getItem("pos_device_name") ||
      `X-POS Terminal [${this.device_id}]`;
    this.storage.setItem("pos_device_name", this.terminal_name);

    // 2. Local Persistence restore
    this.token = this.storage.getItem("pos_auth_token") || null;

    const savedUser = this.storage.getItem("pos_auth_user");
    if (savedUser) {
      try {
        this.user = JSON.parse(savedUser);
      } catch (e) {
        this.user = null;
      }
    }

    const savedAbilities = this.storage.getItem("pos_auth_abilities");
    if (savedAbilities) {
      try {
        this.abilities = JSON.parse(savedAbilities);
      } catch (e) {
        this.abilities = ["pos:access", "pos:transactions", "pos:offline-sync"];
      }
    } else {
      this.abilities = ["pos:access", "pos:transactions", "pos:offline-sync"];
    }

    const savedLocked = this.storage.getItem("pos_is_locked");
    this.is_locked = savedLocked === "true";

    // Establish initial session status
    if (this.token && this.user) {
      this.session_status = this.is_locked ? "locked" : "authenticated";
    } else {
      this.session_status = "logged_out";
    }

    // 3. Network Event Listeners
    if (typeof window !== "undefined") {
      this.is_online = navigator.onLine;
      this.updatesync_status();

      window.addEventListener("online", () => this.handleNetworkChange(true));
      window.addEventListener("offline", () => this.handleNetworkChange(false));
    }
  }

  /**
   * Update internal sync status indicator
   */
  updatesync_status() {
    if (!this.is_online) {
      this.sync_status = "offline";
    } else if (
      this.session_status === "reauth_required" ||
      this.session_status === "expired"
    ) {
      this.sync_status = "reauth_required";
    } else {
      this.sync_status = "synced";
    }
  }

  /**
   * Network connection recovery listener
   */
  async handleNetworkChange(online) {
    this.is_online = online;
    this.updatesync_status();

    if (online && this.token) {
      await this.verifySession();
    }
  }

  /**
   * Network Reconnection Check (GET /v1/auth/verify)
   */
  async verifySession() {
    if (!this.token) return false;

    this.sync_status = "syncing";
    const res = await this.client.verify();

    if ((res.success && res.status === 200) || res.status === "authenticated") {
      this.session_status = this.is_locked ? "locked" : "authenticated";
      this.sync_status = "synced";

      // Resume background offline data synchronization
      if (this.syncCallback) {
        try {
          await this.syncCallback();
        } catch (e) {
          console.error("Offline sync error:", e);
        }
      }
      return true;
    } else if (res.status === 401) {
      this.handleUnauthorized();
      return false;
    } else {
      // Network/Server issue, preserve cached offline session
      this.sync_status = "offline";
      return true;
    }
  }

  /**
   * Handle 401 Unauthorized interceptor event
   * Preserves unsynced local data, marks session as expired/reauth_required
   */
  handleUnauthorized() {
    this.session_status = "reauth_required";
    this.sync_status = "reauth_required";
    this.is_locked = true;
    this.storage.setItem("pos_is_locked", "true");
  }

  /**
   * Accessors used by the Alpine UI and tests.
   */
  get deviceName() {
    return this.terminal_name;
  }

  get deviceId() {
    return this.device_id;
  }

  /**
   * Check if active token has specific permission ability
   */
  hasAbility(ability) {
    if (!this.abilities || !Array.isArray(this.abilities)) return false;
    return this.abilities.includes(ability) || this.abilities.includes("*");
  }

  /**
   * Online Login flow (POST /v1/auth/login)
   */
  async login({ email, password, terminal_name }) {
    if (terminal_name) {
      this.terminal_name = terminal_name;
      this.storage.setItem("pos_device_name", terminal_name);
    }

    if (!this.is_online) {
      // Offline login unlock check against cached user credentials if present
      if (this.user && (this.user.email === email || !email)) {
        this.session_status = "authenticated";
        this.is_locked = false;
        this.storage.setItem("pos_is_locked", "false");
        this.updatesync_status();
        return { success: true, offline: true, data: { user: this.user } };
      }
      return {
        success: false,
        status: 0,
        message:
          "Terminal is offline. Offline unlock is only available for the cached user.",
      };
    }

    const loginPayload = {
      email,
      password,
      device_name: this.terminal_name,
      abilities: ["pos:access", "pos:transactions", "pos:offline-sync"],
    };

    let res = await this.client.login(loginPayload);

    const shouldRegisterDevice =
      (!res.success &&
        (res.status === 404 || res.status === 409 || res.status === 422) &&
        /device|register|first user|not found/i.test(res.message || "")) ||
      (!res.success &&
        !this.registrationAttempted &&
        (res.status === 0 || res.status === 401));

    if (shouldRegisterDevice) {
      this.registrationAttempted = true;
      const regRes = await this.client.registerDevice(loginPayload);
      if (regRes.success) {
        res = regRes;
      } else {
        return regRes;
      }
    }

    if (res.success && res.data) {
      const { user, token, abilities } = res.data;

      this.token = token;
      this.user = user;
      this.abilities = abilities || [
        "pos:access",
        "pos:transactions",
        "pos:offline-sync",
      ];
      this.session_status = "authenticated";
      this.is_locked = false;
      this.is_registered = true;

      // Cache locally
      this.storage.setItem("pos_auth_token", token);
      this.storage.setItem("pos_auth_user", JSON.stringify(user));
      this.storage.setItem(
        "pos_auth_abilities",
        JSON.stringify(this.abilities),
      );
      this.storage.setItem("pos_is_locked", "false");

      this.updatesync_status();
      return res;
    }

    return res;
  }

  /**
   * Lock terminal screen without clearing token/session
   */
  lockTerminal() {
    this.is_locked = true;
    this.session_status = "locked";
    this.storage.setItem("pos_is_locked", "true");
  }

  /**
   * Unlock terminal using cached token/session
   */
  unlockTerminal() {
    if (this.token && this.user && this.session_status === "locked") {
      this.is_locked = false;
      this.session_status = "authenticated";
      this.storage.setItem("pos_is_locked", "false");
      this.updatesync_status();
      return true;
    }
    return false;
  }

  /**
   * Logout Current Terminal (POST /v1/auth/logout)
   */
  async logout() {
    if (this.is_online && this.token) {
      await this.client.logout();
    }
    this.clearLocalSession();
    return { success: true };
  }

  /**
   * Logout All Devices (POST /v1/auth/logout-all)
   */
  async logoutAll() {
    if (this.is_online && this.token) {
      await this.client.logoutAll();
    }
    this.clearLocalSession();
    return { success: true };
  }

  /**
   * Clear local session token & cached profile
   */
  clearLocalSession() {
    this.token = null;
    this.user = null;
    this.abilities = [];
    this.session_status = "logged_out";
    this.is_locked = false;

    this.storage.removeItem("pos_auth_token");
    this.storage.removeItem("pos_auth_user");
    this.storage.removeItem("pos_auth_abilities");
    this.storage.removeItem("pos_is_locked");

    this.updatesync_status();
  }

  /**
   * Fetch active device sessions (GET /v1/auth/devices)
   */
  async fetchDevices() {
    if (!this.is_online) {
      return {
        success: false,
        message: "Cannot fetch active devices while offline.",
      };
    }
    const res = await this.client.getDevices();
    if (res.success && res.data) {
      this.devices = res.data;
    }
    return res;
  }

  /**
   * Revoke specific device (DELETE /v1/auth/devices/{tokenId})
   */
  async revokeDevice(tokenId) {
    if (!this.is_online) {
      return {
        success: false,
        message: "Cannot revoke devices while offline.",
      };
    }
    const res = await this.client.revokeDevice(tokenId);
    if (res.success) {
      this.devices = this.devices.filter(
        (d) => d.id !== tokenId && d.token_id !== tokenId,
      );
    }
    return res;
  }
}
