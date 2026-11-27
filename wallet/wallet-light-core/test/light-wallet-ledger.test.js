import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import * as bitcoin from "bitcoinjs-lib";
import { LightWalletLedger } from "../light-wallet-ledger.js";

function hash256(data) {
  const first = createHash("sha256").update(data).digest();
  return createHash("sha256").update(first).digest();
}

function makeBlock(transactions) {
  let level = transactions.map((transaction) => Buffer.from(transaction.getHash(false)));
  while (level.length > 1) {
    if (level.length % 2 !== 0) level.push(level.at(-1));
    const next = [];
    for (let index = 0; index < level.length; index += 2) {
      next.push(hash256(Buffer.concat([level[index], level[index + 1]])));
    }
    level = next;
  }
  const header = Buffer.alloc(80);
  level[0].copy(header, 36);
  const payload = Buffer.concat([
    header,
    Buffer.from([transactions.length]),
    ...transactions.map((transaction) => Buffer.from(transaction.toBuffer())),
  ]);
  return { header, payload };
}

function coinbase(outputScript, valueSats) {
  const transaction = new bitcoin.Transaction();
  transaction.addInput(Buffer.alloc(32), 0xffffffff, 0xffffffff, Buffer.from([1, 1]));
  transaction.addOutput(outputScript, valueSats);
  return transaction;
}

test("tracks received and spent wallet outputs from sequential Merkle-verified blocks", () => {
  const receiveScript = Buffer.from([0x00, 0x14, ...Buffer.alloc(20, 1)]);
  const changeScript = Buffer.from([0x00, 0x14, ...Buffer.alloc(20, 2)]);
  const firstCoinbase = coinbase(receiveScript, 5_000_000_000n);
  const firstBlock = makeBlock([firstCoinbase]);

  const walletSpend = new bitcoin.Transaction();
  walletSpend.addInput(Buffer.from(firstCoinbase.getId(), "hex").reverse(), 0);
  walletSpend.addOutput(changeScript, 4_999_999_000n);
  const secondBlock = makeBlock([coinbase(Buffer.from([0x51]), 5_000_000_000n), walletSpend]);

  const headers = new Map([[1, firstBlock.header], [2, secondBlock.header]]);
  const headerChain = {
    height: 2,
    getHash(height) {
      const header = headers.get(height);
      if (!header) throw new RangeError("Unknown synthetic header");
      return hash256(header).reverse().toString("hex");
    },
    getHeaderBytes(height) {
      const header = headers.get(height);
      if (!header) throw new RangeError("Unknown synthetic header");
      return header;
    },
  };
  const ledger = new LightWalletLedger({
    headerChain,
    scripts: [receiveScript, changeScript],
    coinbaseMaturity: 1,
  });

  ledger.applyBlockPayload(1, firstBlock.payload);
  assert.equal(ledger.getBalanceSats(), 5_000_000_000n);
  ledger.applyBlockPayload(2, secondBlock.payload);
  assert.equal(ledger.getBalanceSats(), 4_999_999_000n);
  assert.deepEqual(ledger.getUtxos().map(({ scriptPubKey, valueSats }) => ({ scriptPubKey, valueSats })), [{
    scriptPubKey: changeScript.toString("hex"),
    valueSats: 4_999_999_000n,
  }]);
  assert.equal(ledger.getHistory().at(-1).netSats, -1_000n);
  assert.throws(() => ledger.advanceHeight(4), /in order/u);
  assert.equal(ledger.scannedHeight, 2);

  const restoredLedger = new LightWalletLedger({
    headerChain,
    scripts: [receiveScript, changeScript],
    coinbaseMaturity: 1,
  }).restoreState(ledger.exportState());
  assert.equal(restoredLedger.getBalanceSats(), ledger.getBalanceSats());
  assert.deepEqual(restoredLedger.getHistory(), ledger.getHistory());
  const corrupted = JSON.parse(JSON.stringify(ledger.exportState()));
  corrupted.history[0].netSats = "1";
  assert.throws(() => new LightWalletLedger({
    headerChain,
    scripts: [receiveScript, changeScript],
    coinbaseMaturity: 1,
  }).restoreState(corrupted), /do not balance/u);

  headerChain.height = 1;
  restoredLedger.rollbackTo(1);
  assert.equal(restoredLedger.scannedHeight, 1);
  assert.equal(restoredLedger.getBalanceSats(), 5_000_000_000n);
  assert.equal(restoredLedger.getHistory().length, 1);

  const secondSpend = new bitcoin.Transaction();
  secondSpend.addInput(Buffer.from(firstCoinbase.getId(), "hex").reverse(), 0);
  secondSpend.addOutput(changeScript, 4_999_998_000n);
  const doubleSpendBlock = makeBlock([
    coinbase(Buffer.from([0x51]), 5_000_000_000n),
    walletSpend,
    secondSpend,
  ]);
  headers.set(2, doubleSpendBlock.header);
  headerChain.height = 2;
  assert.throws(() => restoredLedger.applyBlockPayload(2, doubleSpendBlock.payload), /second spend/u);
  assert.equal(restoredLedger.scannedHeight, 1);
  assert.equal(restoredLedger.getBalanceSats(), 5_000_000_000n);
});

test("retains and validates the previous transaction for BIP44 P2PKH UTXOs", () => {
  const receiveScript = Buffer.from(`76a914${"31".repeat(20)}88ac`, "hex");
  const reward = coinbase(receiveScript, 5_000_000_000n);
  const block = makeBlock([reward]);
  const headerChain = {
    height: 1,
    getHash(height) {
      if (height !== 1) throw new RangeError("Unknown synthetic header");
      return hash256(block.header).reverse().toString("hex");
    },
    getHeaderBytes(height) {
      if (height !== 1) throw new RangeError("Unknown synthetic header");
      return block.header;
    },
  };
  const ledger = new LightWalletLedger({
    headerChain,
    scripts: [receiveScript],
  });
  ledger.applyBlockPayload(1, block.payload);
  const utxo = ledger.getUtxos()[0];
  assert.equal(utxo.nonWitnessUtxo, reward.toHex());

  const restored = new LightWalletLedger({
    headerChain,
    scripts: [receiveScript],
  }).restoreState(ledger.exportState());
  assert.equal(restored.getUtxos()[0].nonWitnessUtxo, reward.toHex());

  const corrupt = JSON.parse(JSON.stringify(ledger.exportState()));
  corrupt.utxos[0].nonWitnessUtxo = new bitcoin.Transaction().toHex();
  assert.throws(() => new LightWalletLedger({
    headerChain,
    scripts: [receiveScript],
  }).restoreState(corrupt), /previous transaction does not match/u);
});
