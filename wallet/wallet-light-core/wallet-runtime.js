import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { Transaction } from "bitcoinjs-lib";
import {
  BIP44AccountManager,
  deriveAddress,
  generateMnemonic24,
  selectP2pkhCoins,
  selectP2wpkhCoins,
  signP2pkhTransaction,
  signP2wpkhTransaction,
} from "./index.js";
import { BI3HeaderChain } from "./header-chain.js";
import { BI3PeerManager } from "./peer-manager.js";
import {
  createLightClientSnapshot,
  restoreLightClientSnapshotFile,
  saveLightClientSnapshotFile,
} from "./persistence.js";
import { BI3LightClientSyncController } from "./sync-controller.js";
import { BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT } from "./trusted-filter-checkpoints.js";

const SYNC_INTERVAL_MS = 30_000;

function checkpointList(network, checkpoints) {
  if (network === "main") {
    if (checkpoints !== undefined) {
      throw new Error("Mainnet checkpoints are compiled trust anchors and cannot be overridden by the UI");
    }
    return [BI3LYX_MAINNET_GENESIS_FILTER_CHECKPOINT];
  }
  if (!Array.isArray(checkpoints) || checkpoints.length < 2) {
    throw new TypeError("Regtest sync requires a Genesis checkpoint and a later local test checkpoint");
  }
  return checkpoints;
}

export class BI3WalletRuntime {
  #mnemonic;
  #passphrase;
  #network;
  #accounts;
  #peerManager;
  #syncController;
  #trustedFilterCheckpoints;
  #statePath;
  #statePassword;
  #syncTimer;
  #syncPromise;
  #lastError;
  #wiped = false;
  #pending = new Map();

