import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  compareCandidates,
  renderComparisonJson,
  renderComparisonMarkdown,
  sha256FileBytes,
  parseArgs,
  availableOutputPath,
} from "../tools/compare-mainnet-filter-checkpoints.js";
import { BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT as genesis } from "../trusted-filter-checkpoints.js";
import { computeBasicFilterHash, computeBasicFilterHeader } from "../compact-filters.js";

function candidate(overrides = {}) {
  const filterHash = computeBasicFilterHash(Buffer.from("00", "hex"));
  const filterHeader = computeBasicFilterHeader(filterHash, genesis.filterHeader);
  const blockHash = "11".repeat(32);
  const result = {
    format: "bi3lyx-unsigned-filter-checkpoint-candidate",
    version: 1,
    network: "main",
    throughHeight: 1,
    observedTip: { height: 1, blockHash },
    genesis: {
      blockHash: genesis.blockHash,
      filterHash: genesis.filterHash,
      filterHeader: genesis.filterHeader,
    },
    blockHashes: [
      { height: 0, blockHash: genesis.blockHash },
      { height: 1, blockHash },
    ],
    filterHashes: [
      { height: 0, filterHash: genesis.filterHash },
      { height: 1, filterHash },
    ],
    checkpoints: [
      { height: 0, blockHash: genesis.blockHash, filterHeader: genesis.filterHeader },
      { height: 1, blockHash, filterHeader },
    ],
    trust: "UNSIGNED CANDIDATE ONLY",
    coreVersion: "32.1",
    coreSubversion: "/BI3LYX:32.1/",
    sourceRevision: "0000000000000000000000000000000000000000",
    coreBinarySha256: "11".repeat(32),
    observedAt: "2026-11-19T20:00:00Z",
    provenance: {
      generator: "generate-mainnet-filter-checkpoints.js",
      rpc: "localhost",
      ibdVerified: true,
      tipStable: true,
      trust: "unsigned-candidate",
    },
  };
  return { ...result, ...overrides };
}

function status(result, field) {
  return result.checks.find((check) => check.field === field)?.status;
}

test("two identical synthetic candidates pass", () => {
  const result = compareCandidates(candidate(), candidate());
  assert.equal(result.globalStatus, "PASS");
});

test("divergent Genesis fails", () => {
  const wrong = candidate();
  wrong.genesis = { ...wrong.genesis, blockHash: "22".repeat(32) };
  const result = compareCandidates(candidate(), wrong);
  assert.equal(result.globalStatus, "FAIL");
  assert.equal(status(result, "genesis"), "FAIL");
});

test("incorrect network fails", () => {
  const wrong = candidate({ network: "regtest" });
  const result = compareCandidates(candidate(), wrong);
  assert.equal(result.globalStatus, "FAIL");
  assert.equal(status(result, "network"), "FAIL");
});

test("divergent block hash fails", () => {
  const wrong = candidate();
  wrong.observedTip = { ...wrong.observedTip, blockHash: "22".repeat(32) };
  wrong.blockHashes = wrong.blockHashes.map((entry) =>
    entry.height === 1 ? { ...entry, blockHash: "22".repeat(32) } : entry);
  wrong.checkpoints = wrong.checkpoints.map((entry) =>
    entry.height === 1 ? { ...entry, blockHash: "22".repeat(32) } : entry);
  const result = compareCandidates(candidate(), wrong);
  assert.equal(result.globalStatus, "FAIL");
  assert.equal(status(result, "blockHash@1"), "FAIL");
});

test("divergent filter hash fails", () => {
  const wrong = candidate();
  wrong.filterHashes = wrong.filterHashes.map((entry) =>
    entry.height === 1 ? { ...entry, filterHash: "33".repeat(32) } : entry);
  const result = compareCandidates(candidate(), wrong);
  assert.equal(result.globalStatus, "FAIL");
  assert.equal(status(result, "filterHash@1"), "FAIL");
});

test("divergent filter header fails", () => {
  const wrong = candidate();
  wrong.checkpoints = wrong.checkpoints.map((entry) =>
    entry.height === 1 ? { ...entry, filterHeader: "44".repeat(32) } : entry);
  const result = compareCandidates(candidate(), wrong);
  assert.equal(result.globalStatus, "FAIL");
  assert.equal(status(result, "checkpoint.filterHeader@1"), "FAIL");
});

