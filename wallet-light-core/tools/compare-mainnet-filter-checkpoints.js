import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  computeBasicFilterHeader,
} from "../compact-filters.js";
import { BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT as GENESIS } from "../trusted-filter-checkpoints.js";

const HASH_PATTERN = /^[0-9a-f]{64}$/iu;
const FORMAT = "bi3lyx-unsigned-filter-checkpoint-candidate";
const SUPPORTED_VERSION = 1;

export function compareCandidates(left, right, { leftName = "candidate-a", rightName = "candidate-b" } = {}) {
  const checks = [];
  let globalStatus = "PASS";

  function add(field, status, message, leftValue = null, rightValue = null) {
    checks.push(Object.freeze({
      field,
      status,
      left: leftValue,
      right: rightValue,
      message,
    }));
  }

  function mark(status) {
    if (status === "FAIL") globalStatus = "FAIL";
    else if (status === "INCOMPLETE" && globalStatus !== "FAIL") globalStatus = "INCOMPLETE";
    else if (status === "NEEDS-REVIEW" && globalStatus === "PASS") globalStatus = "NEEDS-REVIEW";
  }

  if (!left || typeof left !== "object" || Array.isArray(left) ||
      !right || typeof right !== "object" || Array.isArray(right)) {
    add("json", "FAIL", "Both candidates must be JSON objects");
    mark("FAIL");
    return Object.freeze({ globalStatus, checks: Object.freeze(checks) });
  }

  add("trust", typeof left.trust === "string" && typeof right.trust === "string"
    && left.trust.startsWith("UNSIGNED CANDIDATE ONLY")
    && right.trust.startsWith("UNSIGNED CANDIDATE ONLY")
    ? "PASS"
    : "FAIL",
    "Candidates must remain unsigned and must not claim authenticated Mainnet trust",
    left.trust, right.trust);
  mark(checks.at(-1).status);

  add("format", left.format === FORMAT && right.format === FORMAT
    ? (left.format === right.format ? "PASS" : "FAIL")
    : "FAIL",
    "Candidate format must match the unsigned BI3LYX candidate format",
    left.format, right.format);
  mark(checks.at(-1).status);

  add("version", left.version === SUPPORTED_VERSION && right.version === SUPPORTED_VERSION
    ? "PASS"
    : "FAIL",
    `Only candidate format version ${SUPPORTED_VERSION} is supported`,
    left.version, right.version);
  mark(checks.at(-1).status);

  add("network", left.network === "main" && right.network === "main"
    ? (left.network === right.network ? "PASS" : "FAIL")
    : "FAIL",
    "Both candidates must target BI3LYX Mainnet",
    left.network, right.network);
  mark(checks.at(-1).status);

  add("throughHeight", Number.isSafeInteger(left.throughHeight) && Number.isSafeInteger(right.throughHeight)
    ? "PASS"
    : "INCOMPLETE",
    "Target heights must be safe integers",
    left.throughHeight, right.throughHeight);
  mark(checks.at(-1).status);

  const leftTip = left.observedTip;
  const rightTip = right.observedTip;
  const tipValid = (tip) => tip && typeof tip === "object" &&
    Number.isSafeInteger(tip.height) && tip.height >= 0 &&
    typeof tip.blockHash === "string" && HASH_PATTERN.test(tip.blockHash);
  if (!tipValid(leftTip) || !tipValid(rightTip)) {
    add("observedTip", "INCOMPLETE",
      "Observed tip height and block hash must be present",
      leftTip, rightTip);
  } else if ((Number.isSafeInteger(left.throughHeight) && leftTip.height < left.throughHeight) ||
      (Number.isSafeInteger(right.throughHeight) && rightTip.height < right.throughHeight)) {
    add("observedTip", "FAIL",
      "Observed tip height must not be below the declared throughHeight",
      leftTip, rightTip);
  } else if (leftTip.height === left.throughHeight && rightTip.height === right.throughHeight) {
    add("observedTip", "PASS",
      "Observed tip heights cover their declared target heights",
      leftTip, rightTip);
  } else {
    add("observedTip", "NEEDS-REVIEW",
      "Observed tip heights exceed their declared targets and require height coverage",
      leftTip, rightTip);
  }
  mark(checks.at(-1).status);

  const leftGenesis = left.genesis;
  const rightGenesis = right.genesis;
  const genesisValid = (genesis) => genesis && typeof genesis === "object" &&
    typeof genesis.blockHash === "string" && HASH_PATTERN.test(genesis.blockHash) &&
    typeof genesis.filterHash === "string" && HASH_PATTERN.test(genesis.filterHash) &&
    typeof genesis.filterHeader === "string" && HASH_PATTERN.test(genesis.filterHeader);
  if (!genesisValid(leftGenesis) || !genesisValid(rightGenesis)) {
    add("genesis", "INCOMPLETE", "Genesis block and filter commitments are missing",
      leftGenesis, rightGenesis);
  } else {
    const matchGenesis = leftGenesis.blockHash.toLowerCase() === GENESIS.blockHash &&
      leftGenesis.filterHash.toLowerCase() === GENESIS.filterHash &&
      leftGenesis.filterHeader.toLowerCase() === GENESIS.filterHeader &&
      rightGenesis.blockHash.toLowerCase() === GENESIS.blockHash &&
      rightGenesis.filterHash.toLowerCase() === GENESIS.filterHash &&
      rightGenesis.filterHeader.toLowerCase() === GENESIS.filterHeader &&
      leftGenesis.blockHash.toLowerCase() === rightGenesis.blockHash.toLowerCase() &&
      leftGenesis.filterHash.toLowerCase() === rightGenesis.filterHash.toLowerCase() &&
      leftGenesis.filterHeader.toLowerCase() === rightGenesis.filterHeader.toLowerCase();
    add("genesis", matchGenesis ? "PASS" : "FAIL",
      "Genesis block and filter commitments must match the compiled BI3LYX Genesis",
      leftGenesis, rightGenesis);
  }
  mark(checks.at(-1).status);

  function validateHeightHashArray(name, value) {
    if (value === undefined) return { status: "UNKNOWN", values: null };
    if (!Array.isArray(value)) return { status: "INCOMPLETE", values: value };
    const seen = new Set();
    for (const entry of value) {
      if (!entry || typeof entry !== "object" ||
          !Number.isSafeInteger(entry.height) || entry.height < 0) {
        return { status: "FAIL", values: value };
      }
      if (seen.has(entry.height)) return { status: "FAIL", values: value };
      seen.add(entry.height);
      const hashField = name === "blockHashes" ? "blockHash" : "filterHash";
      if (typeof entry[hashField] !== "string" || !HASH_PATTERN.test(entry[hashField])) {
        return { status: "FAIL", values: value };
      }
    }
    const sorted = [...value].sort((a, b) => a.height - b.height);
    if (sorted.some((entry, index) => entry.height !== value[index].height)) {
      return { status: "FAIL", values: value };
    }
    return { status: "PASS", values: value };
  }

  const leftBlocks = validateHeightHashArray("blockHashes", left.blockHashes);
  const rightBlocks = validateHeightHashArray("blockHashes", right.blockHashes);
  if (leftBlocks.status === "FAIL" || rightBlocks.status === "FAIL") {
    add("blockHashes", "FAIL", "Block hash entries must be unique, ordered, and bounded by 64 hex characters",
      leftBlocks.values, rightBlocks.values);
  } else if (leftBlocks.status === "UNKNOWN" || rightBlocks.status === "UNKNOWN") {
    add("blockHashes", "INCOMPLETE", "One or both block hash arrays are absent",
      leftBlocks.values, rightBlocks.values);
  } else {
    add("blockHashes", "PASS", "Block hash arrays are structurally valid",
      leftBlocks.values, rightBlocks.values);
  }
  mark(checks.at(-1).status);

  function validateCoverage(name, candidate, entries, throughHeight) {
    if (!Number.isSafeInteger(throughHeight) || !Array.isArray(entries)) {
      return { status: "INCOMPLETE", message: `${name} coverage cannot be verified` };
    }
    const entriesByHeight = new Map(entries.map((entry) => [entry.height, entry]));
    if (!entriesByHeight.has(0)) {
      return { status: "FAIL", message: `${name} coverage is missing height 0` };
    }
    for (let height = 0; height <= throughHeight; height++) {
      if (!entriesByHeight.has(height)) {
        return { status: "FAIL", message: `${name} coverage is missing height ${height}` };
      }
    }
    return { status: "PASS", message: `${name} coverage is continuous from height 0 through throughHeight ${throughHeight}` };
  }

  if (leftBlocks.status === "PASS" && rightBlocks.status === "PASS") {
    const leftCoverage = validateCoverage("Block hashes", left, left.blockHashes, left.throughHeight);
    const rightCoverage = validateCoverage("Block hashes", right, right.blockHashes, right.throughHeight);
    const status = leftCoverage.status === "FAIL" || rightCoverage.status === "FAIL"
      ? "FAIL"
      : leftCoverage.status === "INCOMPLETE" || rightCoverage.status === "INCOMPLETE"
        ? "INCOMPLETE"
        : "PASS";
    add("blockHashCoverage", status,
      status === "PASS"
        ? "Both block hash arrays cover height 0 and their declared throughHeight"
        : [leftCoverage.message, rightCoverage.message].join("; "),
      leftCoverage, rightCoverage);
    mark(status);

    for (const [name, candidate] of [["left", left], ["right", right]]) {
      const blockMap = new Map(candidate.blockHashes.map((entry) => [entry.height, entry.blockHash]));
      const checkpoint = (candidate.checkpoints ?? []).find((entry) => entry.height === candidate.throughHeight);
      const blockAtTarget = blockMap.get(candidate.throughHeight);
      if (candidate.observedTip &&
          blockMap.has(candidate.observedTip.height) &&
          candidate.observedTip.blockHash.toLowerCase() !==
          blockMap.get(candidate.observedTip.height).toLowerCase()) {
        add(`${name}.tipBlockHash`, "FAIL",
          "Observed tip block hash disagrees with the block hash array",
          candidate.observedTip.blockHash,
          blockMap.get(candidate.observedTip.height));
        mark("FAIL");
      }
      if (checkpoint && blockAtTarget &&
          checkpoint.blockHash.toLowerCase() !== blockAtTarget.toLowerCase()) {
        add(`${name}.throughHeightCrossLink`, "FAIL",
          "Checkpoint block hash disagrees with blockHashes at throughHeight",
          checkpoint.blockHash, blockAtTarget);
        mark("FAIL");
      }
      if (candidate.observedTip && candidate.observedTip.height <= candidate.throughHeight &&
          blockMap.get(candidate.observedTip.height)?.toLowerCase() !== candidate.observedTip.blockHash.toLowerCase()) {
        add(`${name}.tipBlockHash`, "FAIL",
          "Observed tip block hash is missing or disagrees within throughHeight",
          candidate.observedTip.blockHash,
          blockMap.get(candidate.observedTip.height) ?? null);
        mark("FAIL");
      } else if (candidate.observedTip && candidate.observedTip.height > candidate.throughHeight) {
        add(`${name}.tipBlockHash`, "NEEDS-REVIEW",
          "Tip is beyond throughHeight; block array data cannot verify the tip without extension",
          candidate.observedTip.blockHash, null);
        mark("NEEDS-REVIEW");
      }
    }
  }

  const leftFilters = validateHeightHashArray("filterHashes", left.filterHashes);
  const rightFilters = validateHeightHashArray("filterHashes", right.filterHashes);
  if (leftFilters.status === "FAIL" || rightFilters.status === "FAIL") {
    add("filterHashes", "FAIL", "Filter hash entries must be unique, ordered, and 64 hexadecimal characters",
      leftFilters.values, rightFilters.values);
  } else if (leftFilters.status === "UNKNOWN" || rightFilters.status === "UNKNOWN") {
    add("filterHashes", "INCOMPLETE", "Filter hash arrays are absent; raw filters cannot be independently recomputed",
      leftFilters.values, rightFilters.values);
  } else {
    add("filterHashes", "PASS", "Filter hash arrays are structurally valid",
      leftFilters.values, rightFilters.values);
  }
  mark(checks.at(-1).status);

  function validateCheckpoints(value) {
    if (!Array.isArray(value)) return { status: "INCOMPLETE", values: value };
    const seen = new Set();
    for (let index = 0; index < value.length; index++) {
      const checkpoint = value[index];
      if (!checkpoint || !Number.isSafeInteger(checkpoint.height) || checkpoint.height < 0 ||
          typeof checkpoint.blockHash !== "string" || !HASH_PATTERN.test(checkpoint.blockHash) ||
          typeof checkpoint.filterHeader !== "string" || !HASH_PATTERN.test(checkpoint.filterHeader)) {
        return { status: "FAIL", values: value };
      }
      if (seen.has(checkpoint.height)) return { status: "FAIL", values: value };
      seen.add(checkpoint.height);
      if (index > 0 && checkpoint.height <= value[index - 1].height) {
        return { status: "FAIL", values: value };
      }
      if (checkpoint.height === 0 &&
          (checkpoint.blockHash.toLowerCase() !== GENESIS.blockHash ||
           checkpoint.filterHeader.toLowerCase() !== GENESIS.filterHeader)) {
        return { status: "FAIL", values: value };
      }
    }
    if (value[0]?.height !== 0) return { status: "FAIL", values: value };
    return { status: "PASS", values: value };
  }

  const leftCheckpoints = validateCheckpoints(left.checkpoints);
  const rightCheckpoints = validateCheckpoints(right.checkpoints);
  if (leftCheckpoints.status === "FAIL" || rightCheckpoints.status === "FAIL") {
    add("checkpoints", "FAIL", "Checkpoints must start at Genesis, be ordered and contain no duplicates",
      leftCheckpoints.values, rightCheckpoints.values);
  } else if (leftCheckpoints.status === "INCOMPLETE" || rightCheckpoints.status === "INCOMPLETE") {
    add("checkpoints", "INCOMPLETE", "Checkpoints array is missing",
      leftCheckpoints.values, rightCheckpoints.values);
  } else {
    add("checkpoints", "PASS", "Checkpoint sequences are structurally valid",
      leftCheckpoints.values, rightCheckpoints.values);
  }
  mark(checks.at(-1).status);

  if (leftCheckpoints.status === "PASS" && rightCheckpoints.status === "PASS") {
    const leftMap = new Map(left.checkpoints.map((checkpoint) => [checkpoint.height, checkpoint]));
    const rightMap = new Map(right.checkpoints.map((checkpoint) => [checkpoint.height, checkpoint]));
    let common = 0;
    for (const height of new Set([...leftMap.keys()].filter((value) => rightMap.has(value)))) {
      common++;
      const leftCheckpoint = leftMap.get(height);
      const rightCheckpoint = rightMap.get(height);
      if (leftCheckpoint.blockHash.toLowerCase() !== rightCheckpoint.blockHash.toLowerCase()) {
        add(`checkpoint.blockHash@${height}`, "FAIL", "Block hash differs at a common checkpoint",
          leftCheckpoint.blockHash, rightCheckpoint.blockHash);
      } else if (leftCheckpoint.filterHeader.toLowerCase() !== rightCheckpoint.filterHeader.toLowerCase()) {
        add(`checkpoint.filterHeader@${height}`, "FAIL", "Filter header differs at a common checkpoint",
          leftCheckpoint.filterHeader, rightCheckpoint.filterHeader);
      } else {
        add(`checkpoint@${height}`, "PASS", "Block hash and filter header match",
          leftCheckpoint, rightCheckpoint);
      }
      mark(checks.at(-1).status);
    }
    if (left.throughHeight !== right.throughHeight && common < 2) {
      add("heightCoverage", "NEEDS-REVIEW",
        "Different target heights have insufficient overlapping checkpoints",
        left.throughHeight, right.throughHeight);
      mark("NEEDS-REVIEW");
    } else if (left.throughHeight === right.throughHeight || common >= 2) {
      add("heightCoverage", "PASS",
        "Target heights are equal or have sufficient overlapping checkpoints",
        left.throughHeight, right.throughHeight);
      mark("PASS");
    }
  }

  if (leftBlocks.status === "PASS" && rightBlocks.status === "PASS") {
    const leftMap = new Map(left.blockHashes.map((entry) => [entry.height, entry.blockHash]));
    const rightMap = new Map(right.blockHashes.map((entry) => [entry.height, entry.blockHash]));
    let found = false;
    for (const height of new Set([...leftMap.keys()].filter((value) => rightMap.has(value)))) {
      found = true;
      const status = leftMap.get(height).toLowerCase() === rightMap.get(height).toLowerCase()
        ? "PASS" : "FAIL";
      add(`blockHash@${height}`, status,
        status === "PASS" ? "Block hash matches" : "Block hash differs at a common height",
        leftMap.get(height), rightMap.get(height));
      mark(status);
    }
    if (!found) add("blockHashCoverage", "INCOMPLETE", "No common block hashes are available");
  }

  if (leftFilters.status === "PASS" && rightFilters.status === "PASS") {
    const leftMap = new Map(left.filterHashes.map((entry) => [entry.height, entry.filterHash]));
    const rightMap = new Map(right.filterHashes.map((entry) => [entry.height, entry.filterHash]));
    let found = false;
    for (const height of new Set([...leftMap.keys()].filter((value) => rightMap.has(value)))) {
      found = true;
      const status = leftMap.get(height).toLowerCase() === rightMap.get(height).toLowerCase()
        ? "PASS" : "FAIL";
      add(`filterHash@${height}`, status,
        status === "PASS" ? "Filter hash matches" : "Filter hash differs at a common height",
        leftMap.get(height), rightMap.get(height));
      mark(status);
    }
    if (!found) add("filterHashCoverage", "INCOMPLETE", "No common filter hashes are available");

    const leftCoverage = validateCoverage("Filter hashes", left, left.filterHashes, left.throughHeight);
    const rightCoverage = validateCoverage("Filter hashes", right, right.filterHashes, right.throughHeight);
    const coverageStatus = leftCoverage.status === "FAIL" || rightCoverage.status === "FAIL"
        ? "FAIL"
        : leftCoverage.status === "INCOMPLETE" || rightCoverage.status === "INCOMPLETE"
          ? "INCOMPLETE"
          : "PASS";
    add("filterHashCoverage", coverageStatus,
        coverageStatus === "PASS"
          ? "Both filter hash arrays cover height 0 and their declared throughHeight"
          : [leftCoverage.message, rightCoverage.message].join("; "));
    mark(coverageStatus);

    function recomputeFilterHeader(candidate, hashEntries) {
      let previous = "00".repeat(32);
      const checkpointMap = new Map((candidate.checkpoints ?? []).map((checkpoint) => [checkpoint.height, checkpoint]));
      for (const [height, filterHash] of [...hashEntries.entries()].sort((a, b) => a[0] - b[0])) {
        try {
          previous = computeBasicFilterHeader(filterHash, previous);
        } catch {
          return { status: "FAIL", message: "Filter hash cannot be recomputed" };
        }
        if (height === 0) {
          const genesisHeader = candidate.genesis?.filterHeader?.toLowerCase();
          if (!genesisHeader || GENESIS.filterHeader !== genesisHeader || previous !== GENESIS.filterHeader) {
            return { status: "FAIL", message: "Genesis filter header disagrees with recomputation" };
          }
        }
        const checkpoint = checkpointMap.get(height);
        if (checkpoint && checkpoint.filterHeader.toLowerCase() !== previous) {
          return { status: "FAIL", message: `Filter header at height ${height} disagrees with the recomputation` };
        }
      }
      return { status: "PASS", message: "Filter hashes recompute to matching checkpoint filter headers" };
    }

    const leftRecompute = recomputeFilterHeader(left, leftMap);
    const rightRecompute = recomputeFilterHeader(right, rightMap);
    const recomputeStatus = leftRecompute.status === "FAIL" || rightRecompute.status === "FAIL"
      ? "FAIL"
      : "PASS";
    add("filterHeaderChain", recomputeStatus,
      recomputeStatus === "PASS"
        ? "Available filter hashes recompute to matching checkpoint filter headers"
        : [leftRecompute.message, rightRecompute.message].join("; "),
      leftRecompute, rightRecompute);
    mark(recomputeStatus);
  }

  for (const [field, name] of [
    ["coreVersion", "Core version"],
    ["coreSubversion", "Core subversion"],
    ["sourceRevision", "Source revision"],
    ["coreBinarySha256", "Core binary SHA-256"],
    ["observedAt", "Observation time"],
  ]) {
    if (left[field] === undefined && right[field] === undefined) {
      add(field, "INCOMPLETE", `${name} is absent from both candidates`);
      mark("INCOMPLETE");
    } else if (left[field] === undefined || right[field] === undefined) {
      add(field, "NEEDS-REVIEW", `${name} is absent from one candidate`,
        left[field], right[field]);
      mark("NEEDS-REVIEW");
    } else if (left[field] === right[field]) {
      add(field, "PASS", `${name} matches`, left[field], right[field]);
    } else {
      add(field, "NEEDS-REVIEW", `${name} differs`, left[field], right[field]);
      mark("NEEDS-REVIEW");
    }
  }

  if (left.provenance === undefined && right.provenance === undefined) {
    add("provenance", "INCOMPLETE", "Technical provenance is absent from both candidates");
  } else {
    add("provenance", left.provenance && right.provenance ? "PASS" : "NEEDS-REVIEW",
      "Technical provenance presence is reported; operators are not assumed independent",
      left.provenance, right.provenance);
  }

  const statuses = checks.map((check) => check.status);
  globalStatus = statuses.includes("FAIL")
    ? "FAIL"
    : statuses.includes("INCOMPLETE")
      ? "INCOMPLETE"
      : statuses.includes("NEEDS-REVIEW")
        ? "NEEDS-REVIEW"
        : "PASS";

  const cryptographicFields = new Set([
    "trust", "network", "genesis", "blockHashes", "filterHashes", "checkpoints",
    "blockHashCoverage", "filterHashCoverage", "filterHeaderChain",
  ]);
  const cryptographicStatuses = checks
    .filter((check) => cryptographicFields.has(check.field) ||
      check.field.startsWith("checkpoint.") ||
      check.field.startsWith("blockHash@") ||
      check.field.startsWith("filterHash@") ||
      check.field.endsWith(".tipBlockHash") ||
      check.field.endsWith(".throughHeightCrossLink"))
    .map((check) => check.status);
  const cryptographicStatus = cryptographicStatuses.includes("FAIL")
    ? "FAIL"
    : cryptographicStatuses.includes("INCOMPLETE")
      ? "INCOMPLETE"
      : cryptographicStatuses.includes("NEEDS-REVIEW")
        ? "NEEDS-REVIEW"
        : "PASS";

  return Object.freeze({
    globalStatus,
    cryptographicStatus,
    authenticationStatus: "UNAUTHENTICATED",
    leftName,
    rightName,
    checks: Object.freeze(checks),
  });
}

