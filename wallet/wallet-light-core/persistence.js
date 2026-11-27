import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { lstat, open, rename, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { Transaction } from "bitcoinjs-lib";
import { computeBasicFilterHash, computeBasicFilterHeader } from "./compact-filters.js";
import { BI3HeaderChain } from "./header-chain.js";
import { LightWalletLedger } from "./light-wallet-ledger.js";

const STATE_AAD = Buffer.from("BI3LYX-LIGHT-CLIENT-STATE-v1");
const STATE_SCRYPT = Object.freeze({ N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const MAX_STATE_SIZE = 256 * 1024 * 1024;
const MAX_FILTER_RECORDS = 10_000_000;
const NETWORKS = new Set(["main", "regtest"]);

function hasExactKeys(value, expected) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key));
}

function isCanonicalBase64(value, decoded) {
  return /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(value) &&
    decoded.toString("base64") === value;
}

function parsePendingTransaction(value) {
  if (!hasExactKeys(value, ["txid", "hex", "feeSats", "state"]) ||
      typeof value.txid !== "string" || !/^[0-9a-f]{64}$/iu.test(value.txid) ||
      typeof value.hex !== "string" || value.hex.length < 20 || value.hex.length > 2_000_000 ||
      !/^(?:[0-9a-f]{2})+$/iu.test(value.hex) ||
      typeof value.feeSats !== "string" || !/^[1-9]\d*$/u.test(value.feeSats) ||
      !["signed-not-relayed", "sent-unconfirmed"].includes(value.state)) {
    throw new TypeError("Persisted pending transaction is invalid");
  }
  const transaction = Transaction.fromHex(value.hex);
  if (transaction.getId() !== value.txid.toLowerCase() ||
      transaction.ins.length === 0 || transaction.ins.length > 100) {
    throw new Error("Persisted pending transaction does not match its transaction ID");
  }
  return transaction;
}

