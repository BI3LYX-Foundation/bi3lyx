const fs = require("node:fs");
const path = require("node:path");

const platform = process.argv[2];
if (platform !== "desktop" && platform !== "android") {
  throw new Error("Choose the desktop or android wallet UI target.");
}

const root = path.resolve(__dirname, "..");
const template = fs.readFileSync(path.join(__dirname, "index.template.html"), "utf8");
const csp = platform === "desktop"
  ? "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'self' data:; base-uri 'none'; form-action 'none'"
  : "default-src 'self' data: gap:; script-src 'self' file: gap:; style-src 'self'; connect-src 'none'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'";
const scripts = platform === "desktop"
  ? '<script type="module" src="./renderer.js"></script>'
  : '<script defer src="cordova.js"></script>\n    <script defer src="js/android-wallet-bridge.js"></script>\n    <script type="module" src="js/renderer.js"></script>';
const html = template
  .replace("{{CSP}}", csp)
  .replace("{{STYLESHEET}}", platform === "desktop" ? "./styles.css" : "css/wallet.css")
  .replace("{{PLATFORM_SCRIPTS}}", scripts)
  .replace("{{PLATFORM_CLASS}}", platform === "desktop" ? "platform-desktop" : "platform-android");

const outputDirectory = platform === "desktop"
  ? path.join(root, "wallet-light-app")
  : path.join(root, "wallet-android", "www");
fs.writeFileSync(path.join(outputDirectory, "index.html"), html);
fs.copyFileSync(path.join(__dirname, "styles.css"),
  path.join(outputDirectory, platform === "desktop" ? "styles.css" : "css/wallet.css"));
fs.copyFileSync(path.join(__dirname, "presentation.js"),
  path.join(outputDirectory, platform === "desktop" ? "presentation.js" : "js/presentation.js"));
fs.copyFileSync(path.join(__dirname, "language.js"),
  path.join(outputDirectory, platform === "desktop" ? "language.js" : "js/language.js"));
if (platform === "android") {
  fs.copyFileSync(path.join(root, "wallet-light-app", "renderer.js"),
    path.join(outputDirectory, "js/renderer.js"));
  fs.copyFileSync(path.join(__dirname, "android-wallet-bridge.js"),
    path.join(outputDirectory, "js/android-wallet-bridge.js"));
}
