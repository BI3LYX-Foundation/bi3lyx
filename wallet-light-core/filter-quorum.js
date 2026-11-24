import { createHash } from "node:crypto";
import { computeBasicFilterHeader } from "./compact-filters.js";

const HASH_PATTERN = /^[0-9a-f]{64}$/iu;

export function verifyFilterHeaderQuorum({ responses, minimumPeers = 2 }) {
  if (!Array.isArray(responses) || responses.length < 2 || responses.length > 32 ||
      !Number.isInteger(minimumPeers) || minimumPeers < 2 || minimumPeers > responses.length) {
    throw new RangeError("Filter-header quorum requires 2 to 32 peer responses");
  }
  const peerIds = new Set();
  const operatorIds = new Set();
  const groups = new Map();
  for (const response of responses) {
    const peerId = response?.peerId;
    const operatorId = response?.operatorId;
    const result = response?.filterHeaders;
    if (typeof peerId !== "string" || peerId.length === 0 || peerId.length > 300 ||
        typeof operatorId !== "string" || operatorId.length === 0 || operatorId.length > 128 ||
        /\s/u.test(operatorId) || peerIds.has(peerId) || operatorIds.has(operatorId) || !result ||
        !HASH_PATTERN.test(result.stopHash) ||
        !HASH_PATTERN.test(result.previousHeader) ||
        !HASH_PATTERN.test(result.computedStopHeader) ||
        !Array.isArray(result.filterHashes) ||
        result.filterHashes.some((hash) => typeof hash !== "string" || !HASH_PATTERN.test(hash))) {
      throw new TypeError("Filter-header quorum contains a malformed or duplicate peer response");
    }
    peerIds.add(peerId);
    operatorIds.add(operatorId);
    let computed = result.previousHeader.toLowerCase();
    for (const filterHash of result.filterHashes) {
      computed = computeBasicFilterHeader(filterHash, computed);
    }
    if (computed !== result.computedStopHeader.toLowerCase()) {
      throw new Error(`Peer ${peerId} supplied an invalid filter-header chain`);
    }
    const canonical = JSON.stringify([
      result.stopHash.toLowerCase(),
      result.previousHeader.toLowerCase(),
      result.filterHashes.map((hash) => hash.toLowerCase()),
    ]);
    const fingerprint = createHash("sha256").update(canonical).digest("hex");
    const group = groups.get(fingerprint) ?? { fingerprint, canonical, responses: [] };
    group.responses.push({ peerId, operatorId, filterHeaders: result });
    groups.set(fingerprint, group);
  }

  const ranked = [...groups.values()].sort((a, b) => b.responses.length - a.responses.length);
  const winner = ranked[0];
  if (winner.responses.length < minimumPeers ||
      winner.responses.length * 2 <= responses.length ||
      (ranked[1] && ranked[1].responses.length === winner.responses.length)) {
    throw new Error("Connected peers do not agree on a strict filter-header majority");
  }
  const result = winner.responses[0].filterHeaders;
  return Object.freeze({
    stopHash: result.stopHash,
    previousHeader: result.previousHeader,
    filterHashes: Object.freeze([...result.filterHashes]),
    computedStopHeader: result.computedStopHeader,
    anchored: winner.responses.every((entry) => entry.filterHeaders.commitmentVerified === true),
    peerIds: Object.freeze(winner.responses.map((entry) => entry.peerId)),
    operatorIds: Object.freeze(winner.responses.map((entry) => entry.operatorId)),
  });
}