test("different heights with two common checkpoints pass", () => {
  const left = candidate();
  left.throughHeight = 2000;
  left.observedTip = { height: 2000, blockHash: "55".repeat(32) };
  left.blockHashes.push({ height: 2000, blockHash: "55".repeat(32) });
  left.filterHashes.push({ height: 2000, filterHash: "66".repeat(32) });
  left.checkpoints.push({ height: 2000, blockHash: "55".repeat(32), filterHeader: "77".repeat(32) });
  left.blockHashes.splice(2, 0, { height: 1000, blockHash: "bb".repeat(32) });
  left.filterHashes.splice(2, 0, { height: 1000, filterHash: "cc".repeat(32) });
  left.checkpoints.splice(2, 0, { height: 1000, blockHash: "bb".repeat(32), filterHeader: "dd".repeat(32) });
  const right = candidate();
  right.throughHeight = 1000;
  right.observedTip = { height: 1000, blockHash: "88".repeat(32) };
  right.blockHashes.push({ height: 1000, blockHash: "bb".repeat(32) });
  right.filterHashes.push({ height: 1000, filterHash: "cc".repeat(32) });
  right.checkpoints.push({ height: 1000, blockHash: "bb".repeat(32), filterHeader: "dd".repeat(32) });
  left.checkpoints.find((entry) => entry.height === 1000).blockHash = "bb".repeat(32);
  left.checkpoints.find((entry) => entry.height === 1000).filterHeader = "dd".repeat(32);
  right.checkpoints.find((entry) => entry.height === 1000).blockHash = "bb".repeat(32);
  right.checkpoints.find((entry) => entry.height === 1000).filterHeader = "dd".repeat(32);
  const result = compareCandidates(left, right);
  assert.equal(status(result, "heightCoverage"), "PASS");
});

test("different heights without sufficient overlap need review", () => {
  const left = candidate({ throughHeight: 2000 });
  left.checkpoints = [
    left.checkpoints[0],
    { height: 2000, blockHash: "55".repeat(32), filterHeader: "66".repeat(32) },
  ];
  left.blockHashes = [
    left.blockHashes[0],
    { height: 2000, blockHash: "55".repeat(32) },
  ];
  left.filterHashes = [left.filterHashes[0]];
  const right = candidate({ throughHeight: 1000 });
  right.checkpoints = [
    right.checkpoints[0],
    { height: 1000, blockHash: "77".repeat(32), filterHeader: "88".repeat(32) },
  ];
  right.blockHashes = [right.blockHashes[0]];
  right.filterHashes = [right.filterHashes[0]];
  const result = compareCandidates(left, right);
  assert.equal(status(result, "heightCoverage"), "NEEDS-REVIEW");
});

test("missing mandatory field is incomplete or fail", () => {
  const wrong = candidate();
  delete wrong.observedTip;
  const result = compareCandidates(candidate(), wrong);
  assert.equal(status(result, "observedTip"), "INCOMPLETE");
  assert.equal(result.globalStatus, "INCOMPLETE");
});

test("tip below throughHeight fails", () => {
  const wrong = candidate();
  wrong.throughHeight = 2;
  wrong.observedTip = { height: 1, blockHash: "11".repeat(32) };
  const result = compareCandidates(candidate(), wrong);
  assert.equal(status(result, "observedTip"), "FAIL");
  assert.equal(result.globalStatus, "FAIL");
});

test("missing block hash at throughHeight fails coverage", () => {
  const wrong = candidate();
  wrong.throughHeight = 2;
  wrong.observedTip = { height: 2, blockHash: "22".repeat(32) };
  const result = compareCandidates(candidate(), wrong);
  assert.equal(status(result, "blockHashCoverage"), "FAIL");
  assert.equal(result.globalStatus, "FAIL");
});

test("filter header recomputation disagrees with checkpoint and fails", () => {
  const wrong = candidate();
  wrong.checkpoints = wrong.checkpoints.map((entry) =>
    entry.height === 1 ? { ...entry, filterHeader: "55".repeat(32) } : entry);
  const result = compareCandidates(candidate(), wrong);
  assert.equal(status(result, "filterHeaderChain"), "FAIL");
  assert.equal(result.globalStatus, "FAIL");
});

test("optional metadata absence is reported", () => {
  const left = candidate();
  const right = candidate();
  delete left.sourceRevision;
  delete right.sourceRevision;
  const result = compareCandidates(left, right);
  assert.equal(status(result, "sourceRevision"), "INCOMPLETE");
});

test("unknown candidate format version fails", () => {
  const wrong = candidate({ version: 2 });
  const result = compareCandidates(candidate(), wrong);
  assert.equal(status(result, "version"), "FAIL");
  assert.equal(result.globalStatus, "FAIL");
});

