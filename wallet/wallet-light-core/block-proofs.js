import { createHash } from "node:crypto";
import * as bitcoin from "bitcoinjs-lib";

const MAX_BLOCK_BYTES = 4 * 1024 * 1024;
const MAX_BLOCK_TRANSACTIONS = 100_000;

function hash256(data) {
  return createHash("sha256").update(createHash("sha256").update(data).digest()).digest();
}

function readCompactSize(data, offset) {
  if (offset >= data.length) throw new Error("Truncated block transaction count");
  const prefix = data[offset];
  if (prefix < 0xfd) return { value: prefix, size: 1 };
  const width = prefix === 0xfd ? 2 : prefix === 0xfe ? 4 : 8;
  if (offset + 1 + width > data.length) throw new Error("Truncated block CompactSize");
  let value = 0n;
  for (let i = width; i > 0; i--) value = (value << 8n) | BigInt(data[offset + i]);
  if ((width === 2 && value < 0xfdn) ||
      (width === 4 && value <= 0xffffn) ||
      (width === 8 && value <= 0xffffffffn)) {
    throw new Error("Non-canonical CompactSize in block");
  }
  if (value > BigInt(MAX_BLOCK_TRANSACTIONS)) throw new RangeError("Block transaction count exceeds safety limit");
  return { value: Number(value), size: width + 1 };
}

function merkleRoot(transactions) {
  let level = transactions.map((transaction) => Buffer.from(transaction.getHash(false)));
  if (level.length === 0) throw new Error("Block contains no transactions");
  let mutated = false;
  while (level.length > 1) {
    for (let i = 0; i + 1 < level.length; i += 2) {
      if (level[i].equals(level[i + 1])) mutated = true;
    }
    if (level.length % 2 !== 0) level.push(level.at(-1));
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(hash256(Buffer.concat([level[i], level[i + 1]])));
    }
    level = next;
  }
  if (mutated) throw new Error("Block transaction Merkle tree is mutated");
  return level[0];
}

export function verifyBlockPayload(payload, expectedHeader) {
  if (!(payload instanceof Uint8Array) || payload.length < 81 || payload.length > MAX_BLOCK_BYTES) {
    throw new RangeError("Block payload size is invalid");
  }
  if (!(expectedHeader instanceof Uint8Array) || expectedHeader.length !== 80) {
    throw new TypeError("Expected validated block header must be 80 bytes");
  }
  const rawBlock = Buffer.from(payload);
  const header = rawBlock.subarray(0, 80);
  if (!header.equals(Buffer.from(expectedHeader))) {
    throw new Error("Downloaded block header differs from the independently validated header");
  }
  const blockHash = Buffer.from(hash256(header)).reverse().toString("hex");
  const transactionCount = readCompactSize(rawBlock, 80);
  if (transactionCount.value === 0) throw new Error("Block contains no transactions");
  let offset = 80 + transactionCount.size;
  const transactions = [];
  for (let index = 0; index < transactionCount.value; index++) {
    if (offset >= rawBlock.length) throw new Error("Block transaction data is truncated");
    const transaction = bitcoin.Transaction.fromBuffer(rawBlock.subarray(offset), true);
    const transactionBytes = Buffer.from(transaction.toBuffer());
    if (transactionBytes.length === 0 || offset + transactionBytes.length > rawBlock.length ||
        !transactionBytes.equals(rawBlock.subarray(offset, offset + transactionBytes.length))) {
      throw new Error("Block transaction serialization is invalid");
    }
    transactions.push(transaction);
    offset += transactionBytes.length;
  }
  if (offset !== rawBlock.length) throw new Error("Block contains trailing transaction data");
  if (!transactions[0].isCoinbase() || transactions.slice(1).some((transaction) => transaction.isCoinbase())) {
    throw new Error("Block must contain exactly one first-position coinbase transaction");
  }
  if (!merkleRoot(transactions).equals(header.subarray(36, 68))) {
    throw new Error("Block transactions do not match the header Merkle root");
  }
  return Object.freeze({
    blockHash,
    header: Buffer.from(header),
    payload: Buffer.from(rawBlock),
    transactions: Object.freeze(transactions),
  });
}