export function sha256FileBytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function renderComparisonJson(result, leftSha, rightSha) {
  return JSON.stringify({
    format: "bi3lyx-mainnet-checkpoint-comparison",
    version: 1,
    globalStatus: result.globalStatus,
    cryptographicStatus: result.cryptographicStatus,
    authenticationStatus: result.authenticationStatus,
    candidates: {
      left: { name: result.leftName, sha256: leftSha },
      right: { name: result.rightName, sha256: rightSha },
    },
    checks: result.checks,
  }, null, 2) + "\n";
}

export function renderComparisonMarkdown(result, leftSha, rightSha) {
  const lines = [
    "# BI3LYX — Comparaison de candidats Mainnet",
    "",
    `**Résultat global :** ${result.globalStatus}`,
    `**Statut cryptographique :** ${result.cryptographicStatus}`,
    `**Authentification :** ${result.authenticationStatus}`,
    "",
    "| Champ | Statut | Candidat gauche | Candidat droit | Message |",
    "|---|---|---|---|---|",
  ];
  for (const check of result.checks) {
    const left = typeof check.left === "string" ? check.left : check.left == null ? "" : JSON.stringify(check.left);
    const right = typeof check.right === "string" ? check.right : check.right == null ? "" : JSON.stringify(check.right);
    lines.push(`| ${check.field} | ${check.status} | ${left.replace(/\|/gu, "\\|")} | ${right.replace(/\|/gu, "\\|")} | ${check.message} |`);
  }
  lines.push("", "## Empreintes des fichiers", "",
    `- **${result.leftName}** : \`${leftSha}\``,
    `- **${result.rightName}** : \`${rightSha}\``,
    "", "**Indépendance des opérateurs :** non vérifiée à partir des fichiers.", "");
  return lines.join("\n");
}

