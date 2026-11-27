import { BIP157FilterPeer } from "./p2p-filter-peer.js";
import { verifyFilterHeaderQuorum } from "./filter-quorum.js";
import { isIP } from "node:net";

const MAX_PEER_ENDPOINTS = 256;

function validateEndpoint(endpoint) {
  if (!endpoint || typeof endpoint.host !== "string" ||
      endpoint.host.length === 0 || endpoint.host.length > 253 ||
      /\s/u.test(endpoint.host) ||
      !Number.isInteger(endpoint.port) || endpoint.port < 1 || endpoint.port > 65535) {
    throw new TypeError("Peer endpoint must contain a host and valid TCP port");
  }
  const operatorId = endpoint.operatorId ?? null;
  if (operatorId !== null &&
      (typeof operatorId !== "string" || operatorId.length === 0 || operatorId.length > 128 ||
       /\s/u.test(operatorId))) {
    throw new TypeError("Peer operatorId must be a non-empty, whitespace-free identifier");
  }
  return Object.freeze({ host: endpoint.host, port: endpoint.port, operatorId });
}

function endpointKey(endpoint) {
  return `${endpoint.host.toLowerCase()}:${endpoint.port}`;
}

function isPublicAddress(host) {
  const family = isIP(host);
  if (family === 4) {
    const [a, b, c] = host.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 0 && (c === 0 || c === 2) || b === 168 || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113) || a >= 224);
  }
  if (family === 6) {
    const groups = host.split(":").map((part) => parseInt(part || "0", 16));
    const first = groups[0] ?? 0;
    const second = groups[1] ?? 0;
    return !(
      first === 0 ||
      (first & 0xfe00) === 0xfc00 ||
      (first & 0xffc0) === 0xfe80 ||
      (first === 0xff00) ||
      (first === 0x2001 && second === 0x0db8)
    );
  }
  return false;
}

export class BI3PeerManager {
  #network;
  #maxPeers;
  #minimumPeers;
  #tickIntervalMs;
  #discoveryIntervalMs;
  #connectTimeoutMs;
  #retryBaseMs;
  #retryMaxMs;
  #connectPeer;
  #now;
  #random;
  #endpoints = new Map();
  #connected = new Map();
  #running = false;
  #timer;
  #tickPromise;
  #lastError;

  constructor({
    network = "main",
    bootstrapPeers,
    maxPeers = 8,
    minimumPeers = 2,
    tickIntervalMs = 1000,
    discoveryIntervalMs = 5 * 60 * 1000,
    connectTimeoutMs = 10_000,
    retryBaseMs = 1000,
    retryMaxMs = 60_000,
    connectPeer = (endpoint, options) => BIP157FilterPeer.connect({ ...endpoint, ...options, network }),
    now = Date.now,
    random = Math.random,
  }) {
    if (!Array.isArray(bootstrapPeers) || bootstrapPeers.length < 2) {
      throw new RangeError("At least two distinct bootstrap endpoints are required");
    }
    if (!Number.isInteger(maxPeers) || maxPeers < 2 || maxPeers > 32 ||
        !Number.isInteger(minimumPeers) || minimumPeers < 2 || minimumPeers > maxPeers) {
      throw new RangeError("Peer limits must allow at least two peers and no more than 32");
    }
    for (const [name, value, minimum, maximum] of [
      ["tickIntervalMs", tickIntervalMs, 50, 60_000],
      ["discoveryIntervalMs", discoveryIntervalMs, 1000, 24 * 60 * 60 * 1000],
      ["connectTimeoutMs", connectTimeoutMs, 100, 120_000],
      ["retryBaseMs", retryBaseMs, 50, 60_000],
      ["retryMaxMs", retryMaxMs, retryBaseMs, 10 * 60_000],
    ]) {
      if (!Number.isInteger(value) || value < minimum || value > maximum) {
        throw new RangeError(`${name} is outside its supported range`);
      }
    }
    if (typeof connectPeer !== "function" || typeof now !== "function" || typeof random !== "function") {
      throw new TypeError("Peer manager adapters must be functions");
    }
    this.#network = network;
    this.#maxPeers = maxPeers;
    this.#minimumPeers = minimumPeers;
    this.#tickIntervalMs = tickIntervalMs;
    this.#discoveryIntervalMs = discoveryIntervalMs;
    this.#connectTimeoutMs = connectTimeoutMs;
    this.#retryBaseMs = retryBaseMs;
    this.#retryMaxMs = retryMaxMs;
    this.#connectPeer = connectPeer;
    this.#now = now;
    this.#random = random;
    for (const candidate of bootstrapPeers) this.#addEndpoint(candidate, "bootstrap");
    if (this.#endpoints.size < 2) {
      throw new RangeError("Bootstrap endpoints must be distinct");
    }
  }

