import {
  confirmedBalanceLabel,
  formatSats,
  syncLabel,
  transactionDirection,
  transactionDirectionLabel,
  transactionStatus,
} from "./presentation.js";

const $ = (id) => document.getElementById(id);
let walletLoaded = false;
let refreshTimer;
let recoveryPhrase = "";

const screenTitles = {
  home: "Votre portefeuille",
  send: "Envoyer des BI3",
  receive: "Recevoir des BI3",
  activity: "Transactions",
  security: "Sécurité et sauvegarde",
  settings: "Paramètres",
  about: "À propos",
};

function showError(error) {
  $("status").textContent = error instanceof Error ? error.message : "L’opération a échoué.";
  $("status").className = "toast error";
}

function parsePeers() {
  const lines = $("peer-endpoints").value.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error("Configurez au moins deux pairs dans les paramètres avancés.");
  const peers = lines.map((line) => {
    const separator = line.indexOf("|");
    const endpoint = separator < 0 ? "" : line.slice(0, separator);
    const operatorId = separator < 0 ? "" : line.slice(separator + 1);
    const splitAt = endpoint.lastIndexOf(":");
    const host = endpoint.slice(0, splitAt).replace(/^\[|\]$/gu, "");
    const port = Number(endpoint.slice(splitAt + 1));
    if (splitAt < 1 || !host || !Number.isInteger(port) || port < 1 || port > 65535 ||
        !operatorId || /\s/u.test(operatorId)) {
      throw new TypeError("Chaque pair doit utiliser le format host:port|identifiant.");
    }
    return { host, port, operatorId };
  });
  if (new Set(peers.map(({ host, port }) => `${host.toLowerCase()}:${port}`)).size !== peers.length) {
    throw new Error("Les adresses des pairs doivent être distinctes.");
  }
  return peers;
}

function parseCheckpoints() {
  let checkpoints;
  try {
    checkpoints = JSON.parse($("regtest-checkpoints").value);
  } catch {
    throw new TypeError("Les checkpoints Regtest doivent être au format JSON valide.");
  }
  if (!Array.isArray(checkpoints)) throw new TypeError("Les checkpoints Regtest doivent former une liste.");
  return checkpoints;
}

function parseCoinAmount(value) {
  const normalized = value.trim().replace(",", ".");
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,8}))?$/u.exec(normalized);
  if (!match) throw new TypeError("Saisissez un montant BI3 positif avec au plus 8 décimales.");
  const sats = BigInt(match[1]) * 100_000_000n +
    BigInt((match[2] ?? "").padEnd(8, "0") || "0");
  if (sats <= 0n) throw new RangeError("Le montant doit être supérieur à zéro.");
  return sats.toString();
}

function setScreen(name) {
  const screenId = name === "home" ? "wallet" : name === "send" ? "send-tools" : name;
  for (const screen of document.querySelectorAll(".screen")) {
    screen.classList.toggle("active", screen.id === screenId);
    screen.classList.toggle("hidden", screen.id !== screenId);
  }
  $("page-title").textContent = screenTitles[name] ?? screenTitles.home;
  for (const button of document.querySelectorAll("[data-screen]")) {
    button.classList.toggle("active", button.dataset.screen === name);
  }
  $("mobile-more-menu").classList.add("hidden");
}

function activateWalletNavigation() {
  for (const button of document.querySelectorAll(".nav-item, .bottom-nav-item, .icon-button, #more-menu-button")) {
    button.disabled = false;
  }
}

