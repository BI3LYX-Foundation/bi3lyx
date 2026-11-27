import type { CoreRpc } from "@/lib/core-rpc";

export const MAX_LOOKBACK_BLOCKS = 5;
export const MAX_LOOKUP_HEIGHT = 10_000_000;
export const MAX_TRANSACTIONS_PER_BLOCK = 50;

export type ExplorerTransaction = {
  txid: string;
  isCoinbase: boolean;
};

export type ExplorerBlock = {
  height: number;
  hash: string;
  timestamp: number;
  sizeBytes: number;
  difficulty: number;
  coinbaseReward: number;
  transactionCount: number;
  transactionsTruncated: boolean;
  transactions: ExplorerTransaction[];
};

export type ExplorerOverview = {
  height: number;
  bestBlockHash: string;
  difficulty: number;
  peerCount: number;
  blocks: ExplorerBlock[];
};

type ChainInfo = { blocks: number; bestblockhash: string; difficulty: number };
type NetworkInfo = { connections: number };
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function validHash(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/iu.test(value);
}

function parseChainInfo(value: unknown): ChainInfo {
  if (
    !isRecord(value) ||
    !Number.isSafeInteger(value.blocks) ||
    (value.blocks as number) < 0 ||
    !validHash(value.bestblockhash) ||
    typeof value.difficulty !== "number" ||
    !Number.isFinite(value.difficulty) ||
    value.difficulty <= 0
  ) throw new Error("invalid-chain-info");
  return {
    blocks: value.blocks as number,
    bestblockhash: value.bestblockhash,
    difficulty: value.difficulty,
  };
}

function parseNetworkInfo(value: unknown): NetworkInfo {
  if (!isRecord(value) || !Number.isSafeInteger(value.connections) || (value.connections as number) < 0) {
    throw new Error("invalid-network-info");
  }
  return { connections: value.connections as number };
}

function parseBlock(value: unknown): ExplorerBlock {
  if (
    !isRecord(value) ||
    !validHash(value.hash) ||
    !Number.isSafeInteger(value.height) ||
    !Number.isSafeInteger(value.time) ||
    !Number.isSafeInteger(value.size) ||
    typeof value.difficulty !== "number" ||
    !Number.isFinite(value.difficulty) ||
    value.difficulty <= 0 ||
    !Array.isArray(value.tx)
  ) throw new Error("invalid-block");

  const coinbase = value.tx.find((tx) =>
    isRecord(tx) &&
    Array.isArray(tx.vin) &&
    tx.vin.some((input) => isRecord(input) && typeof input.coinbase === "string"),
  );
  if (!isRecord(coinbase) || !Array.isArray(coinbase.vout)) {
    throw new Error("invalid-coinbase");
  }
  const coinbaseReward = coinbase.vout.reduce((total, output) => {
    if (
      !isRecord(output) ||
      typeof output.value !== "number" ||
      !Number.isFinite(output.value) ||
      output.value < 0
    ) throw new Error("invalid-coinbase-output");
    return total + output.value;
  }, 0);
  if (!Number.isFinite(coinbaseReward)) throw new Error("invalid-coinbase-output");

  const transactions = value.tx.slice(0, MAX_TRANSACTIONS_PER_BLOCK).flatMap((tx): ExplorerTransaction[] => {
    if (!isRecord(tx) || !validHash(tx.txid)) return [];
    const isCoinbase = Array.isArray(tx.vin) && tx.vin.some(
      (input) => isRecord(input) && typeof input.coinbase === "string",
    );
    return [{ txid: tx.txid, isCoinbase }];
  });

  return {
    height: value.height as number,
    hash: value.hash,
    timestamp: value.time as number,
    sizeBytes: value.size as number,
    difficulty: value.difficulty,
    coinbaseReward,
    transactionCount: value.tx.length,
    transactionsTruncated: value.tx.length > MAX_TRANSACTIONS_PER_BLOCK,
    transactions,
  };
}

export function createExplorerService(rpc: CoreRpc) {
  async function getOverview(): Promise<ExplorerOverview> {
    const chain = parseChainInfo(await rpc("getblockchaininfo"));
    const network = parseNetworkInfo(await rpc("getnetworkinfo"));
    if (chain.blocks > MAX_LOOKUP_HEIGHT) throw new Error("height-out-of-range");

    const start = Math.max(0, chain.blocks - MAX_LOOKBACK_BLOCKS + 1);
    const blocks: ExplorerBlock[] = [];
    for (let height = chain.blocks; height >= start; height -= 1) {
      const hash = await rpc("getblockhash", [height]);
      if (!validHash(hash)) throw new Error("invalid-block-hash");
      blocks.push(parseBlock(await rpc("getblock", [hash, 2])));
    }
    return {
      height: chain.blocks,
      bestBlockHash: chain.bestblockhash,
      difficulty: chain.difficulty,
      peerCount: network.connections,
      blocks,
    };
  }

  async function getBlock(query: { height?: number; hash?: string }): Promise<ExplorerBlock> {
    let hash = query.hash;
    if (query.height !== undefined) {
      if (!Number.isSafeInteger(query.height) || query.height < 0 || query.height > MAX_LOOKUP_HEIGHT) {
        throw new Error("invalid-height");
      }
      const chain = parseChainInfo(await rpc("getblockchaininfo"));
      if (query.height > chain.blocks) throw new Error("block-not-found");
      const result = await rpc("getblockhash", [query.height]);
      if (!validHash(result)) throw new Error("block-not-found");
      hash = result;
    }
    if (!hash || !validHash(hash)) throw new Error("invalid-hash");
    return parseBlock(await rpc("getblock", [hash, 2]));
  }

  async function findTransaction(txid: string): Promise<{ transaction: ExplorerTransaction; block: ExplorerBlock }> {
    if (!validHash(txid)) throw new Error("invalid-transaction");
    const overview = await getOverview();
    for (const block of overview.blocks) {
      const transaction = block.transactions.find((candidate) => candidate.txid === txid);
      if (transaction) return { transaction, block };
    }
    throw new Error("transaction-not-found-recently");
  }

  return { getOverview, getBlock, findTransaction };
}
