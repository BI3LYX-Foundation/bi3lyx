import assert from "node:assert/strict";
import { test } from "node:test";
import * as bitcoin from "bitcoinjs-lib";
import { mkdtemp, readFile, rm, stat, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BIP44AccountManager,
  BIP44AddressGap,
  BI3LYX_COIN_TYPE,
  decryptWalletBackup,
  deriveAddress,
  deriveAddressRange,
  encryptWalletBackup,
  estimateP2pkhFeeSats,
  estimateP2wpkhFeeSats,
  generateMnemonic24,
  isValidMnemonic,
  mnemonicToSeed,
  restoreWalletBackupFile,
  saveWalletBackupFile,
  selectP2pkhCoins,
  selectP2wpkhCoins,
  signP2pkhTransaction,
  signP2wpkhTransaction,
} from "../index.js";

const VECTOR_MNEMONIC =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

test("estimates conservative P2WPKH virtual size and fee from output scripts", () => {
  assert.deepEqual(
    estimateP2wpkhFeeSats({
      inputCount: 1,
      outputScriptLengths: [22, 22],
      satPerVbyte: 2,
    }),
    { virtualBytes: 141, satPerVbyte: 2n, feeSats: 282n },
  );
  assert.deepEqual(
    estimateP2wpkhFeeSats({
      inputCount: 1,
      outputScriptLengths: [22],
      satPerVbyte: 5n,
    }),
    { virtualBytes: 110, satPerVbyte: 5n, feeSats: 550n },
  );
  assert.throws(() => estimateP2wpkhFeeSats({
    inputCount: 1,
    outputScriptLengths: [22],
    satPerVbyte: 0,
  }), /positive/u);
});

test("estimates conservative P2PKH transaction size and fee", () => {
  assert.deepEqual(
    estimateP2pkhFeeSats({
      inputCount: 1,
      outputScriptLengths: [25, 25],
      satPerVbyte: 2,
    }),
    { virtualBytes: 227, satPerVbyte: 2n, feeSats: 454n },
  );
  assert.throws(() => estimateP2pkhFeeSats({
    inputCount: 1,
    outputScriptLengths: [25],
    satPerVbyte: 0,
  }), /positive/u);
});

test("validates BIP39 checksum and matches the published seed vector", () => {
  const mnemonic24 = `${"abandon ".repeat(23)}art`;
  assert.equal(isValidMnemonic(VECTOR_MNEMONIC), true);
  assert.equal(isValidMnemonic(mnemonic24), true);
  assert.equal(isValidMnemonic(`${"abandon ".repeat(23)}abandon`), false);
  assert.equal(
    Buffer.from(mnemonicToSeed(VECTOR_MNEMONIC)).toString("hex"),
    "5eb00bbddcf069084889a8ab9155568165f5c453ccb85e70811aaed6f6da5fc19a5ac40b389cd370d086206dec8aa6c43daea6690f20ad3d8d48b2d2ce9e38e4",
  );
  assert.equal(
    Buffer.from(mnemonicToSeed(VECTOR_MNEMONIC, "TREZOR")).toString("hex"),
    "c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04",
  );
});

test("generates a valid 24-word BIP39 mnemonic", () => {
  const mnemonic = generateMnemonic24();
  assert.equal(mnemonic.split(" ").length, 24);
  assert.equal(isValidMnemonic(mnemonic), true);
});