export function parseArgs(argv) {
  const candidates = [];
  let outputDir;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--output-dir" || arg === "-o") {
      const value = argv[index + 1];
      if (!value || value.startsWith("-")) {
        throw new Error("--output-dir requires a non-empty directory value");
      }
      outputDir = value;
      index++;
    } else if (arg.startsWith("--output-dir=")) {
      outputDir = arg.slice("--output-dir=".length);
    } else if (!arg.startsWith("-")) {
      candidates.push(arg);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (candidates.length !== 2) {
    throw new Error("Usage: node tools/compare-mainnet-filter-checkpoints.js candidate-a.json candidate-b.json [--output-dir <dir>]");
  }
  if (outputDir !== undefined && outputDir.length === 0) throw new Error("Output directory must not be empty");
  return { candidates, outputDir };
}

export async function availableOutputPath(directory, filename, protectedPaths = []) {
  await mkdir(directory, { recursive: true });
  const directoryInfo = await lstat(directory);
  if (directoryInfo.isSymbolicLink()) {
    throw new Error("Output directory must not be a symbolic link");
  }
  const realDirectory = await realpath(directory);
  let suffix = 0;
  while (true) {
    const candidateName = suffix === 0 ? filename : filename.replace(/(\.[^.]+)$/u, `-${suffix}$1`);
    const candidate = resolve(realDirectory, candidateName);
    if (protectedPaths.some((path) => resolve(path) === candidate)) {
      suffix++;
      continue;
    }
    try {
      await lstat(candidate);
      suffix++;
    } catch (error) {
      if (error?.code === "ENOENT") return candidate;
      throw error;
    }
  }
}

