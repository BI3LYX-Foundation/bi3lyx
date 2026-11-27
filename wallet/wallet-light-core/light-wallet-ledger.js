import { verifyBlockPayload } from "./block-proofs.js";
import * as bitcoin from "bitcoinjs-lib";

const DEFAULT_COINBASE_MATURITY = 100;
const MAX_PERSISTED_ITEMS = 10_000_000;

function parseOutpoint(outpoint) {
  if (typeof outpoint !== "string" || !/^([0-9a-f]{64}):(0|[1-9]\d*)$/iu.test(outpoint)) {
    throw new TypeError("Persisted wallet outpoint is invalid");
  }
  const [txid, index] = outpoint.toLowerCase().split(":");
  const vout = Number(index);
  if (!Number.isSafeInteger(vout) || vout > 0xffffffff) throw new RangeError("Persisted wallet output index is invalid");
  return `${txid}:${vout}`;
}

function parseAmount(value, { signed = false } = {}) {
  const pattern = signed ? /^(?:0|-?[1-9]\d*)$/u : /^(?:0|[1-9]\d*)$/u;
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new TypeError("Persisted wallet amount is not a canonical integer string");
  }
  return BigInt(value);
}

function isP2pkhScript(scriptPubKey) {
  return /^76a914[0-9a-f]{40}88ac$/iu.test(scriptPubKey);
}

function parseUtxo(value, scripts, maxHeight) {
  const expectedKeys = ["txid", "vout", "valueSats", "scriptPubKey", "height", "coinbase"];
  const hasPreviousTransaction = Object.hasOwn(value ?? {}, "nonWitnessUtxo");
  if (!value || typeof value !== "object" || typeof value.txid !== "string" ||
      !/^[0-9a-f]{64}$/iu.test(value.txid) ||
      !Number.isInteger(value.vout) || value.vout < 0 || value.vout > 0xffffffff ||
      typeof value.scriptPubKey !== "string" || !/^(?:[0-9a-f]{2})+$/iu.test(value.scriptPubKey) ||
      (Object.keys(value).length !== expectedKeys.length + Number(hasPreviousTransaction)) ||
      expectedKeys.some((key) => !Object.hasOwn(value, key)) ||
      !scripts.has(value.scriptPubKey.toLowerCase()) ||
      !Number.isSafeInteger(value.height) || value.height < 1 || value.height > maxHeight ||
      typeof value.coinbase !== "boolean") {
    throw new TypeError("Persisted wallet UTXO is invalid or does not belong to a configured wallet script");
  }
  if (isP2pkhScript(value.scriptPubKey) && !hasPreviousTransaction) {
    throw new Error("Persisted P2PKH UTXO is missing its previous transaction");
  }
  if (hasPreviousTransaction) {
    if (typeof value.nonWitnessUtxo !== "string" ||
        !/^(?:[0-9a-f]{2})+$/iu.test(value.nonWitnessUtxo) ||
        value.nonWitnessUtxo.length > 8_000_000) {
      throw new TypeError("Persisted previous transaction is malformed or too large");
    }
    const previous = bitcoin.Transaction.fromHex(value.nonWitnessUtxo);
    const output = previous.outs[value.vout];
    if (previous.getId() !== value.txid.toLowerCase() || !output ||
        output.value !== parseAmount(value.valueSats) ||
        Buffer.from(output.script).toString("hex") !== value.scriptPubKey.toLowerCase() ||
        !isP2pkhScript(value.scriptPubKey)) {
      throw new Error("Persisted P2PKH previous transaction does not match its wallet output");
    }
  }
  return Object.freeze({
    txid: value.txid.toLowerCase(),
    vout: value.vout,
    valueSats: parseAmount(value.valueSats),
    scriptPubKey: value.scriptPubKey.toLowerCase(),
    height: value.height,
    coinbase: value.coinbase,
    ...(hasPreviousTransaction ? { nonWitnessUtxo: value.nonWitnessUtxo.toLowerCase() } : {}),
  });
}

export class LightWalletLedger {
  #headerChain;
  #scripts;
  #coinbaseMaturity;
  #scannedHeight = 0;
  #utxos = new Map();
  #spentOutpoints = new Set();
  #history = [];
  #undoByHeight = new Map();