function renderHistoryList(entries, summary, elementId, limit = Number.POSITIVE_INFINITY) {
  const list = $(elementId);
  list.replaceChildren();
  for (const entry of entries.slice(0, limit)) {
    const item = document.createElement("li");
    const net = BigInt(entry.netSats);
    const direction = transactionDirection(net);
    const mark = document.createElement("span");
    mark.className = `transaction-mark ${direction}`;
    mark.setAttribute("aria-hidden", "true");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    const iconPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    iconPath.setAttribute("d", direction === "incoming"
      ? "M12 4v16m-7-7 7 7 7-7"
      : direction === "outgoing"
        ? "M12 20V4m-7 7 7-7 7 7"
        : "M4 12h16m-7-7 7 7-7 7");
    icon.append(iconPath);
    mark.append(icon);
    const details = document.createElement("div");
    details.className = "transaction-main";
    const title = document.createElement("strong");
    title.textContent = transactionDirectionLabel(direction);
    const state = document.createElement("span");
    state.className = "transaction-status";
    state.textContent = transactionStatus(summary, entry, true);
    if (state.textContent.includes("vérification")) state.classList.add("pending");
    const metadata = document.createElement("span");
    metadata.className = "transaction-meta";
    const block = Number.isSafeInteger(entry.height) ? `Bloc ${entry.height}` : "Bloc non vérifié";
    metadata.textContent = `${block} · ${entry.txid.slice(0, 12)}…`;
    details.append(title, state, metadata);
    const amount = document.createElement("span");
    amount.className = `transaction-amount ${direction}`;
    amount.textContent = `${net > 0n ? "+" : ""}${formatSats(net)} BI3`;
    item.append(mark, details, amount);
    list.append(item);
  }
}

function renderPending(summary) {
  const list = $("pending");
  list.replaceChildren();
  for (const transaction of summary.pendingTransactions) {
    const item = document.createElement("li");
    const mark = document.createElement("span");
    mark.className = "transaction-mark outgoing";
    mark.setAttribute("aria-hidden", "true");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    const iconPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    iconPath.setAttribute("d", "M12 20V4m-7 7 7-7 7 7");
    icon.append(iconPath);
    mark.append(icon);
    const details = document.createElement("div");
    details.className = "transaction-main";
    const title = document.createElement("strong");
    title.textContent = "Transaction en attente";
    const state = document.createElement("span");
    state.className = "transaction-status pending";
    state.textContent = transactionStatus(summary, transaction);
    const txid = document.createElement("span");
    txid.className = "transaction-meta";
    txid.textContent = transaction.txid.slice(0, 12) + "…";
    details.append(title, state, txid);
    item.append(mark, details);
    if (transaction.state === "signed-not-relayed") {
      const retry = document.createElement("button");
      retry.className = "button secondary";
      retry.textContent = "Réessayer";
      retry.addEventListener("click", async () => {
        try {
          await window.bi3Wallet.broadcastPending(transaction.txid);
          await refreshSummary();
        } catch (error) {
          showError(error);
        }
      });
      item.append(retry);
    }
    list.append(item);
  }
  $("pending-empty").classList.toggle("hidden", summary.pendingTransactions.length > 0);
}

function renderSummary(summary) {
  $("wallet-network").textContent = summary.network === "main" ? "Mainnet expérimental" : "Regtest";
  $("network").value = summary.network;
  $("settings-network").value = summary.network;
  $("wallet-address").textContent = summary.address;
  $("receive-address").value = summary.address;
  $("wallet-path").textContent = summary.path;

  const label = syncLabel(summary);
  $("sync-state").textContent = label;
  $("settings-sync-state").textContent = label;
  $("sync-pill").textContent = label;
  $("sync-pill").dataset.state = summary.error ? "error" : summary.syncState;
  $("sync-indicator").dataset.state = summary.error ? "error" : summary.syncState;
  $("wallet-balance").textContent = confirmedBalanceLabel(summary);
  $("wallet-unconfirmed").textContent = summary.unconfirmedBalanceSats === null
    ? "Transactions non confirmées non disponibles"
    : `${formatSats(summary.unconfirmedBalanceSats)} BI3 non confirmés`;

  $("peer-count").textContent = String(summary.connectedPeers);
  $("header-height").textContent = summary.headerHeight ?? "—";
  $("filter-height").textContent = summary.filterHeight ?? "—";
  $("scanned-height").textContent = summary.scannedHeight ?? "—";

  renderHistoryList(summary.history, summary, "history");
  renderHistoryList(summary.history, summary, "recent-history", 3);
  $("history-empty").classList.toggle("hidden", summary.history.length > 0);
  $("recent-empty").classList.toggle("hidden", summary.history.length > 0);
  renderPending(summary);

  const verified = summary.balanceSats !== null && summary.syncState === "synchronized";
  $("send").disabled = !verified;
  $("send-availability").textContent = verified
    ? "Les données sont vérifiées jusqu’au sommet de chaîne. Vous pourrez revoir le destinataire, le montant et les frais avant signature."
    : "L’envoi est bloqué tant que les données ne sont pas vérifiées jusqu’au sommet de chaîne.";
  if (summary.error) showError(new Error(summary.error));
  else {
    $("status").textContent = label;
    $("status").className = "toast";
  }
}

