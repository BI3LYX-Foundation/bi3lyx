import {
  confirmedBalanceLabel,
  formatSats,
  syncLabel,
  transactionDirection,
  transactionDirectionLabel,
  transactionStatus,
} from "./presentation.js";
import { createLocalizer } from "./language.js";

const $ = (id) => document.getElementById(id);
const setNativeLanguage = window.bi3Wallet.setLanguage?.bind(window.bi3Wallet);
const localizer = createLocalizer(document, window.localStorage, (locale) => {
  if (setNativeLanguage) void setNativeLanguage(locale);
});
const t = localizer.translate;
if (setNativeLanguage) void setNativeLanguage(localizer.locale);
let walletLoaded = false;
let syncConfigured = false;
let refreshTimer;
let recoveryPhrase = "";
let currentScreen = "home";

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
  $("status").textContent = t(error instanceof Error ? error.message : "L’opération a échoué.");
  $("status").className = "toast error";
}

function parsePeers() {
  const lines = $("peer-endpoints").value.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error(t("Configurez au moins deux pairs dans les paramètres avancés."));
  const peers = lines.map((line) => {
    const separator = line.indexOf("|");
    const endpoint = separator < 0 ? "" : line.slice(0, separator);
    const operatorId = separator < 0 ? "" : line.slice(separator + 1);
    const splitAt = endpoint.lastIndexOf(":");
    const host = endpoint.slice(0, splitAt).replace(/^\[|\]$/gu, "");
    const port = Number(endpoint.slice(splitAt + 1));
    if (splitAt < 1 || !host || !Number.isInteger(port) || port < 1 || port > 65535 ||
        !operatorId || /\s/u.test(operatorId)) {
      throw new TypeError(t("Chaque pair doit utiliser le format host:port|identifiant."));
    }
    return { host, port, operatorId };
  });
  if (new Set(peers.map(({ host, port }) => `${host.toLowerCase()}:${port}`)).size !== peers.length) {
    throw new Error(t("Les adresses des pairs doivent être distinctes."));
  }
  return peers;
}

function parseCheckpoints() {
  let checkpoints;
  try {
    checkpoints = JSON.parse($("regtest-checkpoints").value);
  } catch {
    throw new TypeError(t("Les checkpoints Regtest doivent être au format JSON valide."));
  }
  if (!Array.isArray(checkpoints)) throw new TypeError(t("Les checkpoints Regtest doivent former une liste."));
  return checkpoints;
}

function parseCoinAmount(value) {
  const normalized = value.trim().replace(",", ".");
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,8}))?$/u.exec(normalized);
  if (!match) throw new TypeError(t("Saisissez un montant BI3 positif avec au plus 8 décimales."));
  const sats = BigInt(match[1]) * 100_000_000n +
    BigInt((match[2] ?? "").padEnd(8, "0") || "0");
  if (sats <= 0n) throw new RangeError(t("Le montant doit être supérieur à zéro."));
  return sats.toString();
}

function setScreen(name) {
  currentScreen = name;
  const screenId = name === "home" ? "wallet" : name === "send" ? "send-tools" : name;
  for (const screen of document.querySelectorAll(".screen")) {
    screen.classList.toggle("active", screen.id === screenId);
    screen.classList.toggle("hidden", screen.id !== screenId);
  }
  $("page-title").textContent = t(screenTitles[name] ?? screenTitles.home);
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
    title.textContent = t(transactionDirectionLabel(direction));
    const state = document.createElement("span");
    state.className = "transaction-status";
    const transactionState = transactionStatus(summary, entry, true);
    state.textContent = translateTransactionStatus(transactionState);
    if (transactionState.includes("vérification") || transactionState.includes("verification")) {
      state.classList.add("pending");
    }
    const metadata = document.createElement("span");
    metadata.className = "transaction-meta";
    const block = Number.isSafeInteger(entry.height)
      ? `${t("Bloc")} ${entry.height}`
      : t("Bloc non vérifié");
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
    title.textContent = t("Transaction en attente");
    const state = document.createElement("span");
    state.className = "transaction-status pending";
    state.textContent = translateTransactionStatus(transactionStatus(summary, transaction));
    const txid = document.createElement("span");
    txid.className = "transaction-meta";
    txid.textContent = transaction.txid.slice(0, 12) + "…";
    details.append(title, state, txid);
    item.append(mark, details);
    if (transaction.state === "signed-not-relayed") {
      const retry = document.createElement("button");
      retry.className = "button secondary";
      retry.textContent = t("Réessayer");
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

function translateTransactionStatus(message) {
  const confirmed = /^Confirmée · (\d+) confirmations?$/u.exec(message);
  if (confirmed) {
    const template = Number(confirmed[1]) === 1
      ? "Confirmée · {n} confirmation"
      : "Confirmée · {n} confirmations";
    return t(template).replace("{n}", confirmed[1]);
  }
  return t(message);
}

function translateSentTransaction(message) {
  const sent = /^Transaction transmise à (\d+) pair\(s\)\. Son acceptation et sa confirmation restent à vérifier\.$/u.exec(message);
  return sent
    ? t("Transaction transmise à {n} pair(s). Son acceptation et sa confirmation restent à vérifier.")
      .replace("{n}", sent[1])
    : t(message);
}

function renderSummary(summary) {
  $("wallet-network").textContent = t(summary.network === "main" ? "Mainnet expérimental" : "Regtest");
  $("network").value = summary.network;
  $("settings-network").value = summary.network;
  $("derivation-purpose").value = String(summary.purpose);
  $("wallet-account-label").textContent = `${t("Compte")} BIP${summary.purpose}`;
  const accountSelect = $("wallet-account");
  accountSelect.replaceChildren(...summary.accounts.map((account) => {
    const option = document.createElement("option");
    option.value = String(account.index);
    option.textContent = `${t("Compte")} ${account.index}${account.hasHistory ? ` — ${t("activité détectée")}` : ""}`;
    return option;
  }));
  accountSelect.value = String(summary.selectedAccount);
  accountSelect.disabled = summary.accounts.length < 2;
  $("wallet-address").textContent = summary.address;
  $("receive-address").value = summary.address;
  $("wallet-path").textContent = summary.path;

  const label = t(syncLabel(summary));
  $("sync-state").textContent = label;
  $("settings-sync-state").textContent = label;
  $("sync-pill").textContent = label;
  $("sync-pill").dataset.state = summary.error ? "error" : summary.syncState;
  $("sync-indicator").dataset.state = summary.error ? "error" : summary.syncState;
  $("wallet-balance").textContent = t(confirmedBalanceLabel(summary));
  $("wallet-unconfirmed").textContent = summary.unconfirmedBalanceSats === null
    ? t("Transactions non confirmées non disponibles")
    : `${formatSats(summary.unconfirmedBalanceSats)} ${t("BI3 non confirmés")}`;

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
  $("send-availability").textContent = t(verified
    ? "Les données sont vérifiées jusqu’au sommet de chaîne. Vous pourrez revoir le destinataire, le montant et les frais avant signature."
    : "L’envoi est bloqué tant que les données ne sont pas vérifiées jusqu’au sommet de chaîne.");
  $("sync-guidance").textContent = t(syncConfigured
    ? "La synchronisation est configurée. Actualisez uniquement pour démarrer ou poursuivre une vérification réelle."
    : "Configurez au moins deux pairs distincts et un mot de passe d’état chiffré dans les paramètres avancés avant de synchroniser.");
  $("sync-once").disabled = !syncConfigured;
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
  syncConfigured = false;
  $("start-sync").disabled = false;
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
    const result = await window.bi3Wallet.create(
      $("network").value,
      $("bip39-passphrase").value,
      Number($("derivation-purpose").value),
    );
    if (!result) return;
    $("bip39-passphrase").value = "";
    const { recoveryPhrase, ...summary } = result;
    showWallet(summary, recoveryPhrase);
    $("status").textContent = t("Portefeuille créé. Notez votre phrase de récupération hors ligne.");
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
      Number($("derivation-purpose").value),
    );
    if (!summary) return;
    $("mnemonic").value = "";
    $("bip39-passphrase").value = "";
    showWallet(summary);
  } catch (error) {
    showError(error);
  }
});