function validateEnvelopePayload(payload) {
  const validUtxo = (utxo) => {
    const keys = ["txid", "vout", "valueSats", "scriptPubKey", "height", "coinbase"];
    const hasPreviousTransaction = Object.hasOwn(utxo ?? {}, "nonWitnessUtxo");
    return (hasExactKeys(utxo, keys) ||
      (hasPreviousTransaction && hasExactKeys(utxo, [...keys, "nonWitnessUtxo"]))) &&
      (!hasPreviousTransaction || (typeof utxo.nonWitnessUtxo === "string" &&
        /^(?:[0-9a-f]{2})+$/iu.test(utxo.nonWitnessUtxo) && utxo.nonWitnessUtxo.length <= 8_000_000)) &&
      (!/^76a914[0-9a-f]{40}88ac$/iu.test(utxo.scriptPubKey ?? "") || hasPreviousTransaction);
  };
  const validHistory = (entry) => hasExactKeys(entry, [
    "txid", "height", "receivedSats", "spentSats", "netSats", "scriptPubKeys",
  ]) && Array.isArray(entry.scriptPubKeys) &&
    entry.scriptPubKeys.every((script) => typeof script === "string" && /^(?:[0-9a-f]{2})+$/iu.test(script));
  const validUndo = (undo) => hasExactKeys(undo, [
    "height", "created", "spent", "spentOutpoints", "historyCount",
  ]) && Array.isArray(undo.created) && Array.isArray(undo.spent) &&
    Array.isArray(undo.spentOutpoints) &&
    undo.spent.every((entry) => hasExactKeys(entry, ["outpoint", "utxo"]) && validUtxo(entry.utxo));
  const validAddressState = (state) => {
    if (!hasExactKeys(state, [
      "format", "version", "purpose", "account", "change", "network",
      "gapLimit", "maxAddresses", "derivedCount", "usedIndices", "issuedIndices",
    ]) || state.format !== "bi3lyx-address-gap" || state.version !== 1 ||
        (state.purpose !== 44 && state.purpose !== 84) ||
        !Number.isSafeInteger(state.account) || state.account < 0 || state.account >= 1000 ||
        (state.change !== 0 && state.change !== 1) || !NETWORKS.has(state.network) ||
        !Number.isInteger(state.gapLimit) || state.gapLimit < 1 || state.gapLimit > 1000 ||
        !Number.isInteger(state.maxAddresses) || state.maxAddresses < state.gapLimit ||
        state.maxAddresses > 100_000 || !Number.isInteger(state.derivedCount) ||
        state.derivedCount < state.gapLimit || state.derivedCount > state.maxAddresses ||
        !Array.isArray(state.usedIndices) || !Array.isArray(state.issuedIndices) ||
        !state.usedIndices.every((index) =>
          Number.isInteger(index) && index >= 0 && index < state.derivedCount) ||
        new Set(state.usedIndices).size !== state.usedIndices.length ||
        !state.issuedIndices.every((index) =>
          Number.isInteger(index) && index >= 0 && index < state.derivedCount) ||
        new Set(state.issuedIndices).size !== state.issuedIndices.length) {
      return false;
    }
    let highestRelevantIndex = -1;
    for (const index of state.usedIndices) highestRelevantIndex = Math.max(highestRelevantIndex, index);
    for (const index of state.issuedIndices) highestRelevantIndex = Math.max(highestRelevantIndex, index);
    const expectedLookahead = Math.min(
      state.maxAddresses,
      Math.max(state.gapLimit, highestRelevantIndex + state.gapLimit + 1),
    );
    return state.derivedCount >= expectedLookahead;
  };
  const baseKeys = [
    "format", "version", "network", "headers", "ledger", "filterAnchor",
    "filterRecords", "addressStates",
  ];
  const expectedKeys = payload?.version === 3
    ? baseKeys
    : payload?.version === 4
      ? [...baseKeys, "pendingTransactions"]
      : [...baseKeys, "pendingTransactions", "selectedAccount"];
  if (!hasExactKeys(payload, expectedKeys) ||
      payload.format !== "bi3lyx-light-client-state" ||
      (payload.version !== 3 && payload.version !== 4 && payload.version !== 5) ||
      !NETWORKS.has(payload.network) || !Array.isArray(payload.headers) ||
      payload.headers.length > 10_000_000 ||
      payload.headers.some((header) => typeof header !== "string" || !/^[0-9a-f]{160}$/iu.test(header)) ||
      !hasExactKeys(payload.ledger, [
        "format", "version", "scannedHeight", "scannedTipHash", "utxos",
        "spentOutpoints", "history", "undo",
      ]) ||
      payload.ledger.format !== "bi3lyx-light-wallet-ledger" || payload.ledger.version !== 2 ||
      !Array.isArray(payload.ledger.utxos) || !Array.isArray(payload.ledger.spentOutpoints) ||
      !Array.isArray(payload.ledger.history) || !Array.isArray(payload.ledger.undo) ||
      payload.ledger.utxos.some((utxo) => !validUtxo(utxo)) ||
      payload.ledger.history.some((entry) => !validHistory(entry)) ||
      payload.ledger.undo.some((undo) => !validUndo(undo)) ||
      (payload.filterAnchor !== null && !hasExactKeys(payload.filterAnchor, ["height", "header"])) ||
      !Array.isArray(payload.filterRecords) ||
      payload.filterRecords.length > MAX_FILTER_RECORDS ||
      payload.filterRecords.some((record) =>
        !hasExactKeys(record, ["height", "blockHash", "filterHex", "filterHash", "filterHeader"])) ||
      !Array.isArray(payload.addressStates) || payload.addressStates.length > 10_000 ||
      payload.addressStates.some((state) =>
        !validAddressState(state) || state.network !== payload.network) ||
      ((payload.version === 4 || payload.version === 5) &&
        (!Array.isArray(payload.pendingTransactions) || payload.pendingTransactions.length > 1000)) ||
      (payload.version === 5 &&
        (!Number.isSafeInteger(payload.selectedAccount) || payload.selectedAccount < 0 ||
         (payload.addressStates.length === 0 && payload.selectedAccount !== 0) ||
         (payload.addressStates.length > 0 &&
          !payload.addressStates.some((state) => state.account === payload.selectedAccount && state.change === 0))))) {
    throw new Error("Invalid BI3LYX light-client state payload");
  }
  if (payload.version === 4 || payload.version === 5) {
    const spentOutpoints = new Set();
    const txids = new Set();
    for (const pending of payload.pendingTransactions) {
      const transaction = parsePendingTransaction(pending);
      if (txids.has(pending.txid.toLowerCase())) {
        throw new Error("Persisted pending transactions contain a duplicate transaction ID");
      }
      txids.add(pending.txid.toLowerCase());
      for (const input of transaction.ins) {
        const outpoint = `${Buffer.from(input.hash).reverse().toString("hex")}:${input.index}`;
        if (spentOutpoints.has(outpoint)) {
          throw new Error("Persisted pending transactions conflict on a wallet input");
        }
        spentOutpoints.add(outpoint);
      }
    }
  }
}

