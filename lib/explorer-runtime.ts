import { coreRpc, type CoreRpc } from "@/lib/core-rpc";
import {
  openExplorerIndex,
  queryExplorerIndexStatus,
  queryExplorerMempool,
  queryExplorerStats,
  queryMiningRewards,
  queryIndexedAddress,
  queryIndexedBlock,
  queryIndexedBlocks,
  queryIndexedTransaction,
  type ExplorerIndexDatabase,
} from "@/lib/explorer-index";
import { createExplorerService } from "@/lib/explorer-service";

const CACHE_TTL_MS = 5_000;
const WINDOW_MS = 60_000;
const MAX_CLIENT_REQUESTS = 30;
const MAX_GLOBAL_REQUESTS = 240;
const MAX_CLIENT_KEYS = 1_000;
const cache = new Map<string, { expiresAt: number; value: unknown }>();
const clientRequests = new Map<string, { start: number; count: number }>();
let globalWindow = { start: Date.now(), count: 0 };

export const explorerService = createExplorerService(coreRpc);
const INDEX_PATH = process.env.BI3LYX_EXPLORER_DB_PATH ?? "/home/khaled/bi3lyx-explorer/index.sqlite";

function withExplorerIndex<T>(query: (db: ExplorerIndexDatabase) => T): T {
  const db = openExplorerIndex(INDEX_PATH, true);
  try {
    return query(db);
  } finally {
    db.close();
  }
}

export const indexedExplorer = {
  status: () => withExplorerIndex(queryExplorerIndexStatus),
  blocks: (beforeHeight?: number, limit?: number) =>
    withExplorerIndex((db) => queryIndexedBlocks(db, beforeHeight, limit)),
  block: (query: { height?: number; hash?: string }) =>
    withExplorerIndex((db) => queryIndexedBlock(db, query)),
  transaction: (txid: string) => withExplorerIndex((db) => queryIndexedTransaction(db, txid)),
  address: (address: string, limit?: number, offset?: number) =>
    withExplorerIndex((db) => queryIndexedAddress(db, address, limit, offset)),
  mempool: () => withExplorerIndex(queryExplorerMempool),
  stats: (days?: number) => withExplorerIndex((db) => queryExplorerStats(db, days)),
  miningRewards: (days?: number) => withExplorerIndex((db) => queryMiningRewards(db, days)),
};

export function takeExplorerRequest(clientKey: string): boolean {
  const now = Date.now();
  if (now - globalWindow.start >= WINDOW_MS) globalWindow = { start: now, count: 0 };
  globalWindow.count += 1;
  if (globalWindow.count > MAX_GLOBAL_REQUESTS) return false;

  if (clientRequests.size >= MAX_CLIENT_KEYS && !clientRequests.has(clientKey)) {
    const oldest = clientRequests.keys().next().value;
    if (oldest) clientRequests.delete(oldest);
  }
  const current = clientRequests.get(clientKey);
  const next = !current || now - current.start >= WINDOW_MS
    ? { start: now, count: 1 }
    : { ...current, count: current.count + 1 };
  clientRequests.set(clientKey, next);
  return next.count <= MAX_CLIENT_REQUESTS;
}

export async function cachedExplorerValue<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now) return await cached.value as T;
  const pending = load();
  cache.set(key, { value: pending, expiresAt: now + CACHE_TTL_MS });
  let value: T;
  try {
    value = await pending;
  } catch (error) {
    cache.delete(key);
    throw error;
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  if (cache.size > 128) {
    const expiredKey = [...cache].find(([, entry]) => entry.expiresAt <= now)?.[0];
    cache.delete(expiredKey ?? cache.keys().next().value!);
  }
  return value;
}

export async function getExplorerHealth(rpc: CoreRpc = coreRpc) {
  try {
    const [chain, network] = await Promise.all([
      rpc("getblockchaininfo"),
      rpc("getnetworkinfo"),
    ]);
    if (
      !chain || typeof chain !== "object" ||
      !Number.isSafeInteger((chain as { blocks?: unknown }).blocks) ||
      ((chain as { blocks: number }).blocks) < 0 ||
      ((chain as { blocks: number }).blocks) > 10_000_000 ||
      typeof (chain as { bestblockhash?: unknown }).bestblockhash !== "string" ||
      !/^[a-f0-9]{64}$/iu.test((chain as { bestblockhash: string }).bestblockhash) ||
      !network || typeof network !== "object" ||
      !Number.isSafeInteger((network as { connections?: unknown }).connections) ||
      ((network as { connections: number }).connections) < 0
    ) return { connected: false as const };

    return {
      connected: true as const,
      height: (chain as { blocks: number }).blocks,
      bestBlockHash: (chain as { bestblockhash: string }).bestblockhash,
      peerCount: (network as { connections: number }).connections,
    };
  } catch {
    return { connected: false as const };
  }
}