  get network() {
    return this.#network;
  }

  get hasMinimumPeers() {
    return this.#countDistinctOperators() >= this.#minimumPeers;
  }

  get lastError() {
    return this.#lastError;
  }

  getPeers() {
    return Object.freeze([...this.#connected.values()].map(({ endpoint, peer }) =>
      Object.freeze({
        host: endpoint.host,
        port: endpoint.port,
        operatorId: endpoint.operatorId,
        peer,
        remoteVersion: peer.remoteVersion,
      }),
    ));
  }

  getStatus() {
    return Object.freeze({
      running: this.#running,
      connectedPeers: this.#connected.size,
      minimumPeers: this.#minimumPeers,
      knownEndpoints: this.#endpoints.size,
      lastError: this.#lastError,
      endpoints: Object.freeze([...this.#endpoints.values()].map((record) => Object.freeze({
        host: record.endpoint.host,
        port: record.endpoint.port,
        operatorId: record.endpoint.operatorId,
        source: record.source,
        failures: record.failures,
        nextAttemptAt: record.nextAttemptAt,
        lastError: record.lastError,
        discoveryError: record.discoveryError,
      }))),
    });
  }

  async getBasicFilterHeadersQuorum({
    minimumPeers = this.#minimumPeers,
    ...request
  }) {
    const peersByOperator = new Map();
    for (const peer of this.getPeers()) {
      if (peer.operatorId !== null && !peersByOperator.has(peer.operatorId)) {
        peersByOperator.set(peer.operatorId, peer);
      }
    }
    const peers = [...peersByOperator.values()];
    if (!Number.isInteger(minimumPeers) || minimumPeers < this.#minimumPeers ||
        peers.length < minimumPeers) {
      throw new Error(
        `At least ${minimumPeers} connected peers with distinct configured operator IDs are required`,
      );
    }
    const results = await Promise.allSettled(peers.map(async ({ host, port, peer, operatorId }) => ({
      peerId: `${host.toLowerCase()}:${port}`,
      operatorId,
      filterHeaders: await peer.getBasicFilterHeaders(request),
    })));
    const fulfilled = results.filter((result) => result.status === "fulfilled").map((result) => result.value);
    if (fulfilled.length < minimumPeers || fulfilled.length * 2 <= peers.length) {
      throw new Error("A strict majority of configured peer operators did not return filter headers");
    }
    return verifyFilterHeaderQuorum({ responses: fulfilled, minimumPeers });
  }

  async start() {
    if (this.#running) throw new Error("Peer manager is already running");
    this.#running = true;
    await this.#tick();
    this.#timer = setInterval(() => {
      void this.#tick().catch((error) => {
        this.#lastError = error instanceof Error ? error.message : String(error);
      });
    }, this.#tickIntervalMs);
    this.#timer.unref?.();
    return this.getPeers();
  }

  async waitForPeers(count = this.#minimumPeers, timeoutMs = 30_000) {
    if (!Number.isInteger(count) || count < 1 || count > this.#maxPeers ||
        !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
      throw new RangeError("Peer wait bounds are invalid");
    }
    const deadline = this.#now() + timeoutMs;
    while (this.#running && this.#connected.size < count && this.#now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(100, deadline - this.#now())));
    }
    if (this.#connected.size < count) {
      throw new Error(`Timed out waiting for ${count} connected BI3LYX peers`);
    }
    return this.getPeers();
  }

  async waitForQuorumPeers(count = this.#minimumPeers, timeoutMs = 30_000) {
    if (!Number.isInteger(count) || count < this.#minimumPeers || count > this.#maxPeers ||
        !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
      throw new RangeError("Quorum peer wait bounds are invalid");
    }
    const deadline = this.#now() + timeoutMs;
    while (this.#running && this.#countDistinctOperators() < count && this.#now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(100, deadline - this.#now())));
    }
    if (this.#countDistinctOperators() < count) {
      throw new Error(`Timed out waiting for ${count} connected peers with distinct operator IDs`);
    }
    return this.getPeers();
  }

  async close() {
    this.#running = false;
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
    const peers = [...this.#connected.values()];
    this.#connected.clear();
    for (const { peer } of peers) peer.close();
    await this.#tickPromise;
  }

  async #tick() {
    if (!this.#running) return;
    if (this.#tickPromise) return this.#tickPromise;
    const operation = this.#runTick();
    this.#tickPromise = operation;
    try {
      await operation;
    } finally {
      if (this.#tickPromise === operation) this.#tickPromise = undefined;
    }
  }

  async #runTick() {
    const now = this.#now();
    const availableSlots = this.#maxPeers - this.#connected.size;
    const connectedOperators = new Set([...this.#connected.values()]
      .map(({ endpoint }) => endpoint.operatorId)
      .filter((operatorId) => operatorId !== null));
    const candidates = [...this.#endpoints.values()]
      .filter((record) =>
        !this.#connected.has(endpointKey(record.endpoint)) &&
        !record.connecting &&
        record.nextAttemptAt <= now &&
        (connectedOperators.size >= this.#minimumPeers ||
          (record.source === "bootstrap" && record.endpoint.operatorId === null) ||
          (record.endpoint.operatorId !== null &&
            !connectedOperators.has(record.endpoint.operatorId))))
      .sort((left, right) =>
        Number(right.source === "bootstrap") - Number(left.source === "bootstrap"))
      .slice(0, availableSlots);
    await Promise.all(candidates.map((record) => this.#connect(record)));

    for (const { record, peer } of this.#connected.values()) {
      if (now - record.lastDiscoveryAt < this.#discoveryIntervalMs || record.discovering) continue;
      record.lastDiscoveryAt = now;
      record.discovering = true;
      void this.#discover(record, peer).finally(() => {
        record.discovering = false;
      });
    }
  }

  async #connect(record) {
    const key = endpointKey(record.endpoint);
    record.connecting = true;
    try {
      const peer = await this.#connectPeer(record.endpoint, {
        network: this.#network,
        timeoutMs: this.#connectTimeoutMs,
      });
      if (!this.#running) {
        peer.close();
        return;
      }
      record.failures = 0;
      record.nextAttemptAt = 0;
      record.lastError = null;
      record.discoveryError = null;
      record.lastDiscoveryAt = 0;
      this.#connected.set(key, { endpoint: record.endpoint, peer, record });
      peer.onDisconnect((error) => {
        if (this.#connected.get(key)?.peer !== peer) return;
        this.#connected.delete(key);
        this.#recordFailure(record, error);
        void this.#tick();
      });
    } catch (error) {
      this.#recordFailure(record, error);
    } finally {
      record.connecting = false;
    }
  }

  async #discover(record, peer) {
    try {
      const addresses = await peer.getPeerAddresses({ timeoutMs: this.#connectTimeoutMs });
      for (const endpoint of addresses) {
        this.#addEndpoint(endpoint, endpointKey(record.endpoint), record.endpoint.operatorId);
      }
    } catch (error) {
      record.discoveryError = error instanceof Error ? error.message : String(error);
    }
  }

  #recordFailure(record, error) {
    record.failures++;
    const exponential = Math.min(this.#retryMaxMs, this.#retryBaseMs * (2 ** Math.min(record.failures - 1, 16)));
    const jitter = 0.8 + this.#random() * 0.4;
    record.nextAttemptAt = this.#now() + Math.min(this.#retryMaxMs, Math.ceil(exponential * jitter));
    record.lastError = error instanceof Error ? error.message : String(error);
    this.#lastError = record.lastError;
  }

  #addEndpoint(candidate, source, inheritedOperatorId = null) {
    const endpoint = validateEndpoint({
      ...candidate,
      operatorId: candidate.operatorId ?? inheritedOperatorId,
    });
    if (source !== "bootstrap" && !isPublicAddress(endpoint.host)) return false;
    const key = endpointKey(endpoint);
    if (this.#endpoints.has(key)) return false;
    if (this.#endpoints.size >= MAX_PEER_ENDPOINTS) return false;
    this.#endpoints.set(key, {
      endpoint,
      source,
      failures: 0,
      nextAttemptAt: 0,
      lastError: null,
      discoveryError: null,
      lastDiscoveryAt: 0,
      connecting: false,
      discovering: false,
    });
    return true;
  }

  #countDistinctOperators() {
    return new Set([...this.#connected.values()]
      .map(({ endpoint }) => endpoint.operatorId)
      .filter((operatorId) => operatorId !== null)).size;
  }
}
