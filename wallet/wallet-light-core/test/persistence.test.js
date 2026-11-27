import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmod, copyFile, mkdtemp, rm, stat, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Transaction } from "bitcoinjs-lib";
import {
  BIP44AccountManager,
  BIP44AddressGap,
  BI3HeaderChain,
  LightWalletLedger,
  computeBasicFilterHash,
  computeBasicFilterHeader,
  createLightClientSnapshot,
  decryptLightClientSnapshot,
  encryptLightClientSnapshot,
  restoreLightClientSnapshot,
  restoreLightClientSnapshotFile,
  saveLightClientSnapshotFile,
} from "../index.js";

function hash256(data) {
  const first = createHash("sha256").update(data).digest();
  return createHash("sha256").update(first).digest();
}

function mineRegtestHeader(parentHash, time, marker) {
  const header = Buffer.alloc(80);
  header.writeInt32LE(1, 0);
  Buffer.from(parentHash, "hex").reverse().copy(header, 4);
  Buffer.alloc(32, marker).copy(header, 36);
  header.writeUInt32LE(time, 68);
  header.writeUInt32LE(0x207fffff, 72);
  const target = BigInt("0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff");
  for (let nonce = 0; nonce <= 0xffffffff; nonce++) {
    header.writeUInt32LE(nonce, 76);
    if (BigInt(`0x${Buffer.from(hash256(header)).reverse().toString("hex")}`) <= target) {
      return header;
    }
  }
  throw new Error("Unable to mine the synthetic Regtest header");
}

function createTestSnapshot({ pendingTransactions = [] } = {}) {
  const headerChain = new BI3HeaderChain("regtest");
  const genesisTime = headerChain.getHeaderBytes(0).readUInt32LE(68);
  headerChain.addHeaders([
    mineRegtestHeader(headerChain.tipHash, genesisTime + 1, 9),
  ], { now: 2_000_000_000 });
  const addressGap = new BIP44AddressGap({
    mnemonic: `${"abandon ".repeat(23)}art`,
    network: "regtest",
    gapLimit: 2,
    maxAddresses: 20,
  });
  addressGap.getNextAddress();
  addressGap.observeUsedScripts([addressGap.getAddress(1).scriptPubKey]);
  const scripts = addressGap.getScripts();
  const ledger = new LightWalletLedger({ headerChain, scripts });
  const filterHex = "00";
  const filterHash = computeBasicFilterHash(Buffer.from(filterHex, "hex"));
  const filterAnchor = { height: 0, header: "00".repeat(32) };
  const filterRecords = [{
    height: 1,
    blockHash: headerChain.getHash(1),
    filterHex,
    filterHash,
    filterHeader: computeBasicFilterHeader(filterHash, filterAnchor.header),
  }];
  return {
    snapshot: createLightClientSnapshot({
      network: "regtest",
      headerChain,
      ledger,
      filterAnchor,
      filterRecords,
      addressStates: [addressGap.exportState()],
      pendingTransactions,
    }),
    scripts,
  };
}

test("encrypts, validates, and restores chain headers and anchored compact filters", () => {
  const pending = new Transaction();
  pending.addInput(Buffer.alloc(32, 7), 1);
  pending.addOutput(Buffer.from([0x51]), 1n);
  const pendingTransaction = {
    txid: pending.getId(),
    hex: pending.toHex(),
    feeSats: "1",
    state: "signed-not-relayed",
  };
  const { snapshot, scripts } = createTestSnapshot({
    pendingTransactions: [pendingTransaction],
  });
  const password = "light state password";
  const encrypted = encryptLightClientSnapshot(snapshot, password);
  assert.equal(encrypted.includes("mnemonic"), false);
  assert.throws(() => encryptLightClientSnapshot({
    ...snapshot,
    mnemonic: "never store a recovery phrase here",
  }, password), /Invalid BI3LYX light-client state payload/u);
  assert.throws(() => decryptLightClientSnapshot(encrypted, "wrong state password"),
    /Unable to decrypt/u);
  assert.throws(() => decryptLightClientSnapshot(`${encrypted}x`, password));

  const restored = restoreLightClientSnapshot(
    decryptLightClientSnapshot(encrypted, password),
    { network: "regtest", scripts, now: 2_000_000_000 },
  );
  assert.equal(restored.headerChain.height, 1);
  assert.deepEqual(restored.headerChain.exportHeaders(), snapshot.headers);
  assert.equal(restored.ledger.scannedHeight, 0);
  assert.deepEqual(restored.filterRecords, snapshot.filterRecords);
  assert.deepEqual(restored.addressStates, snapshot.addressStates);
  assert.deepEqual(restored.pendingTransactions, [pendingTransaction]);
  assert.deepEqual(restored.addressStates[0].issuedIndices, [0]);

  const invalidAddressState = structuredClone(snapshot);
  invalidAddressState.addressStates[0].issuedIndices.push(0);
  assert.throws(() => encryptLightClientSnapshot(invalidAddressState, password),
    /Invalid BI3LYX light-client state payload/u);

  const invalidPendingTransaction = structuredClone(snapshot);
  invalidPendingTransaction.pendingTransactions[0].txid = "ff".repeat(32);
  assert.throws(() => encryptLightClientSnapshot(invalidPendingTransaction, password),
    /does not match its transaction ID/u);

  const legacySnapshot = { ...snapshot, version: 3 };
  delete legacySnapshot.pendingTransactions;
  delete legacySnapshot.selectedAccount;
  assert.deepEqual(
    restoreLightClientSnapshot(legacySnapshot, {
      network: "regtest",
      scripts,
      now: 2_000_000_000,
    }).pendingTransactions,
    [],
  );

  const changedFilter = decryptLightClientSnapshot(encrypted, password);
  changedFilter.filterRecords[0].filterHex = "01";
  assert.throws(() => restoreLightClientSnapshot(changedFilter, {
    network: "regtest",
    scripts,
    now: 2_000_000_000,
  }), /compact filter hash is invalid/u);
  assert.throws(() => restoreLightClientSnapshot(
    decryptLightClientSnapshot(encrypted, password),
    { network: "main", scripts, now: 2_000_000_000 },
  ), /another network/u);
});

