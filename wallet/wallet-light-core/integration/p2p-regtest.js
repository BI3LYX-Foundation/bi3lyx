import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as bitcoin from "bitcoinjs-lib";
import {
  BIP44AddressGap,
  BI3HeaderChain,
  BI3LightClientSyncController,
  BI3PeerManager,
  BI3WalletRuntime,
  createLightClientSnapshot,
  deriveAddress,
  generateMnemonic24,
  LightWalletLedger,
  restoreWalletBackupFile,
  restoreLightClientSnapshotFile,
  saveWalletBackupFile,
  saveLightClientSnapshotFile,
  signP2pkhTransaction,
  signP2wpkhTransaction,
} from "../index.js";

const nodeBinary = process.env.BI3LYX_NODE;
if (!nodeBinary) throw new Error("Set BI3LYX_NODE to a compiled BI3LYX node executable");

async function reservePorts(count) {
  const servers = Array.from({ length: count }, () => net.createServer());
  try {
    await Promise.all(servers.map((server) => new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    })));
    return servers.map((server) => server.address().port);
  } finally {
    await Promise.all(servers.map((server) => new Promise((resolve, reject) => {
      if (!server.listening) return resolve();
      server.close((error) => error ? reject(error) : resolve());
    })));
  }
}

const dataDirectory = await mkdtemp(join(tmpdir(), "bi3lyx-light-p2p-"));
const [p2pPort, rpcPort, secondP2pPort, secondRpcPort] = await reservePorts(4);
const node = spawn(nodeBinary, [
  "-regtest",
  `-datadir=${dataDirectory}`,
  `-port=${p2pPort}`,
  `-rpcport=${rpcPort}`,
  "-rpcbind=127.0.0.1",
  "-rpcallowip=127.0.0.1",
  "-server=1",
  "-listen=1",
  "-blockfilterindex=1",
  "-peerblockfilters=1",
  "-printtoconsole=0",
], { stdio: "ignore" });
let nodeExit;
let nodeSpawnError;
let secondNode;
let secondNodeExit;
let secondNodeSpawnError;
let peer;
let peerManager;
let runtime;
let restartedRuntime;
let rpcAuthorization;
node.once("error", (error) => {
  nodeSpawnError = error;
});
node.once("exit", (code, signal) => {
  nodeExit = { code, signal };
});

async function rpc(method, params = []) {
  return rpcAt(rpcPort, dataDirectory, method, params);
}

async function rpcAt(port, directory, method, params = []) {
  let authorization = rpcAuthorization;
  if (directory !== dataDirectory || !authorization) {
    const cookie = (await readFile(join(directory, "regtest", ".cookie"), "utf8")).trim();
    authorization = `Basic ${Buffer.from(cookie).toString("base64")}`;
    if (directory === dataDirectory) rpcAuthorization = authorization;
  }
  const response = await fetch(`http://127.0.0.1:${port}/`, {
    method: "POST",
    headers: {
      authorization,
      "content-type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "1.0", id: "p2p-filter-test", method, params }),
  });
  const body = await response.json();
  if (body.error) throw new Error(`${method} failed: ${body.error.message}`);
  return body.result;
}

async function waitForNodeExit(timeoutMs) {
  if (nodeExit) return;
  let timer;
  await Promise.race([
    new Promise((resolve) => node.once("exit", resolve)),
    new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs); }),
  ]);
  clearTimeout(timer);
}