async function main() {
  const { candidates, outputDir } = parseArgs(process.argv.slice(2));
  const leftPath = resolve(candidates[0]);
  const rightPath = resolve(candidates[1]);
  let leftBytes;
  let rightBytes;
  try {
    leftBytes = await readFile(leftPath);
    rightBytes = await readFile(rightPath);
  } catch (error) {
    throw new Error(`Unable to read candidate file: ${error.message}`);
  }
  let left;
  let right;
  try {
    left = JSON.parse(leftBytes.toString("utf8"));
  } catch (error) {
    throw new Error(`Malformed JSON in ${leftPath}: ${error.message}`);
  }
  try {
    right = JSON.parse(rightBytes.toString("utf8"));
  } catch (error) {
    throw new Error(`Malformed JSON in ${rightPath}: ${error.message}`);
  }
  const result = compareCandidates(left, right, {
    leftName: basename(leftPath),
    rightName: basename(rightPath),
  });
  const leftSha = sha256FileBytes(leftBytes);
  const rightSha = sha256FileBytes(rightBytes);
  const jsonReport = renderComparisonJson(result, leftSha, rightSha);
  const markdownReport = renderComparisonMarkdown(result, leftSha, rightSha);
  process.stdout.write(`${JSON.stringify({
    globalStatus: result.globalStatus,
    leftName: result.leftName,
    rightName: result.rightName,
  }, null, 2)}\n`);
  if (outputDir) {
    const directory = resolve(outputDir);
    const protectedPaths = [leftPath, rightPath];
    const jsonPath = await availableOutputPath(directory, "mainnet-checkpoint-comparison.json", protectedPaths);
    const markdownPath = await availableOutputPath(directory, "mainnet-checkpoint-comparison.md", protectedPaths);
    await writeFile(jsonPath, jsonReport, { encoding: "utf8", flag: "wx" });
    await writeFile(markdownPath, markdownReport, { encoding: "utf8", flag: "wx" });
    process.stdout.write(`${jsonPath}\n${markdownPath}\n`);
  }
  process.exitCode = result.globalStatus === "FAIL" ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
