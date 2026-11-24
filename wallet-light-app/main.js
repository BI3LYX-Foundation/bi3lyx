import { app, BrowserWindow, dialog, ipcMain, Menu } from "electron";
import QRCode from "qrcode";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LocalWalletSession } from "./wallet-session.js";
import { getAppEntryUrl } from "./app-path.js";

const here = dirname(fileURLToPath(import.meta.url));
let window;
let session;

function requireSession() {
  if (!session) throw new Error("Create or restore a wallet first");
  return session;
}

async function replaceSession(nextSession) {
  await session?.stopSync();
  session = nextSession;
}

function getWalletSummary() {
  return requireSession().getStatus();
}

ipcMain.handle("wallet:create", async (_event, network, passphrase) => {
  await replaceSession(LocalWalletSession.create(network, passphrase));
  return {
    ...getWalletSummary(),
    recoveryPhrase: session.getRecoveryPhraseForDisplay(),
  };
});

ipcMain.handle("wallet:restore-mnemonic", async (_event, mnemonic, network, passphrase) => {
  await replaceSession(LocalWalletSession.restoreMnemonic(mnemonic, network, passphrase));
  return getWalletSummary();
});

ipcMain.handle("wallet:restore-backup", async (_event, password, network) => {
  const selection = await dialog.showOpenDialog(window, {
    title: "Open encrypted BI3LYX backup",
    properties: ["openFile"],
    filters: [{ name: "Encrypted wallet backup", extensions: ["bi3bak", "json"] }],
  });
  if (selection.canceled || selection.filePaths.length !== 1) return null;
  await replaceSession(await LocalWalletSession.restoreBackup(selection.filePaths[0], password, network));
  return getWalletSummary();
});

ipcMain.handle("wallet:save-backup", async (_event, password) => {
  const active = requireSession();
  const selection = await dialog.showSaveDialog(window, {
    title: "Save encrypted BI3LYX backup",
    defaultPath: "bi3lyx-wallet.bi3bak",
    filters: [{ name: "Encrypted wallet backup", extensions: ["bi3bak"] }],
  });
  if (selection.canceled || !selection.filePath) return null;
  await active.saveBackup(selection.filePath, password);
  return selection.filePath;
});

ipcMain.handle("wallet:start-sync", async (_event, options) => {
  const active = requireSession();
  if (!options || !Array.isArray(options.bootstrapPeers)) {
    throw new TypeError("At least two peer endpoints must be configured");
  }
  const syncOptions = {
    bootstrapPeers: options.bootstrapPeers,
    statePath: join(app.getPath("userData"), `bi3lyx-${active.network}.lightstate`),
    statePassword: options.statePassword,
  };
  if (active.network === "regtest") {
    syncOptions.trustedFilterCheckpoints = options.trustedFilterCheckpoints;
  }
  await active.stopSync();
  await active.startSync(syncOptions);
  return getWalletSummary();
});

ipcMain.handle("wallet:sync-once", async () => {
  await requireSession().syncOnce();
  return getWalletSummary();
});

ipcMain.handle("wallet:broadcast-pending", async (_event, txid) => {
  const result = await requireSession().broadcastPendingTransaction(txid);
  return { ...result, summary: getWalletSummary() };
});

ipcMain.handle("wallet:send", async (_event, request) => {
  const active = requireSession();
  const proposal = active.prepareTransaction(request);
  const formatSats = (sats) => {
    const whole = sats / 100_000_000n;
    const fraction = (sats % 100_000_000n).toString().padStart(8, "0").replace(/0+$/u, "");
    return fraction ? `${whole}.${fraction}` : whole.toString();
  };
  const confirmation = await dialog.showMessageBox(window, {
    type: "warning",
    title: "Confirm BI3LYX transaction",
    message: "Review the recipient, amount and fee before local signing.",
    detail: `Network: ${active.network}\nRecipient: ${proposal.address}\nAmount: ${formatSats(BigInt(proposal.amountSats))} BI3\nFee: ${formatSats(BigInt(proposal.feeSats))} BI3`,
    buttons: ["Cancel", "Sign and broadcast"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  if (confirmation.response !== 1) {
    active.cancelTransaction(proposal.id);
    return Object.freeze({ cancelled: true });
  }
  return active.confirmTransaction(proposal.id);
});

ipcMain.handle("wallet:get-summary", () => getWalletSummary());

ipcMain.handle("wallet:receive-qr", async () => {
  const address = requireSession().receiveAddress.address;
  return QRCode.toString(address, { type: "svg", errorCorrectionLevel: "M", margin: 2 });
});

function createWindow() {
  const indexFile = join(here, "index.html");
  const indexUrl = getAppEntryUrl(here);
  window = new BrowserWindow({
    width: 900,
    height: 720,
    minWidth: 720,
    minHeight: 600,
    title: "BI3LYX Wallet Experimental",
    webPreferences: {
      preload: join(here, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (url !== indexUrl) event.preventDefault();
  });
  void window.loadFile(indexFile);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  session = undefined;
  if (process.platform !== "darwin") app.quit();
});
