import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BI3HeaderChain, BI3WalletRuntime } from "../index.js";
import { BI3PeerManager } from "../peer-manager.js";

test("shared wallet runtime creates, restores and backs up the same Mainnet BIP84 wallet", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "bi3lyx-wallet-runtime-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const runtime = BI3WalletRuntime.create("main", "runtime recovery passphrase");
  assert.equal(runtime.getRecoveryPhraseForDisplay().split(" ").length, 24);
  assert.equal(runtime.receiveAddress.path, "m/84'/20261109'/0'/0/0");
  assert.match(runtime.receiveAddress.address, /^bi3/u);
  assert.equal(runtime.getStatus().balanceSats, null);
  assert.equal(runtime.getStatus().syncState, "disconnected");
  assert.throws(() => runtime.prepareTransaction({
    address: runtime.receiveAddress.address,
    amountSats: "1",
    satPerVbyte: "1",
  }), /Synchronize the wallet/u);

  const restored = BI3WalletRuntime.restore(
    runtime.getRecoveryPhraseForDisplay(),
    "main",
    "runtime recovery passphrase",
    84,
  );
  assert.deepEqual(restored.receiveAddress, runtime.receiveAddress);

  const backupPath = join(directory, "runtime.bi3bak");
  await runtime.saveBackup(backupPath, "runtime backup password");
  const fromBackup = await BI3WalletRuntime.restoreBackup(
    backupPath,
    "runtime backup password",
    "main",
  );
  assert.deepEqual(fromBackup.receiveAddress, runtime.receiveAddress);
  await assert.rejects(
    () => BI3WalletRuntime.restoreBackup(
      backupPath,
      "runtime backup password",
      "regtest",
    ),
    /network does not match/u,
  );
});

test("wallet runtime wipes retained mnemonic and passphrase on stop", async () => {
  const runtime = BI3WalletRuntime.create("main", "runtime recovery passphrase");
  await runtime.stopSync();
  assert.throws(() => runtime.getRecoveryPhraseForDisplay(), /sensitive data has been wiped/u);
  assert.throws(() => runtime.receiveAddress, /sensitive data has been wiped/u);
  assert.equal(runtime.getStatus().address, null);
});

test("shared wallet runtime cannot override Mainnet trust checkpoints", async () => {
  const runtime = BI3WalletRuntime.create("main");
  await assert.rejects(() => runtime.startSync({
    bootstrapPeers: [
      { host: "127.0.0.1", port: 18444, operatorId: "local-a" },
      { host: "127.0.0.1", port: 18445, operatorId: "local-b" },
    ],
    trustedFilterCheckpoints: [],
    statePath: "/tmp/unused-bi3lyx-wallet-state",
    statePassword: "long enough state password",
  }), /compiled trust anchors/u);
  assert.equal(runtime.getStatus().syncState, "disconnected");
});

test("failed Regtest synchronization preserves the wallet and allows retry", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "bi3lyx-wallet-sync-retry-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const runtime = BI3WalletRuntime.create("regtest");
  const regtestChain = new BI3HeaderChain("regtest");
  const originalWait = BI3PeerManager.prototype.waitForQuorumPeers;
  let attempts = 0;
  BI3PeerManager.prototype.waitForQuorumPeers = async () => {
    attempts += 1;
    throw new Error("synthetic quorum unavailable");
  };
  try {
    const options = {
      bootstrapPeers: [
        { host: "127.0.0.1", port: 1, operatorId: "test-a" },
        { host: "127.0.0.1", port: 2, operatorId: "test-b" },
      ],
      trustedFilterCheckpoints: [
        { height: 0, blockHash: regtestChain.getHash(0), filterHeader: "11".repeat(32) },
        { height: 1, blockHash: "22".repeat(32), filterHeader: "33".repeat(32) },
      ],
      statePath: join(directory, "state.lightstate"),
      statePassword: "synthetic test state password",
    };
    await assert.rejects(runtime.startSync(options), /synthetic quorum unavailable/u);
    assert.equal(runtime.getRecoveryPhraseForDisplay().split(" ").length, 24);
    await assert.rejects(runtime.startSync(options), /synthetic quorum unavailable/u);
    assert.equal(attempts, 2);
    assert.equal(runtime.getStatus().syncState, "error");
  } finally {
    BI3PeerManager.prototype.waitForQuorumPeers = originalWait;
    await runtime.stopSync();
  }
});
