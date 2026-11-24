import assert from "node:assert/strict";
import { test } from "node:test";
import { BI3PeerManager } from "../peer-manager.js";

class MockPeer {
  #listeners = new Set();
  #closed = false;

  constructor(addresses) {
    this.addresses = addresses;
    this.remoteVersion = Object.freeze({ version: 70016, services: 72n });
  }

  onDisconnect(listener) {
    this.#listeners.add(listener);
    if (this.#closed) listener(new Error("mock disconnected"));
    return () => this.#listeners.delete(listener);
  }

  async getPeerAddresses() {
    if (this.#closed) throw new Error("mock disconnected");
    return this.addresses;
  }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    for (const listener of this.#listeners) listener(new Error("mock disconnected"));
    this.#listeners.clear();
  }
}

async function waitUntil(check, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (!check() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.ok(check(), "condition became true before timeout");
}

test("discovers peers, retries failed endpoints and reconnects after disconnect", async () => {
  const attempts = new Map();
  const manager = new BI3PeerManager({
    network: "regtest",
    bootstrapPeers: [
      { host: "127.0.0.1", port: 18444, operatorId: "operator-a" },
      { host: "127.0.0.2", port: 18444, operatorId: "operator-b" },
    ],
    maxPeers: 3,
    minimumPeers: 2,
    tickIntervalMs: 50,
    discoveryIntervalMs: 1000,
    retryBaseMs: 50,
    retryMaxMs: 200,
    random: () => 0.5,
    connectPeer: async ({ host, port }) => {
      const key = `${host}:${port}`;
      const count = (attempts.get(key) ?? 0) + 1;
      attempts.set(key, count);
      if (host === "127.0.0.2" && count === 1) throw new Error("temporary peer failure");
      return new MockPeer([{ host: "8.8.8.8", port: 18444 }]);
    },
  });

  try {
    await manager.start();
    await manager.waitForPeers(2, 2000);
    await waitUntil(() => (attempts.get("127.0.0.2:18444") ?? 0) >= 2);
    const peers = manager.getPeers();
    assert.ok(peers.length >= 2);
    assert.ok(manager.getStatus().knownEndpoints >= 3);
    assert.ok((attempts.get("127.0.0.2:18444") ?? 0) >= 2, "failed bootstrap is retried");

    const disconnected = peers[0];
    const before = attempts.get(`${disconnected.host}:${disconnected.port}`) ?? 0;
    disconnected.peer.close();
    await waitUntil(() =>
      (attempts.get(`${disconnected.host}:${disconnected.port}`) ?? 0) > before &&
      manager.getPeers().some((peer) => peer.host === disconnected.host && peer.port === disconnected.port),
    );
    assert.equal(manager.hasMinimumPeers, true);
  } finally {
    await manager.close();
  }
});

test("requires distinct bootstrap endpoints and at least two peers", () => {
  assert.throws(() => new BI3PeerManager({
    bootstrapPeers: [{ host: "127.0.0.1", port: 19333 }],
  }), /At least two/u);
  assert.throws(() => new BI3PeerManager({
    bootstrapPeers: [
      { host: "node.example", port: 19333, operatorId: "one" },
      { host: "NODE.EXAMPLE", port: 19333, operatorId: "two" },
    ],
  }), /distinct/u);
});

test("does not count distinct endpoints without operator identities toward filter quorum", async () => {
  const manager = new BI3PeerManager({
    network: "regtest",
    bootstrapPeers: [
      { host: "127.0.0.1", port: 18444 },
      { host: "127.0.0.2", port: 18444 },
    ],
    connectPeer: async () => new MockPeer([]),
  });
  try {
    await manager.start();
    await manager.waitForPeers(2);
    await assert.rejects(() => manager.getBasicFilterHeadersQuorum({
      startHeight: 1,
      stopHeight: 1,
      stopHash: "00".repeat(32),
      expectedPreviousHeader: "00".repeat(32),
    }), /distinct configured operator IDs/u);
  } finally {
    await manager.close();
  }
});