test("derives deterministic BI3LYX BIP44 and BIP84 mainnet and regtest addresses", () => {
  assert.equal(BI3LYX_COIN_TYPE, 20261109);
  const legacy = deriveAddress({ mnemonic: VECTOR_MNEMONIC, purpose: 44 });
  const segwit = deriveAddress({ mnemonic: VECTOR_MNEMONIC, purpose: 84 });
  const restored = deriveAddress({ mnemonic: VECTOR_MNEMONIC, purpose: 84 });
  const regtest = deriveAddress({ mnemonic: VECTOR_MNEMONIC, purpose: 84, network: "regtest" });

  assert.equal(legacy.path, "m/44'/20261109'/0'/0/0");
  assert.equal(segwit.path, "m/84'/20261109'/0'/0/0");
  assert.equal(legacy.address, "ME2GDWoj4QkYfwi7JVJ7xXzygvLmnd3o2W");
  assert.equal(bitcoin.address.fromBase58Check(legacy.address).version, 0x32);
  assert.equal(segwit.address, "bi31qx88e6yq3vnnfn5z6avks2uz2j2uy2ws4fthmuz");
  assert.equal(regtest.path, "m/84'/1'/0'/0/0");
  assert.equal(regtest.address, "bi3t1q6rz28mcfaxtmd6v789l9rrlrusdprr9px7cuwc");
  const regtestLegacy = deriveAddress({
    mnemonic: VECTOR_MNEMONIC,
    purpose: 44,
    network: "regtest",
  });
  assert.equal(bitcoin.address.fromBase58Check(regtestLegacy.address).version, 111);
  assert.equal(regtestLegacy.path, "m/44'/1'/0'/0/0");
  assert.deepEqual(restored, segwit);
  assert.notEqual(regtest.address, segwit.address);
});

test("derives bounded BIP44/BIP84 address ranges with matching output scripts", () => {
  const range = deriveAddressRange({
    mnemonic: VECTOR_MNEMONIC,
    purpose: 84,
    count: 3,
  });
  assert.equal(range.length, 3);
  assert.deepEqual(range.map(({ path }) => path), [
    "m/84'/20261109'/0'/0/0",
    "m/84'/20261109'/0'/0/1",
    "m/84'/20261109'/0'/0/2",
  ]);
  assert.ok(range.every(({ scriptPubKey }) => scriptPubKey.startsWith("0014")));
  assert.equal(deriveAddressRange({
    mnemonic: VECTOR_MNEMONIC,
    purpose: 44,
    account: 2,
    change: 1,
    startIndex: 3,
    count: 1,
  })[0].path, "m/44'/20261109'/2'/1/3");
  assert.throws(() => deriveAddressRange({
    mnemonic: VECTOR_MNEMONIC,
    count: 0,
  }), /1 to 1000/u);
});

test("discovers sequential BIP44 accounts and restores their selection", () => {
  const accounts = new BIP44AccountManager({
    mnemonic: VECTOR_MNEMONIC,
    purpose: 44,
    network: "regtest",
  });
  const [receive0] = accounts.getAccountPools(0);
  receive0.observeUsedScripts([receive0.getAddress(0).scriptPubKey]);
  const [receive1] = accounts.discoverNextAccount();
  assert.equal(receive1.getAddress(0).path, "m/44'/1'/1'/0/0");
  assert.equal(accounts.getAccounts().length, 2);
  assert.equal(accounts.discoverNextAccount(), null);
  accounts.selectAccount(1);
  assert.equal(accounts.getReceiveAddress().path, "m/44'/1'/1'/0/0");

  const restored = new BIP44AccountManager({
    mnemonic: VECTOR_MNEMONIC,
    purpose: 44,
    network: "regtest",
    addressStates: accounts.getAddressStates(),
    selectedAccount: accounts.selectedAccount,
  });
  assert.equal(restored.selectedAccount, 1);
  assert.equal(restored.getReceiveAddress().path, "m/44'/1'/1'/0/0");
  assert.throws(() => restored.selectAccount(2), /not discovered/u);
});