function validateFilterRecords(filterRecords, filterAnchor, headerChain) {
  if (!Array.isArray(filterRecords) || filterRecords.length > MAX_FILTER_RECORDS) {
    throw new RangeError("Persisted compact-filter records are invalid or exceed the import limit");
  }
  if (filterRecords.length === 0) {
    if (filterAnchor !== null) throw new Error("A filter anchor without filter records is invalid");
    return;
  }
  if (!filterAnchor || !Number.isSafeInteger(filterAnchor.height) || filterAnchor.height < 0 ||
      filterAnchor.height >= headerChain.height ||
      typeof filterAnchor.header !== "string" || !/^[0-9a-f]{64}$/iu.test(filterAnchor.header)) {
    throw new Error("Compact filters require a valid externally verified filter-header anchor");
  }

  let previousHeader = filterAnchor.header.toLowerCase();
  for (let index = 0; index < filterRecords.length; index++) {
    const record = filterRecords[index];
    const height = filterAnchor.height + index + 1;
    if (!record || record.height !== height || height > headerChain.height ||
        typeof record.blockHash !== "string" || record.blockHash !== headerChain.getHash(height) ||
        typeof record.filterHex !== "string" || !/^(?:[0-9a-f]{2})+$/iu.test(record.filterHex) ||
        typeof record.filterHash !== "string" || !/^[0-9a-f]{64}$/iu.test(record.filterHash) ||
        typeof record.filterHeader !== "string" || !/^[0-9a-f]{64}$/iu.test(record.filterHeader)) {
      throw new Error("Persisted compact-filter record does not match the validated header chain");
    }
    const filterBytes = Buffer.from(record.filterHex, "hex");
    const filterHash = computeBasicFilterHash(filterBytes);
    if (filterHash !== record.filterHash.toLowerCase()) {
      throw new Error(`Persisted compact filter hash is invalid at height ${height}`);
    }
    const filterHeader = computeBasicFilterHeader(filterHash, previousHeader);
    if (filterHeader !== record.filterHeader.toLowerCase()) {
      throw new Error(`Persisted compact-filter header chain is invalid at height ${height}`);
    }
    previousHeader = filterHeader;
  }
}

export function createLightClientSnapshot({
  network,
  headerChain,
  ledger,
  filterRecords = [],
  filterAnchor = null,
  addressStates = [],
  selectedAccount = 0,
  pendingTransactions = [],
}) {
  if (!NETWORKS.has(network) || !headerChain ||
      typeof headerChain.exportHeaders !== "function" ||
      typeof headerChain.getHash !== "function" ||
      !ledger || typeof ledger.exportState !== "function") {
    throw new TypeError("Snapshot requires a supported network, validated header chain, and wallet ledger");
  }
  const ledgerState = ledger.exportState();
  if (ledgerState.scannedTipHash !== headerChain.getHash(ledgerState.scannedHeight)) {
    throw new Error("Wallet ledger is not on the supplied validated header chain");
  }
  const headers = headerChain.exportHeaders();
  const filters = filterRecords.map((record) => Object.freeze({ ...record }));
  const anchor = filterAnchor === null ? null : Object.freeze({ ...filterAnchor });
  validateFilterRecords(filters, anchor, headerChain);

  const snapshot = {
    format: "bi3lyx-light-client-state",
    version: 5,
    network,
    headers: Object.freeze(headers),
    ledger: ledgerState,
    filterAnchor: anchor,
    filterRecords: Object.freeze(filters),
    addressStates: Object.freeze(addressStates.map((state) => Object.freeze({
      ...state,
      usedIndices: Object.freeze([...state.usedIndices]),
      issuedIndices: Object.freeze([...state.issuedIndices]),
    }))),
    selectedAccount,
    pendingTransactions: Object.freeze(pendingTransactions.map((transaction) =>
      Object.freeze({ ...transaction }))),
  };
  validateEnvelopePayload(snapshot);
  return Object.freeze(snapshot);
}