async function refreshSummary() {
  if (!walletLoaded) return;
  try {
    renderSummary(await window.bi3Wallet.getSummary());
  } catch (error) {
    showError(error);
  }
}

async function loadReceiveQr() {
  try {
    const svg = await window.bi3Wallet.getReceiveQr();
    $("receive-qr").src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    $("qr-placeholder").classList.add("hidden");
  } catch (error) {
    showError(error);
  }
}

async function refreshBackupLists() {
  try {
    const names = await window.bi3Wallet.listBackups();
    for (const id of ["backup-list", "backup-list-setup"]) {
      const list = $(id);
      if (!list) continue;
      list.replaceChildren();
      for (const name of names) {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        list.append(option);
      }
    }
  } catch (error) {
    showError(error);
  }
}

function showWallet(summary, phrase = "") {
  walletLoaded = true;
  recoveryPhrase = phrase;
  $("network").disabled = true;
  $("setup").classList.remove("active");
  $("setup").classList.add("hidden");
  activateWalletNavigation();
  for (const screen of document.querySelectorAll(".screen")) {
    if (screen.id !== "setup") screen.classList.add("hidden");
  }
  if (recoveryPhrase) {
    $("recovery-phrase").textContent = recoveryPhrase;
    $("phrase-panel").classList.remove("hidden");
    $("phrase-hidden-note").classList.add("hidden");
    $("show-phrase").classList.add("hidden");
    setScreen("security");
  } else {
    $("phrase-panel").classList.add("hidden");
    $("phrase-hidden-note").textContent = "La phrase n’est pas conservée dans l’interface après une restauration.";
    $("show-phrase").classList.add("hidden");
    setScreen("home");
  }
  renderSummary(summary);
  void loadReceiveQr();
  void refreshBackupLists();
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => void refreshSummary(), 5_000);
}

