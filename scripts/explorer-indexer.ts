import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  getIndexedBlockHash,
  getIndexedTip,
  indexExplorerBlock,
  openExplorerIndex,
  refreshExplorerMempool,
  rollbackExplorerIndex,
  setExplorerMeta,
} from "@/lib/explorer-index";

const RPC_URL = process.env.BI3LYX_CORE_RPC_URL ?? "http://127.0.0.1:19332/";
const COOKIE_PATH = process.env.BI3LYX_CORE_COOKIE_PATH ?? "/home/khaled/bi3lyx-mainnet/.cookie";
const DATABASE_PATH = process.env.BI3LYX_EXPLORER_DB_PATH ?? "/home/khaled/bi3lyx-explorer/index.sqlite";
const MAX_RPC_RESPONSE_BYTES = 64 * 1024 * 1024;
const MAX_BLOCKS_PER_CYCLE = 10;
const EXPECTED_GENESIS_HASH = "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8";
const ALLOWED_METHODS = new Set([
  "getblockchaininfo",
  "getblockhash",
  "getblock",
  "getnetworkinfo",
  "getmempoolinfo",
  "getrawmempool",
  "getmininginfo",
]);

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null;
}

async function readBoundedBody(response: Response): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RPC_RESPONSE_BYTES) {
    throw new Error("RPC response exceeds indexer limit");
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RPC_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error("RPC response exceeds indexer limit");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function coreRpc(method: string, params: unknown[] = []): Promise<unknown> {
  if (!ALLOWED_METHODS.has(method)) throw new Error("Unsupported Core RPC method");
  const cookie = (await readFile(COOKIE_PATH, "utf8")).trim();
  if (!/^[^:\s]{1,128}:[^\s]{1,128}$/u.test(cookie)) throw new Error("Invalid Core RPC cookie");
  const response = await fetch(RPC_URL, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${Buffer.from(cookie).toString("base64")}`,
    },
    body: JSON.stringify({ jsonrpc: "1.0", id: "bi3lyx-explorer-indexer", method, params }),
  });
  const body = await readBoundedBody(response);
  if (!response.ok) throw new Error(`Core RPC returned HTTP ${response.status}`);
  const parsed: unknown = JSON.parse(body);
  if (!isRecord(parsed) || !("result" in parsed) || ("error" in parsed && parsed.error !== null)) {
    throw new Error("Invalid Core RPC response");
  }
  return parsed.result;
}

function assertChainInfo(value: unknown): asserts value is JsonRecord & { chain: string; blocks: number; bestblockhash: string } {
  if (
    !isRecord(value) ||
    value.chain !== "main" ||
    !Number.isSafeInteger(value.blocks) ||
    (value.blocks as number) < 0 ||
    (value.blocks as number) > 10_000_000 ||
    typeof value.bestblockhash !== "string" ||
    !/^[a-f0-9]{64}$/iu.test(value.bestblockhash)
  ) throw new Error("The Core node is not on a valid Mainnet chain");
}

async function reconcileTip(db: ReturnType<typeof openExplorerIndex>, chainHeight: number): Promise<void> {
  let tip = getIndexedTip(db);
  if (!tip) return;
  if (tip.height > chainHeight) {
    rollbackExplorerIndex(db, chainHeight + 1);
    tip = getIndexedTip(db);
  }
  if (!tip) return;
  const currentHash = await coreRpc("getblockhash", [tip.height]);
  if (currentHash === tip.hash) return;

  let commonHeight = tip.height - 1;
  while (commonHeight >= 0) {
    const [indexedHash, nodeHash] = await Promise.all([
      Promise.resolve(getIndexedBlockHash(db, commonHeight)),
      coreRpc("getblockhash", [commonHeight]),
    ]);
    if (indexedHash && indexedHash === nodeHash) break;
    commonHeight -= 1;
  }
  rollbackExplorerIndex(db, commonHeight + 1);
}

async function syncBlocks(db: ReturnType<typeof openExplorerIndex>, chainHeight: number): Promise<void> {
  await reconcileTip(db, chainHeight);
  let nextHeight = (getIndexedTip(db)?.height ?? -1) + 1;
  const stopAt = Math.min(chainHeight, nextHeight + MAX_BLOCKS_PER_CYCLE - 1);
  while (nextHeight <= stopAt) {
    const hash = await coreRpc("getblockhash", [nextHeight]);
    if (typeof hash !== "string" || !/^[a-f0-9]{64}$/iu.test(hash)) {
      throw new Error(`Invalid block hash at height ${nextHeight}`);
    }
    const block = await coreRpc("getblock", [hash, 2]);
    indexExplorerBlock(db, block);
    nextHeight += 1;
  }
}

async function refreshMempool(db: ReturnType<typeof openExplorerIndex>): Promise<void> {
  const [info, entries] = await Promise.all([
    coreRpc("getmempoolinfo"),
    coreRpc("getrawmempool", [true]),
  ]);
  refreshExplorerMempool(db, info, entries);
}

async function run(): Promise<void> {
  process.umask(0o077);
  await mkdir(dirname(DATABASE_PATH), { recursive: true, mode: 0o700 });
  const db = openExplorerIndex(DATABASE_PATH);
  let lastMempoolRefresh = 0;
  let stopping = false;
  process.on("SIGTERM", () => { stopping = true; });
  process.on("SIGINT", () => { stopping = true; });
  console.log("BI3LYX explorer indexer started");
  try {
    while (!stopping) {
      try {
        const chain = await coreRpc("getblockchaininfo");
        assertChainInfo(chain);
        const genesisHash = await coreRpc("getblockhash", [0]);
        if (genesisHash !== EXPECTED_GENESIS_HASH) {
          throw new Error("Core RPC is not connected to the expected BI3LYX Mainnet genesis");
        }
        if (isRecord(chain) && chain.pruned === true) {
          throw new Error("The Core node is pruned; a complete address index requires an unpruned node");
        }
        await syncBlocks(db, chain.blocks);
        if (Date.now() - lastMempoolRefresh >= 15_000) {
          await refreshMempool(db);
          lastMempoolRefresh = Date.now();
        }
        const [network, mining] = await Promise.all([
          coreRpc("getnetworkinfo"),
          coreRpc("getmininginfo"),
        ]);
        setExplorerMeta(db, "sync", {
          chain: chain.chain,
          chainHeight: chain.blocks,
          indexedHeight: getIndexedTip(db)?.height ?? -1,
          bestBlockHash: chain.bestblockhash,
          initialBlockDownload: chain.initialblockdownload === true,
          peerCount: isRecord(network) && Number.isSafeInteger(network.connections) ? network.connections : null,
          networkHashps: isRecord(mining) && typeof mining.networkhashps === "number" &&
            Number.isFinite(mining.networkhashps) ? mining.networkhashps : null,
          updatedAt: Date.now(),
        });
      } catch (error) {
        console.error("Explorer indexer cycle failed:", error instanceof Error ? error.message : "unknown error");
      }
      if (!stopping) await sleep(5_000);
    }
  } finally {
    db.close();
  }
}

run().catch((error: unknown) => {
  console.error("Explorer indexer stopped:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