test("extends the BIP44/BIP84 discovery window by the configured gap and restores it", () => {
  const gap = new BIP44AddressGap({
    mnemonic: VECTOR_MNEMONIC,
    network: "regtest",
    gapLimit: 2,
    maxAddresses: 20,
  });
  assert.equal(gap.getAddresses().length, 2);
  const extended = gap.observeUsedScripts([gap.getAddress(1).scriptPubKey]);
  assert.equal(gap.highestUsedIndex, 1);
  assert.equal(extended.length, 2);
  assert.equal(extended[0].path, "m/84'/1'/0'/0/2");
  assert.equal(gap.getAddresses().length, 4);

  const restored = new BIP44AddressGap({
    mnemonic: VECTOR_MNEMONIC,
    network: "regtest",
    gapLimit: 2,
    maxAddresses: 20,
    state: gap.exportState(),
  });
  assert.deepEqual(restored.getAddresses(), gap.getAddresses());
  assert.equal(restored.highestUsedIndex, 1);
  assert.deepEqual(restored.observeUsedScripts([restored.getAddress(3).scriptPubKey])
    .map(({ path }) => path), ["m/84'/1'/0'/0/4", "m/84'/1'/0'/0/5"]);
});

test("tracks issued receive addresses across encrypted wallet-state restoration", () => {
  const gap = new BIP44AddressGap({
    mnemonic: VECTOR_MNEMONIC,
    network: "regtest",
    gapLimit: 2,
    maxAddresses: 20,
  });
  assert.equal(gap.getNextAddress().path, "m/84'/1'/0'/0/0");
  assert.equal(gap.getNextAddress().path, "m/84'/1'/0'/0/1");
  const state = gap.exportState();
  const restored = new BIP44AddressGap({
    mnemonic: VECTOR_MNEMONIC,
    network: "regtest",
    gapLimit: 2,
    maxAddresses: 20,
    state,
  });
  assert.equal(restored.getNextAddress().path, "m/84'/1'/0'/0/2");
});

test("keeps issued-address lookahead within the configured maximum", () => {
  const gap = new BIP44AddressGap({
    mnemonic: VECTOR_MNEMONIC,
    network: "regtest",
    gapLimit: 2,
    maxAddresses: 3,
  });
  assert.equal(gap.getNextAddress().path, "m/84'/1'/0'/0/0");
  assert.equal(gap.getNextAddress().path, "m/84'/1'/0'/0/1");
  assert.equal(gap.getNextAddress().path, "m/84'/1'/0'/0/2");
  assert.equal(gap.exportState().derivedCount, 3);
  const restored = new BIP44AddressGap({
    mnemonic: VECTOR_MNEMONIC,
    network: "regtest",
    gapLimit: 2,
    maxAddresses: 3,
    state: gap.exportState(),
  });
  assert.throws(() => restored.getNextAddress(), /configured address limit/u);
});

test("selects spendable P2WPKH UTXOs and calculates change or dust fees", () => {
  const receive = deriveAddress({ mnemonic: VECTOR_MNEMONIC });
  const change = deriveAddress({ mnemonic: VECTOR_MNEMONIC, index: 1 });
  const recipient = deriveAddress({ mnemonic: VECTOR_MNEMONIC, index: 2 }).address;
  const utxo = {
    txid: "ab".repeat(32),
    vout: 0,
    valueSats: 100_000n,
    scriptPubKey: receive.scriptPubKey,
    addressIndex: 0,
    spendable: true,
  };
  const withChange = selectP2wpkhCoins({
    utxos: [utxo, { ...utxo, txid: "cd".repeat(32), spendable: false }],
    outputs: [{ address: recipient, valueSats: 10_000n }],
    changeAddress: change.address,
    satPerVbyte: 2,
  });
  assert.equal(withChange.inputs.length, 1);
  assert.equal(withChange.outputs.length, 2);
  assert.equal(withChange.feeSats, BigInt(withChange.virtualBytes) * 2n);
  assert.equal(withChange.changeSats, 100_000n - 10_000n - withChange.feeSats);

  const dust = selectP2wpkhCoins({
    utxos: [{ ...utxo, valueSats: 10_400n }],
    outputs: [{ address: recipient, valueSats: 10_000n }],
    changeAddress: change.address,
    satPerVbyte: 1,
  });
  assert.equal(dust.outputs.length, 1);
  assert.equal(dust.changeSats, 0n);
  assert.equal(dust.feeSats, 400n);
  assert.throws(() => selectP2wpkhCoins({
    utxos: [{ ...utxo, valueSats: 10_000n }],
    outputs: [{ address: recipient, valueSats: 10_000n }],
    changeAddress: change.address,
    satPerVbyte: 1,
  }), /Insufficient/u);
});