window.addEventListener("bi3lyx-vault-unlocked", (event) => {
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

window.addEventListener("bi3lyx-ready", () => void refreshBackupLists());

for (const button of document.querySelectorAll("[data-screen]")) {
  button.addEventListener("click", () => {
    if (walletLoaded) setScreen(button.dataset.screen);
  });
}

$("mobile-menu").addEventListener("click", () => {
  $("mobile-more-menu").classList.toggle("hidden");
});
$("more-menu-button").addEventListener("click", () => {
  $("mobile-more-menu").classList.toggle("hidden");
});

$("create").addEventListener("click", async () => {
  try {
    const result = await window.bi3Wallet.create($("network").value, $("bip39-passphrase").value);
    $("bip39-passphrase").value = "";
    const { recoveryPhrase, ...summary } = result;
    showWallet(summary, recoveryPhrase);
    $("status").textContent = "Portefeuille créé. Notez votre phrase de récupération hors ligne.";
  } catch (error) {
    showError(error);
  }
});

$("restore-phrase").addEventListener("click", async () => {
  try {
    const summary = await window.bi3Wallet.restoreMnemonic(
      $("mnemonic").value.trim(),
      $("network").value,
      $("bip39-passphrase").value,
    );
    $("mnemonic").value = "";
    $("bip39-passphrase").value = "";
    showWallet(summary);
  } catch (error) {
    showError(error);
  }
});

$("restore-backup").addEventListener("click", async () => {
  const password = prompt("Saisissez le mot de passe de la sauvegarde chiffrée.");
  if (password === null) return;
  try {
    const summary = await window.bi3Wallet.restoreBackup(password, $("network").value);
    if (summary) showWallet(summary);
  } catch (error) {
    showError(error);
  }
});

$("save-backup").addEventListener("click", async () => {
  const password = $("backup-password").value;
  try {
    if (password.length < 12) throw new TypeError("Utilisez au moins 12 caractères pour le mot de passe.");
    const savedPath = await window.bi3Wallet.saveBackup(password);
    $("backup-password").value = "";
    $("backup-result").textContent = savedPath
      ? "Sauvegarde chiffrée enregistrée. Restaurez-la une fois pour en vérifier l’accès."
      : "Enregistrement annulé.";
  } catch (error) {
    $("backup-password").value = "";
    showError(error);
  }
});

$("restore-local-backup").addEventListener("click", async () => {
  const password = $("backup-password").value;
  try {
    if (!$("backup-list").value) throw new Error("Choisissez une sauvegarde sur cet appareil.");
    const summary = await window.bi3Wallet.restoreBackup(
      password,
      $("network").value,
      $("backup-list").value,
    );
    $("backup-password").value = "";
    if (summary) showWallet(summary);
  } catch (error) {
    $("backup-password").value = "";
    showError(error);
  }
});

$("restore-local-backup-setup").addEventListener("click", async () => {
  try {
    if (!$("backup-list-setup").value) throw new Error("Aucune sauvegarde disponible sur cet appareil.");
    const summary = await window.bi3Wallet.restoreBackup(
      $("setup-backup-password").value,
      $("network").value,
      $("backup-list-setup").value,
    );
    $("setup-backup-password").value = "";
    if (summary) showWallet(summary);
  } catch (error) {
    $("setup-backup-password").value = "";
    showError(error);
  }
});

$("show-phrase").addEventListener("click", () => {
  if (!recoveryPhrase) return;
  $("recovery-phrase").textContent = recoveryPhrase;
  $("phrase-panel").classList.remove("hidden");
  $("phrase-hidden-note").classList.add("hidden");
  $("show-phrase").classList.add("hidden");
});

$("hide-phrase").addEventListener("click", () => {
  $("recovery-phrase").textContent = "";
  $("phrase-panel").classList.add("hidden");
  $("phrase-hidden-note").classList.remove("hidden");
  $("show-phrase").classList.toggle("hidden", !recoveryPhrase);
});

$("start-sync").addEventListener("click", async () => {
  try {
    const options = {
      bootstrapPeers: parsePeers(),
      statePassword: $("state-password").value,
    };
    if ($("network").value === "regtest") options.trustedFilterCheckpoints = parseCheckpoints();
    const summary = await window.bi3Wallet.startSync(options);
    $("state-password").value = "";
    renderSummary(summary);
  } catch (error) {
    showError(error);
  }
});

$("sync-once").addEventListener("click", async () => {
  try {
    renderSummary(await window.bi3Wallet.syncOnce());
  } catch (error) {
    showError(error);
  }
});

$("send").addEventListener("click", async () => {
  try {
    const result = await window.bi3Wallet.send({
      address: $("recipient").value.trim(),
      amountSats: parseCoinAmount($("amount").value),
      satPerVbyte: $("fee-rate").value.trim(),
    });
    if (result.cancelled) {
      $("status").textContent = "Transaction annulée. Aucune signature n’a été créée.";
      $("status").className = "toast";
      return;
    }
    await refreshSummary();
    $("status").textContent =
      `Transaction transmise à ${result.sentToPeers} pair(s). Son acceptation et sa confirmation restent à vérifier.`;
  } catch (error) {
    showError(error);
  }
});

$("copy-address").addEventListener("click", async () => {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText($("receive-address").value);
    else {
      $("receive-address").select();
      if (!document.execCommand("copy")) throw new Error("Copie indisponible sur cet appareil.");
    }
    $("status").textContent = "Adresse copiée.";
    $("status").className = "toast";
  } catch (error) {
    showError(error);
  }
});
