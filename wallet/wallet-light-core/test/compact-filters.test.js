import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeBasicFilterHash,
  computeBasicFilterHeader,
  decodeBasicFilter,
  matchBasicFilter,
  verifyBasicFilterHeaderChain,
} from "../compact-filters.js";

const GENESIS_BLOCK_HASH =
  "000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943";
const GENESIS_FILTER = Buffer.from("019dfca8", "hex");
const GENESIS_FILTER_HEADER =
  "21584579b7eb08997773e5aeff3a7f932700042d0ed2a6129012b7d7ae81b750";
const GENESIS_OUTPUT_SCRIPT = Buffer.from(
  "4104678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5fac",
  "hex",
);

test("decodes and matches the Core BIP158 basic-filter genesis vector", () => {
  const decoded = decodeBasicFilter(GENESIS_FILTER);
  assert.equal(decoded.count, 1);
  assert.equal(decoded.values.length, 1);
  assert.equal(
    matchBasicFilter({
      blockHash: GENESIS_BLOCK_HASH,
      encodedFilter: GENESIS_FILTER,
      scripts: [GENESIS_OUTPUT_SCRIPT],
    }),
    true,
  );
  assert.equal(
    matchBasicFilter({
      blockHash: GENESIS_BLOCK_HASH,
      encodedFilter: GENESIS_FILTER,
      scripts: [Buffer.from("6a", "hex")],
    }),
    false,
  );
});

test("reconstructs the BIP157 filter-header commitment and rejects a modified chain", () => {
  const filterHash = computeBasicFilterHash(GENESIS_FILTER);
  const previousHeader = "00".repeat(32);
  assert.equal(computeBasicFilterHeader(filterHash, previousHeader), GENESIS_FILTER_HEADER);
  assert.equal(
    verifyBasicFilterHeaderChain({
      previousHeader,
      filterHashes: [filterHash],
      expectedHeader: GENESIS_FILTER_HEADER,
    }),
    true,
  );
  assert.equal(
    verifyBasicFilterHeaderChain({
      previousHeader,
      filterHashes: [filterHash],
      expectedHeader: "00".repeat(32),
    }),
    false,
  );
});

test("rejects malformed, truncated, non-canonical and oversized basic filters", () => {
  assert.deepEqual(decodeBasicFilter(Buffer.from([0])), { count: 0, values: [] });
  assert.throws(() => decodeBasicFilter(Buffer.alloc(0)), /size/u);
  assert.throws(() => decodeBasicFilter(Buffer.from([1])), /cannot contain/u);
  assert.throws(() => decodeBasicFilter(Buffer.from([0, 0])), /trailing/u);
  assert.throws(
    () => decodeBasicFilter(Buffer.from([0xfd, 1, 0])),
    /Non-canonical/u,
  );
});
