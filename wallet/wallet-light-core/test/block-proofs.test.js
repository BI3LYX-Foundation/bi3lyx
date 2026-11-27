import assert from "node:assert/strict";
import { test } from "node:test";
import * as bitcoin from "bitcoinjs-lib";
import { verifyBlockPayload } from "../block-proofs.js";

function makeCoinbaseBlock() {
  const transaction = new bitcoin.Transaction();
  transaction.addInput(Buffer.alloc(32), 0xffffffff, 0xffffffff, Buffer.from([1, 1]));
  transaction.addOutput(Buffer.from([0x51]), 50n * 100_000_000n);
  const header = Buffer.alloc(80);
  Buffer.from(transaction.getHash(false)).copy(header, 36);
  return {
    header,
    payload: Buffer.concat([header, Buffer.from([1]), Buffer.from(transaction.toBuffer())]),
  };
}

test("verifies block transaction serialization, coinbase placement, header identity and Merkle root", () => {
  const { header, payload } = makeCoinbaseBlock();
  const block = verifyBlockPayload(payload, header);
  assert.equal(block.transactions.length, 1);
  assert.equal(block.transactions[0].outs[0].value, 50n * 100_000_000n);
  assert.equal(block.header.length, 80);
});

test("rejects a block whose transaction no longer matches the header Merkle root", () => {
  const { header, payload } = makeCoinbaseBlock();
  const corrupted = Buffer.from(payload);
  corrupted[corrupted.length - 1] ^= 1;
  assert.throws(() => verifyBlockPayload(corrupted, header), /Merkle root/u);
});

test("rejects mismatched headers, trailing bytes, and payloads without a coinbase", () => {
  const { header, payload } = makeCoinbaseBlock();
  const wrongHeader = Buffer.from(header);
  wrongHeader[0] ^= 1;
  assert.throws(() => verifyBlockPayload(payload, wrongHeader), /differs/u);
  assert.throws(() => verifyBlockPayload(Buffer.concat([payload, Buffer.from([0])]), header), /trailing/u);

  const nonCoinbase = new bitcoin.Transaction();
  nonCoinbase.addInput(Buffer.alloc(32, 1), 0, 0xffffffff);
  nonCoinbase.addOutput(Buffer.from([0x51]), 1n);
  const invalidHeader = Buffer.alloc(80);
  Buffer.from(nonCoinbase.getHash(false)).copy(invalidHeader, 36);
  const invalidPayload = Buffer.concat([invalidHeader, Buffer.from([1]), Buffer.from(nonCoinbase.toBuffer())]);
  assert.throws(() => verifyBlockPayload(invalidPayload, invalidHeader), /coinbase/u);
});
