import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  getIndexedTip,
  indexExplorerBlock,
  openExplorerIndex,
  queryMiningRewards,
  queryExplorerMempool,
  queryExplorerStats,
  queryIndexedAddress,
  queryIndexedTransaction,
  refreshExplorerMempool,
  rollbackExplorerIndex,
  type ExplorerIndexDatabase,
} from "@/lib/explorer-index";

const HASH_0 = "0".repeat(64);
const HASH_1 = "1".repeat(64);
const COINBASE_TXID = "a".repeat(64);
const SPEND_TXID = "b".repeat(64);
const ADDRESS_A = "bi3qexampleaddressa";
const ADDRESS_B = "bi3qexampleaddressb";

describe("persistent explorer index", () => {
  let directory: string;
  let db: ExplorerIndexDatabase;

  afterEach(async () => {
    db?.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  async function createDatabase() {
    directory = await mkdtemp(join(tmpdir(), "bi3lyx-explorer-"));
    db = openExplorerIndex(join(directory, "index.sqlite"));
    return db;
  }

  it("indexes blocks, transaction history, address totals, and rolls back a reorg", async () => {
    const index = await createDatabase();
    indexExplorerBlock(index, {
      hash: HASH_0,
      height: 0,
      time: 1_800_000_000,
      size: 200,
      difficulty: 1,
      tx: [{
        txid: COINBASE_TXID,
        vin: [{ coinbase: "genesis" }],
        vout: [{ n: 0, value: 50, scriptPubKey: { address: ADDRESS_A } }],
      }],
    });
    indexExplorerBlock(index, {
      hash: HASH_1,
      previousblockhash: HASH_0,
      height: 1,
      time: 1_800_000_600,
      size: 400,
      difficulty: 1.25,
      tx: [
        {
          txid: "c".repeat(64),
          vin: [{ coinbase: "block-one" }],
          vout: [{ n: 0, value: 50.1, scriptPubKey: { address: ADDRESS_B } }],
        },
        {
          txid: SPEND_TXID,
          vin: [{ txid: COINBASE_TXID, vout: 0 }],
          vout: [{ n: 0, value: 49.9, scriptPubKey: { address: ADDRESS_B } }],
        },
      ],
    });

    expect(getIndexedTip(index)).toEqual({ height: 1, hash: HASH_1 });
    expect(queryIndexedAddress(index, ADDRESS_A)).toMatchObject({
      total_received_sats: 5_000_000_000,
      total_sent_sats: 5_000_000_000,
      balance_sats: 0,
      transaction_count: 2,
    });
    expect(queryIndexedAddress(index, ADDRESS_A, 1, 0).hasMore).toBe(true);
    expect(queryIndexedAddress(index, ADDRESS_A, 1, 1).hasMore).toBe(false);
    expect(queryIndexedAddress(index, ADDRESS_B)).toMatchObject({
      total_received_sats: 10_000_000_000,
      total_sent_sats: 0,
      balance_sats: 10_000_000_000,
    });
    expect(queryIndexedTransaction(index, SPEND_TXID)).toMatchObject({
      height: 1,
      txid: SPEND_TXID,
    });
    expect(queryMiningRewards(index, 30)).toMatchObject([
      { address: ADDRESS_B, reward_sats: 5_010_000_000, blocks_mined: 1 },
    ]);

    rollbackExplorerIndex(index, 1);
    expect(getIndexedTip(index)).toEqual({ height: 0, hash: HASH_0 });
    expect(queryIndexedAddress(index, ADDRESS_A)).toMatchObject({
      total_received_sats: 5_000_000_000,
      total_sent_sats: 0,
      balance_sats: 5_000_000_000,
      transaction_count: 1,
    });
    expect(queryIndexedTransaction(index, SPEND_TXID)).toBeNull();
  });

  it("records bounded mempool entries and real daily block aggregates", async () => {
    const index = await createDatabase();
    indexExplorerBlock(index, {
      hash: HASH_0,
      height: 0,
      time: 1_800_000_000,
      size: 200,
      difficulty: 1,
      tx: [{
        txid: COINBASE_TXID,
        vin: [{ coinbase: "genesis" }],
        vout: [{ n: 0, value: 50, scriptPubKey: { address: ADDRESS_A } }],
      }],
    });
    refreshExplorerMempool(index, { size: 1 }, {
      [SPEND_TXID]: { time: 1_800_000_100, vsize: 141, fees: { base: 0.000001 } },
    });

    expect(queryExplorerMempool(index)).toMatchObject({
      size: 1,
      transactions: [{ txid: SPEND_TXID, vsize: 141, fee_sats: 100 }],
    });
    expect(queryExplorerStats(index, 30)).toMatchObject([
      { blocks: 1, transactions: 1, average_difficulty: 1, coinbase_reward_sats: 5_000_000_000 },
    ]);
  });

  it("rejects malformed or inconsistent block data without partial writes", async () => {
    const index = await createDatabase();
    expect(() => indexExplorerBlock(index, {
      hash: HASH_0,
      height: 0,
      time: 1_800_000_000,
      size: 200,
      difficulty: 1,
      tx: [{
        txid: COINBASE_TXID,
        vin: [{ coinbase: "genesis" }],
        vout: [{ n: 0, value: 50, scriptPubKey: { address: ADDRESS_A } }],
      }],
    })).not.toThrow();
    expect(() => indexExplorerBlock(index, {
      hash: HASH_1,
      height: 1,
      time: 1_800_000_600,
      size: 100,
      difficulty: 1,
      tx: [{
        txid: SPEND_TXID,
        vin: [{ txid: COINBASE_TXID, vout: 0 }, { coinbase: "invalid" }],
        vout: [],
      }],
    })).toThrow();
    expect(getIndexedTip(index)).toEqual({ height: 0, hash: HASH_0 });
  });
});
