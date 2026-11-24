import { HDKey } from "@scure/bip32";
import { entropyToMnemonic, mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import * as bitcoin from "bitcoinjs-lib";
import * as secp from "tiny-secp256k1";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { lstat, open, link, unlink } from "node:fs/promises";
import { resolve } from "node:path";

export {
  computeBasicFilterHash,
  computeBasicFilterHeader,
  decodeBasicFilter,
  matchBasicFilter,
  verifyBasicFilterHeaderChain,
} from "./compact-filters.js";
export { BIP157FilterPeer } from "./p2p-filter-peer.js";
export { BI3PeerManager } from "./peer-manager.js";
export { verifyFilterHeaderQuorum } from "./filter-quorum.js";
export { verifyBlockPayload } from "./block-proofs.js";
export { LightWalletLedger } from "./light-wallet-ledger.js";
export { BI3HeaderChain, calculateBI3ASERTBits } from "./header-chain.js";
export { BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT } from "./trusted-filter-checkpoints.js";
export { BI3LightClientSyncController } from "./sync-controller.js";
export { BI3WalletRuntime } from "./wallet-runtime.js";
export {
  createLightClientSnapshot,
  decryptLightClientSnapshot,
  encryptLightClientSnapshot,
  restoreLightClientSnapshot,
  restoreLightClientSnapshotFile,
  saveLightClientSnapshotFile,
} from "./persistence.js";

export const BI3LYX_COIN_TYPE = 20261109;

bitcoin.initEccLib(secp);

const HARDENED_LIMIT = 0x80000000;
const BACKUP_AAD = Buffer.from("BI3LYX-WALLET-BACKUP-v1");
const BACKUP_SCRYPT = Object.freeze({ N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const MAX_BACKUP_SIZE = 1024 * 1024;
const NETWORKS = Object.freeze({
  main: Object.freeze({
    bech32: "bi3",
    pubKeyHash: 0x32,
    scriptHash: 0x33,
    wif: 0xb0,
    bip32: Object.freeze({ public: 0x04b13d01, private: 0x04b13d02 }),
  }),
  regtest: Object.freeze({
    bech32: "bi3t",
    pubKeyHash: 111,
    scriptHash: 196,
    wif: 239,
    bip32: Object.freeze({ public: 0x043587cf, private: 0x04358394 }),
  }),
});

function normalizeMnemonic(mnemonic) {
  if (typeof mnemonic !== "string") throw new TypeError("Mnemonic must be a string");
  const normalized = mnemonic.normalize("NFKD").trim().split(/\s+/u).join(" ");
  if (!validateMnemonic(normalized, wordlist)) throw new Error("Invalid BIP39 mnemonic or checksum");
  return normalized;
}

function validateDerivation({ purpose, account, change, index, network }) {
  if (purpose !== 44 && purpose !== 84) throw new RangeError("Purpose must be BIP44 (44) or BIP84 (84)");
  for (const [name, value] of [["account", account], ["index", index]]) {
    if (!Number.isSafeInteger(value) || value < 0 || value >= HARDENED_LIMIT) {
      throw new RangeError(`${name} must be an unhardened BIP32 index`);
    }
  }
  if (change !== 0 && change !== 1) throw new RangeError("Change must be 0 (receive) or 1 (change)");
  if (!Object.hasOwn(NETWORKS, network)) throw new RangeError("Unsupported BI3LYX network");
}

function satoshis(value, field) {
  if (typeof value === "number" && Number.isSafeInteger(value)) value = BigInt(value);
  if (typeof value !== "bigint" || value < 0n) {
    throw new TypeError(`${field} must be a non-negative integer number of satoshis`);
  }
  return value;
}

function compactSizeLength(value) {
  if (value < 0xfd) return 1;
  if (value <= 0xffff) return 3;
  return 5;
}

export function estimateP2wpkhFeeSats({ inputCount, outputScriptLengths, satPerVbyte }) {
  if (!Number.isInteger(inputCount) || inputCount < 1 || inputCount > 100) {
    throw new RangeError("Fee estimate requires 1 to 100 P2WPKH inputs");
  }
  if (!Array.isArray(outputScriptLengths) || outputScriptLengths.length < 1 ||
      outputScriptLengths.length > 100 ||
      outputScriptLengths.some((length) => !Number.isInteger(length) || length < 1 || length > 10_000)) {
    throw new RangeError("Fee estimate requires 1 to 100 valid output script lengths");
  }
  if ((typeof satPerVbyte !== "number" && typeof satPerVbyte !== "bigint") ||
      !Number.isSafeInteger(Number(satPerVbyte)) || satPerVbyte <= 0) {
    throw new RangeError("Fee rate must be a positive whole number of satoshis per virtual byte");
  }

  const baseBytes = 8 + compactSizeLength(inputCount) + inputCount * 41 +
    compactSizeLength(outputScriptLengths.length) +
    outputScriptLengths.reduce((sum, length) => sum + 8 + compactSizeLength(length) + length, 0);
  const witnessBytes = 2 + inputCount * 109;
  const virtualBytes = Math.ceil((baseBytes * 4 + witnessBytes) / 4);
  const rate = BigInt(satPerVbyte);
  return Object.freeze({
    virtualBytes,
    satPerVbyte: rate,
    feeSats: BigInt(virtualBytes) * rate,
  });
}

export function deriveAddressRange({
  mnemonic,
  passphrase = "",
  purpose = 84,
  account = 0,
  change = 0,
  startIndex = 0,
  count = 20,
  network = "main",
}) {
  validateDerivation({ purpose, account, change, index: startIndex, network });
  if (!Number.isSafeInteger(count) || count < 1 || count > 1000 ||
      startIndex + count > HARDENED_LIMIT) {
    throw new RangeError("Address range must contain 1 to 1000 valid BIP32 indices");
  }
  return Object.freeze(Array.from({ length: count }, (_, offset) => deriveAddress({
    mnemonic,
    passphrase,
    purpose,
    account,
    change,
    index: startIndex + offset,
    network,
  })));
}

export class BIP44AddressGap {
  #mnemonic;
  #passphrase;
  #purpose;
  #account;
  #change;
  #network;
  #gapLimit;
  #maxAddresses;
  #addresses = [];
  #wiped = false;
  #indicesByScript = new Map();
  #usedIndices = new Set();
  #issuedIndices = new Set();

  constructor({
    mnemonic,
    passphrase = "",
    purpose = 84,
    account = 0,
    change = 0,
    network = "main",
    gapLimit = 20,
    maxAddresses = 10_000,
    state,
  }) {
    validateDerivation({ purpose, account, change, index: 0, network });
    if (!Number.isInteger(gapLimit) || gapLimit < 1 || gapLimit > 1000 ||
        !Number.isInteger(maxAddresses) || maxAddresses < gapLimit || maxAddresses > 100_000 ||
        (typeof passphrase !== "string")) {
      throw new RangeError("Address gap or derivation limits are invalid");
    }
    this.#mnemonic = normalizeMnemonic(mnemonic);
    this.#passphrase = passphrase;
    this.#purpose = purpose;
    this.#account = account;
    this.#change = change;
    this.#network = network;
    this.#gapLimit = gapLimit;
    this.#maxAddresses = maxAddresses;

    let derivedCount = gapLimit;
    if (state !== undefined) {
      const expectedKeys = [
        "format", "version", "purpose", "account", "change", "network",
        "gapLimit", "maxAddresses", "derivedCount", "usedIndices", "issuedIndices",
      ];
      if (!state || typeof state !== "object" || Array.isArray(state) ||
          Object.keys(state).length !== expectedKeys.length ||
          expectedKeys.some((key) => !Object.hasOwn(state, key)) ||
          state.format !== "bi3lyx-address-gap" || state.version !== 1 ||
          state.purpose !== purpose || state.account !== account || state.change !== change ||
          state.network !== network || state.gapLimit !== gapLimit || state.maxAddresses !== maxAddresses ||
          !Number.isInteger(state.derivedCount) || state.derivedCount < gapLimit ||
          state.derivedCount > maxAddresses || !Array.isArray(state.usedIndices) ||
          !Array.isArray(state.issuedIndices)) {
        throw new Error("Persisted address-gap state does not match the wallet derivation");
      }
      derivedCount = state.derivedCount;
      for (const index of state.usedIndices) {
        if (!Number.isInteger(index) || index < 0 || index >= derivedCount) {
          throw new TypeError("Persisted address-gap state contains an invalid used index");
        }
        if (this.#usedIndices.has(index)) {
          throw new Error("Persisted address-gap state contains duplicate used indices");
        }
        this.#usedIndices.add(index);
      }
      for (const index of state.issuedIndices) {
        if (!Number.isInteger(index) || index < 0 || index >= derivedCount) {
          throw new TypeError("Persisted address-gap state contains an invalid issued index");
        }
        if (this.#issuedIndices.has(index)) {
          throw new Error("Persisted address-gap state contains duplicate issued indices");
        }
        this.#issuedIndices.add(index);
      }
    }
    this.#deriveMore(derivedCount);
    if (state) {
      const highestRelevant = this.#highestRelevantIndex();
      if (derivedCount < Math.min(maxAddresses, Math.max(gapLimit, highestRelevant + gapLimit + 1))) {
        throw new Error("Persisted address-gap state does not retain its full lookahead window");
      }
    }
  }

  wipeSensitiveData() {
    this.#wiped = true;
    this.#mnemonic = "";
    this.#passphrase = "";
    this.#addresses = [];
    this.#indicesByScript.clear();
    this.#usedIndices.clear();
    this.#issuedIndices.clear();
  }

  get gapLimit() {
    return this.#gapLimit;
  }

  get highestUsedIndex() {
    if (this.#usedIndices.size === 0) return null;
    let highest = -1;
    for (const index of this.#usedIndices) highest = Math.max(highest, index);
    return highest;
  }

  getAddresses() {
    return Object.freeze([...this.#addresses]);
  }

  getScripts() {
    return Object.freeze(this.#addresses.map((entry) => Buffer.from(entry.scriptPubKey, "hex")));
  }

  getAddress(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.#addresses.length) {
      throw new RangeError("Address index is outside the derived gap window");
    }
    return this.#addresses[index];
  }

  getNextAddress() {
    let index = 0;
    while (this.#issuedIndices.has(index) && index < this.#addresses.length) index++;
    if (index >= this.#addresses.length) {
      if (this.#addresses.length >= this.#maxAddresses) {
        throw new RangeError("Address-gap pool reached its configured address limit");
      }
      this.#deriveMore(Math.min(this.#maxAddresses, this.#addresses.length + this.#gapLimit));
    }
    this.#issuedIndices.add(index);
    const targetCount = Math.min(this.#maxAddresses, Math.max(
      this.#gapLimit,
      this.#highestRelevantIndex() + this.#gapLimit + 1,
    ));
    if (targetCount > this.#addresses.length) this.#deriveMore(targetCount);
    return this.#addresses[index];
  }

  observeUsedScripts(scriptPubKeys) {
    if (!Array.isArray(scriptPubKeys)) throw new TypeError("Used wallet scripts must be an array");
    for (const script of scriptPubKeys) {
      const encoded = script instanceof Uint8Array
        ? Buffer.from(script).toString("hex")
        : script;
      if (typeof encoded !== "string" || !/^(?:[0-9a-f]{2})+$/iu.test(encoded)) {
        throw new TypeError("Used wallet script must be non-empty hexadecimal");
      }
      const index = this.#indicesByScript.get(encoded.toLowerCase());
      if (index !== undefined) this.#usedIndices.add(index);
    }
    const highestRelevant = this.#highestRelevantIndex();
    if (highestRelevant < 0) return Object.freeze([]);
    const targetCount = Math.min(this.#maxAddresses, highestRelevant + this.#gapLimit + 1);
    if (targetCount <= this.#addresses.length) return Object.freeze([]);
    const start = this.#addresses.length;
    this.#deriveMore(targetCount);
    return Object.freeze(this.#addresses.slice(start));
  }

  exportState() {
    return Object.freeze({
      format: "bi3lyx-address-gap",
      version: 1,
      purpose: this.#purpose,
      account: this.#account,
      change: this.#change,
      network: this.#network,
      gapLimit: this.#gapLimit,
      maxAddresses: this.#maxAddresses,
      derivedCount: this.#addresses.length,
      usedIndices: Object.freeze([...this.#usedIndices].sort((a, b) => a - b)),
      issuedIndices: Object.freeze([...this.#issuedIndices].sort((a, b) => a - b)),
    });
  }

  #deriveMore(targetCount) {
    if (this.#wiped) throw new Error("Wallet sensitive data has been wiped");
    let startIndex = this.#addresses.length;
    while (startIndex < targetCount) {
      const count = Math.min(1000, targetCount - startIndex);
      const range = deriveAddressRange({
        mnemonic: this.#mnemonic,
        passphrase: this.#passphrase,
        purpose: this.#purpose,
        account: this.#account,
        change: this.#change,
        startIndex,
        count,
        network: this.#network,
      });
      for (const entry of range) {
        this.#indicesByScript.set(entry.scriptPubKey, this.#addresses.length);
        this.#addresses.push(entry);
      }
      startIndex += count;
    }
  }

  #highestRelevantIndex() {
    let highest = this.highestUsedIndex ?? -1;
    for (const index of this.#issuedIndices) highest = Math.max(highest, index);
    return highest;
  }
}

export function selectP2wpkhCoins({
  utxos,
  outputs,
  changeAddress,
  satPerVbyte,
  network = "main",
  dustSats = 546n,
}) {
  if (!Object.hasOwn(NETWORKS, network)) throw new RangeError("Unsupported BI3LYX network");
  if (!Array.isArray(utxos) || utxos.length === 0 || utxos.length > 10_000) {
    throw new RangeError("Coin selection requires 1 to 10000 wallet UTXOs");
  }
  if (!Array.isArray(outputs) || outputs.length === 0 || outputs.length > 99) {
    throw new RangeError("Coin selection requires 1 to 99 recipient outputs");
  }
  dustSats = satoshis(dustSats, "dustSats");
  if (typeof changeAddress !== "string") throw new TypeError("A wallet change address is required");

  const recipientOutputs = outputs.map((output) => {
    if (!output || typeof output.address !== "string") {
      throw new TypeError("Recipient output must include a BI3LYX address");
    }
    const valueSats = satoshis(output.valueSats, "output value");
    if (valueSats === 0n) throw new RangeError("Recipient outputs must be greater than zero");
    const script = bitcoin.address.toOutputScript(output.address, NETWORKS[network]);
    return Object.freeze({
      address: output.address,
      valueSats,
      scriptPubKey: Buffer.from(script).toString("hex"),
    });
  });
  const changeScript = bitcoin.address.toOutputScript(changeAddress, NETWORKS[network]);
  const targetSats = recipientOutputs.reduce((sum, output) => sum + output.valueSats, 0n);
  const candidates = [];
  const outpoints = new Set();
  for (const utxo of utxos) {
    if (utxo?.spendable !== true) continue;
    if (typeof utxo.txid !== "string" || !/^[0-9a-f]{64}$/iu.test(utxo.txid) ||
        !Number.isInteger(utxo.vout) || utxo.vout < 0 || utxo.vout > 0xffffffff ||
        typeof utxo.scriptPubKey !== "string" || !/^(?:[0-9a-f]{2})+$/iu.test(utxo.scriptPubKey) ||
        Buffer.from(utxo.scriptPubKey, "hex").length !== 22) {
      throw new TypeError("Spendable wallet UTXO must be a valid P2WPKH output");
    }
    validateDerivation({
      purpose: 84,
      account: utxo.account ?? 0,
      change: utxo.change ?? 0,
      index: utxo.addressIndex,
      network,
    });
    const outpoint = `${utxo.txid.toLowerCase()}:${utxo.vout}`;
    if (outpoints.has(outpoint)) throw new Error("Coin selection received a duplicate wallet outpoint");
    outpoints.add(outpoint);
    candidates.push(Object.freeze({
      txid: utxo.txid.toLowerCase(),
      vout: utxo.vout,
      valueSats: satoshis(utxo.valueSats, "UTXO value"),
      scriptPubKey: utxo.scriptPubKey.toLowerCase(),
      account: utxo.account ?? 0,
      change: utxo.change ?? 0,
      addressIndex: utxo.addressIndex,
    }));
  }
  candidates.sort((left, right) =>
    left.valueSats === right.valueSats
      ? left.txid.localeCompare(right.txid) || left.vout - right.vout
      : left.valueSats > right.valueSats ? -1 : 1);
  const selected = [];
  let inputTotalSats = 0n;
  for (const candidate of candidates) {
    if (selected.length >= 100) break;
    selected.push(candidate);
    inputTotalSats += candidate.valueSats;
    const noChangeFee = estimateP2wpkhFeeSats({
      inputCount: selected.length,
      outputScriptLengths: recipientOutputs.map((output) =>
        Buffer.from(output.scriptPubKey, "hex").length),
      satPerVbyte,
    });
    if (inputTotalSats < targetSats + noChangeFee.feeSats) continue;

    const changeFee = estimateP2wpkhFeeSats({
      inputCount: selected.length,
      outputScriptLengths: [
        ...recipientOutputs.map((output) => Buffer.from(output.scriptPubKey, "hex").length),
        changeScript.length,
      ],
      satPerVbyte,
    });
    const changeSats = inputTotalSats - targetSats - changeFee.feeSats;
    if (changeSats >= dustSats) {
      return Object.freeze({
        inputs: Object.freeze([...selected]),
        outputs: Object.freeze([
          ...recipientOutputs,
          Object.freeze({
            address: changeAddress,
            valueSats: changeSats,
            scriptPubKey: Buffer.from(changeScript).toString("hex"),
            change: true,
          }),
        ]),
        inputTotalSats,
        feeSats: changeFee.feeSats,
        minimumFeeSats: changeFee.feeSats,
        changeSats,
        virtualBytes: changeFee.virtualBytes,
      });
    }

    const actualFeeSats = inputTotalSats - targetSats;
    return Object.freeze({
      inputs: Object.freeze([...selected]),
      outputs: Object.freeze(recipientOutputs),
      inputTotalSats,
      feeSats: actualFeeSats,
      minimumFeeSats: noChangeFee.feeSats,
      changeSats: 0n,
      virtualBytes: noChangeFee.virtualBytes,
    });
  }
  throw new Error("Insufficient spendable BI3LYX funds for outputs and estimated fee");
}

function derivePrivateChild(mnemonic, passphrase, { purpose, account, change, index, network }) {
  if (typeof passphrase !== "string") throw new TypeError("BIP39 passphrase must be a string");
  const normalized = normalizeMnemonic(mnemonic);
  const seed = mnemonicToSeedSync(normalized, passphrase.normalize("NFKD"));
  let root;
  try {
    root = HDKey.fromMasterSeed(seed, NETWORKS[network].bip32);
  } finally {
    seed.fill(0);
  }

  try {
    const coinType = network === "main" ? BI3LYX_COIN_TYPE : 1;
    const path = `m/${purpose}'/${coinType}'/${account}'/${change}/${index}`;
    return { child: root.derive(path), path, root };
  } catch (error) {
    root.wipePrivateData();
    throw error;
  }
}

export function generateMnemonic24() {
  const entropy = randomBytes(32);
  try {
    return entropyToMnemonic(entropy, wordlist);
  } finally {
    entropy.fill(0);
  }
}

export function isValidMnemonic(mnemonic) {
  if (typeof mnemonic !== "string") return false;
  const normalized = mnemonic.normalize("NFKD").trim().split(/\s+/u).join(" ");
  return validateMnemonic(normalized, wordlist);
}

export function mnemonicToSeed(mnemonic, passphrase = "") {
  if (typeof passphrase !== "string") throw new TypeError("BIP39 passphrase must be a string");
  return mnemonicToSeedSync(normalizeMnemonic(mnemonic), passphrase.normalize("NFKD"));
}

export function deriveAddress({
  mnemonic,
  passphrase = "",
  purpose = 84,
  account = 0,
  change = 0,
  index = 0,
  network = "main",
}) {
  validateDerivation({ purpose, account, change, index, network });
  const { child, path, root } = derivePrivateChild(mnemonic, passphrase, {
    purpose, account, change, index, network,
  });
  try {
    if (!child.publicKey) throw new Error("Unable to derive public key");
    const payment = purpose === 44
      ? bitcoin.payments.p2pkh({ pubkey: Buffer.from(child.publicKey), network: NETWORKS[network] })
      : bitcoin.payments.p2wpkh({ pubkey: Buffer.from(child.publicKey), network: NETWORKS[network] });
    if (!payment.address || !payment.output) throw new Error("Unable to encode BI3LYX address");
    return Object.freeze({
      address: payment.address,
      path,
      publicKey: Buffer.from(child.publicKey).toString("hex"),
      scriptPubKey: Buffer.from(payment.output).toString("hex"),
    });
  } finally {
    child.wipePrivateData();
    root.wipePrivateData();
  }
}

export function signP2wpkhTransaction({
  mnemonic,
  passphrase = "",
  network = "main",
  inputs,
  outputs,
  feeSats,
}) {
  if (!Object.hasOwn(NETWORKS, network)) throw new RangeError("Unsupported BI3LYX network");
  if (typeof passphrase !== "string") throw new TypeError("BIP39 passphrase must be a string");
  if (!Array.isArray(inputs) || inputs.length === 0 || inputs.length > 100) {
    throw new RangeError("Transaction must have between 1 and 100 inputs");
  }
  if (!Array.isArray(outputs) || outputs.length === 0 || outputs.length > 100) {
    throw new RangeError("Transaction must have between 1 and 100 outputs");
  }
  feeSats = satoshis(feeSats, "feeSats");
  if (feeSats === 0n) throw new RangeError("Transaction fee must be greater than zero");

  const psbt = new bitcoin.Psbt({ network: NETWORKS[network] });
  const totalInputs = inputs.reduce((sum, input) => sum + satoshis(input.valueSats, "input value"), 0n);
  const totalOutputs = outputs.reduce((sum, output) => sum + satoshis(output.valueSats, "output value"), 0n);
  if (outputs.some((output) => output.valueSats === 0 || output.valueSats === 0n)) {
    throw new RangeError("Transaction outputs must be greater than zero");
  }
  if (totalInputs <= totalOutputs || totalInputs - totalOutputs !== feeSats) {
    throw new RangeError("Input, output, and requested fee amounts do not balance");
  }

  const outpoints = new Set();
  const signingKeys = [];
  try {
    for (const input of inputs) {
      if (typeof input.txid !== "string" || !/^[0-9a-f]{64}$/iu.test(input.txid) ||
          !Number.isInteger(input.vout) || input.vout < 0 || input.vout > 0xffffffff) {
        throw new TypeError("Transaction input must include a 32-byte txid and valid output index");
      }
      const outpoint = `${input.txid.toLowerCase()}:${input.vout}`;
      if (outpoints.has(outpoint)) throw new Error("Duplicate transaction input");
      outpoints.add(outpoint);

      const change = input.change ?? 0;
      validateDerivation({ purpose: 84, account: input.account ?? 0, change, index: input.addressIndex, network });
      if (typeof input.scriptPubKey !== "string" || !/^(?:[0-9a-f]{2})+$/iu.test(input.scriptPubKey)) {
        throw new TypeError("Transaction input must include its witness scriptPubKey as hex");
      }
      const key = derivePrivateChild(mnemonic, passphrase, {
        purpose: 84,
        account: input.account ?? 0,
        change,
        index: input.addressIndex,
        network,
      });
      signingKeys.push(key);
      const payment = bitcoin.payments.p2wpkh({
        pubkey: Buffer.from(key.child.publicKey),
        network: NETWORKS[network],
      });
      const script = Buffer.from(input.scriptPubKey, "hex");
      if (!payment.output || !Buffer.from(payment.output).equals(script)) {
        throw new Error("Input script does not match the locally derived BI3LYX address");
      }
      psbt.addInput({
        hash: input.txid,
        index: input.vout,
        witnessUtxo: { script, value: satoshis(input.valueSats, "input value") },
      });
    }

    for (const output of outputs) {
      if (typeof output.address !== "string") throw new TypeError("Transaction output address is required");
      const script = bitcoin.address.toOutputScript(output.address, NETWORKS[network]);
      psbt.addOutput({ script, value: satoshis(output.valueSats, "output value") });
    }

    signingKeys.forEach(({ child }, inputIndex) => {
      psbt.signInput(inputIndex, {
        publicKey: Buffer.from(child.publicKey),
        sign: (hash) => {
          const privateKey = Buffer.from(child.privateKey);
          try {
            return Buffer.from(secp.sign(hash, privateKey));
          } finally {
            privateKey.fill(0);
          }
        },
      });
    });
    if (!psbt.validateSignaturesOfAllInputs((publicKey, hash, signature) =>
      secp.verify(hash, publicKey, signature))) {
      throw new Error("Transaction signature verification failed");
    }
    psbt.finalizeAllInputs();
    const transaction = psbt.extractTransaction();
    return Object.freeze({
      hex: transaction.toHex(),
      txid: transaction.getId(),
      feeSats: feeSats.toString(),
    });
  } finally {
    for (const { child, root } of signingKeys) {
      child.wipePrivateData();
      root.wipePrivateData();
    }
  }
}

export function encryptWalletBackup({ mnemonic, passphrase = "", network }, encryptionPassword) {
  const normalizedMnemonic = normalizeMnemonic(mnemonic);
  if (network !== "main" && network !== "regtest") {
    throw new RangeError("Wallet backup requires an explicit Mainnet or Regtest network");
  }
  if (typeof passphrase !== "string" || typeof encryptionPassword !== "string" || encryptionPassword.length < 12) {
    throw new TypeError("A wallet backup password of at least 12 characters is required");
  }

  const plaintext = Buffer.from(JSON.stringify({
    version: 1,
    network,
    mnemonic: normalizedMnemonic,
    passphrase: passphrase.normalize("NFKD"),
  }), "utf8");
  if (plaintext.length > MAX_BACKUP_SIZE) {
    plaintext.fill(0);
    throw new RangeError("Wallet backup payload is too large");
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(encryptionPassword, salt, 32, BACKUP_SCRYPT);
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(BACKUP_AAD);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return JSON.stringify({
      format: "bi3lyx-encrypted-wallet",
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

export async function saveWalletBackupFile(filePath, wallet, encryptionPassword) {
  if (typeof filePath !== "string" || filePath.length === 0) {
    throw new TypeError("Backup file path is required");
  }
  const targetPath = resolve(filePath);
  const temporaryPath = `${targetPath}.tmp-${randomBytes(16).toString("hex")}`;
  const serialized = encryptWalletBackup(wallet, encryptionPassword);
  const flags = fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL |
    (fsConstants.O_NOFOLLOW ?? 0);
  let handle;
  let temporaryCreated = false;
  try {
    handle = await open(temporaryPath, flags, 0o600);
    temporaryCreated = true;
    await handle.writeFile(serialized, "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    await link(temporaryPath, targetPath);
    await unlink(temporaryPath);
    temporaryCreated = false;
  } finally {
    if (handle) await handle.close();
    if (temporaryCreated) await unlink(temporaryPath);
  }
}

export async function restoreWalletBackupFile(filePath, encryptionPassword) {
  if (typeof filePath !== "string" || filePath.length === 0) {
    throw new TypeError("Backup file path is required");
  }
  const targetPath = resolve(filePath);
  const pathStat = await lstat(targetPath);
  if (!pathStat.isFile() || pathStat.isSymbolicLink() ||
      pathStat.size === 0 || pathStat.size > MAX_BACKUP_SIZE) {
    throw new Error("Backup path must be a regular, bounded-size file");
  }
  const handle = await open(targetPath, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
  try {
    const fileStat = await handle.stat();
    if (!fileStat.isFile() || fileStat.dev !== pathStat.dev || fileStat.ino !== pathStat.ino ||
        fileStat.size !== pathStat.size ||
        (process.platform !== "win32" && (fileStat.mode & 0o077) !== 0)) {
      throw new Error("Backup file changed, is not regular, or has unsafe permissions");
    }
    const serialized = await handle.readFile({ encoding: "utf8" });
    if (Buffer.byteLength(serialized, "utf8") > MAX_BACKUP_SIZE) {
      throw new Error("Backup file exceeds the maximum supported size");
    }
    return decryptWalletBackup(serialized, encryptionPassword);
  } finally {
    await handle.close();
  }
}

export function decryptWalletBackup(serialized, encryptionPassword) {
  if (typeof serialized !== "string" || serialized.length > MAX_BACKUP_SIZE) {
    throw new TypeError("Invalid encrypted wallet backup");
  }
  if (typeof encryptionPassword !== "string") throw new TypeError("Backup password must be a string");

  let envelope;
  try {
    envelope = JSON.parse(serialized);
  } catch {
    throw new Error("Invalid encrypted wallet backup");
  }
  if (envelope?.format !== "bi3lyx-encrypted-wallet" || envelope?.version !== 1 ||
      envelope?.kdf !== "scrypt" || typeof envelope.salt !== "string" ||
      typeof envelope.iv !== "string" || typeof envelope.tag !== "string" ||
      typeof envelope.ciphertext !== "string") {
    throw new Error("Unsupported encrypted wallet backup format");
  }

  const salt = Buffer.from(envelope.salt, "base64");
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64");
  const isCanonicalBase64 = (value, decoded) =>
    /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(value) &&
    decoded.toString("base64") === value;
  if (!isCanonicalBase64(envelope.salt, salt) || !isCanonicalBase64(envelope.iv, iv) ||
      !isCanonicalBase64(envelope.tag, tag) || !isCanonicalBase64(envelope.ciphertext, ciphertext) ||
      salt.length !== 16 || iv.length !== 12 || tag.length !== 16 || ciphertext.length > MAX_BACKUP_SIZE) {
    salt.fill(0);
    iv.fill(0);
    tag.fill(0);
    ciphertext.fill(0);
    throw new Error("Invalid encrypted wallet backup");
  }

  const key = scryptSync(encryptionPassword, salt, 32, BACKUP_SCRYPT);
  let plaintext;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(BACKUP_AAD);
    decipher.setAuthTag(tag);
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Unable to decrypt wallet backup; password or data is invalid");
  } finally {
    key.fill(0);
    salt.fill(0);
    iv.fill(0);
    tag.fill(0);
    ciphertext.fill(0);
  }

  try {
    const payload = JSON.parse(plaintext.toString("utf8"));
    if (payload?.version !== 1 ||
        (payload.network !== "main" && payload.network !== "regtest") ||
        typeof payload.mnemonic !== "string" ||
        typeof payload.passphrase !== "string") {
      throw new Error("Invalid decrypted wallet backup payload");
    }
    return Object.freeze({
      network: payload.network,
      mnemonic: normalizeMnemonic(payload.mnemonic),
      passphrase: payload.passphrase,
    });
  } finally {
    plaintext.fill(0);
  }
}