  constructor({ mnemonic, passphrase = "", network, purpose = 84 }) {
    if (typeof passphrase !== "string") throw new TypeError("BIP39 passphrase must be a string");
    if (network !== "main" && network !== "regtest") {
      throw new RangeError("Choose Mainnet or Regtest");
    }
    if (typeof mnemonic !== "string" || mnemonic.trim().split(/\s+/u).length !== 24) {
      throw new TypeError("BI3LYX wallets require a 24-word BIP39 phrase");
    }
    deriveAddress({ mnemonic, passphrase, network, purpose });
    this.#mnemonic = mnemonic;
    this.#passphrase = passphrase;
    this.#network = network;
    this.#accounts = new BIP44AccountManager({
      mnemonic,
      passphrase,
      network,
      purpose,
    });
  }

  static create(network, passphrase = "", purpose = 84) {
    return new BI3WalletRuntime({
      mnemonic: generateMnemonic24(),
      passphrase,
      network,
      purpose,
    });
  }

  static restore(mnemonic, network, passphrase = "", purpose = 44) {
    return new BI3WalletRuntime({ mnemonic, network, passphrase, purpose });
  }

  get network() {
    return this.#network;
  }

  get purpose() {
    return this.#accounts.purpose;
  }

  get selectedAccount() {
    return this.#accounts.selectedAccount;
  }

  get receiveAddress() {
    if (this.#wiped) throw new Error("Wallet sensitive data has been wiped");
    return this.#accounts.getReceiveAddress();
  }

  getRecoveryPhraseForDisplay() {
    if (this.#wiped) throw new Error("Wallet sensitive data has been wiped");
    return this.#mnemonic;
  }

  wipeSensitiveData() {
    this.#wiped = true;
    this.#accounts?.wipeSensitiveData();
    this.#mnemonic = "";
    this.#passphrase = "";
  }

  async saveBackup(filePath, password) {
    const { saveWalletBackupFile } = await import("./index.js");
    return saveWalletBackupFile(filePath, {
      network: this.#network,
      mnemonic: this.#mnemonic,
      passphrase: this.#passphrase,
      purpose: this.#accounts.purpose,
    }, password);
  }

  static async restoreBackup(filePath, password, network) {
    const { restoreWalletBackupFile } = await import("./index.js");
    const wallet = await restoreWalletBackupFile(filePath, password);
    if (typeof wallet.mnemonic !== "string" ||
        (wallet.passphrase !== undefined && typeof wallet.passphrase !== "string")) {
      throw new Error("Encrypted backup does not contain a supported BI3LYX wallet");
    }
    if (wallet.network !== network) {
      throw new Error("Encrypted wallet backup network does not match the restore target");
    }
    return BI3WalletRuntime.restore(
      wallet.mnemonic,
      network,
      wallet.passphrase ?? "",
      wallet.purpose ?? 84,
    );
  }

  async startSync({
    bootstrapPeers,
    trustedFilterCheckpoints,
    statePath,
    statePassword,
  }) {
    if (this.#syncController) throw new Error("Wallet synchronization is already configured");
    if (typeof statePath !== "string" || statePath.length === 0 ||
        typeof statePassword !== "string" || statePassword.length < 12) {
      throw new TypeError("An encrypted local-state path and password of at least 12 characters are required");
    }
    if (!Array.isArray(bootstrapPeers) || bootstrapPeers.length < 2) {
      throw new TypeError("At least two explicitly configured BI3LYX peers are required");
    }
    if (new Set(bootstrapPeers.map((peer) => peer?.operatorId)
      .filter((operatorId) => typeof operatorId === "string" && operatorId.length > 0)).size < 2) {
      throw new TypeError("Filter verification requires two distinct configured peer operator IDs");
    }
    const checkpoints = checkpointList(this.#network, trustedFilterCheckpoints);
    this.#trustedFilterCheckpoints = checkpoints;
    this.#statePath = statePath;
    this.#statePassword = statePassword;
    await mkdir(dirname(statePath), { recursive: true });
    this.#peerManager = new BI3PeerManager({
      network: this.#network,
      bootstrapPeers,
      minimumPeers: 2,
      maxPeers: Math.max(2, Math.min(8, bootstrapPeers.length)),
    });

    let headerChain = new BI3HeaderChain(this.#network);
    let ledger;
    let filterRecords = [];
    try {
      const restored = await restoreLightClientSnapshotFile(
        this.#statePath,
        this.#statePassword,
        {
          network: this.#network,
          scripts: (snapshot) => {
            this.#accounts.restoreAddressStates(
              snapshot.addressStates,
              snapshot.selectedAccount ?? 0,
            );
            return this.#accounts.pools.flatMap((pool) => pool.getScripts());
          },
        },
      );
      headerChain = restored.headerChain;
      ledger = restored.ledger;
      filterRecords = restored.filterRecords;
      for (const transaction of restored.pendingTransactions) {
        this.#pending.set(transaction.txid, { ...transaction });
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }

    if (!ledger) {
      const scripts = this.#accounts.pools.flatMap((pool) => pool.getScripts());
      const { LightWalletLedger } = await import("./light-wallet-ledger.js");
      ledger = new LightWalletLedger({ headerChain, scripts });
    }

    const onSnapshot = (state) => this.#saveCurrentSnapshot(state);

    this.#syncController = new BI3LightClientSyncController({
      network: this.#network,
      peerManager: this.#peerManager,
      headerChain,
      ledger,
      scripts: [],
      addressPools: this.#accounts.pools,
      trustedFilterCheckpoints: checkpoints,
      filterRecords,
      onSnapshot,
    });

    const operation = this.#startSync();
    this.#syncPromise = operation;
    try {
      const result = await operation;
      this.#lastError = null;
      this.#syncTimer = setInterval(() => {
        void this.syncOnce().catch((error) => {
          this.#lastError = error instanceof Error ? error.message : String(error);
        });
      }, SYNC_INTERVAL_MS);
      this.#syncTimer.unref?.();
      return result;
    } catch (error) {
      this.#lastError = error instanceof Error ? error.message : String(error);
      const peerManager = this.#peerManager;
      try {
        await peerManager.close();
      } finally {
        this.#peerManager = undefined;
        this.#syncController = undefined;
        this.#trustedFilterCheckpoints = undefined;
        this.#statePath = undefined;
        this.#statePassword = undefined;
      }
      throw error;
    } finally {
      if (this.#syncPromise === operation) this.#syncPromise = undefined;
    }
  }

  async #startSync() {
    await this.#peerManager.start();
    await this.#peerManager.waitForQuorumPeers();
    return this.#syncWithAccountDiscovery();
  }

  async #syncWithAccountDiscovery() {
    for (let account = 0; account < 1000; account++) {
      const result = await this.#syncController.syncOnce();
      const newPools = this.#accounts.discoverNextAccount();
      if (!newPools) return result;
      await this.#syncController.addAddressPools(newPools);
    }
    throw new Error("BIP44 account discovery exceeded its bounded account limit");
  }

  async syncOnce() {
    if (!this.#syncController || !this.#peerManager) {
      throw new Error("Configure wallet peers and encrypted state before synchronizing");
    }
    if (this.#syncPromise) return this.#syncPromise;
    const operation = (async () => {
      if (!this.#peerManager.getStatus().running) {
        await this.#peerManager.start();
        await this.#peerManager.waitForQuorumPeers();
      }
      return this.#syncWithAccountDiscovery();
    })();
    this.#syncPromise = operation;
    try {
      const result = await operation;
      this.#lastError = null;
      return result;
    } catch (error) {
      this.#lastError = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      if (this.#syncPromise === operation) this.#syncPromise = undefined;
    }
  }

  async selectAccount(account) {
    if (this.#wiped) throw new Error("Wallet sensitive data has been wiped");
    this.#accounts.selectAccount(account);
    if (this.#syncController) await this.#saveCurrentSnapshot();
    return this.getStatus();
  }

  async stopSync() {
    if (this.#syncTimer) clearInterval(this.#syncTimer);
    this.#syncTimer = undefined;
    let syncError;
    try {
      await this.#syncPromise;
    } catch (error) {
      syncError = error;
    }
    await this.#peerManager?.close();
    this.#peerManager = undefined;
    this.#syncController = undefined;
    this.wipeSensitiveData();
    if (syncError) throw syncError;
  }

  getStatus() {
    const engine = this.#syncController?.getStatus();
    let syncState = "disconnected";
    if (this.#lastError) syncState = "error";
    else if (this.#syncPromise || engine?.running) syncState = "synchronizing";
    else if (engine?.awaitingTrustedFilterCheckpoint) syncState = "awaiting-checkpoint";
    else if (engine && engine.scannedHeight === engine.headerHeight) syncState = "synchronized";
    const fullyVerified = engine !== undefined &&
      !engine.awaitingTrustedFilterCheckpoint &&
      engine.scannedHeight === engine.headerHeight;
    const receive = this.#wiped ? null : this.receiveAddress;
    return Object.freeze({
      network: this.#network,
      purpose: this.#accounts.purpose,
      selectedAccount: this.#accounts.selectedAccount,
      accounts: this.#wiped ? [] : this.#accounts.getAccounts().map((account) => Object.freeze({
        index: account.index,
        hasHistory: account.hasHistory,
        address: account.receiveAddress.address,
        path: account.receiveAddress.path,
      })),
      address: receive?.address ?? null,
      path: receive?.path ?? null,
      syncState,
      error: this.#lastError,
      headerHeight: engine?.headerHeight ?? null,
      filterHeight: engine?.filterHeight ?? null,
      scannedHeight: engine?.scannedHeight ?? null,
      connectedPeers: engine?.connectedPeers ?? 0,
      balanceSats: fullyVerified ? engine.balanceSats.toString() : null,
      unconfirmedBalanceSats: null,
      history: fullyVerified ? this.#getHistory() : [],
      pendingTransactions: this.getPendingTransactions(),
    });
  }

  #getHistory() {
    return this.#syncController.ledger.getHistory().map((entry) => ({
      txid: entry.txid,
      height: entry.height,
      receivedSats: entry.receivedSats.toString(),
      spentSats: entry.spentSats.toString(),
      netSats: entry.netSats.toString(),
    }));
  }

  getPendingTransactions() {
    const history = new Set(this.#syncController?.ledger.getHistory().map((entry) => entry.txid) ?? []);
    for (const txid of history) this.#pending.delete(txid);
    return Object.freeze([...this.#pending.values()]
      .filter((transaction) => typeof transaction.txid === "string")
      .map((transaction) => Object.freeze({
        txid: transaction.txid,
        state: transaction.state,
      })));
  }

  async #saveCurrentSnapshot(state = undefined) {
    const controller = this.#syncController;
    if (!controller || !this.#statePath || !this.#statePassword) {
      throw new Error("Encrypted wallet state is not configured");
    }
    const ledger = state?.ledger ?? controller.ledger;
    const filterRecords = state?.filterRecords ?? controller.getFilterRecords();
    const history = new Set(ledger.getHistory().map((entry) => entry.txid));
    for (const [key, transaction] of this.#pending) {
      if (transaction.txid && history.has(transaction.txid)) this.#pending.delete(key);
    }
    const snapshot = createLightClientSnapshot({
      network: this.#network,
      headerChain: state?.headerChain ?? controller.headerChain,
      ledger,
      filterAnchor: filterRecords.length === 0
        ? null
        : {
          height: state?.filterAnchor?.height ?? this.#syncControllerCheckpoint().height,
          header: state?.filterAnchor?.header ?? this.#syncControllerCheckpoint().filterHeader,
        },
      filterRecords,
      addressStates: state?.addressStates ?? controller.getAddressGapStates(),
      selectedAccount: state?.selectedAccount ?? this.#accounts.selectedAccount,
      pendingTransactions: this.#exportPendingTransactions(),
    });
    await saveLightClientSnapshotFile(this.#statePath, snapshot, this.#statePassword);
  }

  #syncControllerCheckpoint() {
    const checkpoint = this.#trustedFilterCheckpoints?.[0];
    if (!checkpoint) throw new Error("Wallet has no configured trusted filter anchor");
    return checkpoint;
  }

  #exportPendingTransactions() {
    return [...this.#pending.values()]
      .filter((transaction) => typeof transaction.txid === "string" &&
        typeof transaction.hex === "string")
      .map((transaction) => ({
        txid: transaction.txid,
        hex: transaction.hex,
        feeSats: transaction.feeSats,
        state: transaction.state,
      }));
  }

  #pendingOutpoints(transaction) {
    if (transaction.selection?.inputs) {
      return transaction.selection.inputs.map((input) => `${input.txid}:${input.vout}`);
    }
    if (typeof transaction.hex !== "string") return [];
    return Transaction.fromHex(transaction.hex).ins.map((input) =>
      `${Buffer.from(input.hash).reverse().toString("hex")}:${input.index}`);
  }

  prepareTransaction({ address, amountSats, satPerVbyte }) {
    const controller = this.#syncController;
    if (!controller) throw new Error("Synchronize the wallet before preparing a transaction");
    const status = controller.getStatus();
    if (status.awaitingTrustedFilterCheckpoint ||
        status.scannedHeight !== status.headerHeight ||
        status.filterHeight !== status.headerHeight) {
      throw new Error("Wallet data is not verified through the active chain tip");
    }
    if (typeof amountSats !== "string" || !/^[1-9]\d*$/u.test(amountSats)) {
      throw new TypeError("Amount must be an integer number of satoshis");
    }
    if (typeof satPerVbyte !== "string" || !/^[1-9]\d*$/u.test(satPerVbyte)) {
      throw new TypeError("Fee rate must be a positive whole number of satoshis per virtual byte");
    }
    const account = this.#accounts.selectedAccount;
    const purpose = this.#accounts.purpose;
    const addressIndexByScript = new Map();
    for (const walletAccount of this.#accounts.getAccounts()) {
      for (const [change, pool] of this.#accounts.getAccountPools(walletAccount.index).entries()) {
        pool.getAddresses().forEach((entry, addressIndex) => {
          addressIndexByScript.set(entry.scriptPubKey, {
            account: walletAccount.index,
            purpose,
            addressIndex,
            change,
          });
        });
      }
    }
    const reservedOutpoints = new Set([...this.#pending.values()].flatMap((transaction) =>
      this.#pendingOutpoints(transaction)));
    const utxos = controller.ledger.getUtxos().filter((utxo) =>
      !reservedOutpoints.has(`${utxo.txid}:${utxo.vout}`)).map((utxo) => {
      const derivation = addressIndexByScript.get(utxo.scriptPubKey);
      if (!derivation) throw new Error("Wallet ledger contains an output outside the restored address pools");
      return { ...utxo, ...derivation };
    }).filter((utxo) => utxo.account === account);
    const selectCoins = purpose === 44 ? selectP2pkhCoins : selectP2wpkhCoins;
    const selection = selectCoins({
      utxos,
      outputs: [{ address, valueSats: BigInt(amountSats) }],
      changeAddress: this.#accounts.getChangeAddress(account).address,
      satPerVbyte: BigInt(satPerVbyte),
      network: this.#network,
    });
    const id = randomBytes(16).toString("hex");
    const proposal = Object.freeze({
      id,
      address,
      amountSats,
      feeSats: selection.feeSats.toString(),
      inputTotalSats: selection.inputTotalSats.toString(),
      changeSats: selection.changeSats.toString(),
      satPerVbyte,
    });
    this.#pending.set(`proposal:${id}`, { proposal, selection });
    return proposal;
  }

  async confirmTransaction(id) {
    const pending = this.#pending.get(`proposal:${id}`);
    if (!pending) throw new Error("Transaction proposal is missing or already confirmed");
    this.#pending.delete(`proposal:${id}`);
    const { selection, proposal } = pending;
    const reservations = new Set([...this.#pending.values()].flatMap((transaction) =>
      this.#pendingOutpoints(transaction)));
    if (selection.inputs.some((input) => reservations.has(`${input.txid}:${input.vout}`))) {
      throw new Error("A selected wallet output is reserved by another pending transaction");
    }
    const liveUtxos = new Map(this.#syncController.ledger.getUtxos()
      .filter((utxo) => utxo.spendable)
      .map((utxo) => [`${utxo.txid}:${utxo.vout}`, utxo]));
    for (const input of selection.inputs) {
      const live = liveUtxos.get(`${input.txid}:${input.vout}`);
      if (!live || live.valueSats !== input.valueSats ||
          live.scriptPubKey !== input.scriptPubKey) {
        throw new Error("A selected wallet output is no longer spendable; prepare a new transaction");
      }
    }
    const sign = this.#accounts.purpose === 44 ? signP2pkhTransaction : signP2wpkhTransaction;
    const signed = sign({
      mnemonic: this.#mnemonic,
      passphrase: this.#passphrase,
      network: this.#network,
      inputs: selection.inputs,
      outputs: selection.outputs.map((output) => ({
        address: output.address,
        valueSats: output.valueSats,
      })),
      feeSats: selection.feeSats,
    });
    const pendingTransaction = {
      txid: signed.txid,
      hex: signed.hex,
      state: "signed-not-relayed",
      feeSats: proposal.feeSats,
      selection,
    };
    this.#pending.set(signed.txid, pendingTransaction);
    await this.#saveCurrentSnapshot();
    return this.#relayPendingTransaction(pendingTransaction, proposal.feeSats);
  }

  cancelTransaction(id) {
    return this.#pending.delete(`proposal:${id}`);
  }

  async broadcastPendingTransaction(txid) {
    const pending = this.#pending.get(txid);
    if (!pending || typeof pending.hex !== "string") {
      throw new Error("No locally signed transaction is available for relay");
    }
    return this.#relayPendingTransaction(pending, pending.feeSats);
  }

  async #relayPendingTransaction(pending, feeSats) {
    const relay = await this.#syncController.relayTransaction(pending.hex);
    pending.state = "sent-unconfirmed";
    pending.relay = relay;
    pending.feeSats = feeSats;
    await this.#saveCurrentSnapshot();
    return Object.freeze({
      txid: pending.txid,
      feeSats,
      sentToPeers: relay.sentToPeers,
      connectedPeers: relay.connectedPeers,
      state: pending.state,
    });
  }
}