try {
  const mnemonic = generateMnemonic24();
  const receiveGap = new BIP44AddressGap({
    mnemonic, network: "regtest", purpose: 44, change: 0,
  });
  const changeGap = new BIP44AddressGap({
    mnemonic, network: "regtest", purpose: 44, change: 1,
  });
  const receive = receiveGap.getAddress(19);
  const change = changeGap.getAddress(0);
  const backupPath = join(dataDirectory, "wallet.bi3bak");
  await saveWalletBackupFile(backupPath, { mnemonic, network: "regtest" }, "regtest backup test password");
  const restored = await restoreWalletBackupFile(backupPath, "regtest backup test password");
  assert.equal(
    deriveAddress({ ...restored, network: "regtest", purpose: 44, index: 19 }).address,
    receive.address,
    "backup restoration reproduces the gap-window Regtest receive address",
  );

  let genesisHash;
  let genesisFilter;
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (nodeSpawnError) throw new Error(`Unable to start temporary BI3LYX Regtest node: ${nodeSpawnError.message}`);
    if (nodeExit) throw new Error(`Temporary BI3LYX Regtest node exited: ${JSON.stringify(nodeExit)}`);
    try {
      genesisHash = await rpc("getblockhash", [0]);
      genesisFilter = await rpc("getblockfilter", [genesisHash, "basic"]);
      ready = true;
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  assert.equal(ready, true, "isolated Regtest node and basic-filter index become ready");
  await rpc("generatetoaddress", [101, receive.address]);
  const stopHeight = await rpc("getblockcount");
  const stopHash = await rpc("getblockhash", [stopHeight]);
  const stopFilter = await rpc("getblockfilter", [stopHash, "basic"]);

  const secondDataDirectory = join(dataDirectory, "independent-peer");
  await mkdir(secondDataDirectory);
  secondNode = spawn(nodeBinary, [
    "-regtest",
    `-datadir=${secondDataDirectory}`,
    `-port=${secondP2pPort}`,
    `-rpcport=${secondRpcPort}`,
    "-rpcbind=127.0.0.1",
    "-rpcallowip=127.0.0.1",
    `-connect=127.0.0.1:${p2pPort}`,
    "-server=1",
    "-listen=1",
    "-blockfilterindex=1",
    "-peerblockfilters=1",
    "-printtoconsole=0",
  ], { stdio: "ignore" });
  secondNode.once("error", (error) => {
    secondNodeSpawnError = error;
  });
  secondNode.once("exit", (code, signal) => {
    secondNodeExit = { code, signal };
  });
  let secondReady = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (secondNodeSpawnError) throw new Error(`Unable to start second isolated Regtest node: ${secondNodeSpawnError.message}`);
    if (secondNodeExit) throw new Error(`Second isolated Regtest node exited: ${JSON.stringify(secondNodeExit)}`);
    try {
      const peerHeight = await rpcAt(secondRpcPort, secondDataDirectory, "getblockcount");
      if (peerHeight === stopHeight) {
        await rpcAt(secondRpcPort, secondDataDirectory, "getblockfilter", [stopHash, "basic"]);
        secondReady = true;
        break;
      }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  assert.equal(secondReady, true, "second isolated node independently syncs the test chain and filter index");
  const secondStopFilter = await rpcAt(secondRpcPort, secondDataDirectory, "getblockfilter", [stopHash, "basic"]);
  assert.equal(secondStopFilter.header, stopFilter.header);

  const bootstrapPeers = [
    { host: "127.0.0.1", port: p2pPort, operatorId: "regtest-node-1" },
    { host: "127.0.0.1", port: secondP2pPort, operatorId: "regtest-node-2" },
  ];
  peerManager = new BI3PeerManager({
    network: "regtest",
    bootstrapPeers,
    maxPeers: 2,
    minimumPeers: 2,
    tickIntervalMs: 100,
    discoveryIntervalMs: 60_000,
    connectTimeoutMs: 20_000,
  });
  await peerManager.start();
  const connectedPeers = await peerManager.waitForPeers(2, 20_000);
  assert.equal(connectedPeers.length, 2, "light client maintains two distinct peer connections");
  const droppedPeer = connectedPeers[0].peer;
  droppedPeer.close();
  let reconnectedPeers = [];
  for (let attempt = 0; attempt < 200; attempt++) {
    reconnectedPeers = peerManager.getPeers();
    if (reconnectedPeers.length === 2 &&
        new Set(reconnectedPeers.map((entry) => entry.operatorId)).size === 2 &&
        reconnectedPeers.every((entry) => entry.peer !== droppedPeer)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(reconnectedPeers.length, 2, "peer manager restores the minimum peer count after disconnect");
  assert.equal(new Set(reconnectedPeers.map((entry) => entry.operatorId)).size, 2,
    "reconnected quorum retains distinct configured operator labels");
  assert.ok(reconnectedPeers.every((entry) => entry.peer !== droppedPeer),
    "reconnection creates a fresh peer session");
  peer = reconnectedPeers[0].peer;

  const headerChain = new BI3HeaderChain("regtest");
  const receiveScript = Buffer.from(bitcoin.address.toOutputScript(receive.address, {
    bech32: "bi3t",
    pubKeyHash: 111,
    scriptHash: 196,
    wif: 239,
  }));
  const changeScript = Buffer.from(bitcoin.address.toOutputScript(change.address, {
    bech32: "bi3t",
    pubKeyHash: 111,
    scriptHash: 196,
    wif: 239,
  }));
  const walletScripts = [...receiveGap.getScripts(), ...changeGap.getScripts()];
  const ledger = new LightWalletLedger({
    headerChain,
    scripts: walletScripts,
  });
  const syncController = new BI3LightClientSyncController({
    network: "regtest",
    peerManager,
    headerChain,
    ledger,
    scripts: [],
    addressPools: [receiveGap, changeGap],
    trustedFilterCheckpoints: [
      {
        height: 0,
        blockHash: genesisHash,
        filterHeader: genesisFilter.header,
        source: "isolated Regtest Core filter index",
      },
      {
        height: stopHeight,
        blockHash: stopHash,
        filterHeader: stopFilter.header,
        source: "isolated Regtest Core filter index",
      },
    ],
  });
  const syncResult = await syncController.syncOnce();
  assert.equal(syncResult.headerHeight, stopHeight);
  assert.equal(syncResult.filterHeight, stopHeight);
  assert.equal(syncResult.scannedHeight, stopHeight);
  assert.equal(headerChain.tipHash, stopHash);
  assert.equal(receiveGap.getAddresses().length, 40,
    "use of the final initial lookahead address expands the BIP44 discovery gap");
  assert.equal(receiveGap.highestUsedIndex, 19);
  const blockHashes = Array.from({ length: stopHeight }, (_, index) =>
    headerChain.getHash(index + 1));
  for (let height = 1; height <= stopHeight; height++) {
    assert.equal(blockHashes[height - 1], await rpc("getblockhash", [height]),
      `validated Regtest header at height ${height}`);
  }
  const filterRecords = syncController.getFilterRecords();
  assert.equal(filterRecords.length, stopHeight);
  assert.ok(ledger.getHistory().some((entry) => entry.height === 1),
    "wallet receive script is detected in the first mined block filter");

  const spendable = ledger.getUtxos().find((utxo) =>
    utxo.coinbase && utxo.spendable && utxo.scriptPubKey === receiveScript.toString("hex"));
  assert.ok(spendable, "P2P-verified blocks identify a mature and unspent wallet UTXO");
  const inputValue = spendable.valueSats;
  const signed = signP2pkhTransaction({
    mnemonic: restored.mnemonic,
    network: "regtest",
    inputs: [{
      txid: spendable.txid,
      vout: spendable.vout,
      valueSats: inputValue,
      addressIndex: 19,
      scriptPubKey: spendable.scriptPubKey,
      nonWitnessUtxo: spendable.nonWitnessUtxo,
    }],
    outputs: [{ address: change.address, valueSats: inputValue - 1_000n }],
    feeSats: 1_000n,
  });
  await peer.relayRawTransaction(signed.hex);
  let mempoolEntry;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      mempoolEntry = await rpc("getmempoolentry", [signed.txid]);
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  assert.ok(mempoolEntry, "locally signed transaction reached the isolated Regtest node mempool via P2P");
  const mined = await rpc("generatetoaddress", [1, change.address]);
  const confirmationHeaders = await peer.getBlockHeaders({
    locators: [stopHash],
    stopHash: mined[0],
    timeoutMs: 20_000,
  });
  assert.equal(confirmationHeaders.length, 1);
  headerChain.addHeaders(confirmationHeaders);
  assert.equal(headerChain.height, stopHeight + 1);
  assert.equal(headerChain.tipHash, mined[0]);
  const confirmationBlock = await peer.getVerifiedBlock({
    blockHash: mined[0],
    expectedHeader: headerChain.getHeaderBytes(headerChain.height),
    timeoutMs: 20_000,
  });
  const confirmedTransaction = confirmationBlock.transactions.find((transaction) => transaction.getId() === signed.txid);
  assert.ok(confirmedTransaction, "locally signed transaction is included in a Merkle-verified block");
  ledger.applyBlockPayload(stopHeight + 1, confirmationBlock.payload);
  const newOutput = confirmedTransaction.outs.find((output) => Buffer.from(output.script).equals(changeScript));
  assert.equal(newOutput?.value, inputValue - 1_000n);
  assert.equal(headerChain.height - (stopHeight + 1) + 1, 1, "P2P-validated tip reports one confirmation");
  assert.equal(ledger.getHistory().find((entry) => entry.txid === signed.txid)?.netSats, -1_000n);
  const updatedSync = await syncController.syncOnce();
  assert.equal(updatedSync.headerHeight, stopHeight + 1);
  assert.equal(syncController.getAddressGapStates()[1].usedIndices.includes(0), true);
  const statePath = join(dataDirectory, "wallet.lightstate");
  const snapshot = createLightClientSnapshot({
    network: "regtest",
    headerChain,
    ledger,
    filterAnchor: { height: 0, header: genesisFilter.header },
    filterRecords,
    addressStates: syncController.getAddressGapStates(),
  });
  await saveLightClientSnapshotFile(statePath, snapshot, "regtest light state password");
  const resumed = await restoreLightClientSnapshotFile(statePath, "regtest light state password", {
    network: "regtest",
    scripts: walletScripts,
  });
  assert.equal(resumed.headerChain.tipHash, headerChain.tipHash);
  assert.equal(resumed.ledger.getBalanceSats(), ledger.getBalanceSats());
  assert.deepEqual(resumed.ledger.getHistory(), ledger.getHistory());
  assert.deepEqual(resumed.ledger.getUtxos(), ledger.getUtxos());
  assert.equal(resumed.filterRecords.length, stopHeight);
  const restoredReceiveGap = new BIP44AddressGap({
    mnemonic: restored.mnemonic,
    network: "regtest",
    purpose: 44,
    change: 0,
    state: resumed.addressStates[0],
  });
  assert.deepEqual(restoredReceiveGap.getAddresses(), receiveGap.getAddresses());

  const runtimeMnemonic = mnemonic;
  runtime = BI3WalletRuntime.restore(runtimeMnemonic, "regtest");
  const runtimeAddress = deriveAddress({
    mnemonic: runtimeMnemonic,
    network: "regtest",
    purpose: runtime.purpose,
    index: 0,
  });
  assert.ok(runtimeAddress.address);
  const runtimeStatePath = join(dataDirectory, "runtime.lightstate");
  const runtimePassword = "regtest runtime state password";
  const runtimeTipHash = await rpc("getblockhash", [stopHeight + 1]);
  const runtimeTipFilter = await rpc("getblockfilter", [runtimeTipHash, "basic"]);
  const runtimeCheckpoints = [
    {
      height: 0,
      blockHash: genesisHash,
      filterHeader: genesisFilter.header,
      source: "isolated Regtest Core filter index",
    },
    {
      height: stopHeight,
      blockHash: stopHash,
      filterHeader: stopFilter.header,
      source: "isolated Regtest Core filter index",
    },
    {
      height: stopHeight + 1,
      blockHash: runtimeTipHash,
      filterHeader: runtimeTipFilter.header,
      source: "isolated Regtest Core filter index",
    },
  ];
  await runtime.startSync({
    bootstrapPeers,
    trustedFilterCheckpoints: runtimeCheckpoints,
    statePath: runtimeStatePath,
    statePassword: runtimePassword,
  });
  const runtimeBeforeSend = runtime.getStatus();
  assert.equal(runtimeBeforeSend.syncState, "synchronized");
  assert.equal(runtimeBeforeSend.address, runtimeAddress.address);
  assert.equal(runtimeBeforeSend.scannedHeight, stopHeight + 1);
  assert.ok(BigInt(runtimeBeforeSend.balanceSats) > 0n,
    "shared runtime reports a balance only after scanning through the checkpointed tip");
  const externalAddress = deriveAddress({
    mnemonic: generateMnemonic24(),
    network: "regtest",
  }).address;
  const proposal = runtime.prepareTransaction({
    address: externalAddress,
    amountSats: "1000",
    satPerVbyte: "1",
  });
  assert.equal(proposal.amountSats, "1000");
  assert.ok(BigInt(proposal.feeSats) > 0n);
  await rpc("setnetworkactive", [false]);
  await rpcAt(secondRpcPort, secondDataDirectory, "setnetworkactive", [false]);
  let noPeerError;
  try {
    await runtime.confirmTransaction(proposal.id);
  } catch (error) {
    noPeerError = error;
  }
  assert.match(noPeerError?.message ?? "", /No connected BI3LYX peers/u);
  assert.equal(runtime.getStatus().pendingTransactions.length, 1);
  assert.equal(runtime.getStatus().pendingTransactions[0].state, "signed-not-relayed");
  await runtime.stopSync();
  await rpc("setnetworkactive", [true]);
  await rpcAt(secondRpcPort, secondDataDirectory, "setnetworkactive", [true]);
  runtime = BI3WalletRuntime.restore(runtimeMnemonic, "regtest");
  await runtime.startSync({
    bootstrapPeers,
    trustedFilterCheckpoints: runtimeCheckpoints,
    statePath: runtimeStatePath,
    statePassword: runtimePassword,
  });
  assert.equal(runtime.getStatus().pendingTransactions.length, 1);
  assert.equal(runtime.getStatus().pendingTransactions[0].state, "signed-not-relayed");
  const pendingTxid = runtime.getStatus().pendingTransactions[0].txid;
  const runtimeRelay = await runtime.broadcastPendingTransaction(pendingTxid);
  assert.equal(runtimeRelay.state, "sent-unconfirmed");
  assert.ok(runtimeRelay.sentToPeers > 0);
  let runtimeMempoolEntry;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      runtimeMempoolEntry = await rpc("getmempoolentry", [runtimeRelay.txid]);
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  assert.ok(runtimeMempoolEntry, "shared runtime locally signs and relays the explicitly confirmed transaction");
  const runtimeConfirmationBlock = (await rpc("generatetoaddress", [1, externalAddress]))[0];
  const runtimeConfirmationHeight = await rpc("getblockcount");
  const runtimeConfirmationFilter = await rpc("getblockfilter", [runtimeConfirmationBlock, "basic"]);
  await runtime.stopSync();
  runtime = BI3WalletRuntime.restore(runtimeMnemonic, "regtest");
  await runtime.startSync({
    bootstrapPeers,
    trustedFilterCheckpoints: [
      ...runtimeCheckpoints,
      {
        height: runtimeConfirmationHeight,
        blockHash: runtimeConfirmationBlock,
        filterHeader: runtimeConfirmationFilter.header,
        source: "isolated Regtest Core filter index",
      },
    ],
    statePath: runtimeStatePath,
    statePassword: runtimePassword,
  });
  const runtimeAfterConfirmation = runtime.getStatus();
  assert.equal(runtimeAfterConfirmation.syncState, "synchronized");
  assert.equal(runtimeAfterConfirmation.scannedHeight, runtimeConfirmationHeight);
  assert.equal(runtimeAfterConfirmation.pendingTransactions.length, 0);
  assert.equal(
    runtimeAfterConfirmation.history.find((entry) => entry.txid === runtimeRelay.txid)?.netSats,
    `-${1000n + BigInt(runtimeRelay.feeSats)}`,
  );
  await runtime.stopSync();
  restartedRuntime = BI3WalletRuntime.restore(runtimeMnemonic, "regtest");
  await restartedRuntime.startSync({
    bootstrapPeers,
    trustedFilterCheckpoints: [
      ...runtimeCheckpoints,
      {
        height: runtimeConfirmationHeight,
        blockHash: runtimeConfirmationBlock,
        filterHeader: runtimeConfirmationFilter.header,
        source: "isolated Regtest Core filter index",
      },
    ],
    statePath: runtimeStatePath,
    statePassword: runtimePassword,
  });
  const runtimeAfterRestart = restartedRuntime.getStatus();
  assert.equal(runtimeAfterRestart.address, runtimeBeforeSend.address);
  assert.equal(runtimeAfterRestart.balanceSats, runtimeAfterConfirmation.balanceSats);
  assert.deepEqual(runtimeAfterRestart.history, runtimeAfterConfirmation.history);
  const oldWalletTipHeight = await rpc("getblockcount");

  const orphanedRewardBlock = (await rpc("generatetoaddress", [
    1,
    runtimeAfterRestart.address,
  ]))[0];
  const orphanedRewardHeight = await rpc("getblockcount");
  const orphanedRewardTxid = (await rpc("getblock", [orphanedRewardBlock, 2])).tx[0].txid;
  const orphanedRewardFilter = await rpc("getblockfilter", [orphanedRewardBlock, "basic"]);
  await restartedRuntime.stopSync();
  restartedRuntime = BI3WalletRuntime.restore(runtimeMnemonic, "regtest");
  await restartedRuntime.startSync({
    bootstrapPeers,
    trustedFilterCheckpoints: [
      ...runtimeCheckpoints,
      {
        height: orphanedRewardHeight,
        blockHash: orphanedRewardBlock,
        filterHeader: orphanedRewardFilter.header,
        source: "isolated Regtest Core filter index",
      },
    ],
    statePath: runtimeStatePath,
    statePassword: runtimePassword,
  });
  assert.ok(restartedRuntime.getStatus().history.some((entry) =>
    entry.txid === orphanedRewardTxid),
  "wallet history includes a wallet coinbase on the branch that will be orphaned");
  await restartedRuntime.stopSync();
  await rpc("invalidateblock", [orphanedRewardBlock]);
  assert.equal(await rpc("getblockcount"), orphanedRewardHeight - 1);
  const alternativeBlocks = await rpc("generatetoaddress", [2, externalAddress]);
  const alternativeTipHeight = await rpc("getblockcount");
  const alternativeTipHash = alternativeBlocks.at(-1);
  assert.equal(alternativeTipHeight, orphanedRewardHeight + 1);
  let secondNodeOnAlternativeTip = false;
  let secondNodeTipError;
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      secondNodeOnAlternativeTip =
        await rpcAt(secondRpcPort, secondDataDirectory, "getblockhash", [alternativeTipHeight]) ===
        alternativeTipHash;
      if (secondNodeOnAlternativeTip) break;
    } catch (error) {
      secondNodeTipError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.equal(secondNodeOnAlternativeTip, true,
    `second Regtest node selects the higher-work alternative branch${secondNodeTipError
      ? ` (${secondNodeTipError.message})`
      : ""}`);
  const alternativeTipFilter = await rpc("getblockfilter", [alternativeTipHash, "basic"]);
  restartedRuntime = BI3WalletRuntime.restore(runtimeMnemonic, "regtest");
  await restartedRuntime.startSync({
    bootstrapPeers,
    trustedFilterCheckpoints: [
      ...runtimeCheckpoints,
      {
        height: alternativeTipHeight,
        blockHash: alternativeTipHash,
        filterHeader: alternativeTipFilter.header,
        source: "isolated Regtest Core filter index",
      },
    ],
    statePath: runtimeStatePath,
    statePassword: runtimePassword,
  });
  const runtimeAfterReorganization = restartedRuntime.getStatus();
  const walletScriptHexes = new Set([
    deriveAddress({ mnemonic: runtimeMnemonic, network: "regtest", index: 0 }).scriptPubKey,
    receiveScript.toString("hex"),
    changeScript.toString("hex"),
  ]);
  let newlyMaturedSats = 0n;
  for (let height = oldWalletTipHeight - 98; height <= alternativeTipHeight - 99; height++) {
    const blockHash = await rpc("getblockhash", [height]);
    const block = await rpc("getblock", [blockHash, 2]);
    for (const output of block.tx[0].vout) {
      if (walletScriptHexes.has(output.scriptPubKey.hex)) {
        newlyMaturedSats += BigInt(Math.round(output.value * 100_000_000));
      }
    }
  }
  assert.equal(runtimeAfterReorganization.syncState, "synchronized");
  assert.equal(runtimeAfterReorganization.headerHeight, alternativeTipHeight);
  assert.equal(runtimeAfterReorganization.scannedHeight, alternativeTipHeight);
  assert.equal(runtimeAfterReorganization.history.some((entry) =>
    entry.txid === orphanedRewardTxid), false,
  "wallet history removes the orphaned coinbase after verified chain reorganization");
  assert.equal(
    BigInt(runtimeAfterReorganization.balanceSats),
    BigInt(runtimeAfterRestart.balanceSats) + newlyMaturedSats,
    "confirmed balance rolls back the orphan and adds only coinbases newly matured on the selected branch",
  );

  console.log("PASS: isolated two-node Regtest wallet backup/restore, BIP157/158 multi-peer sync, peer reconnect, checkpoint and Merkle verification, BIP44 gap discovery, UTXO/balance scan, explicit transaction confirmation, local signing, encrypted pending-transaction restart, P2P send, block confirmation, encrypted wallet restart, higher-work chain reorganization, orphaned-history rollback, and balance correction");
} finally {
  await restartedRuntime?.stopSync();
  await runtime?.stopSync();
  await peerManager?.close();
  peer?.close();
  if (secondNode && !secondNodeExit && !secondNodeSpawnError) {
    secondNode.kill("SIGTERM");
    await new Promise((resolve) => {
      if (secondNodeExit) return resolve();
      const timer = setTimeout(resolve, 5_000);
      secondNode.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    if (!secondNodeExit) {
      secondNode.kill("SIGKILL");
      await new Promise((resolve) => {
        if (secondNodeExit) return resolve();
        const timer = setTimeout(resolve, 5_000);
        secondNode.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }
  if (secondNode && !secondNodeExit && !secondNodeSpawnError) {
    throw new Error("Second temporary BI3LYX Regtest node did not stop");
  }
  if (!nodeExit && !nodeSpawnError) {
    node.kill("SIGTERM");
    await waitForNodeExit(5_000);
    if (!nodeExit) {
      node.kill("SIGKILL");
      await waitForNodeExit(5_000);
    }
  }
  if (!nodeExit && !nodeSpawnError) throw new Error("Temporary BI3LYX Regtest node did not stop");
  await rm(dataDirectory, { recursive: true, force: true });
}
