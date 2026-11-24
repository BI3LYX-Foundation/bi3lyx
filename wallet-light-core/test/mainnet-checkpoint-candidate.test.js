import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeBasicFilterHash,
  computeBasicFilterHeader,
} from "../compact-filters.js";
import {
  generateMainnetFilterCheckpointCandidate,
  validateCheckpointRpcUrl,
} from "../tools/generate-mainnet-filter-checkpoints.js";
import { BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT as genesis } from "../trusted-filter-checkpoints.js";

const nextBlockHash = "11".repeat(32);
const nextFilter = "00";
const nextFilterHash = computeBasicFilterHash(Buffer.from(nextFilter, "hex"));
const nextFilterHeader = computeBasicFilterHeader(nextFilterHash, genesis.filterHeader);

function mockRpc({ changedTip = false, badGenesisFilter = false } = {}) {
  const calls = [];
  let chainInfoCalls = 0;
  return {
    calls,
    async rpcBatch(requests) {
      calls.push(requests);
      return requests.map(([method, params]) => {
        if (method === "getblockchaininfo") {
          chainInfoCalls++;
          return {
            chain: "main",
            blocks: 1,
            headers: 1,
            initialblockdownload: false,
            bestblockhash: changedTip && chainInfoCalls > 1 ? "22".repeat(32) : nextBlockHash,
          };
        }
        if (method === "getnetworkinfo") return { subversion: "/BI3LYX:32.1.0/" };
        if (method === "getblockhash") {
          return params[0] === 0 ? genesis.blockHash : nextBlockHash;
        }
        if (method === "getblockfilter") {
          if (params[0] === genesis.blockHash) {
            return {
              filter: badGenesisFilter ? "00" : genesis.filterHex,
              header: genesis.filterHeader,
            };
          }
          return { filter: nextFilter, header: nextFilterHeader };
        }
        throw new Error(`Unexpected mock RPC method ${method}`);
      });
    },
  };
}

test("generates an unsigned candidate after recomputing the basic-filter chain from Genesis", async () => {
  const rpc = mockRpc();
  const candidate = await generateMainnetFilterCheckpointCandidate({
    height: 1,
    rpcBatch: rpc.rpcBatch.bind(rpc),
    batchSize: 1,
  });
  assert.equal(candidate.format, "bi3lyx-unsigned-filter-checkpoint-candidate");
  assert.match(candidate.trust, /^UNSIGNED CANDIDATE ONLY/u);
  assert.deepEqual(candidate.checkpoints, [
    { height: 0, blockHash: genesis.blockHash, filterHeader: genesis.filterHeader },
    { height: 1, blockHash: nextBlockHash, filterHeader: nextFilterHeader },
  ]);
  assert.deepEqual(candidate.blockHashes, [
    { height: 0, blockHash: genesis.blockHash },
    { height: 1, blockHash: nextBlockHash },
  ]);
  assert.deepEqual(candidate.filterHashes, [
    { height: 0, filterHash: genesis.filterHash },
    { height: 1, filterHash: nextFilterHash },
  ]);
  assert.equal(candidate.coreSubversion, "/BI3LYX:32.1.0/");
  assert.equal(candidate.provenance.ibdVerified, true);
  assert.equal(candidate.provenance.tipStable, true);
  assert.equal(candidate.trust, "UNSIGNED CANDIDATE ONLY: not authenticated and not accepted by wallet code");
  assert.equal(rpc.calls.length, 7);
});

test("rejects a node that is syncing, has the wrong Genesis, or changes tip during generation", async () => {
  const syncingRpc = async (requests) => requests.map(([method]) => {
    if (method === "getblockchaininfo") {
      return { chain: "main", blocks: 1, headers: 2, initialblockdownload: true };
    }
    return { subversion: "/BI3LYX:32.1.0/" };
  });
  await assert.rejects(() => generateMainnetFilterCheckpointCandidate({
    height: 1,
    rpcBatch: syncingRpc,
  }), /fully synchronized/u);

  const wrongGenesisRpc = mockRpc({ badGenesisFilter: true });
  await assert.rejects(() => generateMainnetFilterCheckpointCandidate({
    height: 1,
    rpcBatch: wrongGenesisRpc.rpcBatch.bind(wrongGenesisRpc),
  }), /genesis basic filter/u);

  const changedTipRpc = mockRpc({ changedTip: true });
  await assert.rejects(() => generateMainnetFilterCheckpointCandidate({
    height: 1,
    rpcBatch: changedTipRpc.rpcBatch.bind(changedTipRpc),
  }), /chain changed/u);
});

test("rejects non-BI3LYX or non-Mainnet RPC data", async () => {
  await assert.rejects(() => generateMainnetFilterCheckpointCandidate({
    height: 0,
    rpcBatch: async () => [
      { chain: "regtest", blocks: 0, headers: 0, initialblockdownload: false },
      { subversion: "/BI3LYX:32.1.0/" },
    ],
  }), /fully synchronized/u);
  await assert.rejects(() => generateMainnetFilterCheckpointCandidate({
    height: 0,
    rpcBatch: async () => [
      { chain: "main", blocks: 0, headers: 0, initialblockdownload: false, bestblockhash: genesis.blockHash },
      { subversion: "/Bitcoin Core:32.1.0/" },
    ],
  }), /did not identify itself as BI3LYX/u);
});

test("checkpoint RPC credentials can only be sent to a loopback HTTP endpoint", () => {
  assert.equal(validateCheckpointRpcUrl("http://127.0.0.1:19332/").hostname, "127.0.0.1");
  assert.throws(() => validateCheckpointRpcUrl("http://node.example:19332/"), /loopback/u);
  assert.throws(() => validateCheckpointRpcUrl("https://127.0.0.1:19332/"), /loopback/u);
  assert.throws(() => validateCheckpointRpcUrl("http://user:pass@127.0.0.1:19332/"), /loopback/u);
});
