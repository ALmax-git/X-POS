import Alpine from "alpinejs";
import jsQR from "jsqr";
import { posApp } from "./pos-app.js";
import "./styles.css";

window.Alpine = Alpine;
window.jsQR = jsQR;
Alpine.data("posApp", posApp);
Alpine.start();
