import "./style.css";
import { controller } from "./controller.js";
import { host } from "./host.js";
const root = document.querySelector<HTMLElement>("#app")!;
if (location.pathname === "/controller") {
  document.body.classList.add("controller-mode");
  controller(root);
} else host(root);
if ("serviceWorker" in navigator && window.isSecureContext)
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
