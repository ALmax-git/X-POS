import { describe, it, expect, beforeEach, vi } from "vitest";
import { AuthClient } from "../auth-client.js";
import { AuthStore } from "../auth-store.js";
import { posApp } from "../../pos-app.js";

// Mock localStorage implementation for tests
class MockStorage {
  constructor() {
    this.store = {};
  }
  getItem(key) {
    return this.store[key] || null;
  }
  setItem(key, value) {
    this.store[key] = String(value);
  }
  removeItem(key) {
    delete this.store[key];
  }
  clear() {
    this.store = {};
  }
}

describe("Core-X Auth Integration Suite", () => {
  let storage;
  let mockFetch;

  beforeEach(() => {
    storage = new MockStorage();
    mockFetch = vi.fn();
  });

  describe("AuthClient HTTP Interceptor & Endpoints", () => {
    it("attaches Authorization header and Accept header to API requests", async () => {
      storage.setItem("pos_auth_token", "test-bearer-token-123");

      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          status: "authenticated",
          device_id: "dev-1",
        }),
      });

      const client = new AuthClient({
        baseUrl: "https://api.core-x.almax/v1/auth",
        getToken: () => storage.getItem("pos_auth_token"),
        fetchFn: mockFetch,
      });

      const res = await client.verify();

      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.core-x.almax/v1/auth/verify",
        expect.objectContaining({
          method: "GET",
          headers: expect.objectContaining({
            Authorization: "Bearer test-bearer-token-123",
            Accept: "application/json",
          }),
        }),
      );
      expect(res.success).toBe(true);
    });

    it("intercepts 401 Unauthorized and triggers onUnauthorized handler", async () => {
      const onUnauthorized = vi.fn();

      mockFetch.mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: "Unauthenticated token" }),
      });

      const client = new AuthClient({
        baseUrl: "https://api.core-x.almax/v1/auth",
        getToken: () => "expired-token",
        onUnauthorized,
        fetchFn: mockFetch,
      });

      const res = await client.verify();

      expect(onUnauthorized).toHaveBeenCalledWith({
        path: "/verify",
        status: 401,
      });
      expect(res.success).toBe(false);
      expect(res.status).toBe(401);
    });

    it("parses 422 Unprocessable Entity field validation errors", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 422,
        json: async () => ({
          message: "The given data was invalid.",
          errors: {
            email: ["The email field is required."],
            password: ["The password field must be at least 8 characters."],
          },
        }),
      });

      const client = new AuthClient({
        baseUrl: "https://api.core-x.almax/v1/auth",
        fetchFn: mockFetch,
      });

      const res = await client.login({ email: "", password: "123" });

      expect(res.success).toBe(false);
      expect(res.status).toBe(422);
      expect(res.errors.email).toContain("The email field is required.");
      expect(res.errors.password).toBeDefined();
    });

    it("issues POST /v1/auth/logout request", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ success: true, message: "Logged out" }),
      });

      const client = new AuthClient({
        baseUrl: "https://api.core-x.almax/v1/auth",
        getToken: () => "token-to-revoke",
        fetchFn: mockFetch,
      });

      const res = await client.logout();
      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.core-x.almax/v1/auth/logout",
        expect.objectContaining({ method: "POST" }),
      );
      expect(res.success).toBe(true);
    });

    it("loads products and staffs from the API client", async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: [{ id: 1, name: "Cappuccino" }],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: [{ id: 9, name: "Ada" }] }),
        });

      const client = new AuthClient({
        baseUrl: "https://api.core-x.almax/api/v1",
        fetchFn: mockFetch,
      });

      const productsRes = await client.getProducts();
      const staffsRes = await client.getStaffs();

      expect(productsRes.success).toBe(true);
      expect(productsRes.data[0].name).toBe("Cappuccino");
      expect(staffsRes.success).toBe(true);
      expect(staffsRes.data[0].name).toBe("Ada");
    });
  });

  describe("AuthStore Local Storage & Offline-First State", () => {
    it("reserves stock immediately when an offline sale is queued", async () => {
      const app = posApp();
      app.products = [
        { id: 1, name: "Milk", sale_price: 50, available_stock: 2 },
      ];
      app.cart = [
        {
          id: 1,
          name: "Milk",
          sale_price: 50,
          quantity: 1,
          available_stock: 2,
        },
      ];
      app.carts = [{ scannedLabels: [], checkoutLabels: [] }];
      app.activeCartIndex = 0;
      app.authStore = { user: { id: 7, client_id: 1 }, token: "offline-token" };
      app.selectedPayment = "cash";
      app.cashGiven = "60";
      app.orderDiscount = 0;
      app.showToast = vi.fn();
      app.playSound = vi.fn();
      app.sync_current_cart_state = vi.fn();
      app.submitSale = vi.fn().mockRejectedValue(new Error("offline"));

      await app.processCheckout();

      expect(app.products[0].available_stock).toBe(1);
      expect(app.pending_sales).toHaveLength(1);
    });

    it("records duplicate-sale conflicts and removes them from the retry queue", async () => {
      const app = posApp();
      app.pending_sales = [
        { transaction_id: "dup-1", products: [{ id: 1, quantity: 1 }] },
      ];
      app.authStore = { token: "tkn" };
      app.submitSale = vi.fn().mockRejectedValue(
        Object.assign(new Error("Duplicate sale already processed."), {
          kind: "duplicate_sale",
        }),
      );
      app.showToast = vi.fn();

      await app.syncpending_sales();

      expect(app.pending_sales).toHaveLength(0);
      expect(app.syncConflicts).toHaveLength(1);
      expect(app.syncConflicts[0].reason).toBe("duplicate_sale");
    });

    it("records stale-stock conflicts without requeuing the sale", async () => {
      const app = posApp();
      app.pending_sales = [
        { transaction_id: "stock-1", products: [{ id: 2, quantity: 3 }] },
      ];
      app.authStore = { token: "tkn" };
      app.submitSale = vi.fn().mockRejectedValue(
        Object.assign(
          new Error("Insufficient stock available for product 2."),
          {
            kind: "stock_conflict",
          },
        ),
      );
      app.showToast = vi.fn();

      await app.syncpending_sales();

      expect(app.pending_sales).toHaveLength(0);
      expect(app.syncConflicts).toHaveLength(1);
      expect(app.syncConflicts[0].reason).toBe("stock_conflict");
    });

    it("generates and persists unique device identification", () => {
      const store = new AuthStore({ storage, fetchFn: mockFetch });
      expect(store.deviceId).toBeDefined();
      expect(store.deviceName).toContain("X-POS Terminal");
      expect(storage.getItem("pos_device_id")).toBe(store.deviceId);
      expect(storage.getItem("pos_device_name")).toBe(store.deviceName);
    });

    it("persists token, user profile, and abilities upon successful online login", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            token: "bearer-xyz-999",
            user: {
              id: 42,
              name: "Alice Operator",
              email: "alice@pos.com",
              role: "Manager",
            },
            abilities: ["pos:access", "pos:transactions", "pos:offline-sync"],
            issued_at: "2026-07-30T23:00:00Z",
          },
        }),
      });

      const store = new AuthStore({ storage, fetchFn: mockFetch });
      const loginRes = await store.login({
        email: "alice@pos.com",
        password: "secretpassword",
      });

      expect(loginRes.success).toBe(true);
      expect(store.session_status).toBe("authenticated");
      expect(store.token).toBe("bearer-xyz-999");
      expect(store.user.name).toBe("Alice Operator");
      expect(store.hasAbility("pos:transactions")).toBe(true);

      // Verify LocalStorage contents
      expect(storage.getItem("pos_auth_token")).toBe("bearer-xyz-999");
      expect(JSON.parse(storage.getItem("pos_auth_user")).email).toBe(
        "alice@pos.com",
      );
      expect(JSON.parse(storage.getItem("pos_auth_abilities"))).toContain(
        "pos:transactions",
      );
    });

    it("restores cached user profile and session on startup when offline", () => {
      storage.setItem("pos_auth_token", "cached-token-abc");
      storage.setItem(
        "pos_auth_user",
        JSON.stringify({ id: 10, name: "Bob Cashier", role: "Cashier" }),
      );
      storage.setItem(
        "pos_auth_abilities",
        JSON.stringify(["pos:access", "pos:transactions"]),
      );

      const store = new AuthStore({ storage, fetchFn: mockFetch });

      expect(store.token).toBe("cached-token-abc");
      expect(store.user.name).toBe("Bob Cashier");
      expect(store.session_status).toBe("authenticated");
      expect(store.hasAbility("pos:transactions")).toBe(true);
    });

    it("handles network reconnection check and triggers offline sync on 200 OK", async () => {
      storage.setItem("pos_auth_token", "active-valid-token");
      const syncSpy = vi.fn();

      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          status: "authenticated",
          device_id: "term-1",
        }),
      });

      const store = new AuthStore({
        storage,
        fetchFn: mockFetch,
        onOfflineSync: syncSpy,
      });

      const verifyOk = await store.verifySession();

      expect(verifyOk).toBe(true);
      expect(store.sync_status).toBe("synced");
      expect(syncSpy).toHaveBeenCalled();
    });

    it("flags session for re-authentication on 401 without wiping local unsynced data", async () => {
      storage.setItem("pos_auth_token", "revoked-token");
      storage.setItem(
        "pos_auth_user",
        JSON.stringify({ id: 5, name: "Charlie" }),
      );

      mockFetch.mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: "Token revoked" }),
      });

      const store = new AuthStore({ storage, fetchFn: mockFetch });
      const verifyOk = await store.verifySession();

      expect(verifyOk).toBe(false);
      expect(store.session_status).toBe("reauth_required");
      expect(store.sync_status).toBe("reauth_required");
      expect(store.is_locked).toBe(true);

      // Crucial: token and user cached data preserved so local pending sales are safe!
      expect(store.user).not.toBeNull();
      expect(storage.getItem("pos_auth_user")).toBeDefined();
    });

    it("supports locking and unlocking terminal", () => {
      storage.setItem("pos_auth_token", "valid-token");
      storage.setItem("pos_auth_user", JSON.stringify({ id: 1, name: "Dana" }));

      const store = new AuthStore({ storage, fetchFn: mockFetch });

      store.lockTerminal();
      expect(store.is_locked).toBe(true);
      expect(store.session_status).toBe("locked");
      expect(storage.getItem("pos_is_locked")).toBe("true");

      const unlocked = store.unlockTerminal();
      expect(unlocked).toBe(true);
      expect(store.is_locked).toBe(false);
      expect(store.session_status).toBe("authenticated");
    });

    it("fetches and revokes device sessions", async () => {
      storage.setItem("pos_auth_token", "valid-token");
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: [
              { id: "dev-1", device_name: "POS Terminal 1", is_current: true },
              {
                id: "dev-2",
                device_name: "Tablet Terminal 2",
                is_current: false,
              },
            ],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ success: true, message: "Device revoked" }),
        });

      const store = new AuthStore({ storage, fetchFn: mockFetch });

      const devicesRes = await store.fetchDevices();
      expect(devicesRes.success).toBe(true);
      expect(store.devices.length).toBe(2);

      const revokeRes = await store.revokeDevice("dev-2");
      expect(revokeRes.success).toBe(true);
      expect(store.devices.length).toBe(1);
      expect(store.devices[0].id).toBe("dev-1");
    });

    it("registers a device for first-user login when the server requires it", async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: false,
          status: 404,
          json: async () => ({ message: "Device not registered" }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              token: "bearer-registered",
              user: {
                id: 8,
                name: "Owner",
                email: "owner@pos.com",
                role: "Manager",
              },
              abilities: ["pos:access", "pos:transactions", "pos:offline-sync"],
            },
          }),
        });

      const store = new AuthStore({ storage, fetchFn: mockFetch });
      const loginRes = await store.login({
        email: "owner@pos.com",
        password: "secret",
        terminal_name: "Terminal 01",
      });

      expect(loginRes.success).toBe(true);
      expect(store.session_status).toBe("authenticated");
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/auth/register-device"),
        expect.objectContaining({ method: "POST" }),
      );
    });
  });
});
