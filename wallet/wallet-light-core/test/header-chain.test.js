import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { BI3HeaderChain, calculateASERTBits } from "../header-chain.js";

function hash256(data) {
  const first = createHash("sha256").update(data).digest();
  return createHash("sha256").update(first).digest();
}

function mineRegtestHeader(parentHash, time, marker) {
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
      return Buffer.from(header);
    }
  }
  throw new Error("Unable to mine the synthetic Regtest header");
}

test("initializes only with the compiled BI3LYX Mainnet and Regtest genesis headers", () => {
  const main = new BI3HeaderChain("main");
  assert.equal(main.height, 0);
  assert.equal(main.tipHash, "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8");

  const regtest = new BI3HeaderChain("regtest");
  assert.equal(regtest.height, 0);
  assert.equal(regtest.tipHash, "0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206");
});

test("matches the Core ASERT negative-rounding and saturation vectors", () => {
  const options = {
    powLimit: BigInt("0x00000000ffffffffffffffffffffffffffffffffffffffffffffffffffffffff"),
    halfLife: 172800,
    anchorHeight: 1,
    targetSpacing: 600,
  };
  assert.equal(calculateASERTBits({
    height: 2,
    time: 0,
    anchorBits: 0x1d00ffff,
    anchorParentTime: 0,
    ...options,
  }), 0x1d00fec5);
  assert.equal(calculateASERTBits({
    height: 2,
    time: 174000,
    anchorBits: 0x01010000,
    anchorParentTime: 0,
    ...options,
  }), 0x01020000);
  assert.equal(calculateASERTBits({
    height: 100000,
    time: 0,
    anchorBits: 0x1d00ffff,
    anchorParentTime: 0,
    ...options,
  }), 0x01010000);
  assert.equal(calculateASERTBits({
    height: 2,
    time: 0xffffffff,
    anchorBits: 0x1d00ffff,
    anchorParentTime: 0,
    ...options,
  }), 0x1d00ffff);
});

test("rejects malformed or wrong-network header extensions without appending partial batches", () => {
  const chain = new BI3HeaderChain("regtest");
  const valid = mineRegtestHeader(chain.tipHash, chain.getHeaderBytes(0).readUInt32LE(68) + 1, 1);
  assert.throws(() => chain.addHeaders([valid, Buffer.alloc(80)]), /unknown parent/u);
  assert.equal(chain.height, 0);
  assert.throws(() => new BI3HeaderChain("testnet"), /Unsupported/u);
});

test("selects the branch with the most accumulated work and reports a reorganization", () => {
  const chain = new BI3HeaderChain("regtest");
  const genesisTime = chain.getHeaderBytes(0).readUInt32LE(68);
  const mainHeader = mineRegtestHeader(chain.tipHash, genesisTime + 1, 1);
  chain.addHeaders([mainHeader], { now: 2_000_000_000 });
  const originalTip = chain.tipHash;

  const forkOne = mineRegtestHeader(chain.getHash(0), genesisTime + 2, 2);
  const forkOneHash = Buffer.from(hash256(forkOne)).reverse().toString("hex");
  chain.addHeaders([forkOne], { now: 2_000_000_000 });
  assert.equal(chain.tipHash, originalTip, "equal work does not cause a needless tip switch");

  const forkTwo = mineRegtestHeader(forkOneHash, genesisTime + 3, 3);
  const forkTwoHash = Buffer.from(hash256(forkTwo)).reverse().toString("hex");
  const result = chain.addHeaders([forkTwo], { now: 2_000_000_000 });
  assert.equal(result.tipHash, forkTwoHash);
  assert.equal(result.reorganization.forkHeight, 0);
  assert.deepEqual(result.reorganization.disconnected, [originalTip]);
  assert.deepEqual(result.reorganization.connected, [forkOneHash, forkTwoHash]);
  assert.equal(chain.getHash(1), forkOneHash);

  const restored = BI3HeaderChain.fromHeaders("regtest", chain.exportHeaders(), {
    now: 2_000_000_000,
  });
  assert.equal(restored.tipHash, forkTwoHash);
  assert.equal(restored.chainWork, chain.chainWork);
  assert.deepEqual(restored.exportHeaders(), chain.exportHeaders());
});
