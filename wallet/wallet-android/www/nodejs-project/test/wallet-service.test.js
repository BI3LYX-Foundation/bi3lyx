import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createAndroidWalletService } from "../wallet-service.js";

test("Android bridge forwards derivation purpose and account selection", async (t) => {
  const calls = [];
  const dataDirectory = await mkdtemp(join(tmpdir(), "bi3lyx-android-service-"));
  t.after(() => rm(dataDirectory, { recursive: true, force: true }));
  let stopSyncCalls = 0;
  let selectedAccount = 0;
  const createWallet = (network, purpose) => ({
    network,
    purpose,
    getStatus: () => ({ network, purpose, selectedAccount }),
    getRecoveryPhraseForDisplay: () => "synthetic recovery phrase",
    saveBackup: async (path, password) => calls.push({ path, password }),
    selectAccount: async (account) => {
      selectedAccount = account;
      return { network, purpose, selectedAccount };
    },
    startSync: async (options) => calls.push({ action: "start-sync", options }),
    stopSync: async () => { stopSyncCalls++; },
  });
  const service = createAndroidWalletService({
    dataDirectory,
    core: {
      BI3WalletRuntime: {
        create: (network, _passphrase, purpose) => {
          calls.push({ action: "create", network, purpose });
          return createWallet(network, purpose);
        },
        restore: (mnemonic, network, _passphrase, purpose) => {
          calls.push({ action: "restore", mnemonic, network, purpose });
          return createWallet(network, purpose);
        },
      },
    },
  });

  const created = await service.handle("create", {
    network: "regtest",
    purpose: 44,
    vaultPassword: "synthetic vault password",
  });
  assert.equal(created.purpose, 44);
  assert.deepEqual(calls[0], { action: "create", network: "regtest", purpose: 44 });
  assert.equal((await service.handle("select-account", { account: 2 })).selectedAccount, 2);
  await service.handle("start-sync", {
    bootstrapPeers: [],
    statePassword: "synthetic state password",
    trustedFilterCheckpoints: [],
  });
  const started = calls.find((call) => call.action === "start-sync");
  assert.match(started.options.statePath, /bi3lyx-regtest-bip44\.lightstate$/u);
  assert.equal(stopSyncCalls, 0);

  const restored = await service.handle("restore-mnemonic", {
    mnemonic: "synthetic phrase",
    network: "regtest",
    purpose: 84,
    vaultPassword: "synthetic vault password",
  });
  assert.equal(restored.purpose, 84);
  assert.deepEqual(calls.find((call) => call.action === "restore"), {
    action: "restore",
    mnemonic: "synthetic phrase",
    network: "regtest",
    purpose: 84,
  });
});