test("selects and signs BIP44 P2PKH inputs with verified previous transactions", () => {
  const receive = deriveAddress({ mnemonic: VECTOR_MNEMONIC, purpose: 44, network: "regtest" });
  const change = deriveAddress({
    mnemonic: VECTOR_MNEMONIC,
    purpose: 44,
    change: 1,
    network: "regtest",
  });
  const destination = deriveAddress({
    mnemonic: VECTOR_MNEMONIC,
    purpose: 44,
    index: 4,
    network: "regtest",
  });
  const previous = new bitcoin.Transaction();
  previous.addInput(Buffer.alloc(32), 0xffffffff);
  previous.addOutput(Buffer.from(receive.scriptPubKey, "hex"), 100_000n);
  const utxo = {
    txid: previous.getId(),
    vout: 0,
    valueSats: 100_000n,
    scriptPubKey: receive.scriptPubKey,
    nonWitnessUtxo: previous.toHex(),
    addressIndex: 0,
    account: 0,
    change: 0,
    spendable: true,
  };
  const selection = selectP2pkhCoins({
    utxos: [utxo],
    outputs: [{ address: destination.address, valueSats: 50_000n }],
    changeAddress: change.address,
    satPerVbyte: 2,
    network: "regtest",
  });
  assert.equal(selection.changeSats > 0n, true);

  const signed = signP2pkhTransaction({
    mnemonic: VECTOR_MNEMONIC,
    network: "regtest",
    inputs: selection.inputs,
    outputs: selection.outputs,
    feeSats: selection.feeSats,
  });
  const transaction = bitcoin.Transaction.fromHex(signed.hex);
  assert.equal(transaction.ins.length, 1);
  assert.equal(transaction.ins[0].witness.length, 0);
  assert.ok(transaction.ins[0].script.length > 0);

  assert.throws(() => signP2pkhTransaction({
    mnemonic: VECTOR_MNEMONIC,
    network: "regtest",
    inputs: [{ ...selection.inputs[0], nonWitnessUtxo: new bitcoin.Transaction().toHex() }],
    outputs: selection.outputs,
    feeSats: selection.feeSats,
  }), /previous transaction|claimed P2PKH input/iu);
});

test("a generated 24-word wallet restores to the same BI3LYX address", () => {
  const mnemonic = generateMnemonic24();
  const original = deriveAddress({ mnemonic, purpose: 84 });
  const backup = encryptWalletBackup({ mnemonic, network: "main" }, "another sufficiently long password");
  const restored = decryptWalletBackup(backup, "another sufficiently long password");
  assert.deepEqual(deriveAddress(restored), original);
});

test("signs a SegWit transaction locally and rejects unowned or unbalanced inputs", () => {
  const receive = deriveAddress({ mnemonic: VECTOR_MNEMONIC, purpose: 84 });
  const change = deriveAddress({ mnemonic: VECTOR_MNEMONIC, purpose: 84, index: 1 });
  const input = {
    txid: "11".repeat(32),
    vout: 0,
    valueSats: 100_000n,
    addressIndex: 0,
    scriptPubKey: Buffer.from(bitcoin.address.toOutputScript(receive.address, {
      bech32: "bi3",
      pubKeyHash: 0x32,
      scriptHash: 0x33,
      wif: 0xb0,
    })).toString("hex"),
  };
  const transaction = signP2wpkhTransaction({
    mnemonic: VECTOR_MNEMONIC,
    inputs: [input],
    outputs: [{ address: change.address, valueSats: 99_000n }],
    feeSats: 1_000n,
  });
  const decoded = bitcoin.Transaction.fromHex(transaction.hex);
  assert.equal(transaction.feeSats, "1000");
  assert.match(transaction.txid, /^[0-9a-f]{64}$/u);
  assert.equal(decoded.ins.length, 1);
  assert.equal(decoded.outs.length, 1);
  assert.equal(decoded.ins[0].witness.length, 2);
  assert.ok(decoded.virtualSize() <= estimateP2wpkhFeeSats({
    inputCount: 1,
    outputScriptLengths: [Buffer.from(decoded.outs[0].script).length],
    satPerVbyte: 1,
  }).virtualBytes);

  assert.throws(() => signP2wpkhTransaction({
    mnemonic: VECTOR_MNEMONIC,
    inputs: [{ ...input, scriptPubKey: "0014" + "00".repeat(20) }],
    outputs: [{ address: change.address, valueSats: 99_000n }],
    feeSats: 1_000n,
  }), /does not match/u);
  assert.throws(() => signP2wpkhTransaction({
    mnemonic: VECTOR_MNEMONIC,
    inputs: [input],
    outputs: [{ address: change.address, valueSats: 99_001n }],
    feeSats: 1_000n,
  }), /do not balance/u);
});

