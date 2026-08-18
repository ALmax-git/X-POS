import { AuthClient } from "./auth-client.js";

export class AuthStore {
  constructor(options = {}) {
    this.storage = options.storage || localStorage;
    this.is_online = typeof navigator !== "undefined" ? navigator.onLine : true;
    this.sync_status = "reauth_required";
    this.session_status = "logged_out";
    this.token = null;
    this.user = null;
    this.abilities = [];
    this.terminal_name = null;
    this.terminal_token = "";
    this.device_id = null;
    this.setup_store = false;
    this.is_locked = false;
    this.is_registered = false;
    this.is_activated = false;
    this.devices = [];
    this.syncCallback = options.onOfflineSync || null;
    this.staffs = [];
    this.branches = [];
    this.stores = [];
    this.store = null;
    this.business = null;
    this.staff = null;
    this.branche = null;
    this.client = new AuthClient({
      baseUrl: options.baseUrl,
      getToken: () => this.token,
      fetchFn: options.fetchFn,
      onUnauthorized: (err) => this.handleUnauthorized(err),
    });

    this.init();
  }

  init() {
    this.device_id = this.storage.getItem("pos_device_id");
    if (!this.device_id) {
      this.device_id =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID().slice(0, 8)
          : Math.random().toString(36).substring(2, 10);
      this.storage.setItem("pos_device_id", this.device_id);
    }

    const savedStaff = localStorage.getItem("staff");
    if (savedStaff) {
      try {
        this.staff = JSON.parse(savedStaff);
      } catch (e) {}
    }
    const savedStore = localStorage.getItem("store");
    if (savedStore) {
      try {
        this.store = JSON.parse(savedStore);
      } catch (e) {}
    }
    const savedBranche = localStorage.getItem("branche");
    if (savedBranche) {
      try {
        this.branche = JSON.parse(savedBranche);
      } catch (e) {}
    }

    this.token = localStorage.getItem("pos_auth_token") || null;
    this.terminal_token = localStorage.getItem("terminal_token") || "";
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

    if (this.token && this.user) {
      this.session_status = this.is_locked ? "locked" : "authenticated";
    } else {
      this.session_status = "logged_out";
    }

    if (typeof window !== "undefined") {
      this.is_online = navigator.onLine;
      this.updatesync_status();

      window.addEventListener("online", () => this.handleNetworkChange(true));
      window.addEventListener("offline", () => this.handleNetworkChange(false));
    }
  }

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

  async handleNetworkChange(online) {
    this.is_online = online;
    this.updatesync_status();

    if (online && this.token) {
      await this.verifySession();
    }
  }

  async verifySession() {
    if (!this.token) return false;

    this.sync_status = "syncing";
    const res = await this.client.verify();

    if ((res.success && res.status === 200) || res.status === "authenticated") {
      this.session_status = this.is_locked ? "locked" : "authenticated";
      this.sync_status = "synced";

      if (this.syncCallback) {
        try {
          await this.syncCallback();
        } catch (e) {}
      }
      return true;
    } else if (res.status === 401) {
      this.handleUnauthorized();
      return false;
    } else {
      this.sync_status = "offline";
      return true;
    }
  }

  handleUnauthorized() {
    this.session_status = "reauth_required";
    this.sync_status = "reauth_required";
    this.is_locked = true;
    this.storage.setItem("pos_is_locked", "true");
  }

  get deviceName() {
    return this.terminal_name;
  }

  get deviceId() {
    return this.device_id;
  }

  hasAbility(ability) {
    if (!this.abilities || !Array.isArray(this.abilities)) return false;
    return this.abilities.includes(ability) || this.abilities.includes("*");
  }

  async activate_and_load_data() {
    if (!this.is_online) {
      return {
        success: false,
        status: 0,
        message: "Terminal is offline.",
      };
    }
    const payload = {
      terminal_token: this.terminal_token,
    };

    let res = await this.client.activate_and_load_data(payload);
    if (res.success === false && res.status === "pairing") {
      this.clearLocalSession();
      this.terminal_token = "";
    }
    if (res.success && res.status === "active") {
      this.setup_store = true;
      this.branches = res.branches || [];
      this.stores = res.stores || [];
      this.staffs = res.staffs || [];
      localStorage.setItem("staffs", JSON.stringify(res.staffs || []));
      localStorage.setItem("business", JSON.stringify(res.client || {}));
      localStorage.setItem("terminal_name", res.terminal_name || "Terminal");
      this.terminal_name = res.terminal_name || "Terminal";
    }
    return res;
  }

  async registerDevice({ code, is_safe, finger_print, client, runtime }) {
    if (!this.is_online) {
      return {
        success: false,
        status: 0,
        message: "Terminal is offline.",
      };
    }
    const payload = { code, is_safe, finger_print, client, runtime };
    let res = await this.client.registerDevice(payload);
    if (res.success && res.key) {
      localStorage.setItem("terminal_token", res.key);
      this.terminal_token = res.key;
    }
    return res;
  }

  async login({ email, password }) {
    if (!this.is_online) {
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
          "Terminal is offline. Offline unlock only available for cached user.",
      };
    }

    const loginPayload = {
      email,
      password,
      terminal_token: this.terminal_token,
      abilities: ["pos:access", "pos:transactions", "pos:offline-sync"],
    };

    let res = await this.client.login(loginPayload);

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

  lockTerminal() {
    this.is_locked = true;
    this.session_status = "locked";
    this.storage.setItem("pos_is_locked", "true");
  }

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

  async logout() {
    if (this.is_online && this.token) {
      await this.client.logout();
    }
    this.clearLocalSession();
    return { success: true };
  }

  async logoutAll() {
    if (this.is_online && this.token) {
      await this.client.logoutAll();
    }
    this.clearLocalSession();
    return { success: true };
  }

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
    this.storage.removeItem("products");
    this.storage.removeItem("terminal_token");
    this.storage.removeItem("terminal_name");

    this.updatesync_status();
  }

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
