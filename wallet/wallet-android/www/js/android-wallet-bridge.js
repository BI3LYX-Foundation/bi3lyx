(() => {
  const pending = new Map();
  let requestId = 0;
  let resolveReady;
  let rejectReady;
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  function call(action, payload = {}) {
    return ready.then(() => new Promise((resolve, reject) => {
      const id = ++requestId;
      pending.set(id, { resolve, reject });
      nodejs.channel.send({ id, action, payload });
    }));
  }

  window.bi3Wallet = Object.freeze({
    create: (network, passphrase, purpose) => call("create", { network, passphrase, purpose }),
    restoreMnemonic: (mnemonic, network, passphrase, purpose) =>
      call("restore-mnemonic", { mnemonic, network, passphrase, purpose }),
    restoreBackup: (password, network, name) =>
      call("restore-backup", { password, network, name }),
    saveBackup: (password) => call("save-backup", { password }),
    listBackups: () => call("list-backups"),
    startSync: (options) => call("start-sync", options),
    syncOnce: () => call("sync-once"),
    send: async (transaction) => {
      const proposal = await call("prepare-send", transaction);
      const confirmed = window.confirm(
        `Confirmez cette transaction BI3LYX ?\n\nDestinataire : ${proposal.address}\n` +
        `Montant : ${formatSats(proposal.amountSats)} BI3\n` +
        `Frais : ${formatSats(proposal.feeSats)} BI3\n\n` +
        "La clé signe localement uniquement après confirmation.",
      );
      if (!confirmed) {
        await call("cancel-send", { proposalId: proposal.id });
        return { cancelled: true };
      }
      return call("confirm-send", { proposalId: proposal.id });
    },
    broadcastPending: (txid) => call("broadcast-pending", { txid }),
    getSummary: () => call("get-status"),
    selectAccount: (account) => call("select-account", { account }),
    getReceiveQr: () => call("get-receive-qr"),
  });

  function formatSats(value) {
    const sats = BigInt(value);
    const whole = sats / 100_000_000n;
    const fraction = (sats % 100_000_000n).toString().padStart(8, "0").replace(/0+$/u, "");
    return fraction ? `${whole}.${fraction}` : whole.toString();
  }

  document.addEventListener("deviceready", () => {
    nodejs.channel.on("message", (message) => {
      if (message?.type === "startup-error") {
        rejectReady(new Error(message.error));
        return;
      }
      const operation = pending.get(message?.id);
      if (!operation) return;
      pending.delete(message.id);
      if (message.error) operation.reject(new Error(message.error));
      else operation.resolve(message.result);
    });
    nodejs.start("main.js", (error) => {
      if (error) rejectReady(error);
      else {
        resolveReady();
        window.dispatchEvent(new Event("bi3lyx-ready"));
      }
    }, { redirectOutputToLogcat: false });
  }, false);
})();
