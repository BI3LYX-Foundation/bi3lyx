import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeBasicFilterHash,
  computeBasicFilterHeader,
  decodeBasicFilter,
} from "../compact-filters.js";
import { BI3HeaderChain } from "../header-chain.js";
import { BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT } from "../trusted-filter-checkpoints.js";

test("recomputes the BI3LYX Mainnet genesis compact-filter checkpoint", () => {
  const checkpoint = BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT;
  const chain = new BI3HeaderChain("main");
  assert.equal(chain.getHash(checkpoint.height), checkpoint.blockHash);
  assert.equal(
    computeBasicFilterHash(Buffer.from(checkpoint.filterHex, "hex")),
    checkpoint.filterHash,
  );
  assert.equal(
    computeBasicFilterHeader(checkpoint.filterHash, "00".repeat(32)),
    checkpoint.filterHeader,
  );
  assert.equal(decodeBasicFilter(Buffer.from(checkpoint.filterHex, "hex")).count, 1);
});
