import assert from "node:assert/strict";
import { test } from "node:test";
import { computeBasicFilterHeader } from "../compact-filters.js";
import { verifyFilterHeaderQuorum } from "../filter-quorum.js";

const stopHash = "12".repeat(32);
const previousHeader = "34".repeat(32);
const filterHashes = ["56".repeat(32), "78".repeat(32)];
const computedStopHeader = filterHashes.reduce(
  (header, filterHash) => computeBasicFilterHeader(filterHash, header),
  previousHeader,
);

function response(peerId, hashes = filterHashes) {
  const tip = hashes.reduce(
    (header, filterHash) => computeBasicFilterHeader(filterHash, header),
    previousHeader,
  );
  return {
    peerId,
    operatorId: peerId,
    filterHeaders: {
      stopHash,
      previousHeader,
      filterHashes: hashes,
      computedStopHeader: tip,
      commitmentVerified: false,
    },
  };
}

test("accepts a strict majority of distinct configured operators with identical filter commitments", () => {
  const result = verifyFilterHeaderQuorum({
    responses: [response("a:19333"), response("b:19333"), response("c:19333")],
  });
  assert.equal(result.computedStopHeader, computedStopHeader);
  assert.equal(result.anchored, false);
  assert.deepEqual(result.peerIds, ["a:19333", "b:19333", "c:19333"]);
  assert.deepEqual(result.operatorIds, ["a:19333", "b:19333", "c:19333"]);
});

test("rejects duplicate endpoints, a tied split, and malformed peer commitments", () => {
  assert.throws(() => verifyFilterHeaderQuorum({
    responses: [response("same:19333"), response("same:19333")],
  }), /duplicate/u);
  const sameOperator = response("other-endpoint:19333");
  sameOperator.operatorId = "same-operator";
  const knownOperator = response("first-endpoint:19333");
  knownOperator.operatorId = "same-operator";
  assert.throws(() => verifyFilterHeaderQuorum({
    responses: [knownOperator, sameOperator],
  }), /duplicate/u);
  assert.throws(() => verifyFilterHeaderQuorum({
    responses: [
      response("a:19333"),
      response("b:19333"),
      response("c:19333", ["90".repeat(32)]),
      response("d:19333", ["90".repeat(32)]),
    ],
  }), /strict filter-header majority/u);
  const invalid = response("bad:19333");
  invalid.filterHeaders.computedStopHeader = "00".repeat(32);
  assert.throws(() => verifyFilterHeaderQuorum({
    responses: [response("a:19333"), invalid],
  }), /invalid filter-header chain/u);
});