$("restore-backup").addEventListener("click", async () => {
  const password = $("setup-backup-password").value;
  try {
    if (!password) throw new TypeError(t("Saisissez le mot de passe de la sauvegarde chiffrée."));
    if (password.length < 12) throw new TypeError(t("Utilisez un mot de passe d’au moins 12 caractères."));
    const summary = await window.bi3Wallet.restoreBackup(password, $("network").value);
    $("setup-backup-password").value = "";
    if (summary) showWallet(summary);
  } catch (error) {
    $("setup-backup-password").value = "";
    showError(error);
  }
});

$("save-backup").addEventListener("click", async () => {
  const password = $("backup-password").value;
  try {
    if (password.length < 12) throw new TypeError(t("Utilisez au moins 12 caractères pour le mot de passe."));
    const savedPath = await window.bi3Wallet.saveBackup(password);
    $("backup-password").value = "";
    $("backup-result").textContent = savedPath
      ? t("Sauvegarde chiffrée enregistrée. Restaurez-la une fois pour en vérifier l’accès.")
      : t("Enregistrement annulé.");
  } catch (error) {
    $("backup-password").value = "";
    showError(error);
  }
});

$("restore-local-backup").addEventListener("click", async () => {
  const password = $("backup-password").value;
  try {
    if (!$("backup-list").value) throw new Error(t("Choisissez une sauvegarde sur cet appareil."));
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
    if (!$("backup-list-setup").value) throw new Error(t("Aucune sauvegarde disponible sur cet appareil."));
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
    syncConfigured = true;
    $("start-sync").disabled = true;
    $("state-password").value = "";
    renderSummary(summary);
  } catch (error) {
    showError(error);
  }
});

$("sync-once").addEventListener("click", async () => {
  try {
    if (!syncConfigured) throw new Error(t("Configurez les pairs du portefeuille et l’état chiffré avant la synchronisation"));
    renderSummary(await window.bi3Wallet.syncOnce());
  } catch (error) {
    showError(error);
  }
});

$("wallet-account").addEventListener("change", async () => {
  try {
    renderSummary(await window.bi3Wallet.selectAccount(Number($("wallet-account").value)));
    await loadReceiveQr();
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
      $("status").textContent = t("Transaction annulée. Aucune signature n’a été créée.");
      $("status").className = "toast";
      return;
    }
    await refreshSummary();
    $("status").textContent = translateSentTransaction(
      `Transaction transmise à ${result.sentToPeers} pair(s). Son acceptation et sa confirmation restent à vérifier.`,
    );
  } catch (error) {
    showError(error);
  }
});

$("copy-address").addEventListener("click", async () => {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText($("receive-address").value);
    else {
      $("receive-address").select();
      if (!document.execCommand("copy")) throw new Error(t("Copie indisponible sur cet appareil."));
    }
    $("status").textContent = t("Adresse copiée.");
    $("status").className = "toast";
  } catch (error) {
    showError(error);
  }
});

$("language").addEventListener("change", (event) => {
  try {
    localizer.setLocale(event.target.value);
    if (walletLoaded) {
      setScreen(currentScreen);
      void refreshSummary();
    }
  } catch (error) {
    showError(error);
  }
});
