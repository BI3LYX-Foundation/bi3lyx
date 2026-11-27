import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createAndroidWalletService } from "../www/nodejs-project/wallet-service.js";

test("creates a 24-word wallet and restores the same BI3LYX BIP84 address", async (t) => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "bi3lyx-android-wallet-"));
  t.after(() => rm(dataDirectory, { recursive: true, force: true }));
  const service = createAndroidWalletService({ dataDirectory });
  const created = await service.handle("create", {
    network: "main",
    passphrase: "mobile wallet passphrase",
    vaultPassword: "mobile local vault password",
    purpose: 84,
  });
  assert.equal(created.recoveryPhrase.split(" ").length, 24);
  assert.equal(created.path, "m/84'/20261109'/0'/0/0");
  const qr = await service.handle("get-receive-qr", {});
  assert.match(qr, /^<svg/u);

  const restored = await service.handle("restore-mnemonic", {
    mnemonic: created.recoveryPhrase,
    passphrase: "mobile wallet passphrase",
    network: "main",
    vaultPassword: "mobile local vault password",
    purpose: 84,
  });
  assert.equal(restored.address, created.address);
  assert.equal("recoveryPhrase" in restored, false);

  const vaults = await service.handle("list-vaults", {});
  assert.equal(vaults.length, 2);
  assert.equal(vaults[0].network, "main");
  assert.doesNotMatch(
    await readFile(join(dataDirectory, vaults[0].name), "utf8"),
    new RegExp(created.recoveryPhrase, "u"),
  );
  await service.handle("lock", {});
  await assert.rejects(() => service.handle("get-status", {}), /Create or restore a wallet first/u);
  await assert.rejects(() => service.handle("unlock", {
    name: vaults[0].name,
    password: "incorrect local vault password",
  }));
  const unlocked = await service.handle("unlock", {
    name: vaults[0].name,
    password: "mobile local vault password",
  });
  assert.equal(unlocked.address, created.address);
});

test("rejects invalid recovery phrases, backup paths and short backup passwords", async (t) => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "bi3lyx-android-wallet-"));
  t.after(() => rm(dataDirectory, { recursive: true, force: true }));
  const service = createAndroidWalletService({ dataDirectory });
  await assert.rejects(() => service.handle("restore-mnemonic", {
    mnemonic: "one two three",
    network: "regtest",
  }), /24-word BIP39 phrase/u);
  await assert.rejects(() => service.handle("restore-backup", {
    name: "../../outside",
    password: "backup password",
    network: "regtest",
  }), /Invalid app-private backup file name/u);
  await service.handle("create", {
    network: "regtest",
    vaultPassword: "mobile local vault password",
  });
  await assert.rejects(() => service.handle("create", {
    network: "regtest",
    vaultPassword: "short",
  }), /at least 12 characters/u);
  await assert.rejects(() => service.handle("save-backup", {
    password: "short",
  }), /at least 12 characters/u);
});

test("stores encrypted local backups and restores the same address and passphrase", async (t) => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "bi3lyx-android-wallet-"));
  t.after(() => rm(dataDirectory, { recursive: true, force: true }));
  const service = createAndroidWalletService({ dataDirectory });
  const created = await service.handle("create", {
    network: "regtest",
    passphrase: "optional mobile BIP39 passphrase",
    vaultPassword: "mobile local vault password",
    purpose: 84,
  });
  const name = await service.handle("save-backup", {
    password: "mobile encrypted backup password",
  });
  assert.match(name, /^wallet-[a-f0-9]{16}\.bi3bak$/u);
  assert.deepEqual(await service.handle("list-backups", {}), [name]);

  const restored = await service.handle("restore-backup", {
    name,
    password: "mobile encrypted backup password",
    network: "regtest",
  });
  assert.equal(restored.address, created.address);
  assert.equal(restored.path, "m/84'/1'/0'/0/0");
  assert.equal((await service.handle("list-vaults", {})).length, 2);
});
