import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LocalWalletSession } from "../wallet-session.js";

test("creates and restores a 24-word BIP84 wallet with the BI3LYX Mainnet coin type", () => {
  const created = LocalWalletSession.create("main");
  const phrase = created.getRecoveryPhraseForDisplay();
  assert.equal(phrase.split(" ").length, 24);
  assert.deepEqual(created.receiveAddress, LocalWalletSession.restoreMnemonic(phrase, "main").receiveAddress);
  assert.equal(created.receiveAddress.path, "m/84'/20261109'/0'/0/0");
  assert.match(created.receiveAddress.address, /^bi3/u);
});

test("rejects an invalid recovery phrase and unsupported network", () => {
  assert.throws(() => LocalWalletSession.restoreMnemonic("not a recovery phrase", "main"),
    /24-word BIP39 phrase/u);
  assert.throws(() => LocalWalletSession.restoreMnemonic(
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
    "main",
  ), /24-word BIP39 phrase/u);
  assert.throws(() => LocalWalletSession.create("testnet"), /Choose Mainnet or Regtest/u);
});

test("encrypted backup restore derives the original address", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "bi3lyx-desktop-session-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const session = LocalWalletSession.create("regtest", "optional BIP39 passphrase");
  const backupPath = join(directory, "wallet.bi3bak");
  await session.saveBackup(backupPath, "desktop backup password");

  const restored = await LocalWalletSession.restoreBackup(
    backupPath,
    "desktop backup password",
    "regtest",
  );
  assert.deepEqual(restored.receiveAddress, session.receiveAddress);
  assert.equal(restored.receiveAddress.path, "m/84'/1'/0'/0/0");
});