test("persists and restores a selected discovered BIP44 account", () => {
  const mnemonic = `${"abandon ".repeat(23)}art`;
  const accounts = new BIP44AccountManager({
    mnemonic,
    purpose: 44,
    network: "regtest",
  });
  const [receive0] = accounts.getAccountPools(0);
  receive0.observeUsedScripts([receive0.getAddress(0).scriptPubKey]);
  accounts.discoverNextAccount();
  accounts.selectAccount(1);

  const { snapshot } = createTestSnapshot();
  const selectedSnapshot = {
    ...snapshot,
    addressStates: accounts.getAddressStates(),
    selectedAccount: accounts.selectedAccount,
  };
  const restored = restoreLightClientSnapshot(selectedSnapshot, {
    network: "regtest",
    scripts: accounts.pools.flatMap((pool) => pool.getScripts()),
    now: 2_000_000_000,
  });
  assert.equal(restored.selectedAccount, 1);
  assert.equal(restored.addressStates.some((state) => state.account === 1), true);

  assert.throws(() => restoreLightClientSnapshot({
    ...selectedSnapshot,
    selectedAccount: 2,
  }, {
    network: "regtest",
    scripts: accounts.pools.flatMap((pool) => pool.getScripts()),
    now: 2_000_000_000,
  }), /Invalid BI3LYX light-client state payload/u);
});

test("atomically persists private encrypted state and resumes it after reload", async (t) => {
  const { snapshot, scripts } = createTestSnapshot();
  const directory = await mkdtemp(join(tmpdir(), "bi3lyx-light-state-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filePath = join(directory, "client-state.json");
  const password = "persistent state password";
  await saveLightClientSnapshotFile(filePath, snapshot, password);
  const mode = (await stat(filePath)).mode & 0o777;
  if (process.platform !== "win32") assert.equal(mode, 0o600);
  await saveLightClientSnapshotFile(filePath, snapshot, password);

  const restored = await restoreLightClientSnapshotFile(filePath, password, {
    network: "regtest",
    scripts,
    now: 2_000_000_000,
  });
  assert.equal(restored.headerChain.height, 1);
  assert.equal(restored.ledger.getBalanceSats(), 0n);
  await assert.rejects(() => restoreLightClientSnapshotFile(filePath, "wrong state password", {
    network: "regtest",
    scripts,
    now: 2_000_000_000,
  }), /Unable to decrypt/u);
  if (process.platform !== "win32") {
    const linkPath = join(directory, "state-link");
    await symlink(filePath, linkPath);
    await assert.rejects(() => restoreLightClientSnapshotFile(linkPath, password, {
      network: "regtest",
      scripts,
    }), /regular, bounded-size file/u);

    const unsafePath = join(directory, "unsafe-state");
    await copyFile(filePath, unsafePath);
    await chmod(unsafePath, 0o644);
    await assert.rejects(() => restoreLightClientSnapshotFile(unsafePath, password, {
      network: "regtest",
      scripts,
    }), /unsafe permissions/u);
  }
});
