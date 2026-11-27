import {
  computeBasicFilterHash,
  computeBasicFilterHeader,
  matchBasicFilter,
} from "./compact-filters.js";
import { BI3HeaderChain } from "./header-chain.js";
import { LightWalletLedger } from "./light-wallet-ledger.js";
import { BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT } from "./trusted-filter-checkpoints.js";

const ZERO_HASH = "00".repeat(32);
const MAX_FILTER_SYNC_RANGE = 1000;
const HASH_PATTERN = /^[0-9a-f]{64}$/iu;

function validateCheckpoint(checkpoint, headerChain) {
  if (!checkpoint || !Number.isSafeInteger(checkpoint.height) || checkpoint.height < 0 ||
      typeof checkpoint.blockHash !== "string" || !HASH_PATTERN.test(checkpoint.blockHash) ||
      typeof checkpoint.filterHeader !== "string" || !HASH_PATTERN.test(checkpoint.filterHeader)) {
    throw new TypeError("Trusted filter checkpoint must include height, block hash and filter header");
  }
  if (checkpoint.height <= headerChain.height &&
      headerChain.getHash(checkpoint.height) !== checkpoint.blockHash.toLowerCase()) {
    throw new Error(`Trusted filter checkpoint block hash does not match height ${checkpoint.height}`);
  }
  return Object.freeze({
    height: checkpoint.height,
    blockHash: checkpoint.blockHash.toLowerCase(),
    filterHeader: checkpoint.filterHeader.toLowerCase(),
    source: typeof checkpoint.source === "string" ? checkpoint.source : "caller-supplied trusted checkpoint",
  });
}

function validateFilterRecords(records, anchor, headerChain) {
  if (!Array.isArray(records)) throw new TypeError("Restored compact-filter records must be an array");
  let previousHeader = anchor.filterHeader;
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    const height = anchor.height + index + 1;
    if (!record || record.height !== height || height > headerChain.height ||
        record.blockHash !== headerChain.getHash(height) ||
        !/^(?:[0-9a-f]{2})+$/iu.test(record.filterHex) ||
        !HASH_PATTERN.test(record.filterHash) || !HASH_PATTERN.test(record.filterHeader)) {
      throw new Error(`Restored compact-filter record is invalid at height ${height}`);
    }
    const hash = computeBasicFilterHash(Buffer.from(record.filterHex, "hex"));
    const filterHeader = computeBasicFilterHeader(hash, previousHeader);
    if (hash !== record.filterHash.toLowerCase() ||
        filterHeader !== record.filterHeader.toLowerCase()) {
      throw new Error(`Restored compact-filter commitment is invalid at height ${height}`);
    }
    previousHeader = filterHeader;
  }
}

export class BI3LightClientSyncController {
  #network;
  #peerManager;
  #headerChain;
  #ledger;
  #scripts;
  #addressPools;
  #checkpoints;
  #filterAnchor;
  #filterRecords;
  #onSnapshot;
  #syncPromise;
  #lastError;
  #lastHeaderPeerError;
  #timer;
  #running = false;

