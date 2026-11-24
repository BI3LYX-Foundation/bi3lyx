"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  let nodeReady = false;
  let requestId = 0;
  let refreshTimer;
  const pending = new Map();

  function showError(error) {
    $("status").textContent = error instanceof Error ? error.message : String(error);
    $("status").className = "status error";
  }

  function request(action, payload = {}) {
    if (!nodeReady) throw new Error("Local wallet engine is not ready");
    const id = ++requestId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      nodejs.channel.send({ id, action, payload });
    });
  }

  function formatSats(value) {
    const sats = BigInt(value);
    const whole = sats / 100_000_000n;
    const fraction = (sats % 100_000_000n).toString().padStart(8, "0").replace(/0+$/u, "");
    return fraction ? `${whole}.${fraction}` : whole.toString();
  }

  function parseCoinAmount(value) {
    const match = /^(0|[1-9]\d*)(?:\.(\d{1,8}))?$/u.exec(value.trim());
    if (!match) throw new TypeError("Enter a positive BI3 amount with at most 8 decimal places.");
    const sats = BigInt(match[1]) * 100_000_000n +
      BigInt((match[2] ?? "").padEnd(8, "0") || "0");
    if (sats <= 0n) throw new RangeError("Amount must be greater than zero.");
    return sats.toString();
  }

  function parsePeers() {
    const lines = $("peer-endpoints").value.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
    if (lines.length < 2) throw new Error("Enter at least two BI3LYX peer endpoints.");
    const peers = lines.map((line) => {
      const separator = line.indexOf("|");
      const endpoint = separator < 0 ? "" : line.slice(0, separator);
      const operatorId = separator < 0 ? "" : line.slice(separator + 1);
      const splitAt = endpoint.lastIndexOf(":");
      const host = endpoint.slice(0, splitAt).replace(/^\[|\]$/gu, "");
      const port = Number(endpoint.slice(splitAt + 1));
      if (splitAt < 1 || !host || !Number.isInteger(port) || port < 1 || port > 65535 ||
          !operatorId || /\s/u.test(operatorId)) {
        throw new TypeError("Use one host:port|operator-id endpoint per line.");
      }
      return { host, port, operatorId };
    });
    if (new Set(peers.map(({ host, port }) => `${host.toLowerCase()}:${port}`)).size !== peers.length) {
      throw new Error("Peer endpoints must be distinct.");
    }
    return peers;
  }

  function parseCheckpoints() {
    let checkpoints;
    try {
      checkpoints = JSON.parse($("regtest-checkpoints").value);
    } catch {
      throw new TypeError("Regtest checkpoints must be valid JSON.");
    }
    if (!Array.isArray(checkpoints)) throw new TypeError("Regtest checkpoints must be a JSON array.");
    return checkpoints;
  }

  function renderSummary(result) {
    $("wallet-network").textContent = result.network;
    $("wallet-address").textContent = result.address;
    $("wallet-path").textContent = result.path;
    $("sync-state").textContent =
      `${result.syncState}; peers ${result.connectedPeers}; headers ${result.headerHeight ?? "—"}; ` +
      `verified filters ${result.filterHeight ?? "—"}; scanned ${result.scannedHeight ?? "—"}`;
    $("wallet-balance").textContent = result.balanceSats === null
      ? "Unknown — wallet scan is not fully checkpoint-verified"
      : `${formatSats(result.balanceSats)} BI3 confirmed`;
    $("wallet-unconfirmed").textContent = result.unconfirmedBalanceSats === null
      ? "Unavailable — mempool is not monitored"
      : `${formatSats(result.unconfirmedBalanceSats)} BI3`;

    const history = $("history");
    history.replaceChildren();
    for (const entry of result.history) {
      const item = document.createElement("li");
      item.textContent = `${entry.txid} — block ${entry.height} — net ${formatSats(entry.netSats)} BI3`;
      history.append(item);
    }
    const pendingTransactions = $("pending");
    pendingTransactions.replaceChildren();
    for (const transaction of result.pendingTransactions) {
      const item = document.createElement("li");
      item.textContent = `${transaction.txid} — ${transaction.state}`;
      if (transaction.state === "signed-not-relayed") {
        const retry = document.createElement("button");
        retry.textContent = "Retry relay";
        retry.addEventListener("click", async () => {
          try {
            await request("broadcast-pending", { txid: transaction.txid });
            renderSummary(await request("get-status"));
          } catch (error) {
            showError(error);
          }
        });
        item.append(" ", retry);
      }
      pendingTransactions.append(item);
    }
    if (result.error) {
      showError(new Error(result.error));
    } else {
      $("status").textContent = result.syncState === "awaiting-checkpoint"
        ? "Waiting for a trusted compact-filter checkpoint; the wallet has not claimed a verified balance."
        : `Wallet ${result.syncState}.`;
      $("status").className = "status";
    }
  }

  function showWallet(result) {
    $("network").disabled = true;
    $("wallet").classList.remove("hidden");
    $("sync-tools").classList.remove("hidden");
    $("send-tools").classList.remove("hidden");
    $("activity").classList.remove("hidden");
    if (result.recoveryPhrase) {
      $("recovery-phrase").textContent = result.recoveryPhrase;
      $("phrase-panel").classList.remove("hidden");
      $("mnemonic").value = "";
    } else {
      $("phrase-panel").classList.add("hidden");
    }
    renderSummary(result);
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      void request("get-status").then(renderSummary).catch(showError);
    }, 5_000);
    void refreshBackups();
  }

  async function refreshBackups() {
    try {
      const names = await request("list-backups");
      const list = $("backup-list");
      list.replaceChildren();
      for (const name of names) {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        list.append(option);
      }
    } catch (error) {
      showError(error);
    }
  }

  document.addEventListener("deviceready", () => {
    nodejs.channel.on("message", (message) => {
      if (message?.type === "startup-error") {
        showError(new Error(message.error));
        return;
      }
      const operation = pending.get(message?.id);
      if (!operation) return;
      pending.delete(message.id);
      if (message.error) operation.reject(new Error(message.error));
      else operation.resolve(message.result);
    });
    nodejs.start("main.js", (error) => {
      if (error) {
        showError(error);
        return;
      }
      nodeReady = true;
      $("status").textContent = "Local wallet engine ready.";
      void refreshBackups();
    }, { redirectOutputToLogcat: false });
  }, false);

  $("create").addEventListener("click", async () => {
    try {
      const result = await request("create", {
        network: $("network").value,
        passphrase: $("bip39-passphrase").value,
      });
      $("bip39-passphrase").value = "";
      showWallet(result);
    } catch (error) {
      showError(error);
    }
  });

  $("restore").addEventListener("click", async () => {
    try {
      const result = await request("restore-mnemonic", {
        mnemonic: $("mnemonic").value.trim(),
        network: $("network").value,
        passphrase: $("bip39-passphrase").value,
      });
      $("mnemonic").value = "";
      $("bip39-passphrase").value = "";
      showWallet(result);
    } catch (error) {
      showError(error);
    }
  });

  $("save-backup").addEventListener("click", async () => {
    try {
      const password = $("backup-password").value;
      const name = await request("save-backup", { password });
      $("backup-password").value = "";
      $("status").textContent = `Encrypted backup saved in app-private storage as ${name}.`;
      await refreshBackups();
    } catch (error) {
      $("backup-password").value = "";
      showError(error);
    }
  });

  $("restore-backup").addEventListener("click", async () => {
    try {
      const result = await request("restore-backup", {
        name: $("backup-list").value,
        password: $("backup-password").value,
        network: $("network").value,
      });
      $("backup-password").value = "";
      showWallet(result);
    } catch (error) {
      $("backup-password").value = "";
      showError(error);
    }
  });

  $("start-sync").addEventListener("click", async () => {
    try {
      const options = {
        bootstrapPeers: parsePeers(),
        statePassword: $("state-password").value,
      };
      if ($("network").value === "regtest") {
        options.trustedFilterCheckpoints = parseCheckpoints();
      }
      const result = await request("start-sync", options);
      $("state-password").value = "";
      renderSummary(result);
    } catch (error) {
      showError(error);
    }
  });

  $("sync-once").addEventListener("click", async () => {
    try {
      renderSummary(await request("sync-once"));
    } catch (error) {
      showError(error);
    }
  });

  $("send").addEventListener("click", async () => {
    let proposal;
    try {
      proposal = await request("prepare-send", {
        address: $("recipient").value.trim(),
        amountSats: parseCoinAmount($("amount").value),
        satPerVbyte: $("fee-rate").value.trim(),
      });
      const accepted = window.confirm(
        `Confirm BI3LYX transaction?\n\nTo: ${proposal.address}\n` +
        `Amount: ${formatSats(proposal.amountSats)} BI3\n` +
        `Fee: ${formatSats(proposal.feeSats)} BI3\n\n` +
        "The key signs locally only if you confirm.",
      );
      if (!accepted) {
        await request("cancel-send", { proposalId: proposal.id });
        $("status").textContent = "Transaction cancelled; no signature was created.";
        return;
      }
      const result = await request("confirm-send", { proposalId: proposal.id });
      renderSummary(await request("get-status"));
      $("status").textContent =
        `Transaction ${result.txid} sent to ${result.sentToPeers} peers; network acceptance and confirmation are not yet verified.`;
    } catch (error) {
      if (proposal) await request("cancel-send", { proposalId: proposal.id }).catch(() => {});
      showError(error);
    }
  });

  $("hide-phrase").addEventListener("click", () => {
    $("recovery-phrase").textContent = "";
    $("phrase-panel").classList.add("hidden");
  });
})();
