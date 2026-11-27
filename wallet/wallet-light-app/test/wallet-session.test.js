import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LocalWalletSession } from "../wallet-session.js";

test("creates Mainnet BIP84 wallets by default and restores BIP44 or BIP84 phrases", () => {
  const created = LocalWalletSession.create("main");
  const phrase = created.getRecoveryPhraseForDisplay();
  assert.equal(phrase.split(" ").length, 24);
  assert.deepEqual(created.receiveAddress, LocalWalletSession.restoreMnemonic(phrase, "main", "", 84).receiveAddress);
  assert.equal(created.receiveAddress.path, "m/84'/20261109'/0'/0/0");
  assert.match(created.receiveAddress.address, /^bi3/u);

  const legacy = LocalWalletSession.restoreMnemonic(phrase, "main", "", 44);
  assert.equal(legacy.receiveAddress.path, "m/44'/20261109'/0'/0/0");
  assert.match(legacy.receiveAddress.address, /^M/u);
  assert.notEqual(legacy.receiveAddress.address, created.receiveAddress.address);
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

test("encrypted backup restore preserves network, BIP purpose, and derived address", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "bi3lyx-desktop-session-"));
  const sessions = [];
  t.after(async () => {
    await Promise.all(sessions.map((session) => session.stopSync()));
    await rm(directory, { recursive: true, force: true });
  });
  for (const purpose of [44, 84]) {
    const session = LocalWalletSession.create("regtest", "optional BIP39 passphrase", purpose);
    sessions.push(session);
    const backupPath = join(directory, `wallet-bip${purpose}.bi3bak`);
    await session.saveBackup(backupPath, "desktop backup password");
    const restored = await LocalWalletSession.restoreBackup(
      backupPath,
      "desktop backup password",
      "regtest",
    );
    sessions.push(restored);
    assert.deepEqual(restored.receiveAddress, session.receiveAddress);
    assert.equal(restored.network, "regtest");
    assert.equal(restored.purpose, purpose);
    assert.equal(restored.receiveAddress.path, `m/${purpose}'/1'/0'/0/0`);
    await assert.rejects(
      LocalWalletSession.restoreBackup(backupPath, "wrong backup password", "regtest"),
      /password or data is invalid/u,
    );
  }
  await assert.rejects(
    LocalWalletSession.restoreBackup(
      join(directory, "wallet-bip44.bi3bak"),
      "desktop backup password",
      "main",
    ),
    /network does not match/u,
  );
});