test("encrypts and restores BIP44 wallet backups and rejects password or data tampering", () => {
  const wallet = {
    mnemonic: VECTOR_MNEMONIC,
    passphrase: "local-only passphrase",
    network: "main",
    purpose: 44,
  };
  const backup = encryptWalletBackup(wallet, "a sufficiently long password");
  assert.deepEqual(decryptWalletBackup(backup, "a sufficiently long password"), wallet);
  assert.throws(() => decryptWalletBackup(backup, "wrong password"), /Unable to decrypt/u);

  const envelope = JSON.parse(backup);
  envelope.ciphertext = `${envelope.ciphertext.slice(0, -4)}AAAA`;
  assert.throws(() => decryptWalletBackup(JSON.stringify(envelope), "a sufficiently long password"));
});

test("wallet backup rejects a mismatched or missing network", () => {
  assert.throws(
    () => encryptWalletBackup({ mnemonic: VECTOR_MNEMONIC, passphrase: "local" }, "a sufficiently long password"),
    /explicit Mainnet or Regtest network/u,
  );
  const backup = encryptWalletBackup(
    { mnemonic: VECTOR_MNEMONIC, passphrase: "local", network: "main" },
    "a sufficiently long password",
  );
  const restored = decryptWalletBackup(backup, "a sufficiently long password");
  assert.equal(restored.network, "main");
});

test("saves encrypted backups without overwriting and restores them from a private file", async () => {
  const directory = await mkdtemp(join(tmpdir(), "bi3lyx-wallet-test-"));
  const backupPath = join(directory, "wallet.bi3bak");
  const wallet = { mnemonic: VECTOR_MNEMONIC, passphrase: "private", network: "main", purpose: 44 };
  try {
    await saveWalletBackupFile(backupPath, wallet, "a sufficiently long password");
    const stored = await readFile(backupPath, "utf8");
    assert.equal(stored.includes(VECTOR_MNEMONIC), false);
    if (process.platform !== "win32") {
      assert.equal((await stat(backupPath)).mode & 0o077, 0);
    }
    assert.deepEqual(
      await restoreWalletBackupFile(backupPath, "a sufficiently long password"),
      wallet,
    );
    await assert.rejects(
      saveWalletBackupFile(backupPath, wallet, "a sufficiently long password"),
      { code: "EEXIST" },
    );
    const symlinkPath = join(directory, "wallet-link.bi3bak");
    await symlink(backupPath, symlinkPath);
    await assert.rejects(
      restoreWalletBackupFile(symlinkPath, "a sufficiently long password"),
      /regular, bounded-size file/u,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects malformed derivation inputs instead of deriving with ambiguous paths", () => {
  assert.throws(() => deriveAddress({ mnemonic: VECTOR_MNEMONIC, purpose: 49 }), /Purpose/u);
  assert.throws(() => deriveAddress({ mnemonic: VECTOR_MNEMONIC, index: 0x80000000 }), /index/u);
  assert.throws(
    () => deriveAddress({ mnemonic: VECTOR_MNEMONIC, passphrase: 42 }),
    /passphrase/u,
  );
});
