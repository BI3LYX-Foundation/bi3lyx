import { randomBytes } from "node:crypto";
import { mkdir, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import QRCode from "qrcode";
import * as walletCore from "@bi3lyx/wallet-light-core";

const BACKUP_NAME = /^wallet-[a-f0-9]{16}\.bi3bak$/u;
const VAULT_NAME = /^wallet-vault-(main|regtest)-[a-f0-9]{16}\.bi3bak$/u;

export function createAndroidWalletService({ dataDirectory, core = walletCore }) {
  if (typeof dataDirectory !== "string" || dataDirectory.length === 0) {
    throw new TypeError("Android app-private data directory is required");
  }
  let activeWallet;

  function validateNetwork(network) {
    if (network !== "main" && network !== "regtest") {
      throw new RangeError("Choose Mainnet or Regtest");
    }
  }

  function requireWallet() {
    if (!activeWallet) throw new Error("Create or restore a wallet first");
    return activeWallet;
  }

  function validateBackupName(name) {
    if (typeof name !== "string" || basename(name) !== name || !BACKUP_NAME.test(name)) {
      throw new TypeError("Invalid app-private backup file name");
    }
    return join(dataDirectory, name);
  }

  function validateVaultName(name, network) {
    const match = typeof name === "string" && basename(name) === name
      ? VAULT_NAME.exec(name)
      : null;
    if (!match || match[1] !== network) {
      throw new TypeError("Invalid app-private wallet vault file name");
    }
    return join(dataDirectory, name);
  }

  function validateVaultPassword(password) {
    if (typeof password !== "string" || password.length < 12) {
      throw new TypeError("Local wallet password must contain at least 12 characters");
    }
  }

  async function saveVault(wallet, password) {
    validateVaultPassword(password);
    await mkdir(dataDirectory, { recursive: true });
    const name = `wallet-vault-${wallet.network}-${randomBytes(8).toString("hex")}.bi3bak`;
    await wallet.saveBackup(validateVaultName(name, wallet.network), password);
  }

  async function activateWallet(wallet, password) {
    await saveVault(wallet, password);
    await activeWallet?.stopSync();
    activeWallet = wallet;
    return activeWallet.getStatus();
  }

  function createSession({ mnemonic, passphrase = "", network, purpose = 44 }) {
    validateNetwork(network);
    return core.BI3WalletRuntime.restore(mnemonic, network, passphrase, purpose);
  }

  async function handle(action, payload) {
    switch (action) {
      case "create": {
        const wallet = core.BI3WalletRuntime.create(payload.network, payload.passphrase, payload.purpose ?? 44);
        const status = await activateWallet(wallet, payload.vaultPassword);
        return {
          ...status,
          recoveryPhrase: wallet.getRecoveryPhraseForDisplay(),
        };
      }
      case "restore-mnemonic": {
        const wallet = createSession({
          mnemonic: payload.mnemonic,
          passphrase: payload.passphrase,
          network: payload.network,
          purpose: payload.purpose ?? 44,
        });
        return activateWallet(wallet, payload.vaultPassword);
      }
      case "list-vaults": {
        await mkdir(dataDirectory, { recursive: true });
        return (await readdir(dataDirectory))
          .flatMap((name) => {
            const match = VAULT_NAME.exec(name);
            return match ? [{ name, network: match[1] }] : [];
          })
          .sort((left, right) => left.name.localeCompare(right.name));
      }
      case "unlock": {
        const match = typeof payload.name === "string" ? VAULT_NAME.exec(payload.name) : null;
        if (!match) throw new TypeError("Invalid app-private wallet vault file name");
        const wallet = await core.BI3WalletRuntime.restoreBackup(
          validateVaultName(payload.name, match[1]),
          payload.password,
          match[1],
        );
        await activeWallet?.stopSync();
        activeWallet = wallet;
        return activeWallet.getStatus();
      }
      case "lock": {
        if (!activeWallet) return { locked: true };
        await activeWallet.stopSync();
        activeWallet = undefined;
        return { locked: true };
      }
      case "save-backup": {
        const wallet = requireWallet();
        validateVaultPassword(payload.password);
        await mkdir(dataDirectory, { recursive: true });
        const name = `wallet-${randomBytes(8).toString("hex")}.bi3bak`;
        await wallet.saveBackup(validateBackupName(name), payload.password);
        return name;
      }
      case "list-backups":
        await mkdir(dataDirectory, { recursive: true });
        return (await readdir(dataDirectory)).filter((name) => BACKUP_NAME.test(name)).sort();
      case "restore-backup": {
        validateNetwork(payload.network);
        validateVaultPassword(payload.password);
        const wallet = await core.BI3WalletRuntime.restoreBackup(
          validateBackupName(payload.name),
          payload.password,
          payload.network,
        );
        return activateWallet(wallet, payload.password);
      }
      case "start-sync": {
        const wallet = requireWallet();
        const options = {
          bootstrapPeers: payload.bootstrapPeers,
          statePath: join(dataDirectory,
            `bi3lyx-${wallet.network}${wallet.purpose === 84 ? "" : "-bip44"}.lightstate`),
          statePassword: payload.statePassword,
        };
        if (wallet.network === "regtest") {
          options.trustedFilterCheckpoints = payload.trustedFilterCheckpoints;
        }
        await wallet.startSync(options);
        return wallet.getStatus();
      }
      case "sync-once":
        await requireWallet().syncOnce();
        return requireWallet().getStatus();
      case "prepare-send":
        return requireWallet().prepareTransaction(payload);
      case "confirm-send":
        return requireWallet().confirmTransaction(payload.proposalId);
      case "cancel-send":
        return requireWallet().cancelTransaction(payload.proposalId);
      case "broadcast-pending":
        return requireWallet().broadcastPendingTransaction(payload.txid);
      case "get-status":
        return requireWallet().getStatus();
      case "select-account":
        return requireWallet().selectAccount(payload.account);
      case "get-receive-qr":
        return QRCode.toString(requireWallet().receiveAddress.address, {
          type: "svg",
          errorCorrectionLevel: "M",
          margin: 2,
        });
      default:
        throw new Error("Unsupported local wallet operation");
    }
  }

  return Object.freeze({ handle });
}
