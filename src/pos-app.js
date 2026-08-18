import { AuthStore } from "./services/auth-store.js";

const createCartState = (id = null) => ({
  id: id || `cart-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  loyalty_card_uuid: null,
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
    pending_sales_modal: false,
    pending_sales: [],
    email: "",
    password: "",
    is_dark: true,
    products: [],
    categories: [],
    active_category: "All",

    showShiftModal: false,
    isProcessing: false,
    showCheckoutModal: false,
    showReceiptModal: false,
    cashGiven: "",
    staffs: [],
    isLoadingCatalog: false,
    catalogError: "",
    search: "",
    otp: "",
    cart: [],
    carts: [],
    activeCartIndex: 0,
    customer_name: "",
    customer_phone: "",
    customer_email: "",
    selectedPayment: "cash",
    selectedClient: null,
    refundMode: false,
    isOnlineMode: true,
    isSyncing: false,
    syncingpending_sales: false,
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
    is_validate: false,
    opt_sent: false,

    // Session & Device Modals
    showLogoutModal: false,
    showDevicesModal: false,
    devicesList: [],
    isFetchingDevices: false,
    deviceActionMessage: "",
    pinRequired: false,
    pinEntry: "",
    pendingUser: null,

    // App State & Data
    manualBarcode: "",
    scannedLabels: [],
    showSyncConfirmationModal: false,
    isCameraScanning: false,
    cameraScannerEnabled: false,
    cameraError: "",
    cameraStatus: "",
    cameraStream: null,
    cameraDetector: null,

    // Scanner Settings
    scannerMode: "both",
    selectedCamera: null,
    availableCameras: [],

    // Barcode Reader Device Detection
    barcodeReaderInput: "",
    barcodeReaderTimeout: null,
    lastBarcodeTime: 0,
    barcodeReadTimeout: 100,
    showSuccess: false,
    lastReceipt: null,
    lastSaleTotal: 0,

    // Toasts & Alerts
    toasts: [],
    toastId: 0,

    init() {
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
      const savedTheme = localStorage.getItem("pos_theme");
      if (savedTheme) {
        this.is_dark = savedTheme === "dark";
      }
      this.updateThemeClass();

      // Fix missing localStorage key bug (was passing "")
      const saved_products = localStorage.getItem("products");
      const saved_staffs = localStorage.getItem("staffs");
      const saved_staff = localStorage.getItem("staff");
      const saved_store = localStorage.getItem("store");
      const saved_branche = localStorage.getItem("branche");

      this.authStore.terminal_name = localStorage.getItem("terminal_name");

      if (saved_products) {
        try {
          this.products = JSON.parse(saved_products);
        } catch (e) {
          this.products = [];
        }
      } else {
        this.products = [];
      }

      if (saved_staffs) {
        try {
          this.authStore.staffs = JSON.parse(saved_staffs);
        } catch (e) {
          this.authStore.staffs = [];
        }
      }
      if (saved_staff) {
        try {
          this.authStore.staff = JSON.parse(saved_staff);
          this.authStore.user = this.authStore.staff;
        } catch (e) {}
      }
      if (saved_store) {
        try {
          this.authStore.store = JSON.parse(saved_store);
        } catch (e) {}
      }
      if (saved_branche) {
        try {
          this.authStore.branche = JSON.parse(saved_branche);
        } catch (e) {}
      }

      // Load pending sales from storage
      const savedPending = localStorage.getItem("pending_sales");
      if (savedPending) {
        try {
          this.pending_sales = JSON.parse(savedPending);
        } catch (e) {
          this.pending_sales = [];
        }
      }

      this.carts = [createCartState()];
      this.activeCartIndex = 0;
      this.cart = this.carts[0].items;
      this.customer_name = this.carts[0].customer_name;
      this.customer_phone = this.carts[0].customer_phone;
      this.customer_email = this.carts[0].customer_email;
      this.orderDiscount = this.carts[0].discount;
      this.scannedLabels = this.carts[0].scannedLabels || [];

      const savedStats = localStorage.getItem("pos_shift_stats");
      if (savedStats) {
        try {
          this.shiftStats = JSON.parse(savedStats);
        } catch (e) {}
      }

      window.addEventListener("keydown", (e) => {
        if (e.key === "F2") {
          e.preventDefault();
          const el = document.getElementById("barcode-input");
          if (el) el.focus();
          return;
        }
        if (e.key === "F9" || (e.ctrlKey && e.key === "Enter")) {
          e.preventDefault();
          if (this.cart.length > 0 && this.isAuthenticated) this.openCheckout();
          return;
        }
      });

      window.addEventListener("online", () => {
        this.isOnlineMode = true;
        this.handleConnectionRestored();
      });
      window.addEventListener("offline", () => {
        this.isOnlineMode = false;
        if (this.authStore) this.authStore.is_online = false;
        this.showToast(
          "warning",
          "Offline Mode",
          "Connection lost. Sales will queue locally.",
        );
      });

      this.enumerate_cameras();
    },

    getAutoSyncStatus() {
      if (this.isSyncing) return "Syncing...";
      if (!this.isOnlineMode) return "Offline";
      if (this.pending_sales.length > 0)
        return `${this.pending_sales.length} pending`;
      return "Synced";
    },

    async enumerate_cameras() {
      try {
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
          this.availableCameras = [{ id: "default", label: "Default Camera" }];
          this.selectedCamera = "default";
        }
      } catch (error) {
        this.availableCameras = [{ id: "default", label: "Default Camera" }];
        this.selectedCamera = "default";
      }
    },

    reset_scanner() {
      if (this.cameraScannerEnabled) {
        this.stopCameraScan();
      }
      this.manualBarcode = "";
      this.cameraStatus = "";
      this.cameraError = "";
    },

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

    sync_current_cart_state() {
      const activeCart = this.carts[this.activeCartIndex] || this.carts[0];
      if (!activeCart) return;
      activeCart.items = this.cart;
      activeCart.customer_name = this.customer_name ?? "Guest";
      activeCart.customer_phone = this.customer_phone;
      activeCart.customer_email = this.customer_email;
      activeCart.discount = this.orderDiscount;
      activeCart.scannedLabels = this.scannedLabels || [];
    },

    create_cart() {
      this.sync_current_cart_state();
      const newCart = createCartState();
      this.carts.push(newCart);
      this.activeCartIndex = this.carts.length - 1;
      this.cart = newCart.items;
      this.customer_name = newCart.customer_name ?? "Guest";
      this.customer_phone = newCart.customer_phone;
      this.customer_email = newCart.customer_email;
      this.orderDiscount = newCart.discount;
      this.scannedLabels = newCart.scannedLabels || [];
      this.showToast("info", "New Cart", "Started a new customer basket.");
    },

    switch_cart(index) {
      if (index === this.activeCartIndex) return;
      this.sync_current_cart_state();
      this.activeCartIndex = index;
      const nextCart = this.carts[index];
      this.cart = nextCart.items || [];
      this.customer_name = nextCart.customer_name || "";
      this.customer_phone = nextCart.customer_phone || "";
      this.customer_email = nextCart.customer_email || "";
      this.orderDiscount = nextCart.discount || 0;
      this.scannedLabels = nextCart.scannedLabels || [];
    },

    delete_cart(index) {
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
      if (this.activeCartIndex >= this.carts.length) {
        this.activeCartIndex = this.carts.length - 1;
      }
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

    async load_stock() {
      this.isLoadingCatalog = true;
      this.catalogError = "";
      try {
        let res = await this.authStore.client.getProducts();
        if (res.success && Array.isArray(res.data)) {
          this.products = res.data;
          localStorage.setItem("products", JSON.stringify(this.products));
        } else if (
          res.success &&
          res.data &&
          Array.isArray(res.data.products)
        ) {
          this.products = res.data.products;
          localStorage.setItem("products", JSON.stringify(this.products));
        } else {
          this.catalogError =
            res.message || "Unable to load products from the server.";
        }
      } catch (error) {
        this.catalogError =
          error.message || "Unable to load products from the server.";
      } finally {
        const cachedProducts = localStorage.getItem("products");
        if (cachedProducts) {
          try {
            this.products = JSON.parse(cachedProducts);
          } catch (e) {
            this.products = [];
          }
        }
        const categories = [
          "All",
          ...new Set(
            this.products.map((p) => p.category ?? "All").filter(Boolean),
          ),
        ];
        this.categories = categories;
        this.isLoadingCatalog = false;
      }
    },

    async init_register_device() {
      this.loginErrors = {};
      this.loginGeneralError = "";
      this.isLoggingIn = true;
      setTimeout(() => {
        this.startCameraScan(true);
        this.isLoggingIn = false;
      }, 1000);
    },

    async request_actication(code) {
      this.loginErrors = {};
      this.loginGeneralError = "";
      this.isLoggingIn = true;

      const isTauri =
        typeof window !== "undefined" &&
        window.__TAURI_INTERNALS__ !== undefined;
      const finger_print =
        localStorage.getItem("x_device_id") ?? crypto.randomUUID();
      localStorage.setItem("x_device_id", finger_print);

      await this.authStore.registerDevice({
        code,
        is_safe: isTauri,
        finger_print,
        client: "x-pos",
        runtime: isTauri ? "tauri" : "browser",
      });
      this.isLoggingIn = false;
    },

    async activate_and_load_data() {
      await this.authStore.activate_and_load_data();
      this.load_stock();
    },

    async submit_login() {
      this.loginErrors = {};
      this.loginGeneralError = "";
      this.isLoggingIn = true;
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
      });
      this.isLoggingIn = false;
      if (res.success) {
        this.password = "";
        this.loginErrors = {};
        this.showToast(
          "success",
          "Authentication Successful",
          `Welcome back, ${this.authStore.staff?.name || "Operator"}`,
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
            `Session restored for ${this.authStore.staff?.name || "Operator"}`,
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

    get filteredProducts() {
      return this.products.filter((p) => {
        const matchesCategory =
          this.active_category === "All" || p.category === this.active_category;
        const query = this.search.toLowerCase().trim();
        const matchesSearch =
          !query ||
          p.name.toLowerCase().includes(query) ||
          p.sub_title?.toLowerCase().includes(query) ||
          p.uuid?.toLowerCase().includes(query) ||
          p.sale_price?.toFixed(2).includes(query) ||
          p.description?.toLowerCase().includes(query) ||
          (p.barcode && p.barcode.includes(query));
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

    addToCart(product) {
      if (this.authStore && !this.authStore.hasAbility("pos:transactions")) {
        this.showToast(
          "error",
          "Permission Denied",
          "Your account lacks transaction abilities.",
        );
        return;
      }
      const effectiveStock = product.available_stock;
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
        this.cart[existingIndex].quantity += 1;
        --product.available_stock;
      } else {
        this.cart.push({
          ...product,
          available_stock: effectiveStock,
          quantity: 1,
        });
        --product.available_stock;
      }
      this.sync_current_cart_state();
      this.playSound("add");
    },

    removeFromCart(index) {
      const item = this.cart[index];
      const product = this.products.find(
        (p) => Number(p.id) === Number(item.id),
      );
      if (product) {
        product.available_stock += item.quantity;
      }
      this.cart.splice(index, 1);
      this.sync_current_cart_state();
      this.playSound("click");
    },

    updateQuantity(index, change) {
      const item = this.cart[index];
      const newQty = item.quantity + change;
      if (newQty <= 0) {
        this.removeFromCart(index);
        return;
      }
      const product = this.products.find(
        (p) => Number(p.id) === Number(item.id),
      );
      if (!product) return;
      const effectiveStock = product.available_stock;
      if (change > 0 && effectiveStock <= 0) {
        this.showToast(
          "warning",
          "Stock Limit",
          `Cannot exceed available stock limit.`,
        );
        this.playSound("error");
        return;
      }
      if (change > 0) {
        product.available_stock -= 1;
      } else {
        product.available_stock += 1;
      }
      item.quantity = newQty;
      this.sync_current_cart_state();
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
      this.sync_current_cart_state();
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
      const savedProducts = localStorage.getItem("products");
      if (savedProducts) {
        try {
          this.products = JSON.parse(savedProducts);
        } catch (e) {
          this.products = [];
        }
      }
      this.showToast("info", "Cart Cleared", "Shopping cart has been reset.");
      this.playSound("click");
    },

    openpending_salesModal() {
      this.pending_sales_modal = true;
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
        if (url.hash) {
          const hash = url.hash.substring(1);
          const parts = hash.split("/");
          if (parts[0]) result.productUuid = `#${parts[0].replace(/^#/, "")}`;
          if (parts[1]) result.labelUuid = `#${parts[1].replace(/^#/, "")}`;
          return result;
        }
      } catch (_) {}
      const value = decoded.replace(/^#/, "");
      result.productUuid = `#${value}`;
      return result;
    },

    toggleCameraScanner(is_device_register = false) {
      if (this.isCameraScanning) {
        this.stopCameraScan(is_device_register);
        return;
      }
      this.startCameraScan(is_device_register);
    },

    stopCameraScan(is_device_register = false) {
      this.isCameraScanning = false;
      this.cameraScannerEnabled = false;
      this.cameraStatus = "Camera scanner stopped.";
      if (this.cameraStream) {
        this.cameraStream.getTracks().forEach((track) => track.stop());
      }
      this.cameraStream = null;
      this.cameraDetector = null;
      const video = is_device_register
        ? document.getElementById("device-register-preview")
        : document.getElementById("pos-camera-preview");
      if (video) {
        video.pause();
        video.srcObject = null;
      }
    },

    async startCameraScan(is_device_register = false) {
      if (this.isCameraScanning) {
        this.stopCameraScan(is_device_register);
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
        const constraints = {
          video:
            this.selectedCamera && this.selectedCamera !== "default"
              ? { deviceId: { exact: this.selectedCamera } }
              : { facingMode: "environment" },
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        this.cameraStream = stream;

        const video = is_device_register
          ? document.getElementById("device-register-preview")
          : document.getElementById("pos-camera-preview");
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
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
        this.scanCameraFrame(is_device_register);
      } catch (error) {
        this.isCameraScanning = false;
        this.cameraScannerEnabled = false;
        this.cameraError = error.message || "Unable to open camera.";
        this.cameraStatus = "";
        this.showToast("error", "Camera Unavailable", this.cameraError);
      }
    },

    async scanCameraFrame(is_device_register = false) {
      if (!this.isCameraScanning) return;
      const video = is_device_register
        ? document.getElementById("device-register-preview")
        : document.getElementById("pos-camera-preview");
      if (!video || video.readyState < 2) {
        window.setTimeout(() => this.scanCameraFrame(is_device_register), 250);
        return;
      }
      try {
        if (
          this.cameraDetector &&
          (this.scannerMode === "barcode" || this.scannerMode === "both")
        ) {
          try {
            const detection = await this.cameraDetector.detect(video);
            if (detection?.length) {
              let scannedCode = detection[0].rawValue;
              const format = detection[0].format;
              if (scannedCode) {
                scannedCode = scannedCode.trim();
                const extractedCode = this.extractCodeFromUrl(scannedCode);
                if (extractedCode) {
                  this.cameraStatus = `✓ ${format}: ${extractedCode.raw}`;
                  this.scanQR(extractedCode, false);
                  this.stopCameraScan();
                  this.playSound("success");
                  return;
                }
              }
            }
          } catch (e) {}
        }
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
                let code = qrCode.data.trim();
                const extractedCode = this.extractCodeFromUrl(code);
                this.cameraStatus = `✓ QR Code: ${extractedCode.raw}`;
                if (!is_device_register) this.scanQR(extractedCode, false);
                if (is_device_register) this.request_actication(extractedCode);
                this.playSound("success");
                return;
              }
            }
          } catch (e) {}
        }
      } catch (error) {
        this.cameraError = error.message || "Scanning failed.";
      }
      window.setTimeout(() => this.scanCameraFrame(is_device_register), 300);
    },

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
        this.showToast("error", "Error", "Invalid QR code identifier");
        return;
      }

      const products = Array.isArray(this.products)
        ? this.products
        : Object.values(this.products || {});
      let product = null;
      let matchedLabel = null;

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

      if (!product && qr.productUuid) {
        product = products.find((item) => item.uuid === qr.productUuid);
      }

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

      if (!is_manual) {
        setTimeout(() => {
          this.stopCameraScan();
          this.startCameraScan();
        }, 1000);
      }
      this.playSound("scan");
      this.manualBarcode = "";
    },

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

    openCheckout() {
      if (this.cart.length === 0) return;
      this.sync_current_cart_state();
      this.showCheckoutModal = true;
      this.cashGiven = Math.ceil(this.total).toString();
    },

    update_product_stock(cart_items) {
      const products = JSON.parse(localStorage.getItem("products") || "[]");
      for (const cart of cart_items) {
        const product = products.find((p) => Number(p.id) === Number(cart.id));
        if (!product) continue;
        const qty = Number(cart.quantity);
        product.available_stock = Math.max(
          0,
          Number(product.available_stock) - qty,
        );
        product.sold = Number(product.sold || 0) + qty;
      }
      localStorage.setItem("products", JSON.stringify(products));
      this.products = products;
    },

    async send_sale(payload) {
      const token = this.authStore?.token;
      const baseUrl =
        this.authStore?.client?.baseUrl ||
        "https://core-x.almaxcloud.com/api/v1";
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      try {
        const response = await fetch(
          `${baseUrl.replace(/\/+$/, "")}/new-sale`,
          {
            method: "POST",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
          },
        );

        clearTimeout(timeoutId);

        if (response.ok) {
          return { state: "fresh", response };
        }
        if (response.status === 419 || response.status >= 500) {
          return { state: "pending", response };
        }
        return { state: "failed", response };
      } catch (error) {
        clearTimeout(timeoutId);
        return { state: "unresolved", error };
      }
    },

    add_pending(payload) {
      const pending = JSON.parse(localStorage.getItem("pending_sales") || "[]");
      const existingIndex = pending.findIndex(
        (sale) =>
          String(sale.transaction_id) === String(payload.transaction_id),
      );

      if (existingIndex !== -1) {
        pending[existingIndex] = { ...pending[existingIndex], ...payload };
      } else {
        pending.push({
          ...payload,
          created_at: Date.now(),
          attempts: 0,
          last_attempt_at: null,
        });
      }
      this.pending_sales = pending;
      localStorage.setItem("pending_sales", JSON.stringify(pending));
    },

    async sync_pending_sales() {
      if (this.syncingpending_sales) return;
      this.syncingpending_sales = true;

      try {
        const pending = JSON.parse(
          localStorage.getItem("pending_sales") || "[]",
        );
        if (!pending.length) return;

        const remaining = [];
        for (const payload of pending) {
          payload.attempts = Number(payload.attempts || 0) + 1;
          payload.last_attempt_at = Date.now();

          const result = await this.send_sale(payload);
          if (result.state === "fresh") {
            continue;
          }
          if (result.response && result.response.status === 409) {
            let data = null;
            try {
              data = await result.response.json();
            } catch (_) {}
            if (data?.already_processed === true) {
              continue;
            }
          }
          if (result.response && result.response.status === 419) {
            remaining.push(payload);
            break;
          }
          if (result.state === "unresolved") {
            payload.state = "unresolved";
            remaining.push(payload);
            break;
          }
          if (result.state === "pending") {
            payload.state = "pending";
            remaining.push(payload);
            continue;
          }
          if (result.state === "failed") {
            payload.state = "failed";
            payload.error_status = result.response?.status || null;
            remaining.push(payload);
          }
        }
        this.pending_sales = remaining;
        localStorage.setItem("pending_sales", JSON.stringify(remaining));
      } finally {
        this.syncingpending_sales = false;
      }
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

      this.sync_current_cart_state();
      this.isProcessing = true;
      let activeCart = this.carts[this.activeCartIndex];
      if (!activeCart) return;

      let salePayload = {
        transaction_id: activeCart.id,
        user_id: this.authStore?.staff?.id,
        client_id: this.authStore?.staff?.client_id || null,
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
        state: "fresh",
      };

      try {
        this.update_product_stock(salePayload.products);
        const result = await this.send_sale(salePayload);
        if (result.state !== "fresh") {
          salePayload.state = result.state;
          this.add_pending(salePayload);
        }

        if (this.carts[this.activeCartIndex]) {
          this.carts[this.activeCartIndex].checkoutLabels.push(
            ...(this.carts[this.activeCartIndex].scannedLabels || []),
          );
          this.carts[this.activeCartIndex].scannedLabels = [];
        }
        this.scannedLabels = [];
        localStorage.setItem("products", JSON.stringify(this.products));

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
          cashier: this.authStore?.staff?.name || "Cashier",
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
        this.add_pending(salePayload);
        this.isProcessing = false;
        this.showCheckoutModal = false;
        this.showSuccess = true;
        this.playSound("success");

        setTimeout(() => {
          this.showSuccess = false;
          this.showReceiptModal = true;
          this.resetCurrentCart();
        }, 1200);
      }
    },

    async manualSyncTrigger() {
      if (!this.isOnlineMode) {
        this.showToast(
          "warning",
          "Offline Mode",
          "You must be connected to the internet to sync.",
        );
        return;
      }
      if (this.pending_sales.length === 0) {
        this.showToast("info", "Already Synced", "No pending sales to sync.");
        return;
      }
      this.showSyncConfirmationModal = true;
    },

    async confirmAutoSync() {
      this.showSyncConfirmationModal = false;
      this.isSyncing = true;
      await this.sync_pending_sales();
      this.isSyncing = false;
      this.showToast(
        "success",
        "Sync Complete",
        "Pending sales successfully synced to backend.",
      );
    },

    async handleConnectionRestored() {
      this.isOnlineMode = true;
      if (this.authStore) this.authStore.is_online = true;
      if (this.pending_sales.length > 0) {
        this.showToast(
          "info",
          "Connected!",
          `${this.pending_sales.length} sale(s) ready to sync...`,
        );
        setTimeout(() => {
          this.sync_pending_sales();
        }, 2000);
      }
    },

    print_receipt() {
      window.print();
      this.playSound("click");
    },

    set_device_branche(branche) {
      this.authStore.branche = branche;
      localStorage.setItem("branche", JSON.stringify(branche));
    },

    set_device_user(staff) {
      this.authStore.staff = staff;
      localStorage.setItem("staff", JSON.stringify(staff));
    },

    set_device_store(store) {
      this.authStore.store = store;
      localStorage.setItem("store", JSON.stringify(store));
    },

    pin_input(val) {
      if (val === "C") {
        this.pinEntry = "";
      } else if (val === "✓") {
        this.verifyPin();
      } else {
        if (this.pinEntry.length < 4) {
          this.pinEntry += val.toString();
        }
        if (this.pinEntry.length === 4) {
          this.verifyPin();
        }
      }
    },

    verifyPin() {
      if (!this.authStore?.staff) return;
      this.password = this.pinEntry;
      this.email = this.authStore.staff.email;
      this.submit_login();
      this.pinEntry = "";
    },

    showToast(type, title, message) {
      const id = ++this.toastId;
      const toast = { id, type, title, message };
      this.toasts.push(toast);
      setTimeout(() => {
        this.toasts = this.toasts.filter((t) => t.id !== id);
      }, 5000);
    },

    playSound(type) {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        const now = ctx.currentTime;
        if (type === "add") {
          osc.frequency.setValueAtTime(587.33, now);
          osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
          gain.gain.setValueAtTime(0.15, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
          osc.start(now);
          osc.stop(now + 0.1);
        } else if (type === "success") {
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.setValueAtTime(659.25, now + 0.08);
          osc.frequency.setValueAtTime(783.99, now + 0.16);
          osc.frequency.setValueAtTime(1046.5, now + 0.24);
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
      } catch (e) {}
    },
  };
}
