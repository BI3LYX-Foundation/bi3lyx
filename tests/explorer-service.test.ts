import { describe, expect, it, vi } from "vitest";
import { CORE_RPC_METHODS, type CoreRpc } from "@/lib/core-rpc";
import { createExplorerService } from "@/lib/explorer-service";

const HASH_0 = "0".repeat(64);
const HASH_1 = "1".repeat(64);
const COINBASE_TXID = "a".repeat(64);
const REGULAR_TXID = "b".repeat(64);

function mockedRpc() {
  const rpc = vi.fn<CoreRpc>(async (method, params = []) => {
    switch (method) {
      case "getblockchaininfo":
        return { blocks: 1, bestblockhash: HASH_1, difficulty: 1.25 };
      case "getnetworkinfo":
        return { connections: 3 };
      case "getblockhash":
        return Number(params[0]) === 1 ? HASH_1 : HASH_0;
      case "getblock":
        return {
          hash: params[0],
          height: params[0] === HASH_1 ? 1 : 0,
          time: 1_800_000_000,
          size: 200,
          difficulty: 1.25,
          tx: params[0] === HASH_1
            ? [
                { txid: COINBASE_TXID, vin: [{ coinbase: "coinbase-data" }], vout: [{ value: 49.5 }, { value: 0.5 }] },
                { txid: REGULAR_TXID, vin: [{ txid: "c".repeat(64), vout: 0 }] },
              ]
            : [{ txid: HASH_0, vin: [{ coinbase: "genesis-data" }], vout: [{ value: 50 }] }],
        };
    }
  });
  return rpc;
}

describe("read-only Core explorer service", () => {
  it("returns actual tip data and includes block 1 coinbase transactions", async () => {
    const rpc = mockedRpc();
    const overview = await createExplorerService(rpc).getOverview();

    expect(overview.height).toBe(1);
    expect(overview.bestBlockHash).toBe(HASH_1);
    expect(overview.difficulty).toBe(1.25);
    expect(overview.peerCount).toBe(3);
    expect(overview.blocks[0].difficulty).toBe(1.25);
    expect(overview.blocks[0].coinbaseReward).toBe(50);
    expect(overview.blocks[0].transactions).toEqual([
      { txid: COINBASE_TXID, isCoinbase: true },
      { txid: REGULAR_TXID, isCoinbase: false },
    ]);
    expect(rpc.mock.calls.every(([method]) => CORE_RPC_METHODS.includes(method))).toBe(true);
    expect(rpc.mock.calls.some(([method]) => ["getblocktemplate", "submitblock"].includes(method as string))).toBe(false);
  });

  it("looks up a block by height and a transaction only in recent blocks", async () => {
    const rpc = mockedRpc();
    const service = createExplorerService(rpc);
    expect((await service.getBlock({ height: 1 })).hash).toBe(HASH_1);
    const result = await service.findTransaction(COINBASE_TXID);
    expect(result.transaction.isCoinbase).toBe(true);
    expect(result.block.height).toBe(1);
  });

  it("limits transaction payloads while retaining the real transaction total", async () => {
    const rpc = mockedRpc();
    rpc.mockImplementation(async (method, params = []) => {
      if (method === "getblock") {
        return {
          hash: params[0],
          height: params[0] === HASH_1 ? 1 : 0,
          time: 1_800_000_000,
          size: 20_000,
          difficulty: 1.25,
          tx: Array.from({ length: 60 }, (_, index) => ({
            txid: index.toString(16).padStart(64, "0"),
            vin: [{ ...(index === 0 ? { coinbase: "coinbase-data" } : { txid: HASH_0, vout: 0 }) }],
            ...(index === 0 ? { vout: [{ value: 50 }] } : {}),
          })),
        };
      }
      if (method === "getblockhash") return Number(params[0]) === 1 ? HASH_1 : HASH_0;
      if (method === "getblockchaininfo") return { blocks: 1, bestblockhash: HASH_1, difficulty: 1.25 };
      return { connections: 3 };
    });

    const overview = await createExplorerService(rpc).getOverview();
    expect(overview.blocks[0].transactions).toHaveLength(50);
    expect(overview.blocks[0].transactionCount).toBe(60);
    expect(overview.blocks[0].transactionsTruncated).toBe(true);
  });

  it("rejects out-of-chain heights and transactions outside the bounded lookback", async () => {
    const rpc = mockedRpc();
    const service = createExplorerService(rpc);
    await expect(service.getBlock({ height: 2 })).rejects.toThrow("block-not-found");
    await expect(service.findTransaction("d".repeat(64))).rejects.toThrow("transaction-not-found-recently");
  });
});
