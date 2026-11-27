import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  computeBasicFilterHash,
  computeBasicFilterHeader,
} from "../compact-filters.js";
import { BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT } from "../trusted-filter-checkpoints.js";

const HASH_PATTERN = /^[0-9a-f]{64}$/iu;
const DEFAULT_BATCH_SIZE = 250;
const FILTER_CHECKPOINT_INTERVAL = 1000;
const ZERO_HASH = "00".repeat(32);

function resolveRpcBatch(results, expectedLength) {
  if (!Array.isArray(results) || results.length !== expectedLength) {
    throw new Error("Local BI3LYX RPC returned an invalid batch response");
  }
  return results;
}

function validateFilterResult(value, height) {
  if (!value || typeof value !== "object" ||
      typeof value.filter !== "string" || !/^(?:[0-9a-f]{2})+$/iu.test(value.filter) ||
      typeof value.header !== "string" || !HASH_PATTERN.test(value.header)) {
    throw new Error(`Local BI3LYX RPC returned an invalid basic filter at height ${height}`);
  }
}

export async function generateMainnetFilterCheckpointCandidate({
  height,
  rpcBatch,
  batchSize = DEFAULT_BATCH_SIZE,
  coreVersion,
  coreSubversion,
  sourceRevision,
  coreBinarySha256,
  observedAt,
  provenance,
}) {
  if (!Number.isSafeInteger(height) || height < 0) {
    throw new RangeError("Checkpoint candidate height must be a non-negative safe integer");
  }
  if (typeof rpcBatch !== "function" ||
      !Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1000) {
    throw new TypeError("Checkpoint generation requires a bounded local RPC batch adapter");
  }

  const [chainInfo, networkInfo] = resolveRpcBatch(await rpcBatch([
    ["getblockchaininfo", []],
    ["getnetworkinfo", []],
  ]), 2);
  if (!chainInfo || chainInfo.chain !== "main" ||
      !Number.isSafeInteger(chainInfo.blocks) || chainInfo.blocks < height ||
      chainInfo.headers !== chainInfo.blocks || chainInfo.initialblockdownload !== false ||
      typeof chainInfo.bestblockhash !== "string" || !HASH_PATTERN.test(chainInfo.bestblockhash)) {
    throw new Error("Checkpoint generation requires a fully synchronized BI3LYX Mainnet node");
  }
  if (typeof networkInfo?.subversion !== "string" ||
      !/^\/BI3LYX:/iu.test(networkInfo.subversion)) {
    throw new Error("Checkpoint generation RPC endpoint did not identify itself as BI3LYX Core");
  }

  const [genesisHash] = resolveRpcBatch(await rpcBatch([["getblockhash", [0]]]), 1);
  if (genesisHash !== BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT.blockHash) {
    throw new Error("Local BI3LYX node Genesis does not match the compiled Mainnet anchor");
  }

  let previousHeader = ZERO_HASH;
  const blockHashes = [];
  const filterHashes = [];
  const checkpoints = [{
    height: 0,
    blockHash: genesisHash,
    filterHeader: BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT.filterHeader,
  }];
  let finalBlockHash = genesisHash;

  for (let start = 0; start <= height; start += batchSize) {
    const end = Math.min(height, start + batchSize - 1);
    const heights = Array.from({ length: end - start + 1 }, (_, index) => start + index);
    const blockHashValues = resolveRpcBatch(await rpcBatch(
      heights.map((blockHeight) => ["getblockhash", [blockHeight]]),
    ), heights.length);
    if (blockHashValues.some((hash) => typeof hash !== "string" || !HASH_PATTERN.test(hash))) {
      throw new Error(`Local BI3LYX RPC returned an invalid block hash in range ${start}-${end}`);
    }

    const filters = resolveRpcBatch(await rpcBatch(
      blockHashValues.map((hash) => ["getblockfilter", [hash, "basic"]]),
    ), blockHashValues.length);
    for (let index = 0; index < heights.length; index++) {
      const currentHeight = heights[index];
      const blockHash = blockHashValues[index];
      const filter = filters[index];
      validateFilterResult(filter, currentHeight);
      const filterHash = computeBasicFilterHash(Buffer.from(filter.filter, "hex"));
      const filterHeader = computeBasicFilterHeader(filterHash, previousHeader);
      if (currentHeight === 0 &&
          (filter.filter.toLowerCase() !== BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT.filterHex ||
           filterHash !== BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT.filterHash ||
           filterHeader !== BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT.filterHeader)) {
        throw new Error("Local BI3LYX genesis basic filter does not match the compiled anchor");
      }
      if (filter.header.toLowerCase() !== filterHeader) {
        throw new Error(`Local BI3LYX filter index is inconsistent at height ${currentHeight}`);
      }
      blockHashes.push(Object.freeze({
          height: currentHeight,
          blockHash: blockHash.toLowerCase(),
      }));
      filterHashes.push(Object.freeze({
          height: currentHeight,
          filterHash: filterHash.toLowerCase(),
      }));
      if (currentHeight > 0 &&
          (currentHeight % FILTER_CHECKPOINT_INTERVAL === 0 || currentHeight === height)) {
        checkpoints.push({ height: currentHeight, blockHash, filterHeader });
      }
      previousHeader = filterHeader;
      finalBlockHash = blockHash;
    }
  }

  const [afterInfo, afterTargetHash] = resolveRpcBatch(await rpcBatch([
    ["getblockchaininfo", []],
    ["getblockhash", [height]],
  ]), 2);
  if (afterInfo?.bestblockhash !== chainInfo.bestblockhash ||
      afterInfo?.blocks !== chainInfo.blocks ||
      afterTargetHash !== finalBlockHash) {
    throw new Error("BI3LYX Mainnet chain changed while the checkpoint candidate was being generated");
  }

  const effectiveCoreSubversion = coreSubversion ?? networkInfo?.subversion;
  const effectiveCoreVersion = coreVersion ?? (
    Number.isSafeInteger(networkInfo?.version) ? String(networkInfo.version) : undefined
  );
  const candidate = {
    format: "bi3lyx-unsigned-filter-checkpoint-candidate",
    version: 1,
    network: "main",
    throughHeight: height,
    observedTip: Object.freeze({
      height: chainInfo.blocks,
      blockHash: chainInfo.bestblockhash.toLowerCase(),
    }),
    genesis: Object.freeze({
      blockHash: genesisHash.toLowerCase(),
      filterHash: BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT.filterHash,
      filterHeader: BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT.filterHeader,
    }),
    checkpoints: Object.freeze(checkpoints.map((checkpoint) => Object.freeze({
      height: checkpoint.height,
      blockHash: checkpoint.blockHash.toLowerCase(),
      filterHeader: checkpoint.filterHeader,
    }))),
    blockHashes: Object.freeze(blockHashes),
    filterHashes: Object.freeze(filterHashes),
    trust: "UNSIGNED CANDIDATE ONLY: not authenticated and not accepted by wallet code",
  };
  if (effectiveCoreVersion !== undefined) candidate.coreVersion = effectiveCoreVersion;
  if (effectiveCoreSubversion !== undefined) candidate.coreSubversion = effectiveCoreSubversion;
  if (typeof sourceRevision === "string" && sourceRevision.length > 0) candidate.sourceRevision = sourceRevision;
  if (typeof coreBinarySha256 === "string" && /^[0-9a-f]{64}$/iu.test(coreBinarySha256)) {
    candidate.coreBinarySha256 = coreBinarySha256.toLowerCase();
    candidate.coreBinarySha256Scope =
      "SHA-256 of BI3LYX_NODE_PATH file on disk; it is not proof of the executable loaded by a running process";
  }
  candidate.observedAt = typeof observedAt === "string" && observedAt.length > 0
    ? observedAt
    : new Date().toISOString();
  candidate.provenance = provenance && typeof provenance === "object" && !Array.isArray(provenance)
    ? Object.freeze({ ...provenance })
    : Object.freeze({
        generator: "generate-mainnet-filter-checkpoints.js",
        rpc: "localhost",
        ibdVerified: true,
        tipStable: true,
        trust: "unsigned-candidate",
      });
  return Object.freeze(candidate);
}

