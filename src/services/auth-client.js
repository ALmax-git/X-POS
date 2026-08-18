/**
 * Core-X Authentication API Client
 * Base URL defaults to https://core-x.almaxcloud.com/api/v1 or env VITE_API_BASE_URL
 */

export class AuthClient {
  constructor(options = {}) {
    this.baseUrl = (
      options.baseUrl ||
      import.meta.env?.VITE_API_BASE_URL ||
      "https://testnet.almaxcloud.com/api/v1/"
    ).replace(/\/+$/, "");
    this.getToken =
      options.getToken || (() => localStorage.getItem("pos_auth_token"));
    this.onUnauthorized = options.onUnauthorized || null;
    this.fetchFn = options.fetchFn || window.fetch.bind(window);
    this.init();
  }

  init() {
    // console.log(911);
  }
  /**
   * Helper to execute HTTP requests with authorization header & interceptors
   */
  async request(path, options = {}) {
    const normalizedPath = path.startsWith("/") ? path : "/" + path;
    const pathForUrl =
      this.baseUrl.endsWith("/auth") && normalizedPath.startsWith("/auth")
        ? normalizedPath.replace(/^\/auth/, "") || "/"
        : normalizedPath;
    const url = `${this.baseUrl}${pathForUrl}`;
    const token = this.getToken();
    const timeoutMs = options.timeoutMs || 15000;

    const headers = {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };

    const config = {
      ...options,
      headers,
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        ...config,
        signal: controller.signal,
      });

      // Handle 401 Unauthorized
      if (response.status === 401) {
        if (this.onUnauthorized) {
          this.onUnauthorized({
            path: normalizedPath.replace(/^\/auth/, "") || "/",
            status: 401,
          });
        }
        const errorData = await response.json().catch(() => ({}));
        return {
          success: false,
          status: 401,
          message:
            errorData.message || "Unauthorized session. Please log in again.",
        };
      }

      // Handle 422 Unprocessable Entity (Validation Errors)
      if (response.status === 422) {
        const errorData = await response.json().catch(() => ({}));
        return {
          success: false,
          status: 422,
          message: errorData.message || "Validation failed.",
          errors: errorData.errors || {},
        };
      }

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return {
          success: false,
          status: response.status,
          message: data.message || `HTTP error ${response.status}`,
        };
      }

      return {
        success: true,
        status: response.status,
        ...data,
      };
    } catch (err) {
      if (err?.name === "AbortError") {
        return {
          success: false,
          status: 0,
          message: "Request timed out while contacting the server.",
        };
      }
      return {
        success: false,
        status: 0,
        message: err.message || "Network request failed",
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * POST /v1/auth/login
   * @param {Object} credentials - { email, password, device_name, abilities }
   */
  async login({
    email,
    password,
    terminal_token,
    abilities = ["pos:access", "pos:transactions", "pos:offline-sync"],
  }) {
    return this.request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, terminal_token, abilities }),
    });
  }

  /**
   * POST /v1/auth/register-device
   * Register the current terminal before first-user or first-run login
   */
  async registerDevice({ code, is_safe, finger_print, client, runtime }) {
    return this.request("/auth/register-device", {
      method: "POST",
      body: JSON.stringify({ code, is_safe, finger_print, client, runtime }),
    });
  }
  /**
   * POST /v1/auth/register-device
   * Register the current terminal before first-user or first-run login
   */
  async activate_and_load_data({ terminal_token }) {
    return this.request("/auth/device-activation", {
      method: "POST",
      body: JSON.stringify({ terminal_token }),
    });
  }

  /**
   * GET /v1/products/all
   * Fetch the latest catalog from the backend
   */
  async getProducts() {
    return this.request("/products/all", {
      method: "GET",
    });
  }

  /**
   * GET /v1/staffs/all
   * Fetch staff records for the POS operator switcher
   */
  async getStaffs() {
    return this.request("/staffs/all", {
      method: "GET",
    });
  }

  /**
   * POST /v1/new-sale
   * Submit a sale using the backend POS endpoint
   */
  async createSale(payload) {
    return this.request("/new-sale", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  /**
   * GET /v1/auth/verify
   * Ping endpoint to verify active token
   */
  async verify() {
    return this.request("/auth/verify", {
      method: "GET",
    });
  }

  /**
   * GET /v1/auth/me
   * Fetch active user object and device metadata
   */
  async getMe() {
    return this.request("/me", {
      method: "GET",
    });
  }

  /**
   * POST /v1/auth/logout
   * Revoke active terminal token
   */
  async logout() {
    return this.request("/logout", {
      method: "POST",
    });
  }

  /**
   * POST /v1/auth/logout-all
   * Revoke all sessions across all devices
   */
  async logoutAll() {
    return this.request("/logout-all", {
      method: "POST",
    });
  }

  /**
   * GET /v1/auth/devices
   * Fetch active device sessions for this user
   */
  async getDevices() {
    return this.request("/devices", {
      method: "GET",
    });
  }

  /**
   * DELETE /v1/auth/devices/{tokenId}
   * Revoke specific device token
   */
  async revokeDevice(tokenId) {
    return this.request(`/devices/${tokenId}`, {
      method: "DELETE",
    });
  }
}