  constructor({ headerChain, scripts, coinbaseMaturity = DEFAULT_COINBASE_MATURITY }) {
    if (!headerChain || typeof headerChain.getHeaderBytes !== "function" ||
        !Number.isInteger(headerChain.height)) {
      throw new TypeError("Ledger requires a validated BI3LYX header chain");
    }
    if (!Array.isArray(scripts) || scripts.length === 0 ||
        scripts.some((script) => !(script instanceof Uint8Array) || script.length === 0)) {
      throw new TypeError("Ledger requires at least one wallet output script");
    }
    if (new Set(scripts.map((script) => Buffer.from(script).toString("hex"))).size !== scripts.length) {
      throw new Error("Ledger wallet scripts must be unique");
    }
    if (!Number.isSafeInteger(coinbaseMaturity) || coinbaseMaturity < 1) {
      throw new RangeError("Coinbase maturity must be a positive block count");
    }
    this.#headerChain = headerChain;
    this.#scripts = new Set(scripts.map((script) => Buffer.from(script).toString("hex")));
    this.#coinbaseMaturity = coinbaseMaturity;
  }

  get scannedHeight() {
    return this.#scannedHeight;
  }

  getScripts() {
    return Object.freeze([...this.#scripts].map((script) => Buffer.from(script, "hex")));
  }

  addScripts(scripts) {
    if (!Array.isArray(scripts) || scripts.length === 0 ||
        scripts.some((script) => !(script instanceof Uint8Array) || script.length === 0)) {
      throw new TypeError("Additional wallet scripts must be non-empty byte arrays");
    }
    let added = 0;
    for (const script of scripts) {
      const encoded = Buffer.from(script).toString("hex");
      if (!this.#scripts.has(encoded)) {
        this.#scripts.add(encoded);
        added++;
      }
    }
    return added;
  }

  advanceHeight(height) {
    this.#requireNextHeight(height);
    this.#undoByHeight.set(height, Object.freeze({
      created: [],
      spent: [],
      spentOutpoints: [],
      historyCount: 0,
    }));
    this.#scannedHeight = height;
  }

  rollbackTo(height) {
    if (!Number.isSafeInteger(height) || height < 0 || height > this.#scannedHeight ||
        height > this.#headerChain.height) {
      throw new RangeError("Ledger rollback height is outside the validated common chain");
    }
    for (let current = this.#scannedHeight; current > height; current--) {
      const undo = this.#undoByHeight.get(current);
      if (!undo) throw new Error(`Wallet ledger is missing rollback data for height ${current}`);
      for (const outpoint of undo.created) this.#utxos.delete(outpoint);
      for (const [outpoint, utxo] of undo.spent) this.#utxos.set(outpoint, utxo);
      for (const outpoint of undo.spentOutpoints) this.#spentOutpoints.delete(outpoint);
      this.#history.length -= undo.historyCount;
      this.#undoByHeight.delete(current);
    }
    this.#scannedHeight = height;
  }

  applyBlockPayload(height, payload) {
    this.#requireNextHeight(height);
    const block = verifyBlockPayload(payload, this.#headerChain.getHeaderBytes(height));
    const nextUtxos = new Map(this.#utxos);
    const blockHistory = [];
    const created = new Map();
    const spent = new Map();
    const spentOutpoints = new Set();

    for (const transaction of block.transactions) {
      const txid = transaction.getId();
      let spentSats = 0n;
      const touchedScripts = new Set();
      for (const input of transaction.ins) {
        const outpoint = `${Buffer.from(input.hash).reverse().toString("hex")}:${input.index}`;
        if (this.#spentOutpoints.has(outpoint) || spentOutpoints.has(outpoint)) {
          throw new Error("Block contains a second spend of a wallet outpoint");
        }
        const spentOutput = nextUtxos.get(outpoint);
        if (spentOutput) {
          spentSats += spentOutput.valueSats;
          touchedScripts.add(spentOutput.scriptPubKey);
          spentOutpoints.add(outpoint);
          if (created.has(outpoint)) created.delete(outpoint);
          else if (this.#utxos.has(outpoint)) spent.set(outpoint, spentOutput);
          else throw new Error("Wallet ledger encountered an output that was neither original nor created in this block");
          nextUtxos.delete(outpoint);
        }
      }

      let receivedSats = 0n;
      for (let vout = 0; vout < transaction.outs.length; vout++) {
        const output = transaction.outs[vout];
        const scriptPubKey = Buffer.from(output.script).toString("hex");
        if (!this.#scripts.has(scriptPubKey)) continue;
        touchedScripts.add(scriptPubKey);
        const outpoint = `${txid}:${vout}`;
        const utxo = Object.freeze({
          txid,
          vout,
          valueSats: output.value,
          scriptPubKey,
          height,
          coinbase: transaction.isCoinbase(),
          ...(isP2pkhScript(scriptPubKey) ? { nonWitnessUtxo: transaction.toHex() } : {}),
        });
        if (nextUtxos.has(outpoint)) throw new Error("Wallet ledger encountered a duplicate unspent outpoint");
        nextUtxos.set(outpoint, utxo);
        created.set(outpoint, utxo);
        receivedSats += output.value;
      }

      if (spentSats !== 0n || receivedSats !== 0n) {
        blockHistory.push(Object.freeze({
          txid,
          height,
          receivedSats,
          spentSats,
          netSats: receivedSats - spentSats,
          scriptPubKeys: Object.freeze([...touchedScripts]),
        }));
      }
    }

    this.#utxos = nextUtxos;
    this.#history.push(...blockHistory);
    this.#undoByHeight.set(height, Object.freeze({
      created: Object.freeze([...created.keys()]),
      spent: Object.freeze([...spent.entries()]),
      spentOutpoints: Object.freeze([...spentOutpoints]),
      historyCount: blockHistory.length,
    }));
    for (const outpoint of spentOutpoints) this.#spentOutpoints.add(outpoint);
    this.#scannedHeight = height;
    return Object.freeze({ blockHash: block.blockHash, transactions: blockHistory.length });
  }

  getUtxos() {
    return Object.freeze([...this.#utxos.values()].map((utxo) => {
      const confirmations = this.#headerChain.height - utxo.height + 1;
      const spendable = !utxo.coinbase || confirmations >= this.#coinbaseMaturity;
      return Object.freeze({ ...utxo, confirmations, spendable });
    }));
  }

  getBalanceSats() {
    return this.getUtxos().reduce(
      (balance, utxo) => balance + (utxo.spendable ? utxo.valueSats : 0n),
      0n,
    );
  }

  getHistory() {
    return Object.freeze(this.#history.map((entry) => Object.freeze({ ...entry })));
  }

  exportState() {
    return Object.freeze({
      format: "bi3lyx-light-wallet-ledger",
      version: 2,
      scannedHeight: this.#scannedHeight,
      scannedTipHash: this.#headerChain.getHash(this.#scannedHeight),
      utxos: Object.freeze([...this.#utxos.values()].map((utxo) => Object.freeze({
        ...utxo,
        valueSats: utxo.valueSats.toString(),
      }))),
      spentOutpoints: Object.freeze([...this.#spentOutpoints]),
      history: Object.freeze(this.#history.map((entry) => Object.freeze({
        ...entry,
        receivedSats: entry.receivedSats.toString(),
        spentSats: entry.spentSats.toString(),
        netSats: entry.netSats.toString(),
      }))),
      undo: Object.freeze([...this.#undoByHeight.entries()].map(([height, undo]) => Object.freeze({
        height,
        created: undo.created,
        spent: Object.freeze(undo.spent.map(([outpoint, utxo]) => Object.freeze({
          outpoint,
          utxo: Object.freeze({ ...utxo, valueSats: utxo.valueSats.toString() }),
        }))),
        spentOutpoints: undo.spentOutpoints,
        historyCount: undo.historyCount,
      }))),
    });
  }

  restoreState(state) {
    if (this.#scannedHeight !== 0 || this.#utxos.size !== 0 || this.#history.length !== 0 ||
        !state || state.format !== "bi3lyx-light-wallet-ledger" ||
        (state.version !== 1 && state.version !== 2) ||
        !Number.isSafeInteger(state.scannedHeight) || state.scannedHeight < 0 ||
        state.scannedHeight > this.#headerChain.height ||
        state.scannedTipHash !== this.#headerChain.getHash(state.scannedHeight) ||
        !Array.isArray(state.utxos) || state.utxos.length > MAX_PERSISTED_ITEMS ||
        !Array.isArray(state.spentOutpoints) || state.spentOutpoints.length > MAX_PERSISTED_ITEMS ||
        !Array.isArray(state.history) || state.history.length > MAX_PERSISTED_ITEMS ||
        !Array.isArray(state.undo) || state.undo.length !== state.scannedHeight) {
      throw new Error("Persisted wallet ledger is incompatible with the active validated chain");
    }

    const utxos = new Map();
    for (const rawUtxo of state.utxos) {
      const utxo = parseUtxo(rawUtxo, this.#scripts, state.scannedHeight);
      const outpoint = `${utxo.txid}:${utxo.vout}`;
      if (utxos.has(outpoint)) throw new Error("Persisted wallet ledger contains duplicate UTXOs");
      utxos.set(outpoint, utxo);
    }
    const spentOutpoints = new Set(state.spentOutpoints.map(parseOutpoint));
    if (spentOutpoints.size !== state.spentOutpoints.length) {
      throw new Error("Persisted wallet ledger contains duplicate spent outpoints");
    }

    const history = state.history.map((entry) => {
      if (!entry || typeof entry.txid !== "string" || !/^[0-9a-f]{64}$/iu.test(entry.txid) ||
          !Number.isSafeInteger(entry.height) || entry.height < 1 || entry.height > state.scannedHeight) {
        throw new TypeError("Persisted wallet history entry is invalid");
      }
      const receivedSats = parseAmount(entry.receivedSats);
      const spentSats = parseAmount(entry.spentSats);
      const netSats = parseAmount(entry.netSats, { signed: true });
      if (netSats !== receivedSats - spentSats) {
        throw new Error("Persisted wallet history amounts do not balance");
      }
      const scriptPubKeys = entry.scriptPubKeys ?? [];
      if (!Array.isArray(scriptPubKeys) || scriptPubKeys.some((script) =>
        typeof script !== "string" || !/^(?:[0-9a-f]{2})+$/iu.test(script) ||
        !this.#scripts.has(script.toLowerCase())) ||
          new Set(scriptPubKeys.map((script) => script.toLowerCase())).size !== scriptPubKeys.length) {
        throw new Error("Persisted wallet history references an invalid or unknown wallet script");
      }
      return Object.freeze({
        txid: entry.txid.toLowerCase(),
        height: entry.height,
        receivedSats,
        spentSats,
        netSats,
        scriptPubKeys: Object.freeze(scriptPubKeys.map((script) => script.toLowerCase())),
      });
    });

    const undoByHeight = new Map();
    let restoredHistoryCount = 0;
    for (let index = 0; index < state.undo.length; index++) {
      const rawUndo = state.undo[index];
      const height = index + 1;
      if (!rawUndo || rawUndo.height !== height ||
          !Array.isArray(rawUndo.created) || !Array.isArray(rawUndo.spent) ||
          !Array.isArray(rawUndo.spentOutpoints) ||
          !Number.isSafeInteger(rawUndo.historyCount) || rawUndo.historyCount < 0) {
        throw new TypeError("Persisted wallet rollback record is invalid");
      }
      const created = rawUndo.created.map(parseOutpoint);
      const spent = rawUndo.spent.map((entry) => {
        if (!entry || typeof entry !== "object") throw new TypeError("Persisted spent UTXO record is invalid");
        const outpoint = parseOutpoint(entry.outpoint);
        const utxo = parseUtxo(entry.utxo, this.#scripts, state.scannedHeight);
        if (`${utxo.txid}:${utxo.vout}` !== outpoint) {
          throw new Error("Persisted spent UTXO does not match its outpoint");
        }
        return Object.freeze([outpoint, utxo]);
      });
      const undoSpentOutpoints = rawUndo.spentOutpoints.map(parseOutpoint);
      if (new Set(created).size !== created.length ||
          new Set(spent.map(([outpoint]) => outpoint)).size !== spent.length ||
          new Set(undoSpentOutpoints).size !== undoSpentOutpoints.length) {
        throw new Error("Persisted wallet rollback record contains duplicate outpoints");
      }
      restoredHistoryCount += rawUndo.historyCount;
      undoByHeight.set(height, Object.freeze({
        created: Object.freeze(created),
        spent: Object.freeze(spent),
        spentOutpoints: Object.freeze(undoSpentOutpoints),
        historyCount: rawUndo.historyCount,
      }));
    }
    if (restoredHistoryCount !== history.length) {
      throw new Error("Persisted wallet history does not match its rollback records");
    }

    this.#utxos = utxos;
    this.#spentOutpoints = spentOutpoints;
    this.#history = history;
    this.#undoByHeight = undoByHeight;
    this.#scannedHeight = state.scannedHeight;
    return this;
  }

  #requireNextHeight(height) {
    if (!Number.isSafeInteger(height) || height !== this.#scannedHeight + 1 ||
        height > this.#headerChain.height) {
      throw new RangeError("Ledger must scan each validated chain height exactly once and in order");
    }
  }
}