export function validateCheckpointRpcUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.username || url.password ||
      !["127.0.0.1", "::1", "[::1]"].includes(url.hostname.toLowerCase())) {
    throw new Error("Checkpoint tool only permits unauthenticated-URL HTTP RPC on loopback");
  }
  return url;
}

async function createLocalRpcBatch({ url, cookiePath, username, password }) {
  let authorization;
  if (cookiePath) {
    const cookie = (await readFile(cookiePath, "utf8")).trim();
    if (!/^__cookie__:[^\s:]+$/u.test(cookie)) {
      throw new Error("BI3LYX RPC cookie file has an invalid format");
    }
    authorization = `Basic ${Buffer.from(cookie).toString("base64")}`;
  } else if (username && password) {
    authorization = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
  } else {
    throw new Error("Set BI3LYX_COOKIE_PATH or both BI3LYX_RPC_USER and BI3LYX_RPC_PASSWORD");
  }

  let nextId = 1;
  return async (calls) => {
    const requests = calls.map(([method, params]) => ({
      jsonrpc: "1.0",
      id: nextId++,
      method,
      params,
    }));
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization,
        "content-type": "application/json",
      },
      body: JSON.stringify(requests),
      redirect: "error",
    });
    if (!response.ok) throw new Error(`Local BI3LYX RPC returned HTTP ${response.status}`);
    const payload = await response.json();
    const byId = new Map((Array.isArray(payload) ? payload : [payload])
      .map((entry) => [entry?.id, entry]));
    return requests.map((request) => {
      const entry = byId.get(request.id);
      if (!entry || entry.error) {
        const detail = entry?.error?.message ?? "missing JSON-RPC response";
        throw new Error(`Local BI3LYX RPC ${request.method} failed: ${detail}`);
      }
      return entry.result;
    });
  };
}

async function main() {
  const heightArgument = process.argv[2];
  if (!/^(?:0|[1-9]\d*)$/u.test(heightArgument ?? "")) {
    throw new TypeError("Usage: node tools/generate-mainnet-filter-checkpoints.js <height>");
  }
  const rpcUrl = validateCheckpointRpcUrl(
    process.env.BI3LYX_RPC_URL ?? "http://127.0.0.1:19332/",
  );
  const rpcBatch = await createLocalRpcBatch({
    url: rpcUrl,
    cookiePath: process.env.BI3LYX_COOKIE_PATH,
    username: process.env.BI3LYX_RPC_USER,
    password: process.env.BI3LYX_RPC_PASSWORD,
  });
  let coreBinarySha256;
  if (process.env.BI3LYX_NODE_PATH) {
    const nodeBinary = await readFile(process.env.BI3LYX_NODE_PATH);
    coreBinarySha256 = createHash("sha256").update(nodeBinary).digest("hex");
  }
  const candidate = await generateMainnetFilterCheckpointCandidate({
    height: Number(heightArgument),
    rpcBatch,
    sourceRevision: process.env.BI3LYX_SOURCE_REVISION,
    coreBinarySha256,
  });
  process.stdout.write(`${JSON.stringify(candidate, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