export function restoreLightClientSnapshot(snapshot, {
  network,
  scripts,
  coinbaseMaturity,
  now,
  maxFutureSeconds,
}) {
  validateEnvelopePayload(snapshot);
  if (snapshot.network !== network) throw new Error("Persisted light-client state belongs to another network");
  if (snapshot.headers.some((header) => typeof header !== "string" || !/^[0-9a-f]{160}$/iu.test(header))) {
    throw new Error("Persisted block-header list contains malformed data");
  }
  const headerChain = BI3HeaderChain.fromHeaders(network, snapshot.headers, { now, maxFutureSeconds });
  validateFilterRecords(snapshot.filterRecords, snapshot.filterAnchor, headerChain);
  const ledger = new LightWalletLedger({ headerChain, scripts, coinbaseMaturity });
  ledger.restoreState(snapshot.ledger);
  return Object.freeze({
    network,
    headerChain,
    ledger,
    filterAnchor: snapshot.filterAnchor,
    filterRecords: Object.freeze(snapshot.filterRecords.map((record) => Object.freeze({ ...record }))),
    addressStates: Object.freeze(snapshot.addressStates.map((state) => Object.freeze({
      ...state,
      usedIndices: Object.freeze([...state.usedIndices]),
      issuedIndices: Object.freeze([...state.issuedIndices]),
    }))),
    selectedAccount: snapshot.selectedAccount ?? 0,
    pendingTransactions: Object.freeze((snapshot.pendingTransactions ?? []).map((transaction) =>
      Object.freeze({ ...transaction }))),
  });
}

export function encryptLightClientSnapshot(snapshot, encryptionPassword) {
  validateEnvelopePayload(snapshot);
  if (typeof encryptionPassword !== "string" || encryptionPassword.length < 12) {
    throw new TypeError("A light-client state password of at least 12 characters is required");
  }
  const plaintext = Buffer.from(JSON.stringify(snapshot), "utf8");
  if (plaintext.length > MAX_STATE_SIZE) {
    plaintext.fill(0);
    throw new RangeError("Light-client state exceeds the maximum supported size");
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(encryptionPassword, salt, 32, STATE_SCRYPT);
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(STATE_AAD);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return JSON.stringify({
      format: "bi3lyx-encrypted-light-client-state",
      version: 1,
      kdf: "scrypt",
      salt: salt.toString("base64"),
      iv: iv.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
      ciphertext: ciphertext.toString("base64"),
    });
  } finally {
    plaintext.fill(0);
    key.fill(0);
    salt.fill(0);
    iv.fill(0);
  }
}

