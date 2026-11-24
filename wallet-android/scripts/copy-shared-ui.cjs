#!/usr/bin/env node
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const qrCli = path.join(projectRoot, "www/nodejs-project/node_modules/qrcode/bin/qrcode");
const generatedQrLinks = [
  path.join(projectRoot, "www/nodejs-project/node_modules/.bin/qrcode"),
  path.join(projectRoot, "platforms/android/app/src/main/assets/www/nodejs-project/node_modules/.bin/qrcode"),
];

if (fs.existsSync(qrCli)) {
  for (const link of generatedQrLinks) {
    if (fs.existsSync(link) && fs.lstatSync(link).isSymbolicLink() &&
        fs.realpathSync(link) === fs.realpathSync(qrCli)) {
      fs.unlinkSync(link);
    }
  }
}

execFileSync(process.execPath, [
  path.resolve(projectRoot, "../wallet-ui/copy-assets.cjs"),
  "android",
], { stdio: "inherit" });

const indexPath = path.join(projectRoot, "www", "index.html");
const rendererPath = path.join(projectRoot, "www", "js", "renderer.js");
const bridgeScript = '<script defer src="js/android-wallet-bridge.js"></script>';
const readyListener = 'window.addEventListener("bi3lyx-ready", () => void refreshBackupLists());';
const html = fs.readFileSync(indexPath, "utf8");
if (!html.includes(bridgeScript) || !fs.existsSync(rendererPath)) {
  throw new Error("Android wallet UI scripts were not generated");
}
fs.writeFileSync(indexPath, html.replace(
  bridgeScript,
  `${bridgeScript}\n    <script defer src="js/android-vault-controller.js"></script>`,
));
const renderer = fs.readFileSync(rendererPath, "utf8");
if (!renderer.includes(readyListener)) {
  throw new Error("Android wallet renderer integration point was not generated");
}
fs.writeFileSync(rendererPath, renderer.replace(readyListener, `window.addEventListener("bi3lyx-vault-unlocked", (event) => {
  showWallet(event.detail);
});

window.addEventListener("bi3lyx-wallet-locked", () => {
  walletLoaded = false;
  recoveryPhrase = "";
  clearInterval(refreshTimer);
  refreshTimer = undefined;
  $("recovery-phrase").textContent = "";
  $("phrase-panel").classList.add("hidden");
  $("phrase-hidden-note").classList.remove("hidden");
  $("setup").classList.add("active");
  $("setup").classList.remove("hidden");
  for (const screen of document.querySelectorAll(".screen")) {
    if (screen.id === "setup") continue;
    screen.classList.remove("active");
    screen.classList.add("hidden");
  }
  for (const button of document.querySelectorAll(".nav-item, .bottom-nav-item, .icon-button, #more-menu-button")) {
    button.disabled = true;
    button.classList.remove("active");
  }
  $("network").disabled = false;
  $("status").textContent = "Portefeuille verrouillé. Les clés locales sont chiffrées dans le stockage privé de l’application.";
  $("status").className = "toast";
  window.dispatchEvent(new Event("bi3lyx-refresh-vaults"));
});

${readyListener}`));
