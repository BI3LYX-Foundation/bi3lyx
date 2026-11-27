import { BI3WalletRuntime } from "@bi3lyx/wallet-light-core";

export class LocalWalletSession {
  #runtime;

  constructor(runtime) {
    if (!(runtime instanceof BI3WalletRuntime)) {
      throw new TypeError("Desktop wallet session requires the shared BI3LYX wallet runtime");
    }
    this.#runtime = runtime;
  }

  static create(network, passphrase = "", purpose = 84) {
    return new LocalWalletSession(BI3WalletRuntime.create(network, passphrase, purpose));
  }

  static restoreMnemonic(mnemonic, network, passphrase = "", purpose = 44) {
    return new LocalWalletSession(BI3WalletRuntime.restore(mnemonic, network, passphrase, purpose));
  }

  static async restoreBackup(path, password, network) {
    return new LocalWalletSession(
      await BI3WalletRuntime.restoreBackup(path, password, network),
    );
  }

  get network() {
    return this.#runtime.network;
  }

  get purpose() {
    return this.#runtime.purpose;
  }

  get receiveAddress() {
    return this.#runtime.receiveAddress;
  }

  getRecoveryPhraseForDisplay() {
    return this.#runtime.getRecoveryPhraseForDisplay();
  }

  getStatus() {
    return this.#runtime.getStatus();
  }

  selectAccount(account) {
    return this.#runtime.selectAccount(account);
  }

  async saveBackup(path, password) {
    return this.#runtime.saveBackup(path, password);
  }

  startSync(options) {
    return this.#runtime.startSync(options);
  }

  syncOnce() {
    return this.#runtime.syncOnce();
  }

  stopSync() {
    return this.#runtime.stopSync();
  }

  prepareTransaction(request) {
    return this.#runtime.prepareTransaction(request);
  }

  confirmTransaction(id) {
    return this.#runtime.confirmTransaction(id);
  }

  cancelTransaction(id) {
    return this.#runtime.cancelTransaction(id);
  }

  broadcastPendingTransaction(txid) {
    return this.#runtime.broadcastPendingTransaction(txid);
  }
}
