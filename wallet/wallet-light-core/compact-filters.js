import { createHash } from "node:crypto";

const BASIC_FILTER_P = 19;
const BASIC_FILTER_M = 784931n;
const MAX_FILTER_BYTES = 4 * 1024 * 1024;
const MAX_FILTER_ELEMENTS = 4_000_000;
const MASK_64 = (1n << 64n) - 1n;
const TWO_64 = 1n << 64n;

function requireBytes(value, name) {
  if (!(value instanceof Uint8Array)) throw new TypeError(`${name} must be bytes`);
  return Buffer.from(value);
}

function hash256(data) {
  return createHash("sha256").update(createHash("sha256").update(data).digest()).digest();
}

function hashDisplayBytes(value, name) {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/iu.test(value)) {
    throw new TypeError(`${name} must be a 32-byte hash in display hex`);
  }
  return Buffer.from(value, "hex").reverse();
}

function readCompactSize(data) {
  if (data.length === 0) throw new Error("Compact filter is missing its element count");
  const prefix = data[0];
  if (prefix < 0xfd) return { count: prefix, size: 1 };
  const size = prefix === 0xfd ? 2 : prefix === 0xfe ? 4 : 8;
  if (data.length < size + 1) throw new Error("Truncated compact filter element count");
  let count = 0n;
  for (let i = size; i > 0; i--) {
    count = (count << 8n) | BigInt(data[i]);
  }
  if ((size === 2 && count < 0xfdn) ||
      (size === 4 && count <= 0xffffn) ||
      (size === 8 && count <= 0xffffffffn)) {
    throw new Error("Non-canonical compact filter element count");
  }
  if (count > BigInt(MAX_FILTER_ELEMENTS)) throw new RangeError("Compact filter has too many elements");
  return { count: Number(count), size: size + 1 };
}

function rotateLeft(value, bits) {
  const shift = BigInt(bits);
  return ((value << shift) | (value >> (64n - shift))) & MASK_64;
}

function sipRound(state) {
  state[0] = (state[0] + state[1]) & MASK_64;
  state[1] = rotateLeft(state[1], 13);
  state[1] ^= state[0];
  state[0] = rotateLeft(state[0], 32);
  state[2] = (state[2] + state[3]) & MASK_64;
  state[3] = rotateLeft(state[3], 16);
  state[3] ^= state[2];
  state[0] = (state[0] + state[3]) & MASK_64;
  state[3] = rotateLeft(state[3], 21);
  state[3] ^= state[0];
  state[2] = (state[2] + state[1]) & MASK_64;
  state[1] = rotateLeft(state[1], 17);
  state[1] ^= state[2];
  state[2] = rotateLeft(state[2], 32);
}

function sipHash24(key, message) {
  const k0 = key.readBigUInt64LE(0);
  const k1 = key.readBigUInt64LE(8);
  const state = [
    0x736f6d6570736575n ^ k0,
    0x646f72616e646f6dn ^ k1,
    0x6c7967656e657261n ^ k0,
    0x7465646279746573n ^ k1,
  ];

  let offset = 0;
  while (offset + 8 <= message.length) {
    const word = message.readBigUInt64LE(offset);
    state[3] ^= word;
    sipRound(state);
    sipRound(state);
    state[0] ^= word;
    offset += 8;
  }

  let tail = BigInt(message.length) << 56n;
  for (let i = 0; offset + i < message.length; i++) {
    tail |= BigInt(message[offset + i]) << BigInt(8 * i);
  }
  state[3] ^= tail;
  sipRound(state);
  sipRound(state);
  state[0] ^= tail;
  state[2] ^= 0xffn;
  sipRound(state);
  sipRound(state);
  sipRound(state);
  sipRound(state);
  return (state[0] ^ state[1] ^ state[2] ^ state[3]) & MASK_64;
}