export function decryptLightClientSnapshot(serialized, encryptionPassword) {
  if (typeof serialized !== "string" || Buffer.byteLength(serialized, "utf8") > MAX_STATE_SIZE) {
    throw new TypeError("Invalid encrypted BI3LYX light-client state");
  }
  if (typeof encryptionPassword !== "string") {
    throw new TypeError("Light-client state password must be a string");
  }
  let envelope;
  try {
    envelope = JSON.parse(serialized);
  } catch {
    throw new Error("Invalid encrypted BI3LYX light-client state");
  }
  if (envelope?.format !== "bi3lyx-encrypted-light-client-state" ||
      envelope.version !== 1 || envelope.kdf !== "scrypt" ||
      typeof envelope.salt !== "string" || typeof envelope.iv !== "string" ||
      typeof envelope.tag !== "string" || typeof envelope.ciphertext !== "string") {
    throw new Error("Unsupported encrypted BI3LYX light-client state format");
  }

  const salt = Buffer.from(envelope.salt, "base64");
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64");
  if (!isCanonicalBase64(envelope.salt, salt) || !isCanonicalBase64(envelope.iv, iv) ||
      !isCanonicalBase64(envelope.tag, tag) || !isCanonicalBase64(envelope.ciphertext, ciphertext) ||
      salt.length !== 16 || iv.length !== 12 || tag.length !== 16 ||
      ciphertext.length === 0 || ciphertext.length > MAX_STATE_SIZE) {
    salt.fill(0);
    iv.fill(0);
    tag.fill(0);
    ciphertext.fill(0);
    throw new Error("Invalid encrypted BI3LYX light-client state");
  }

  const key = scryptSync(encryptionPassword, salt, 32, STATE_SCRYPT);
  let plaintext;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(STATE_AAD);
    decipher.setAuthTag(tag);
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Unable to decrypt light-client state; password or data is invalid");
  } finally {
    key.fill(0);
    salt.fill(0);
    iv.fill(0);
    tag.fill(0);
    ciphertext.fill(0);
  }

  try {
    const payload = JSON.parse(plaintext.toString("utf8"));
    validateEnvelopePayload(payload);
    return payload;
  } finally {
    plaintext.fill(0);
  }
}

export async function saveLightClientSnapshotFile(filePath, snapshot, encryptionPassword) {
  if (typeof filePath !== "string" || filePath.length === 0) {
    throw new TypeError("Light-client state file path is required");
  }
  const targetPath = resolve(filePath);
  const temporaryPath = `${targetPath}.tmp-${randomBytes(16).toString("hex")}`;
  const serialized = encryptLightClientSnapshot(snapshot, encryptionPassword);
  const flags = fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL |
    (fsConstants.O_NOFOLLOW ?? 0);
  let handle;
  let temporaryCreated = false;
  try {
    try {
      const current = await lstat(targetPath);
      if (!current.isFile() || current.isSymbolicLink() ||
          (process.platform !== "win32" && (current.mode & 0o077) !== 0)) {
        throw new Error("Existing light-client state must be a private regular file");
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    handle = await open(temporaryPath, flags, 0o600);
    temporaryCreated = true;
    await handle.writeFile(serialized, "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    await rename(temporaryPath, targetPath);
    temporaryCreated = false;
    if (process.platform !== "win32") {
      const directory = await open(dirname(targetPath), fsConstants.O_RDONLY);
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
    }
  } finally {
    if (handle) await handle.close();
    if (temporaryCreated) await unlink(temporaryPath);
  }
}

export async function restoreLightClientSnapshotFile(filePath, encryptionPassword, options) {
  if (typeof filePath !== "string" || filePath.length === 0) {
    throw new TypeError("Light-client state file path is required");
  }
  const targetPath = resolve(filePath);
  const pathStat = await lstat(targetPath);
  if (!pathStat.isFile() || pathStat.isSymbolicLink() ||
      pathStat.size === 0 || pathStat.size > MAX_STATE_SIZE) {
    throw new Error("Light-client state path must be a regular, bounded-size file");
  }
  const handle = await open(targetPath, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
  try {
    const fileStat = await handle.stat();
    if (!fileStat.isFile() || fileStat.dev !== pathStat.dev || fileStat.ino !== pathStat.ino ||
        fileStat.size !== pathStat.size ||
        (process.platform !== "win32" && (fileStat.mode & 0o077) !== 0)) {
      throw new Error("Light-client state file changed, is not regular, or has unsafe permissions");
    }
    const serialized = await handle.readFile({ encoding: "utf8" });
    if (Buffer.byteLength(serialized, "utf8") > MAX_STATE_SIZE) {
      throw new Error("Light-client state file exceeds the maximum supported size");
    }
    const snapshot = decryptLightClientSnapshot(serialized, encryptionPassword);
    const scripts = typeof options?.scripts === "function"
      ? options.scripts(snapshot)
      : options?.scripts;
    return restoreLightClientSnapshot(snapshot, { ...options, scripts });
  } finally {
    await handle.close();
  }
}
