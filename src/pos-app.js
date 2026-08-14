import { AuthStore } from "./services/auth-store.js";
const normalizeProduct = (product) => ({
  ...product,
  id: product.id ?? product.product_id ?? product.sku,
  name: product.name || product.product_name || "Untitled Product",
  category: product.category || product.category_name || "General",
  sale_price: Number(product.sale_price ?? product.price ?? 0),
  cost_price: Number(product.cost_price ?? 0),
  available_stock: Number(product.available_stock ?? product.stock ?? 0),
  sku: product.sku || product.code || `${product.id || "prod"}`,
  barcode: product.barcode || product.barcode_number || "",
  image: product.image || product.image_url || "",
});
const normalizeStaff = (staff) => ({
  id: staff.id ?? staff.staff_id ?? staff.user_id,
  name: staff.name || staff.full_name || staff.display_name || "Staff",
  role: staff.role || staff.position || staff.job_title || "Staff",
  email: staff.email || staff.user_email || "",
  phone: staff.phone || staff.mobile || "",
  pin: staff.pin || null,
});
const createCartState = (id = null) => ({
  id: id || `cart-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  customer_name: "",
  customer_phone: "",
  customer_email: "",
  items: [],
  discount: 0,
  scannedLabels: [],
  checkoutLabels: [],
});
export function posApp() {
  return {
    config: {
      store_name: "X-POS Terminal",
      currency: "₦",
      tax_rate: 0.0,
    },
    email: "",
    password: "",
    terminal_name: "",
    staffs: [],
    isLoadingCatalog: false,
    catalogError: "",
    is_dark: true,
    products: [],
    categories: ["All", "Beverages", "Food", "Bakery", "Hardware", "Supplies"],
    active_category: "All",
    search: "",
    otp: "",
    cart: [],
    carts: [],
    activeCartIndex: 0,
    customer_name: "",
    customer_phone: "",
    customer_email: "",
    selectedPayment: "cash", // 'cash', 'card', 'qr'
    selectedClient: null,
    refundMode: false,
    isOnlineMode: true,
    isSyncing: false,
    pendingSales: [],
    syncConflicts: [],
    lastSyncAt: "Never",
    autoSyncEnabled: true,
    // Shift Stats
    shiftStats: {
      salesCount: 0,
      totalRevenue: 0,
      itemsSold: 0,
      avgSale: 0,
      cashTotal: 0,
      cardTotal: 0,
      digitalTotal: 0,
      startTime: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    },
    // Auth Store & State
    authStore: null,
    loginErrors: {},
    loginGeneralError: "",
    isLoggingIn: false,
    // Session & Device Modals
    showLogoutModal: false,
    showDevicesModal: false,
    devicesList: [],
    isFetchingDevices: false,
    deviceActionMessage: "",
    // Legacy Cashier Users (for quick local POS switching)
    users: [
      {
        id: 1,
        name: "Sale Manager",
        role: "Manager",
        pin: "1234",
      },
      {
        id: 2,
        name: "Store Cashier",
        role: "Cashier",
        pin: "0000",
      },
    ],
    activeUser: {
      id: 1,
      name: "Sale Manager",
      role: "Manager",
      pin: "1234",
    },
    showUserSwitch: false,
    pinRequired: false,
    pinEntry: "",
    pendingUser: null,
    // App State & Data
    manualBarcode: "",
    scannedLabels: [],
    showPendingSalesModal: false,
    showSyncConfirmationModal: false,
    isCameraScanning: false,
    cameraScannerEnabled: false,
    cameraError: "",
    cameraStatus: "",
    cameraStream: null,
    cameraDetector: null,
    // Scanner Settings
    scannerMode: "both", // "barcode", "qrcode", "both"
    selectedCamera: null,
    availableCameras: [],
    // Barcode Reader Device Detection
    barcodeReaderInput: "",
    barcodeReaderTimeout: null,
    lastBarcodeTime: 0,
    barcodeReadTimeout: 100, // ms between keypresses to detect barcode scanner
    showSuccess: false,
    lastReceipt: null,
    lastSaleTotal: 0,
    // Toasts & Alerts
    toasts: [],
    toastId: 0,
    init() {
      // 1. Initialize Auth Store
      this.authStore = new AuthStore({
        onOfflineSync: async () => {
          this.showToast(
            "info",
            "Data Synchronized",
            "Background offline transactions synchronized with Core-X server.",
          );
        },
      });
      this.isOnlineMode = this.authStore.is_online !== false;
      this.terminal_name = this.authStore.deviceName;
      // Sync active user profile if cached
      if (this.authStore.user) {
        this.activeUser = {
          id: this.authStore.user.id,
          name: this.authStore.user.name,
          role: this.authStore.user.role || "Cashier",
          email: this.authStore.user.email,
        };
      }
      // Load saved theme
      const savedTheme = localStorage.getItem("pos_theme");
      if (savedTheme) {
        this.is_dark = savedTheme === "dark";
      }
      this.updateThemeClass();
      // Load cached products from localStorage if available
      const savedProducts = localStorage.getItem("pos_products");
      if (savedProducts) {
        try {
          this.products = JSON.parse(savedProducts);
        } catch (e) {
          this.products = [];
        }
      } else {
        this.products = [];
      }
      this.carts = [createCartState()];
      this.activeCartIndex = 0;
      this.cart = this.carts[0].items;
      this.customer_name = this.carts[0].customer_name;
      this.customer_phone = this.carts[0].customer_phone;
      this.customer_email = this.carts[0].customer_email;
      this.orderDiscount = this.carts[0].discount;
      this.scannedLabels = this.carts[0].scannedLabels || [];
      this.loadCatalog();
      this.loadPendingSales();
      this.loadSyncConflicts();
      // this.loadStaffs();
      // Load saved shift stats
      const savedStats = localStorage.getItem("pos_shift_stats");
      if (savedStats) {
        try {
          this.shiftStats = JSON.parse(savedStats);
        } catch (e) {}
      }
      // Keyboard Barcode & Hotkey listener
      window.addEventListener("keydown", (e) => {
        // Focus barcode scan on F2
        if (e.key === "F2") {
          e.preventDefault();
          const el = document.getElementById("barcode-input");
          if (el) el.focus();
          return;
        }
        // Open checkout on F9 or Ctrl+Enter
        if (e.key === "F9" || (e.ctrlKey && e.key === "Enter")) {
          e.preventDefault();
          if (this.cart.length > 0 && this.isAuthenticated) this.openCheckout();
          return;
        }
        // Detect barcode reader device input (rapid keyboard input)
        const barcodeInput = document.getElementById("barcode-input");
        if (barcodeInput && document.activeElement !== barcodeInput) {
          // Only capture if not typing in other fields
          if (e.key === "Enter") {
            // Enter key detected after rapid input - likely barcode scanner
            if (this.barcodeReaderInput.length > 2) {
              this.manualBarcode = this.barcodeReaderInput;
              this.scanBarcode();
              this.barcodeReaderInput = "";
              this.lastBarcodeTime = 0;
              clearTimeout(this.barcodeReaderTimeout);
              e.preventDefault();
              return;
            }
          } else if (
            (e.key >= "0" && e.key <= "9") ||
            e.key === "-" ||
            e.key === "_" ||
            (e.key >= "A" && e.key <= "Z") ||
            (e.key >= "a" && e.key <= "z")
          ) {
            // Numeric or alpha character - could be barcode
            const now = Date.now();
            if (
              this.lastBarcodeTime &&
              now - this.lastBarcodeTime > this.barcodeReadTimeout
            ) {
              // Time gap too large - reset
              this.barcodeReaderInput = "";
            }
            this.lastBarcodeTime = now;
            this.barcodeReaderInput += e.key;
            // Reset timeout
            clearTimeout(this.barcodeReaderTimeout);
            this.barcodeReaderTimeout = setTimeout(() => {
              this.barcodeReaderInput = "";
              this.lastBarcodeTime = 0;
            }, 500);
          }
        }
      });
      // Live state sync - Auto detect connection changes
      window.addEventListener("online", () => {
        this.handleConnectionRestored();
      });
      window.addEventListener("offline", () => {
        this.handleConnectionLost();
      });
      // Enumerate available cameras for Tauri
      this.enumerateCameras();
    },
    async enumerateCameras() {
      try {
        // For Tauri, try to enumerate media devices
        if (navigator.mediaDevices?.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoDevices = devices.filter(
            (device) => device.kind === "videoinput",
          );
          if (videoDevices.length > 0) {
            this.availableCameras = videoDevices.map((device, idx) => ({
              id: device.deviceId,
              label: device.label || `Camera ${idx + 1}`,
            }));
            this.selectedCamera = videoDevices[0].deviceId;
          }
        } else {
          // Fallback for systems without enumerateDevices
          this.availableCameras = [
            {
              id: "default",
              label: "Default Camera",
            },
          ];
          this.selectedCamera = "default";
        }
      } catch (error) {
        console.warn("Could not enumerate cameras:", error);
        this.availableCameras = [
          {
            id: "default",
            label: "Default Camera",
          },
        ];
        this.selectedCamera = "default";
      }
    },
    resetScanner() {
      if (this.cameraScannerEnabled) {
        this.stopCameraScan();
      }
      this.manualBarcode = "";
      this.cameraStatus = "";
      this.cameraError = "";
    },
    // Auth Computed Properties
    get isAuthenticated() {
      return (
        this.authStore &&
        this.authStore.session_status === "authenticated" &&
        this.authStore.token &&
        !this.authStore.is_locked
      );
    },
    get is_locked() {
      return (
        this.authStore &&
        (this.authStore.is_locked ||
          this.authStore.session_status === "locked" ||
          this.authStore.session_status === "reauth_required")
      );
    },
    get sync_statusText() {
      if (!this.authStore) return "Initializing";
      if (this.authStore.session_status === "reauth_required")
        return "Re-Auth Required";
      if (!this.isOnlineMode || !this.authStore.is_online)
        return "Offline Mode (Cached)";
      if (this.authStore.sync_status === "syncing") return "Syncing...";
      return "Online";
    },
    get sync_statusBadgeClass() {
      if (!this.authStore) return "bg-pos-muted";
      if (this.authStore.session_status === "reauth_required")
        return "bg-pos-danger animate-pulse";
      if (!this.isOnlineMode || !this.authStore.is_online)
        return "bg-pos-warning";
      if (this.authStore.sync_status === "syncing")
        return "bg-pos-accent animate-pulse";
      return "bg-pos-success";
    },
    get activeCartLabel() {
      const activeCart = this.carts[this.activeCartIndex] || this.carts[0];
      if (!activeCart) return "Walk-in Customer";
      return activeCart.customer_name || `Customer ${this.activeCartIndex + 1}`;
    },
    syncCurrentCartState() {
      const activeCart = this.carts[this.activeCartIndex] || this.carts[0];
      if (!activeCart) return;
      activeCart.items = this.cart;
      activeCart.customer_name = this.customer_name;
      activeCart.customer_phone = this.customer_phone;
      activeCart.customer_email = this.customer_email;
      activeCart.discount = this.orderDiscount;
      activeCart.scannedLabels = this.scannedLabels || [];
    },
    createNewCart() {
      this.syncCurrentCartState();
      const newCart = createCartState();
      this.carts.push(newCart);
      this.activeCartIndex = this.carts.length - 1;
      this.cart = newCart.items;
      this.customer_name = newCart.customer_name;
      this.customer_phone = newCart.customer_phone;
      this.customer_email = newCart.customer_email;
      this.orderDiscount = newCart.discount;
      this.scannedLabels = newCart.scannedLabels || [];
      this.showToast("info", "New Cart", "Started a new customer basket.");
    },
    switchCart(index) {
      if (index === this.activeCartIndex) return;
      this.syncCurrentCartState();
      this.activeCartIndex = index;
      const nextCart = this.carts[index];
      this.cart = nextCart.items || [];
      this.customer_name = nextCart.customer_name || "";
      this.customer_phone = nextCart.customer_phone || "";
      this.customer_email = nextCart.customer_email || "";
      this.orderDiscount = nextCart.discount || 0;
      this.scannedLabels = nextCart.scannedLabels || [];
    },
    deleteCart(index) {
      if (this.carts.length <= 1) {
        this.showToast(
          "warning",
          "Cannot Delete",
          "You must keep at least one cart.",
        );
        return;
      }
      const cartName = this.carts[index].customer_name || `Basket ${index + 1}`;
      this.carts.splice(index, 1);
      // Adjust active cart index if needed
      if (this.activeCartIndex >= this.carts.length) {
        this.activeCartIndex = this.carts.length - 1;
      }
      // Load the new active cart
      const activeCart = this.carts[this.activeCartIndex];
      this.cart = activeCart.items || [];
      this.customer_name = activeCart.customer_name || "";
      this.customer_phone = activeCart.customer_phone || "";
      this.customer_email = activeCart.customer_email || "";
      this.orderDiscount = activeCart.discount || 0;
      this.scannedLabels = activeCart.scannedLabels || [];
      this.showToast(
        "success",
        "Cart Deleted",
        `${cartName} has been removed.`,
      );
    },
    generateLocalSaleId() {
      return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    },
    dedupePendingSales(list = []) {
      const seen = new Map();
      for (const sale of list) {
        const key =
          sale?.transaction_id || sale?.local_sale_id || sale?.id || null;
        if (!key) continue;
        if (!seen.has(key)) seen.set(key, sale);
      }
      return [...seen.values()];
    },
    persistPendingSales(list) {
      const nextList = this.dedupePendingSales(Array.isArray(list) ? list : []);
      this.pendingSales = nextList;
      try {
        localStorage.setItem("pos_pending_sales", JSON.stringify(nextList));
        localStorage.setItem(
          "pos_pending_sales_backup",
          JSON.stringify(nextList),
        );
      } catch (error) {
        console.error("Pending sales persist failed:", error);
      }
      return nextList;
    },
    loadPendingSales() {
      const primary = localStorage.getItem("pos_pending_sales");
      const backup = localStorage.getItem("pos_pending_sales_backup");
      const candidate = primary || backup || "[]";
      try {
        const parsed = JSON.parse(candidate);
        this.pendingSales = this.dedupePendingSales(
          Array.isArray(parsed) ? parsed : [],
        );
        if (primary !== JSON.stringify(this.pendingSales)) {
          localStorage.setItem(
            "pos_pending_sales",
            JSON.stringify(this.pendingSales),
          );
        }
      } catch (e) {
        try {
          const parsedBackup = JSON.parse(backup || "[]");
          this.pendingSales = this.dedupePendingSales(
            Array.isArray(parsedBackup) ? parsedBackup : [],
          );
        } catch (backupError) {
          this.pendingSales = [];
        }
      }
    },
    classifySyncError(error) {
      const text = `${error?.message || ""} ${error?.kind || ""}`.toLowerCase();
      if (/duplicate|already processed|already exists|idempotent/i.test(text)) {
        return "duplicate_sale";
      }
      if (
        /stock|inventory|insufficient|available.*qty|not enough/i.test(text)
      ) {
        return "stock_conflict";
      }
      return "request_error";
    },
    recordSyncConflict(sale, reason, details = "") {
      if (!sale) return null;
      const entry = {
        id: sale.transaction_id || this.generateLocalSaleId(),
        reason,
        message: details || "Conflict requires manual review.",
        sale,
        created_at: new Date().toISOString(),
      };
      const next = [entry, ...this.syncConflicts].slice(0, 200);
      this.syncConflicts = next;
      try {
        localStorage.setItem("pos_sync_conflicts", JSON.stringify(next));
      } catch (error) {
        console.error("Sync conflict persist failed:", error);
      }
      this.showToast(
        "warning",
        reason === "duplicate_sale"
          ? "Duplicate Sale Blocked"
          : "Stock Conflict",
        details || "This sale was not requeued automatically.",
      );
      return entry;
    },
    loadSyncConflicts() {
      try {
        const raw = localStorage.getItem("pos_sync_conflicts");
        if (!raw) {
          this.syncConflicts = [];
          return;
        }
        const parsed = JSON.parse(raw);
        this.syncConflicts = Array.isArray(parsed) ? parsed : [];
      } catch (error) {
        this.syncConflicts = [];
      }
    },
    resolveSyncConflict(id) {
      this.syncConflicts = this.syncConflicts.filter(
        (conflict) => conflict.id !== id,
      );
      try {
        localStorage.setItem(
          "pos_sync_conflicts",
          JSON.stringify(this.syncConflicts),
        );
      } catch (error) {
        console.error("Sync conflict cleanup failed:", error);
      }
    },
    async loadCatalog() {
      this.isLoadingCatalog = true;
      this.catalogError = "";
      try {
        const res = await this.authStore.client.getProducts();
        if (res.success && Array.isArray(res.data)) {
          this.products = res.data.map(normalizeProduct);
          localStorage.setItem("pos_products", JSON.stringify(this.products));
          const categories = [
            "All",
            ...new Set(this.products.map((p) => p.category).filter(Boolean)),
          ];
          this.categories = categories;
        } else if (
          res.success &&
          res.data &&
          Array.isArray(res.data.products)
        ) {
          this.products = res.data.products.map(normalizeProduct);
          localStorage.setItem("pos_products", JSON.stringify(this.products));
        } else {
          this.catalogError =
            res.message || "Unable to load products from the server.";
        }
      } catch (error) {
        this.catalogError =
          error.message || "Unable to load products from the server.";
      } finally {
        this.isLoadingCatalog = false;
      }
    },
    async loadStaffs() {
      try {
        const res = await this.authStore.client.getStaffs();
        if (res.success && Array.isArray(res.data)) {
          const staffs = res.data.map(normalizeStaff).filter(Boolean);
          this.staffs = staffs;
          if (!this.activeUser?.id && staffs.length) {
            this.activeUser = {
              ...staffs[0],
              role: staffs[0].role || "Staff",
            };
          }
        }
      } catch (error) {
        console.warn("Unable to load staff list", error);
      }
    },
    // Auth Actions
    async handleLoginSubmit() {
      this.loginErrors = {};
      this.loginGeneralError = "";
      this.isLoggingIn = true;
      // Basic client validation before sending
      if (!this.email || !this.email.includes("@")) {
        this.loginErrors.email = ["Please enter a valid email address."];
      }
      if (!this.password) {
        this.loginErrors.password = ["Password is required."];
      }
      if (Object.keys(this.loginErrors).length > 0) {
        this.isLoggingIn = false;
        return;
      }
      const res = await this.authStore.login({
        email: this.email,
        password: this.password,
        deviceName:
          this.terminal_name || `X-POS Terminal [${this.authStore.device_id}]`,
      });
      this.isLoggingIn = false;
      if (res.success) {
        if (this.authStore.user) {
          this.activeUser = {
            id: this.authStore.user.id || 1,
            name: this.authStore.user.name || "Terminal Operator",
            role: this.authStore.user.role || "Cashier",
            email: this.authStore.user.email || "",
          };
        }
        this.password = "";
        this.loginErrors = {};
        this.showToast(
          "success",
          "Authentication Successful",
          `Welcome back, ${this.activeUser.name}`,
        );
        this.playSound("success");
      } else {
        if (res.status === 422 && res.errors) {
          this.loginErrors = res.errors;
          this.loginGeneralError =
            res.message || "Please fix validation errors.";
        } else {
          this.loginGeneralError =
            res.message || "Authentication failed. Please verify credentials.";
        }
        this.playSound("error");
      }
    },
    lockTerminal() {
      if (this.authStore) {
        this.authStore.lockTerminal();
        this.showLogoutModal = false;
        this.showToast(
          "info",
          "Terminal Locked",
          "POS terminal has been locked.",
        );
      }
    },
    unlockTerminal() {
      if (this.authStore) {
        const success = this.authStore.unlockTerminal();
        if (success) {
          this.showToast(
            "success",
            "Terminal Unlocked",
            `Session restored for ${this.activeUser.name}`,
          );
        }
      }
    },
    async logoutCurrentTerminal() {
      if (this.authStore) {
        await this.authStore.logout();
        this.showLogoutModal = false;
        this.password = "";
        this.showToast("info", "Logged Out", "Terminal session ended.");
      }
    },
    async logoutAllDevices() {
      if (this.authStore) {
        await this.authStore.logoutAll();
        this.showLogoutModal = false;
        this.password = "";
        this.showToast(
          "warning",
          "Logged Out Everywhere",
          "All terminal sessions across all devices revoked.",
        );
      }
    },
    async openDevicesModal() {
      this.showLogoutModal = false;
      this.showDevicesModal = true;
      this.isFetchingDevices = true;
      this.deviceActionMessage = "";
      const res = await this.authStore.fetchDevices();
      this.isFetchingDevices = false;
      if (res.success && res.data) {
        this.devicesList = res.data;
      } else {
        this.devicesList = [
          {
            id: "dev-1",
            device_name: this.authStore.deviceName,
            is_current: true,
            last_active: "Just now",
            ip_address: "127.0.0.1",
          },
        ];
      }
    },
    async revokeDeviceSession(tokenId) {
      if (!this.authStore) return;
      this.deviceActionMessage = "Revoking device token...";
      const res = await this.authStore.revokeDevice(tokenId);
      this.deviceActionMessage = "";
      if (res.success) {
        this.devicesList = this.devicesList.filter(
          (d) => d.id !== tokenId && d.token_id !== tokenId,
        );
        this.showToast(
          "success",
          "Device Revoked",
          "Session revoked successfully.",
        );
      } else {
        this.showToast(
          "error",
          "Revocation Failed",
          res.message || "Could not revoke session.",
        );
      }
    },
    async triggerManualVerification() {
      if (!this.authStore) return;
      this.showToast(
        "info",
        "Verifying Token",
        "Pinging Core-X authentication server...",
      );
      const ok = await this.authStore.verifySession();
      if (ok) {
        this.showToast(
          "success",
          "Token Verified",
          "Active session token is valid.",
        );
      } else {
        this.showToast(
          "error",
          "Verification Failed",
          "Token invalid or server returned 401.",
        );
      }
    },
    // Getters & Computed
    get filteredProducts() {
      return this.products.filter((p) => {
        const matchesCategory =
          this.active_category === "All" || p.category === this.active_category;
        const query = this.search.toLowerCase().trim();
        const matchesSearch =
          !query ||
          p.name.toLowerCase().includes(query) ||
          p.sub_title.toLowerCase().includes(query) ||
          p.uuid.toLowerCase().includes(query) ||
          p.sale_price.toFixed(2).includes(query) ||
          // p.description.toLowerCase().includes(query) ||
          (p.uuid && p.barcode.includes(query));
        return matchesCategory && matchesSearch;
      });
    },
    get subtotal() {
      return this.cart.reduce(
        (sum, item) => sum + item.sale_price * item.quantity,
        0,
      );
    },
    get discountTotal() {
      if (!this.orderDiscount) return 0;
      return this.subtotal * (this.orderDiscount / 100);
    },
    get taxTotal() {
      return (this.subtotal - this.discountTotal) * this.config.tax_rate;
    },
    get total() {
      return this.subtotal - this.discountTotal + this.taxTotal;
    },
    get changeAmount() {
      const given = parseFloat(this.cashGiven) || 0;
      return Math.max(0, given - this.total);
    },
    getPendingProductQty(productId) {
      const targetId = Number(productId);
      return this.pendingSales.reduce((total, sale) => {
        if (!Array.isArray(sale?.products)) return total;
        const saleQty = sale.products.reduce((sum, item) => {
          return (
            sum +
            (Number(item.id) === targetId ? Number(item.quantity || 0) : 0)
          );
        }, 0);
        return total + saleQty;
      }, 0);
    },
    getEffectiveProductStock(productId) {
      const product = this.products.find(
        (item) => Number(item.id) === Number(productId),
      );
      const baseStock = Number(product?.available_stock ?? 0);
      return Math.max(0, baseStock - this.getPendingProductQty(productId));
    },
    reserveProductStockForSale(salePayload) {
      if (!salePayload || !Array.isArray(salePayload.products)) return;
      salePayload.products.forEach((item) => {
        const product = this.products.find(
          (p) => Number(p.id) === Number(item.id),
        );
        if (!product) return;
        const qty = Number(item.quantity || 0);
        if (qty <= 0) return;
        product.available_stock = Math.max(
          0,
          Number(product.available_stock || 0) - qty,
        );
      });
      localStorage.setItem("pos_products", JSON.stringify(this.products));
    },
    // Cart Management
    addToCart(product) {
      if (this.authStore && !this.authStore.hasAbility("pos:transactions")) {
        this.showToast(
          "error",
          "Permission Denied",
          "Your account lacks transaction abilities.",
        );
        return;
      }
      const effectiveStock = this.getEffectiveProductStock(product.id);
      if (effectiveStock <= 0) {
        this.showToast(
          "error",
          "Out of Stock",
          `${product.name} is currently out of stock or already reserved by a queued offline sale.`,
        );
        this.playSound("error");
        return;
      }
      const existingIndex = this.cart.findIndex(
        (item) => item.id === product.id,
      );
      if (existingIndex > -1) {
        if (this.cart[existingIndex].quantity >= effectiveStock) {
          this.showToast(
            "warning",
            "Max Stock Reached",
            `Only ${effectiveStock} units available.`,
          );
          this.playSound("error");
          return;
        }
        this.cart[existingIndex].quantity += 1;
      } else {
        this.cart.push({
          ...product,
          available_stock: effectiveStock,
          quantity: 1,
        });
      }
      this.syncCurrentCartState();
      this.playSound("add");
    },
    removeFromCart(index) {
      this.cart.splice(index, 1);
      this.syncCurrentCartState();
      this.playSound("click");
    },
    updateQuantity(index, change) {
      const item = this.cart[index];
      const newQty = item.quantity + change;
      if (newQty <= 0) {
        this.removeFromCart(index);
        return;
      }
      const effectiveStock = this.getEffectiveProductStock(item.id);
      if (newQty > effectiveStock) {
        this.showToast(
          "warning",
          "Stock Limit",
          `Cannot exceed ${effectiveStock} items.`,
        );
        this.playSound("error");
        return;
      }
      item.quantity = newQty;
      this.syncCurrentCartState();
      this.playSound("click");
    },
    resetCurrentCart() {
      this.cart = [];
      this.customer_name = "";
      this.customer_phone = "";
      this.customer_email = "";
      this.cashGiven = "";
      this.orderDiscount = 0;
      this.scannedLabels = [];
      this.manualBarcode = "";
      this.syncCurrentCartState();
    },
    clearCart() {
      if (
        this.cart.length === 0 &&
        !this.customer_name &&
        !this.customer_phone &&
        !this.customer_email &&
        !this.orderDiscount
      )
        return;
      this.resetCurrentCart();
      const savedProducts = localStorage.getItem("pos_products");
      if (savedProducts) {
        try {
          this.products = JSON.parse(savedProducts);
        } catch (e) {
          this.products = [];
        }
      } else {
        this.products = [];
      }
      this.showToast("info", "Cart Cleared", "Shopping cart has been reset.");
      this.playSound("click");
    },
    openPendingSalesModal() {
      this.showPendingSalesModal = true;
    },
    extractCodeFromUrl(code) {
      if (!code) return null;
      let decoded = code.trim();
      try {
        decoded = decodeURIComponent(decoded);
        if (decoded.includes("%")) {
          decoded = decodeURIComponent(decoded);
        }
      } catch (e) {}
      const result = {
        raw: decoded,
        productUuid: null,
        labelUuid: null,
      };
      try {
        const url = new URL(decoded);
        // QR payload lives in the HASH
        if (url.hash) {
          const hash = url.hash.substring(1); // remove #
          console.log("QR HASH:", hash);
          const parts = hash.split("/");
          if (parts[0]) result.productUuid = `#${parts[0].replace(/^#/, "")}`;
          if (parts[1]) result.labelUuid = `#${parts[1].replace(/^#/, "")}`;
          console.log("Parsed:", result);
          return result;
        }
      } catch (_) {}
      // Manual barcode support
      const value = decoded.replace(/^#/, "");
      result.productUuid = `#${value}`;
      return result;
    },
    toggleCameraScanner() {
      if (this.isCameraScanning) {
        this.stopCameraScan();
        return;
      }
      this.startCameraScan();
    },
    stopCameraScan() {
      this.isCameraScanning = false;
      this.cameraScannerEnabled = false;
      this.cameraStatus = "Camera scanner stopped.";
      if (this.cameraStream) {
        this.cameraStream.getTracks().forEach((track) => track.stop());
      }
      this.cameraStream = null;
      this.cameraDetector = null;
      const video = document.getElementById("pos-camera-preview");
      if (video) {
        video.pause();
        video.srcObject = null;
      }
    },
    async startCameraScan() {
      if (this.isCameraScanning) {
        this.stopCameraScan();
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        this.cameraScannerEnabled = false;
        this.cameraError = "Camera access is not supported on this system.";
        this.cameraStatus = "";
        this.showToast(
          "error",
          "Camera Not Available",
          "Check camera permissions or use manual barcode entry.",
        );
        return;
      }
      this.cameraError = "";
      this.cameraStatus = "Requesting camera access...";
      this.isCameraScanning = true;
      this.cameraScannerEnabled = true;
      try {
        // Build constraints based on selected camera and mode
        const constraints = {
          video:
            this.selectedCamera && this.selectedCamera !== "default"
              ? {
                  deviceId: {
                    exact: this.selectedCamera,
                  },
                }
              : {
                  facingMode: "environment",
                },
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        this.cameraStream = stream;
        const video = document.getElementById("pos-camera-preview");
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        // Initialize BarcodeDetector if available and needed
        if (
          (this.scannerMode === "barcode" || this.scannerMode === "both") &&
          window.BarcodeDetector
        ) {
          try {
            this.cameraDetector = new window.BarcodeDetector({
              formats: [
                "qr_code",
                "code_128",
                "code_39",
                "ean_13",
                "ean_8",
                "upc_a",
                "upc_e",
              ],
            });
          } catch (e) {
            this.cameraDetector = null;
          }
        }
        const modeText =
          this.scannerMode === "both"
            ? "QR codes and barcodes"
            : this.scannerMode === "qrcode"
              ? "QR codes"
              : "barcodes";
        this.cameraStatus = `Scanning for ${modeText}...`;
        this.scanCameraFrame();
      } catch (error) {
        this.isCameraScanning = false;
        this.cameraScannerEnabled = false;
        this.cameraError = error.message || "Unable to open camera.";
        this.cameraStatus = "";
        this.showToast("error", "Camera Unavailable", this.cameraError);
      }
    },
    async scanCameraFrame() {
      if (!this.isCameraScanning) return;
      const video = document.getElementById("pos-camera-preview");
      if (!video || video.readyState < 2) {
        window.setTimeout(() => this.scanCameraFrame(), 250);
        return;
      }
      try {
        // Try BarcodeDetector first (for barcodes and QR codes)
        if (
          this.cameraDetector &&
          (this.scannerMode === "barcode" || this.scannerMode === "both")
        ) {
          try {
            const detection = await this.cameraDetector.detect(video);
            if (detection?.length) {
              let scannedCode = detection[0].rawValue;
              const format = detection[0].format;
              if (!scannedCode) return;
              scannedCode = scannedCode.trim();
              this.searchQuery = scannedCode;
              const extractedCode = this.extractCodeFromUrl(scannedCode);
              if (extractedCode) {
                this.cameraStatus = `✓ ${format}: ${extractedCode.raw}`;
                this.scanQR(extractedCode, false);
                this.stopCameraScan();
                this.playSound("success");
                return;
              }
            }
          } catch (e) {
            // BarcodeDetector failed, will try jsQR next
          }
        }
        // Fallback to jsQR for QR codes (if scannerMode includes QR)
        if (
          window.jsQR &&
          (this.scannerMode === "qrcode" || this.scannerMode === "both")
        ) {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext("2d");
            if (ctx && canvas.width > 0 && canvas.height > 0) {
              ctx.drawImage(video, 0, 0);
              const imageData = ctx.getImageData(
                0,
                0,
                canvas.width,
                canvas.height,
              );
              const qrCode = window.jsQR(
                imageData.data,
                canvas.width,
                canvas.height,
              );
              if (qrCode?.data) {
                let code = qrCode.data;
                if (!code) return;
                code = code.trim();
                this.searchQuery = code;
                const extractedCode = this.extractCodeFromUrl(code);
                this.cameraStatus = `✓ QR Code: ${extractedCode.raw}`;
                this.scanQR(extractedCode, false);
                this.playSound("success");
                return;
              }
            }
          } catch (e) {
            // jsQR failed, continue scanning
          }
        }
      } catch (error) {
        this.cameraError = error.message || "Scanning failed.";
      }
      window.setTimeout(() => this.scanCameraFrame(), 300);
    },
    // Barcode / QR Handler
    scanBarcode() {
      this.scanQR(this.manualBarcode, true);
    },
    async scanQR(code, is_manual = false) {
      code = is_manual ? "#" + code : code;
      const qr =
        typeof code === "object"
          ? code
          : this.extractCodeFromUrl(code || this.manualBarcode);
      if (!qr) {
        this.showToast("error", "Error", "Invalid QR");
        return;
      }

      const products = Array.isArray(this.products)
        ? this.products
        : Object.values(this.products || {});
      let product = null;
      let matchedLabel = null;
      // ==================================================
      // PASS 1 : SEARCH LABEL UUID
      // ==================================================
      if (qr.labelUuid) {
        outer: for (const item of products) {
          const labels = Array.isArray(item.labels) ? item.labels : [];
          for (const label of labels) {
            if (label.uuid === qr.labelUuid) {
              product = item;
              matchedLabel = label;
              break outer;
            }
          }
        }
      }
      // ==================================================
      // PASS 2 : FALLBACK PRODUCT UUID
      // ==================================================
      if (!product && qr.productUuid) {
        product = products.find((item) => {
          console.log("Compare", item.uuid, "===", qr.productUuid);
          return item.uuid === qr.productUuid;
        });
        if (product) {
        }
      }
      // ==================================================
      // NOT FOUND
      // ==================================================
      if (!product) {
        this.showToast(
          "error",
          "Not Found",
          `No product found (${qr.productUuid})`,
        );
        this.playSound("error");
        if (!is_manual) {
          setTimeout(() => {
            this.stopCameraScan();
            this.startCameraScan();
          }, 1000);
        }
        return;
      }
      // Serialized product duplicate
      if (
        matchedLabel &&
        this.scannedLabels.some((x) => x.uuid === matchedLabel.uuid)
      ) {
        this.showToast("warning", "Already Scanned", matchedLabel.uuid);
        this.playSound("error");
        if (!is_manual) {
          setTimeout(() => {
            this.stopCameraScan();
            this.startCameraScan();
          }, 1000);
        }
        return;
      }
      if (
        matchedLabel &&
        this.checkoutLabels?.some((x) => x.uuid === matchedLabel.uuid)
      ) {
        this.showToast("warning", "Already Sold", matchedLabel.uuid);
        this.playSound("error");
        if (!is_manual) {
          setTimeout(() => {
            this.stopCameraScan();
            this.startCameraScan();
          }, 1000);
        }
        return;
      }
      if (matchedLabel) {
        this.scannedLabels.push({
          id: matchedLabel.id,
          uuid: matchedLabel.uuid,
          status: matchedLabel.status,
          code: matchedLabel.uuid,
          product_id: product.id,
          scanned_at: Date.now(),
        });
      }
      this.addToCart(product);
      // reset the scanner

      if (!is_manual) {
        setTimeout(() => {
          this.stopCameraScan();
          this.startCameraScan();
        }, 1000);
      }
      this.playSound("scan");
      this.manualBarcode = "";
    },
    // Theme Management
    toggleTheme() {
      this.is_dark = !this.is_dark;
      localStorage.setItem("pos_theme", this.is_dark ? "dark" : "light");
      this.updateThemeClass();
    },
    updateThemeClass() {
      if (this.is_dark) {
        document.documentElement.classList.remove("light");
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
        document.documentElement.classList.add("light");
      }
    },
    // Checkout Flow
    openCheckout() {
      if (this.cart.length === 0) return;
      this.syncCurrentCartState();
      this.showCheckoutModal = true;
      this.cashGiven = Math.ceil(this.total).toString();
    },
    quickCash(amount) {
      this.cashGiven = amount.toString();
      this.playSound("click");
    },
    async processCheckout() {
      if (this.cart.length === 0) return;
      if (this.selectedPayment === "cash") {
        const given = parseFloat(this.cashGiven) || 0;
        if (given < this.total) {
          this.showToast(
            "error",
            "Insufficient Amount",
            "Cash given is less than total price.",
          );
          this.playSound("error");
          return;
        }
      }
      this.syncCurrentCartState();
      this.isProcessing = true;
      const salePayload = {
        transaction_id: this.generateLocalSaleId(),
        user_id: this.authStore?.user?.id || this.activeUser?.id || 1,
        client_id: this.authStore?.user?.client_id || null,
        payment_method: this.selectedPayment,
        is_refund: Boolean(this.refundMode),
        products: this.cart.map((item) => ({
          id: Number(item.id),
          quantity: Number(item.quantity),
          price: Number(item.sale_price || 0),
          discount: Number(item.discount || 0),
        })),
        labels: (this.carts[this.activeCartIndex]?.scannedLabels || []).map(
          (label) => ({
            id: label.id,
            uuid: label.uuid,
            status: label.status,
            code: label.code,
            product_id: label.product_id,
            scanned_at: label.scanned_at,
          }),
        ),
        subtotal: Number(this.subtotal || 0),
        discount_total: Number(this.discountTotal || 0),
        total: Number(this.total || 0),
        customer_name: this.customer_name || null,
        customer_phone: this.customer_phone || null,
        customer_email: this.customer_email || null,
      };
      try {
        const res = await this.submitSale(salePayload);
        this.carts[this.activeCartIndex].checkoutLabels.push(
          ...(this.carts[this.activeCartIndex].scannedLabels || []),
        );
        this.carts[this.activeCartIndex].scannedLabels = [];
        this.scannedLabels = [];
        // Deduct stock locally and persist
        this.cart.forEach((item) => {
          const prod = this.products.find((p) => p.id === item.id);
          if (prod) {
            prod.available_stock = Math.max(
              0,
              prod.available_stock - item.quantity,
            );
          }
        });
        localStorage.setItem("pos_products", JSON.stringify(this.products));
        // Update Shift Stats
        this.shiftStats.salesCount++;
        this.shiftStats.totalRevenue += this.total;
        this.shiftStats.itemsSold += this.cart.reduce(
          (sum, item) => sum + item.quantity,
          0,
        );
        this.shiftStats.avgSale =
          this.shiftStats.totalRevenue / this.shiftStats.salesCount;
        if (this.selectedPayment === "cash") {
          this.shiftStats.cashTotal += this.total;
        } else if (this.selectedPayment === "card") {
          this.shiftStats.cardTotal += this.total;
        } else {
          this.shiftStats.digitalTotal += this.total;
        }
        localStorage.setItem(
          "pos_shift_stats",
          JSON.stringify(this.shiftStats),
        );
        this.lastReceipt = {
          id: `REC-${Math.floor(100000 + Math.random() * 900000)}`,
          date: new Date().toLocaleString(),
          cashier: this.activeUser.name,
          customer: this.customer_name || "Walk-in Customer",
          customer_phone: this.customer_phone || "-",
          items: JSON.parse(JSON.stringify(this.cart)),
          subtotal: this.subtotal,
          discountTotal: this.discountTotal,
          taxTotal: this.taxTotal,
          total: this.total,
          paymentMethod: this.selectedPayment.toUpperCase(),
          cashGiven: parseFloat(this.cashGiven) || this.total,
          change: this.changeAmount,
        };
        this.lastSaleTotal = this.total;
        this.isProcessing = false;
        this.showCheckoutModal = false;
        this.showSuccess = true;
        this.playSound("success");
        setTimeout(() => {
          this.showSuccess = false;
          this.showReceiptModal = true;
          this.resetCurrentCart();
        }, 1200);
      } catch (error) {
        this.isProcessing = false;
        this.reserveProductStockForSale(salePayload);
        const queued = this.persistPendingSales([
          ...this.pendingSales,
          salePayload,
        ]);
        this.showToast(
          "warning",
          "Queued for Sync",
          "Sale saved offline and stock was reserved to prevent duplicate sale.",
        );
      }
    },
    async submitSale(payload) {
      if (this.authStore?.client?.createSale) {
        const response = await this.authStore.client.createSale(payload);
        if (!response.success) {
          throw new Error(response.message || "Sale submission failed");
        }
        return response;
      }
      const token = this.authStore?.token;
      const baseUrl =
        this.authStore?.client?.baseUrl ||
        "https://core-x.almaxcloud.com/api/v1";
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(
          `${baseUrl.replace(/\/+$/, "")}/new-sale`,
          {
            method: "POST",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              ...(token
                ? {
                    Authorization: `Bearer ${token}`,
                  }
                : {}),
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
          },
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.message || "Sale submission failed");
        }
        return data;
      } catch (error) {
        if (error?.name === "AbortError") {
          throw new Error(
            "Request timed out while sending sale to the server.",
          );
        }
        throw error;
      } finally {
        clearTimeout(timeoutId);
      }
    },
    async syncPendingSales() {
      if (!this.authStore?.token || this.isSyncing) return;
      const pending = this.dedupePendingSales(this.pendingSales);
      if (pending.length === 0) {
        this.showToast("info", "Sync", "No pending sales to sync.");
        return;
      }
      this.isSyncing = true;
      this.showToast("info", "Syncing", "Uploading queued sales...");
      const remaining = [];
      for (const sale of pending) {
        let attempts = 0;
        let sent = false;
        while (!sent && attempts < 2) {
          try {
            await this.submitSale(sale);
            sent = true;
          } catch (error) {
            const kind = error?.kind || this.classifySyncError(error);
            if (kind === "duplicate_sale") {
              this.recordSyncConflict(
                sale,
                "duplicate_sale",
                error.message || "This transaction was already processed.",
              );
              sent = true;
              continue;
            }
            if (kind === "stock_conflict") {
              this.recordSyncConflict(
                sale,
                "stock_conflict",
                error.message || "Stale stock detected while syncing.",
              );
              sent = true;
              continue;
            }
            attempts += 1;
            if (attempts >= 2) {
              remaining.push(sale);
              break;
            }
            await new Promise((resolve) =>
              setTimeout(resolve, 1000 * attempts),
            );
          }
        }
      }
      this.persistPendingSales(remaining);
      this.lastSyncAt = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      this.isSyncing = false;
      this.showToast(
        remaining.length === 0 ? "success" : "warning",
        remaining.length === 0 ? "Sync Complete" : "Partial Sync",
        remaining.length === 0
          ? "All queued sales were synced."
          : `${remaining.length} sales remain queued.`,
      );
    },
    // Auto Sync Status - Display current sync state
    getAutoSyncStatus() {
      if (this.isSyncing) return "Syncing...";
      if (!this.isOnlineMode) return "Offline";
      if (this.pendingSales.length > 0)
        return `${this.pendingSales.length} pending`;
      return "Synced";
    },
    // Manual sync trigger (user can click to force sync if auto-sync fails)
    async manualSyncTrigger() {
      if (!this.isOnlineMode) {
        this.showToast(
          "warning",
          "Offline Mode",
          "You must be connected to the internet to sync.",
        );
        return;
      }
      if (this.pendingSales.length === 0) {
        this.showToast("info", "Already Synced", "No pending sales to sync.");
        return;
      }
      // Show confirmation prompt
      this.showSyncConfirmationModal = true;
    },
    async confirmAutoSync() {
      this.showSyncConfirmationModal = false;
      await this.syncPendingSales();
    },
    // Auto-sync handler when connection restored
    async handleConnectionRestored() {
      this.isOnlineMode = true;
      if (this.authStore) this.authStore.is_online = true;
      // Show prompt if there are pending sales
      if (this.pendingSales.length > 0) {
        this.showToast(
          "info",
          "Connected!",
          `${this.pendingSales.length} sale(s) ready to sync...`,
        );
        // Auto-sync after 2 seconds
        setTimeout(() => {
          this.showSyncConfirmationModal = true;
        }, 2000);
      } else {
        this.showToast("success", "Connected", "Online and synced.");
      }
    },
    // Handle connection lost
    handleConnectionLost() {
      this.isOnlineMode = false;
      if (this.authStore) this.authStore.is_online = false;
      this.showToast(
        "warning",
        "Offline Mode",
        "Connection lost. Sales will queue locally.",
      );
    },
    printReceipt() {
      window.print();
      this.playSound("click");
    },
    // Cashier / User Switch
    switchUser(user) {
      if (user.pin) {
        this.pendingUser = user;
        this.pinRequired = true;
        this.pinEntry = "";
      } else {
        this.activeUser = {
          id: user.id,
          name: user.name,
          role: user.role || "Staff",
          email: user.email || "",
        };
        this.showUserSwitch = false;
        this.showToast("success", "User Changed", `Logged in as ${user.name}`);
      }
    },
    handlePinInput(val) {
      if (val === "C") {
        this.pinEntry = "";
      } else if (val === "✓") {
        this.verifyPin();
      } else {
        if (this.pinEntry.length < 6) {
          this.pinEntry += val.toString();
        }
        if (this.pinEntry.length === 4) {
          this.verifyPin();
        }
      }
    },
    verifyPin() {
      if (!this.pendingUser || !this.pinEntry) return;
      if (this.pinEntry === this.pendingUser.pin) {
        this.activeUser = this.pendingUser;
        this.showUserSwitch = false;
        this.pinRequired = false;
        this.pinEntry = "";
        this.pendingUser = null;
        this.showToast(
          "success",
          "Access Granted",
          `Welcome back, ${this.activeUser.name}`,
        );
        this.playSound("success");
      } else {
        this.pinEntry = "";
        this.showToast("error", "Invalid PIN", "Access code is incorrect.");
        this.playSound("error");
      }
    },
    // Toast Notifications
    showToast(type, title, message) {
      const id = ++this.toastId;
      const toast = {
        id,
        type,
        title,
        message,
      };
      this.toasts.push(toast);
      setTimeout(() => {
        this.toasts = this.toasts.filter((t) => t.id !== id);
      }, 5000);
    },
    // Web Audio Sound Synthesizer
    playSound(type) {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        const now = ctx.currentTime;
        if (type === "add") {
          osc.frequency.setValueAtTime(587.33, now); // D5
          osc.frequency.exponentialRampToValueAtTime(880, now + 0.08); // A5
          gain.gain.setValueAtTime(0.15, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
          osc.start(now);
          osc.stop(now + 0.1);
        } else if (type === "success") {
          osc.frequency.setValueAtTime(523.25, now); // C5
          osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
          osc.frequency.setValueAtTime(783.99, now + 0.16); // G5
          osc.frequency.setValueAtTime(1046.5, now + 0.24); // C6
          gain.gain.setValueAtTime(0.2, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
          osc.start(now);
          osc.stop(now + 0.35);
        } else if (type === "scan") {
          osc.frequency.setValueAtTime(698.46, now);
          osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.08);
          gain.gain.setValueAtTime(0.14, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
          osc.start(now);
          osc.stop(now + 0.1);
        } else if (type === "error") {
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(220, now);
          osc.frequency.setValueAtTime(164.81, now + 0.1);
          gain.gain.setValueAtTime(0.25, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
          osc.start(now);
          osc.stop(now + 0.25);
        } else {
          osc.frequency.setValueAtTime(440, now);
          gain.gain.setValueAtTime(0.1, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.06);
          osc.start(now);
          osc.stop(now + 0.06);
        }
      } catch (e) {
        // Audio API fallback
      }
    },
  };
}