function readBit(data, state) {
  const byteOffset = state.bitsRead >> 3;
  if (byteOffset >= data.length) throw new Error("Truncated Golomb-Rice compact filter");
  const bitOffset = state.bitsRead & 7;
  state.bitsRead++;
  return (data[byteOffset] >> (7 - bitOffset)) & 1;
}

function readBits(data, state, count) {
  let result = 0n;
  for (let i = 0; i < count; i++) {
    result = (result << 1n) | BigInt(readBit(data, state));
  }
  return result;
}

export function decodeBasicFilter(encodedFilter) {
  const encoded = requireBytes(encodedFilter, "Compact filter");
  if (encoded.length === 0 || encoded.length > MAX_FILTER_BYTES) {
    throw new RangeError("Compact filter size is invalid");
  }
  const { count, size } = readCompactSize(encoded);
  if (count === 0) {
    if (size !== encoded.length) throw new Error("Empty compact filter has trailing data");
    return Object.freeze({ count, values: Object.freeze([]) });
  }

  const bitstream = encoded.subarray(size);
  if (BigInt(bitstream.length) * 8n < BigInt(count) * BigInt(BASIC_FILTER_P + 1)) {
    throw new Error("Compact filter cannot contain its declared number of elements");
  }
  const range = BigInt(count) * BASIC_FILTER_M;
  const maxQuotient = (range - 1n) >> BigInt(BASIC_FILTER_P);
  const state = { bitsRead: 0 };
  const values = [];
  let lastValue = 0n;
  for (let i = 0; i < count; i++) {
    let quotient = 0n;
    while (readBit(bitstream, state) === 1) {
      quotient++;
      if (quotient > maxQuotient) throw new Error("Golomb-Rice value exceeds the filter range");
    }
    const remainder = readBits(bitstream, state, BASIC_FILTER_P);
    const delta = (quotient << BigInt(BASIC_FILTER_P)) | remainder;
    lastValue += delta;
    if (lastValue >= range) throw new Error("Compact filter value exceeds its mapped range");
    values.push(lastValue);
  }

  const consumedBytes = Math.ceil(state.bitsRead / 8);
  if (consumedBytes !== bitstream.length) throw new Error("Compact filter has trailing data");
  return Object.freeze({ count, values: Object.freeze(values) });
}

export function matchBasicFilter({ blockHash, encodedFilter, scripts }) {
  if (!Array.isArray(scripts)) throw new TypeError("Scripts must be an array of byte arrays");
  const { count, values } = decodeBasicFilter(encodedFilter);
  if (count === 0 || scripts.length === 0) return false;
  const key = hashDisplayBytes(blockHash, "Block hash");
  const range = BigInt(count) * BASIC_FILTER_M;
  const queries = new Set();
  for (const script of scripts) {
    const bytes = requireBytes(script, "Script");
    const hash = sipHash24(key, bytes);
    queries.add((hash * range) >> 64n);
  }
  for (const value of values) {
    if (queries.has(value)) return true;
  }
  return false;
}

export function computeBasicFilterHash(encodedFilter) {
  return hash256(requireBytes(encodedFilter, "Compact filter")).reverse().toString("hex");
}

export function computeBasicFilterHeader(filterHash, previousHeader) {
  const filterHashBytes = hashDisplayBytes(filterHash, "Filter hash");
  const previousHeaderBytes = hashDisplayBytes(previousHeader, "Previous filter header");
  return hash256(Buffer.concat([filterHashBytes, previousHeaderBytes])).reverse().toString("hex");
}

export function verifyBasicFilterHeaderChain({ previousHeader, filterHashes, expectedHeader }) {
  if (!Array.isArray(filterHashes)) throw new TypeError("Filter hashes must be an array");
  let header = previousHeader;
  for (const filterHash of filterHashes) {
    header = computeBasicFilterHeader(filterHash, header);
  }
  return header.toLowerCase() === expectedHeader.toLowerCase();
}