  constructor({
    network = "main",
    peerManager,
    scripts,
    addressPools = [],
    headerChain = new BI3HeaderChain(network),
    ledger,
    coinbaseMaturity,
    trustedFilterCheckpoints = network === "main"
      ? [BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT]
      : [],
    filterRecords = [],
    onSnapshot,
  }) {
    if (!peerManager || typeof peerManager.getPeers !== "function" ||
        typeof peerManager.getBasicFilterHeadersQuorum !== "function") {
      throw new TypeError("Light-client sync requires a BI3LYX multi-peer manager");
    }
    if (!Array.isArray(scripts) || scripts.some((script) =>
      !(script instanceof Uint8Array) || script.length === 0)) {
      throw new TypeError("Light-client wallet scripts must be non-empty byte arrays");
    }
    if (!Array.isArray(addressPools) || addressPools.some((pool) =>
      !pool || typeof pool.getScripts !== "function" ||
      typeof pool.observeUsedScripts !== "function" || typeof pool.exportState !== "function")) {
      throw new TypeError("Address-gap pools must expose scripts, usage tracking, and serializable state");
    }
    const allScripts = [
      ...scripts,
      ...addressPools.flatMap((pool) => pool.getScripts()),
    ];
    if (allScripts.length === 0) throw new TypeError("Light-client sync requires wallet output scripts");
    if (typeof headerChain.getHash !== "function" ||
        typeof headerChain.getBlockLocator !== "function" ||
        typeof headerChain.addHeaders !== "function") {
      throw new TypeError("Light-client sync requires a validated BI3LYX header chain");
    }
    if (!Array.isArray(trustedFilterCheckpoints) || trustedFilterCheckpoints.length === 0) {
      throw new Error("A trusted genesis filter checkpoint is required; peer quorum alone is not an anchor");
    }
    const checkpoints = trustedFilterCheckpoints.map((checkpoint) =>
      validateCheckpoint(checkpoint, headerChain));
    if (checkpoints[0].height !== 0 ||
        checkpoints.some((checkpoint, index) =>
          index > 0 && checkpoint.height <= checkpoints[index - 1].height)) {
      throw new Error("Trusted filter checkpoints must start at genesis and increase by height");
    }
    if (checkpoints[0].blockHash !== headerChain.getHash(0)) {
      throw new Error("Trusted filter checkpoint does not match the compiled BI3LYX genesis");
    }
    if (network === "main" &&
        (checkpoints[0].blockHash !== BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT.blockHash ||
         checkpoints[0].filterHeader !== BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT.filterHeader)) {
      throw new Error("BI3LYX Mainnet sync must retain the compiled genesis filter checkpoint");
    }
    if (network === "main" && checkpoints.length !== 1) {
      throw new Error("BI3LYX Mainnet checkpoints beyond genesis require an authenticated wallet release");
    }
    const anchor = Object.freeze({
      height: checkpoints[0].height,
      blockHash: checkpoints[0].blockHash,
      filterHeader: checkpoints[0].filterHeader,
    });
    validateFilterRecords(filterRecords, anchor, headerChain);

    this.#network = network;
    this.#peerManager = peerManager;
    this.#headerChain = headerChain;
    this.#scripts = Object.freeze([...new Map(allScripts.map((script) => {
      const copy = Buffer.from(script);
      return [copy.toString("hex"), copy];
    })).values()]);
    this.#addressPools = Object.freeze([...addressPools]);
    this.#ledger = ledger ?? new LightWalletLedger({
      headerChain,
      scripts: this.#scripts,
      coinbaseMaturity,
    });
    if (ledger && typeof ledger.addScripts === "function") ledger.addScripts(this.#scripts);
    this.#checkpoints = Object.freeze(checkpoints);
    this.#filterAnchor = anchor;
    this.#filterRecords = filterRecords.map((record) => Object.freeze({ ...record }));
    this.#onSnapshot = onSnapshot;
    if (onSnapshot !== undefined && typeof onSnapshot !== "function") {
      throw new TypeError("Snapshot callback must be a function");
    }
  }

  get headerChain() {
    return this.#headerChain;
  }

  get ledger() {
    return this.#ledger;
  }

  getFilterRecords() {
    return Object.freeze([...this.#filterRecords]);
  }

  getAddressGapStates() {
    return Object.freeze(this.#addressPools.map((pool) => pool.exportState()));
  }

  async addAddressPools(pools) {
    if (!Array.isArray(pools) || pools.length === 0 || pools.some((pool) =>
      !pool || typeof pool.getScripts !== "function" ||
      typeof pool.observeUsedScripts !== "function" || typeof pool.exportState !== "function") ||
      pools.some((pool) => this.#addressPools.includes(pool))) {
      throw new TypeError("Additional BIP44 address pools are invalid or already registered");
    }
    const scripts = pools.flatMap((pool) => pool.getScripts());
    const previousPools = this.#addressPools;
    this.#addressPools = Object.freeze([...previousPools, ...pools]);
    try {
      await this.addWalletScripts(scripts);
    } catch (error) {
      this.#addressPools = previousPools;
      throw error;
    }
    return pools.length;
  }

  async addWalletScripts(scripts) {
    if (!Array.isArray(scripts) || scripts.some((script) =>
      !(script instanceof Uint8Array) || script.length === 0)) {
      throw new TypeError("Additional wallet scripts must be non-empty byte arrays");
    }
    const additions = [];
    const known = new Set(this.#scripts.map((script) => Buffer.from(script).toString("hex")));
    for (const script of scripts) {
      const copy = Buffer.from(script);
      const key = copy.toString("hex");
      if (!known.has(key)) {
        known.add(key);
        additions.push(copy);
      }
    }
    if (additions.length === 0) return 0;
    this.#ledger.addScripts(additions);
    this.#scripts = Object.freeze([...this.#scripts, ...additions]);
    if (this.#ledger.scannedHeight > 0) this.#ledger.rollbackTo(0);
    await this.#scanStoredFilters();
    return additions.length;
  }

  getStatus() {
    const filterHeight = this.#filterAnchor.height + this.#filterRecords.length;
    return Object.freeze({
      running: this.#running,
      network: this.#network,
      headerHeight: this.#headerChain.height,
      tipHash: this.#headerChain.tipHash,
      scannedHeight: this.#ledger.scannedHeight,
      filterHeight,
      balanceSats: this.#ledger.getBalanceSats(),
      connectedPeers: this.#peerManager.getPeers().length,
      nextTrustedCheckpoint: this.#checkpoints.find((checkpoint) =>
        checkpoint.height > filterHeight)?.height ?? null,
      awaitingTrustedFilterCheckpoint: filterHeight < this.#headerChain.height,
      lastError: this.#lastError ?? this.#lastHeaderPeerError ??
        this.#peerManager.getStatus?.().lastError ?? null,
    });
  }

  async syncOnce() {
    if (this.#syncPromise) return this.#syncPromise;
    const operation = this.#sync();
    this.#syncPromise = operation;
    try {
      return await operation;
    } catch (error) {
      this.#lastError = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      if (this.#syncPromise === operation) this.#syncPromise = undefined;
    }
  }

  async start({ intervalMs = 30_000 } = {}) {
    if (this.#running) throw new Error("Light-client synchronizer is already running");
    if (!Number.isInteger(intervalMs) || intervalMs < 1000 || intervalMs > 24 * 60 * 60 * 1000) {
      throw new RangeError("Light-client sync interval must be between 1000 ms and 24 hours");
    }
    this.#running = true;
    try {
      await this.#peerManager.start();
      await this.#peerManager.waitForPeers();
      await this.syncOnce();
    } catch (error) {
      this.#running = false;
      await this.#peerManager.close();
      throw error;
    }
    this.#timer = setInterval(() => {
      void this.syncOnce();
    }, intervalMs);
    this.#timer.unref?.();
    return this.getStatus();
  }

  async stop() {
    this.#running = false;
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
    await this.#syncPromise;
    await this.#peerManager.close();
  }

  async relayTransaction(transactionHex) {
    const peers = this.#peerManager.getPeers();
    if (peers.length === 0) throw new Error("No connected BI3LYX peers are available for transaction relay");
    const responses = await Promise.allSettled(peers.map(({ peer }) =>
      peer.relayRawTransaction(transactionHex)));
    const sent = responses.filter((response) => response.status === "fulfilled");
    if (sent.length === 0) {
      throw new Error("Unable to send the transaction to any connected BI3LYX peer");
    }
    return Object.freeze({ sentToPeers: sent.length, connectedPeers: peers.length });
  }

  async #sync() {
    this.#lastHeaderPeerError = null;
    await this.#syncHeaders();
    let checkpointHeight = await this.#syncTrustedFilterRanges();
    for (let pass = 0; pass < 100 && this.#addressPools.length > 0; pass++) {
      const usedScripts = this.#ledger.getHistory().flatMap((entry) => entry.scriptPubKeys ?? []);
      const extensions = this.#addressPools.flatMap((pool) => pool.observeUsedScripts(usedScripts));
      if (extensions.length === 0) break;
      await this.addWalletScripts(extensions.map((entry) => Buffer.from(entry.scriptPubKey, "hex")));
      checkpointHeight = await this.#syncTrustedFilterRanges();
      if (pass === 99) throw new Error("Address-gap discovery exceeded its bounded extension limit");
    }
    if (this.#onSnapshot) {
      await this.#onSnapshot(Object.freeze({
        network: this.#network,
        headerChain: this.#headerChain,
        ledger: this.#ledger,
        filterAnchor: Object.freeze({
          height: this.#filterAnchor.height,
          header: this.#filterAnchor.filterHeader,
        }),
        filterRecords: this.getFilterRecords(),
        addressStates: this.getAddressGapStates(),
      }));
    }
    this.#lastError = null;
    return Object.freeze({
      ...this.getStatus(),
      synchronizedFilterHeight: checkpointHeight,
    });
  }

  async #syncHeaders() {
    let updated = false;
    for (let batch = 0; batch < 1000; batch++) {
      let advanced = false;
      const peers = this.#peerManager.getPeers();
      if (peers.length === 0) throw new Error("No connected BI3LYX peers are available for header sync");
      for (const { peer } of peers) {
        let headers;
        try {
          headers = await peer.getBlockHeaders({
            locators: this.#headerChain.getBlockLocator(),
            stopHash: ZERO_HASH,
          });
        } catch (error) {
          this.#lastHeaderPeerError = error instanceof Error ? error.message : String(error);
          peer.close();
          continue;
        }
        if (headers.length === 0) continue;
        const oldHeight = this.#headerChain.height;
        const oldTip = this.#headerChain.tipHash;
        let result;
        try {
          result = this.#headerChain.addHeaders(headers);
        } catch (error) {
          this.#lastHeaderPeerError = error instanceof Error ? error.message : String(error);
          peer.close();
          continue;
        }
        if (result.reorganization) this.#applyReorganization(result.reorganization);
        if (result.height > oldHeight || result.tipHash !== oldTip) {
          advanced = true;
          updated = true;
        }
        this.#assertKnownCheckpointBlocks();
      }
      if (!advanced) return updated;
    }
    throw new Error("Header synchronization exceeded the bounded batch limit");
  }

  #applyReorganization(reorganization) {
    if (reorganization.forkHeight < this.#filterAnchor.height) {
      throw new Error("Chain reorganization crosses the trusted filter anchor");
    }
    if (this.#ledger.scannedHeight > reorganization.forkHeight) {
      this.#ledger.rollbackTo(reorganization.forkHeight);
    }
    const retainedFilters = Math.max(0, reorganization.forkHeight - this.#filterAnchor.height);
    this.#filterRecords.length = Math.min(this.#filterRecords.length, retainedFilters);
  }

  #assertKnownCheckpointBlocks() {
    for (const checkpoint of this.#checkpoints) {
      if (checkpoint.height > this.#headerChain.height) break;
      if (this.#headerChain.getHash(checkpoint.height) !== checkpoint.blockHash) {
        throw new Error(`Active header chain conflicts with trusted checkpoint at height ${checkpoint.height}`);
      }
    }
  }

  async #syncTrustedFilterRanges() {
    let filterHeight = this.#filterAnchor.height + this.#filterRecords.length;
    for (const checkpoint of this.#checkpoints) {
      if (checkpoint.height <= filterHeight) continue;
      if (checkpoint.height > this.#headerChain.height) break;
      this.#assertKnownCheckpointBlocks();
      const count = checkpoint.height - filterHeight;
      if (count < 1 || count > MAX_FILTER_SYNC_RANGE) {
        throw new Error(
          `Missing trusted compact-filter checkpoint within ${MAX_FILTER_SYNC_RANGE} blocks after height ${filterHeight}`,
        );
      }
      const startHeight = filterHeight + 1;
      const blockHashes = Array.from({ length: count }, (_, index) =>
        this.#headerChain.getHash(startHeight + index));
      const previousFilterHeader = this.#filterRecords.at(-1)?.filterHeader ??
        this.#filterAnchor.filterHeader;
      const commitment = await this.#peerManager.getBasicFilterHeadersQuorum({
        startHeight,
        stopHeight: checkpoint.height,
        stopHash: checkpoint.blockHash,
        expectedPreviousHeader: previousFilterHeader,
        expectedStopHeader: checkpoint.filterHeader,
      });
      if (!commitment.anchored || commitment.filterHashes.length !== count) {
        throw new Error(`Filter commitment did not reach the trusted checkpoint at height ${checkpoint.height}`);
      }
      const filters = await this.#downloadFilters({
        startHeight,
        blockHashes,
        filterHashes: commitment.filterHashes,
      });
      let previousHeader = previousFilterHeader;
      for (let index = 0; index < filters.length; index++) {
        const height = startHeight + index;
        const filter = filters[index];
        const filterHash = computeBasicFilterHash(filter.encodedFilter);
        previousHeader = computeBasicFilterHeader(filterHash, previousHeader);
        const record = Object.freeze({
          height,
          blockHash: blockHashes[index],
          filterHex: filter.encodedFilter.toString("hex"),
          filterHash,
          filterHeader: previousHeader,
        });
        this.#filterRecords.push(record);
        await this.#scanFilterRecord(record);
      }
      if (previousHeader !== checkpoint.filterHeader) {
        throw new Error(`Compact-filter range failed its trusted checkpoint at height ${checkpoint.height}`);
      }
      filterHeight = checkpoint.height;
    }
    return filterHeight;
  }

  async #scanStoredFilters() {
    for (const record of this.#filterRecords) {
      if (record.height <= this.#ledger.scannedHeight) continue;
      await this.#scanFilterRecord(record);
    }
    if (this.#onSnapshot) {
      await this.#onSnapshot(Object.freeze({
        network: this.#network,
        headerChain: this.#headerChain,
        ledger: this.#ledger,
        filterAnchor: Object.freeze({
          height: this.#filterAnchor.height,
          header: this.#filterAnchor.filterHeader,
        }),
        filterRecords: this.getFilterRecords(),
        addressStates: this.getAddressGapStates(),
      }));
    }
  }

  async #scanFilterRecord(record) {
    if (record.height <= this.#ledger.scannedHeight) return;
    const encodedFilter = Buffer.from(record.filterHex, "hex");
    const matches = matchBasicFilter({
      blockHash: record.blockHash,
      encodedFilter,
      scripts: this.#scripts,
    });
    if (matches) {
      const block = await this.#downloadVerifiedBlock(record.blockHash, record.height);
      this.#ledger.applyBlockPayload(record.height, block.payload);
    } else {
      this.#ledger.advanceHeight(record.height);
    }
  }

  async #downloadFilters({ startHeight, blockHashes, filterHashes }) {
    let lastError;
    for (const { peer } of this.#peerManager.getPeers()) {
      try {
        const filters = await peer.getBasicFilters({
          startHeight,
          blockHashes,
          expectedFilterHashes: filterHashes,
        });
        if (filters.length !== blockHashes.length) {
          throw new Error("Peer returned an incomplete compact-filter range");
        }
        for (let index = 0; index < filters.length; index++) {
          if (filters[index].blockHash !== blockHashes[index] ||
              computeBasicFilterHash(filters[index].encodedFilter) !== filterHashes[index]) {
            throw new Error(`Peer compact filter failed verification at height ${startHeight + index}`);
          }
        }
        return filters;
      } catch (error) {
        lastError = error;
        peer.close();
      }
    }
    throw new Error(`Unable to retrieve a verified compact-filter range: ${lastError?.message ?? "no peers"}`);
  }

  async #downloadVerifiedBlock(blockHash, height) {
    let lastError;
    for (const { peer } of this.#peerManager.getPeers()) {
      try {
        return await peer.getVerifiedBlock({
          blockHash,
          expectedHeader: this.#headerChain.getHeaderBytes(height),
        });
      } catch (error) {
        lastError = error;
        peer.close();
      }
    }
    throw new Error(`Unable to retrieve a verified block at height ${height}: ${lastError?.message ?? "no peers"}`);
  }
}
