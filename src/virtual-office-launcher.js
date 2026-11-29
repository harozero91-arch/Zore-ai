// Adds a lightweight entry point to the standalone Babylon.js virtual office.
function installVirtualOfficeLink() {
  if (typeof document === "undefined") return;
  const app = document.querySelector("#app");
  if (!app || document.querySelector("[data-zore-virtual-office-link]")) return;

  const link = document.createElement("a");
  link.href = "/virtual-office.html";
  link.dataset.zoreVirtualOfficeLink = "true";
  link.textContent = "Buka Kantor Virtual 3D";
  link.setAttribute("aria-label", "Buka kantor virtual ZORE AI dalam tampilan 3D");
  Object.assign(link.style, {
    position: "fixed",
    right: "16px",
    bottom: "16px",
    zIndex: "50",
    display: "block",
    padding: "12px 16px",
    borderRadius: "999px",
    background: "linear-gradient(120deg,#0d9dcc,#07577a)",
    color: "#fff",
    border: "1px solid #58dfff",
    boxShadow: "0 8px 28px #0007",
    font: "700 12px Inter,Arial,sans-serif",
    textDecoration: "none"
  });
  document.body.append(link);
}

if (typeof document !== "undefined") {
  const officeLauncherObserver = new MutationObserver(installVirtualOfficeLink);
  officeLauncherObserver.observe(document.documentElement, { childList: true, subtree: true });
  installVirtualOfficeLink();
}
