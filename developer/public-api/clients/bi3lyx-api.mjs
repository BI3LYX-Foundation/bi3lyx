#!/usr/bin/env node
// BI3LYX Public API client for Node.js 18+ and browsers. No dependencies.
// Specification: ../openapi.yaml. License: MIT.
//
// Library use:
//   import { BI3LYXClient } from "./bi3lyx-api.mjs";
//   const api = new BI3LYXClient();
//   console.log(await api.overview());
//
// Command line:
//   node bi3lyx-api.mjs overview
//   node bi3lyx-api.mjs block 1500
//   node bi3lyx-api.mjs address bi31... [limit] [offset]
//   node bi3lyx-api.mjs wallet bi31...,bi31...
//   node bi3lyx-api.mjs broadcast <signed-raw-tx-hex>

export const DEFAULT_BASE_URL = "https://bi3lyx.com/api";
export const SATS_PER_BI3 = 100_000_000n;

export class BI3LYXApiError extends Error {
  constructor(status, error) {
    super(`BI3LYX API ${status}: ${error}`);
    this.name = "BI3LYXApiError";
    this.status = status;
    this.error = error;
  }
}

const HASH = /^[0-9a-fA-F]{64}$/;

function checkHash(value, name) {
  if (!HASH.test(value)) throw new TypeError(`${name} must be 64 hexadecimal characters`);
  return value;
}

/** Formats an integer amount of satoshis as a BI3 decimal string, e.g. 150000000 -> "1.5". */
export function formatBI3(sats) {
  const value = BigInt(sats);
  const sign = value < 0n ? "-" : "";
  const abs = value < 0n ? -value : value;
  const fraction = (abs % SATS_PER_BI3).toString().padStart(8, "0").replace(/0+$/, "");
  return `${sign}${abs / SATS_PER_BI3}${fraction ? `.${fraction}` : ""}`;
}

export class BI3LYXClient {
  /**
   * @param {object} [options]
   * @param {string} [options.baseUrl] API root, default https://bi3lyx.com/api
   * @param {number} [options.retries] retries on 429/503, default 3
   * @param {number} [options.timeoutMs] per-request timeout, default 15000
   */
  constructor({ baseUrl = DEFAULT_BASE_URL, retries = 3, timeoutMs = 15_000, fetchImpl = globalThis.fetch } = {}) {
    if (typeof fetchImpl !== "function") throw new Error("fetch is not available: use Node.js 18 or later");
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.retries = retries;
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
  }

  async request(path, params = {}, init = {}) {
    const url = new URL(`${this.baseUrl}/${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    for (let attempt = 0; ; attempt++) {
      const response = await this.fetch(url, {
        ...init,
        headers: { Accept: "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const body = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
      if (response.ok) return body;
      if ((response.status === 429 || response.status === 503) && attempt < this.retries) {
        await new Promise((resolve) => setTimeout(resolve, 2_000 * 2 ** attempt));
        continue;
      }
      throw new BI3LYXApiError(response.status, body?.error ?? `HTTP ${response.status}`);
    }
  }

  explorer(type, params = {}) {
    return this.request("explorer", { type, ...params });
  }

  // Explorer
  overview() { return this.explorer("overview"); }
  indexStatus() { return this.explorer("index-status"); }
  mempool() { return this.explorer("mempool"); }
  block(heightOrHash) {
    return typeof heightOrHash === "number"
      ? this.explorer("indexed-block", { height: heightOrHash })
      : this.explorer("indexed-block", { hash: checkHash(heightOrHash, "hash") });
  }
  blocks({ before, limit = 20 } = {}) { return this.explorer("blocks", { before, limit }); }
  transaction(txid) { return this.explorer("indexed-transaction", { txid: checkHash(txid, "txid") }); }
  address(address, { limit = 50, offset = 0 } = {}) { return this.explorer("address", { address, limit, offset }); }
  stats(days = 30) { return this.explorer("stats", { days }); }
  miningRewards(days = 30) { return this.explorer("mining-rewards", { days }); }

  /** Iterates over all blocks from the tip down to `stopHeight` (inclusive). */
  async *iterateBlocks({ stopHeight = 0, pageSize = 100 } = {}) {
    let before;
    for (;;) {
      const page = await this.blocks({ before, limit: pageSize });
      if (page.length === 0) return;
      for (const block of page) {
        if (block.height < stopHeight) return;
        yield block;
      }
      before = page[page.length - 1].height;
      if (before <= stopHeight) return;
    }
  }

  // Wallet
  walletStatus() { return this.request("wallet", { type: "status" }); }
  fee(targetBlocks = 2) { return this.request("wallet", { type: "fee", target: targetBlocks }); }
  wallet(addresses, { limit = 50, offset = 0 } = {}) {
    const list = Array.isArray(addresses) ? addresses : [addresses];
    if (list.length === 0 || list.length > 50) throw new RangeError("give between 1 and 50 addresses");
    return this.request("wallet", { type: "wallet", addresses: list.join(","), limit, offset });
  }
  walletTransaction(txid) { return this.request("wallet", { type: "tx", txid: checkHash(txid, "txid") }); }

  /** Broadcasts a transaction that is already fully signed. Never send keys or seeds. */
  broadcast(rawTxHex) {
    if (!/^[0-9a-fA-F]+$/.test(rawTxHex) || rawTxHex.length % 2 !== 0) {
      throw new TypeError("rawTxHex must be an even-length hexadecimal string");
    }
    return this.request("wallet", {}, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "broadcast", rawTx: rawTxHex }),
    });
  }

  // Status
  status(locale = "en") { return this.request("status", { locale }); }
}

async function main(argv) {
  const [command, ...args] = argv;
  const api = new BI3LYXClient({ baseUrl: process.env.BI3LYX_API_URL ?? DEFAULT_BASE_URL });
  const commands = {
    overview: () => api.overview(),
    status: () => api.status(),
    "index-status": () => api.indexStatus(),
    mempool: () => api.mempool(),
    block: ([id]) => api.block(/^\d+$/.test(id ?? "") ? Number(id) : id),
    blocks: ([limit = "20", before]) => api.blocks({ limit: Number(limit), before: before === undefined ? undefined : Number(before) }),
    tx: ([txid]) => api.transaction(txid),
    address: ([address, limit = "50", offset = "0"]) => api.address(address, { limit: Number(limit), offset: Number(offset) }),
    wallet: ([addresses]) => api.wallet((addresses ?? "").split(",").filter(Boolean)),
    fee: ([target = "2"]) => api.fee(Number(target)),
    stats: ([days = "30"]) => api.stats(Number(days)),
    "mining-rewards": ([days = "30"]) => api.miningRewards(Number(days)),
    broadcast: ([hex]) => api.broadcast(hex ?? ""),
  };
  if (!commands[command]) {
    console.error(`usage: bi3lyx-api.mjs <${Object.keys(commands).join("|")}> [arguments]`);
    process.exitCode = 2;
    return;
  }
  try {
    console.log(JSON.stringify(await commands[command](args), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (typeof process !== "undefined" && process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  await main(process.argv.slice(2));
}