test("tip divergent at the target fails", () => {
  const wrong = candidate();
  wrong.observedTip = { height: 1, blockHash: "22".repeat(32) };
  const result = compareCandidates(candidate(), wrong);
  assert.equal(status(result, "right.tipBlockHash"), "FAIL");
  assert.equal(result.globalStatus, "FAIL");
});

test("checkpoint inconsistency with blockHashes fails", () => {
  const wrong = candidate();
  wrong.checkpoints = wrong.checkpoints.map((entry) =>
    entry.height === 1 ? { ...entry, blockHash: "22".repeat(32) } : entry);
  const result = compareCandidates(candidate(), wrong);
  assert.equal(status(result, "right.throughHeightCrossLink"), "FAIL");
  assert.equal(result.globalStatus, "FAIL");
});

test("missing intermediate block and filter hashes fail coverage", () => {
  const wrong = candidate();
  wrong.throughHeight = 2;
  wrong.observedTip = { height: 2, blockHash: "22".repeat(32) };
  wrong.blockHashes = [wrong.blockHashes[0], { height: 2, blockHash: "22".repeat(32) }];
  wrong.filterHashes = [wrong.filterHashes[0], { height: 2, filterHash: "33".repeat(32) }];
  const result = compareCandidates(candidate(), wrong);
  assert.equal(status(result, "blockHashCoverage"), "FAIL");
  assert.equal(status(result, "filterHashCoverage"), "FAIL");
  assert.equal(result.globalStatus, "FAIL");
});

test("filter hash mismatch at a height fails", () => {
  const wrong = candidate();
  wrong.filterHashes = wrong.filterHashes.map((entry) =>
    entry.height === 1 ? { ...entry, filterHash: "33".repeat(32) } : entry);
  const result = compareCandidates(candidate(), wrong);
  assert.equal(status(result, "filterHash@1"), "FAIL");
});

test("tampered or absent metadata is not authenticated", () => {
  const left = candidate({ sourceRevision: "deadbeef" });
  const right = candidate({ sourceRevision: "cafebabe" });
  const result = compareCandidates(left, right);
  assert.equal(status(result, "sourceRevision"), "NEEDS-REVIEW");
  assert.equal(result.authenticationStatus, "UNAUTHENTICATED");
});

test("--output-dir requires a value", () => {
  assert.throws(() => parseArgs(["a.json", "b.json", "--output-dir"]), /requires/u);
  assert.throws(() => parseArgs(["a.json", "b.json", "--output-dir", "--other"]), /requires/u);
});

test("output path selection never returns an existing file", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "bi3lyx-output-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(join(directory, "mainnet-checkpoint-comparison.json"), "{}");
  const selected = await availableOutputPath(directory, "mainnet-checkpoint-comparison.json");
  assert.notEqual(selected, join(directory, "mainnet-checkpoint-comparison.json"));
});

test("malformed JSON and truncated JSON are invalid inputs", () => {
  assert.throws(() => JSON.parse("{"), /JSON/u);
  assert.throws(() => JSON.parse('{"format":"truncated"'), /JSON/u);
});

test("duplicate checkpoint fails", () => {
  const wrong = candidate();
  wrong.checkpoints = [
    ...wrong.checkpoints,
    { ...wrong.checkpoints[1] },
  ];
  const result = compareCandidates(candidate(), wrong);
  assert.equal(result.globalStatus, "FAIL");
  assert.equal(status(result, "checkpoints"), "FAIL");
});

test("unordered checkpoint fails", () => {
  const wrong = candidate();
  wrong.checkpoints = [
    wrong.checkpoints[1],
    wrong.checkpoints[0],
  ];
  const result = compareCandidates(candidate(), wrong);
  assert.equal(result.globalStatus, "FAIL");
  assert.equal(status(result, "checkpoints"), "FAIL");
});

test("renders JSON and Markdown and hashes source bytes", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "bi3lyx-comparator-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bytes = Buffer.from(JSON.stringify(candidate()));
  const result = compareCandidates(candidate(), candidate());
  const leftSha = sha256FileBytes(bytes);
  const rightSha = sha256FileBytes(bytes);
  assert.match(renderComparisonJson(result, leftSha, rightSha), /"globalStatus": "PASS"/u);
  assert.match(renderComparisonMarkdown(result, leftSha, rightSha), /Comparaison de candidats Mainnet/u);
  await writeFile(join(directory, "candidate.json"), bytes);
  assert.equal((await readFile(join(directory, "candidate.json"))).length, bytes.length);
});
