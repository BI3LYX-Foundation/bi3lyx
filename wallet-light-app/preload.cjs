const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("bi3Wallet", Object.freeze({
  create: (network, passphrase) => ipcRenderer.invoke("wallet:create", network, passphrase),
  restoreMnemonic: (mnemonic, network, passphrase) =>
    ipcRenderer.invoke("wallet:restore-mnemonic", mnemonic, network, passphrase),
  restoreBackup: (password, network) =>
    ipcRenderer.invoke("wallet:restore-backup", password, network),
  saveBackup: (password) => ipcRenderer.invoke("wallet:save-backup", password),
  startSync: (options) => ipcRenderer.invoke("wallet:start-sync", options),
  syncOnce: () => ipcRenderer.invoke("wallet:sync-once"),
  send: (transaction) => ipcRenderer.invoke("wallet:send", transaction),
  broadcastPending: (txid) => ipcRenderer.invoke("wallet:broadcast-pending", txid),
  getSummary: () => ipcRenderer.invoke("wallet:get-summary"),
  getReceiveQr: () => ipcRenderer.invoke("wallet:receive-qr"),
  listBackups: async () => [],
}));
