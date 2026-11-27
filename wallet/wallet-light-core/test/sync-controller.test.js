import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  BI3HeaderChain,
  BI3LightClientSyncController,
  LightWalletLedger,
  BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT,
  computeBasicFilterHash,
  computeBasicFilterHeader,
} from "../index.js";

function hash256(data) {
  const first = createHash("sha256").update(data).digest();
  return createHash("sha256").update(first).digest();
}

function mineHeader(parentHash, time, marker) {
  const header = Buffer.alloc(80);
  header.writeInt32LE(1, 0);
  Buffer.from(parentHash, "hex").reverse().copy(header, 4);
  Buffer.alloc(32, marker).copy(header, 36);
  header.writeUInt32LE(time, 68);
  header.writeUInt32LE(0x207fffff, 72);
  const target = BigInt("0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff");
  for (let nonce = 0; nonce <= 0xffffffff; nonce++) {
    header.writeUInt32LE(nonce, 76);
    if (BigInt(`0x${Buffer.from(hash256(header)).reverse().toString("hex")}`) <= target) {
      return header;
    }
  }
  throw new Error("Unable to mine the synthetic Regtest header");
}

function displayHash(header) {
  return Buffer.from(hash256(header)).reverse().toString("hex");
}

const walletScripts = [Buffer.from(`0014${"22".repeat(20)}`, "hex")];

function makePeer(headers = []) {
  let pendingHeaders = [...headers];
  return {
    remoteVersion: Object.freeze({ version: 70016, services: 72n }),
    onDisconnect() {},
    close() {},
    async getBlockHeaders() {
      const result = pendingHeaders;
      pendingHeaders = [];
      return result;
    },
    async getBasicFilters({ blockHashes }) {
      return blockHashes.map((blockHash) => ({
        blockHash,
        encodedFilter: Buffer.from([0]),
      }));
    },
  };
}

function makeManager(peer, getBasicFilterHeadersQuorum = async () => {
  throw new Error("No filter checkpoint should be requested");
}) {
  return {
    getPeers: () => [{ host: "peer.example", port: 19333, operatorId: "test-operator", peer }],
    getBasicFilterHeadersQuorum,
  };
}

function regtestAnchor(headerChain) {
  return {
    height: 0,
    blockHash: headerChain.getHash(0),
    filterHeader: "11".repeat(32),
    source: "synthetic test checkpoint",
  };
}

test("syncs headers and scans filters only through a configured trusted checkpoint", async () => {
  const chain = new BI3HeaderChain("regtest");
  const genesisTime = chain.getHeaderBytes(0).readUInt32LE(68);
  const header = mineHeader(chain.tipHash, genesisTime + 1, 1);
  const blockHash = displayHash(header);
  const anchor = regtestAnchor(chain);
  const filterHex = "00";
  const filterHash = computeBasicFilterHash(Buffer.from(filterHex, "hex"));
  const stopFilterHeader = computeBasicFilterHeader(filterHash, anchor.filterHeader);
  let quorumCalls = 0;
  const peer = makePeer([header]);
  const manager = makeManager(peer, async (request) => {
    quorumCalls++;
    assert.equal(request.startHeight, 1);
    assert.equal(request.stopHeight, 1);
    assert.equal(request.stopHash, blockHash);
    assert.equal(request.expectedPreviousHeader, anchor.filterHeader);
    assert.equal(request.expectedStopHeader, stopFilterHeader);
    return {
      anchored: true,
      filterHashes: [filterHash],
      computedStopHeader: stopFilterHeader,
    };
  });
  const ledger = new LightWalletLedger({ headerChain: chain, scripts: walletScripts });
  const controller = new BI3LightClientSyncController({
    network: "regtest",
    peerManager: manager,
    headerChain: chain,
    ledger,
    scripts: walletScripts,
    trustedFilterCheckpoints: [
      anchor,
      { height: 1, blockHash, filterHeader: stopFilterHeader, source: "test Core oracle" },
    ],
  });

  const result = await controller.syncOnce();
  assert.equal(result.headerHeight, 1);
  assert.equal(result.scannedHeight, 1);
  assert.equal(result.filterHeight, 1);
  assert.equal(result.awaitingTrustedFilterCheckpoint, false);
  assert.equal(quorumCalls, 1);
  assert.equal(controller.getFilterRecords()[0].filterHash, filterHash);
  assert.equal(controller.ledger.getBalanceSats(), 0n);
});

test("does not treat uncheckpointed peer filter commitments as sufficient to scan", async () => {
  const chain = new BI3HeaderChain("regtest");
  const genesisTime = chain.getHeaderBytes(0).readUInt32LE(68);
  const header = mineHeader(chain.tipHash, genesisTime + 1, 2);
  const anchor = regtestAnchor(chain);
  const controller = new BI3LightClientSyncController({
    network: "regtest",
    peerManager: makeManager(makePeer([header])),
    scripts: walletScripts,
    trustedFilterCheckpoints: [anchor],
  });

  const result = await controller.syncOnce();
  assert.equal(result.headerHeight, 1);
  assert.equal(result.filterHeight, 0);
  assert.equal(result.scannedHeight, 0);
  assert.equal(result.awaitingTrustedFilterCheckpoint, true);
  assert.equal(result.nextTrustedCheckpoint, null);
});

test("Mainnet sync rejects caller-supplied checkpoints beyond compiled Genesis", () => {
  const chain = new BI3HeaderChain("main");
  assert.throws(() => new BI3LightClientSyncController({
    network: "main",
    peerManager: makeManager(makePeer()),
    headerChain: chain,
    scripts: walletScripts,
    trustedFilterCheckpoints: [
      BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT,
      {
        height: 1000,
        blockHash: "11".repeat(32),
        filterHeader: "22".repeat(32),
        source: "untrusted caller",
      },
    ],
  }), /authenticated wallet release/u);
});

test("rolls the wallet ledger back to the common ancestor after a higher-work reorganization", async () => {
  const chain = new BI3HeaderChain("regtest");
  const genesisTime = chain.getHeaderBytes(0).readUInt32LE(68);
  const first = mineHeader(chain.tipHash, genesisTime + 1, 3);
  chain.addHeaders([first]);
  const second = mineHeader(displayHash(first), genesisTime + 2, 4);
  chain.addHeaders([second]);
  const ledger = new LightWalletLedger({ headerChain: chain, scripts: walletScripts });
  ledger.advanceHeight(1);
  ledger.advanceHeight(2);
  const alternativeOne = mineHeader(chain.getHash(0), genesisTime + 3, 5);
  const alternativeTwo = mineHeader(displayHash(alternativeOne), genesisTime + 4, 6);
  const alternativeThree = mineHeader(displayHash(alternativeTwo), genesisTime + 5, 7);
  const controller = new BI3LightClientSyncController({
    network: "regtest",
    peerManager: makeManager(makePeer([alternativeOne, alternativeTwo, alternativeThree])),
    headerChain: chain,
    ledger,
    scripts: walletScripts,
    trustedFilterCheckpoints: [regtestAnchor(new BI3HeaderChain("regtest"))],
  });

  await controller.syncOnce();
  assert.equal(chain.height, 3);
  assert.equal(chain.tipHash, displayHash(alternativeThree));
  assert.equal(ledger.scannedHeight, 0);
});
