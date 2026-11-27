# BI3LYX wallet-light core (experimental)

This package contains local BIP39/BIP32 derivation, BIP44/BIP84 addresses,
encrypted backups and client-state snapshots, local P2WPKH signing, BIP157/
BIP158 filter verification, a multi-peer P2P manager, sequential header and
proof-of-work validation, highest-work branch selection and ledger rollback,
block/Merkle verification, a local UTXO/history ledger, address gap tracking,
coin selection, and a synchronization controller.

It is **not a wallet application or a production-ready light client**.
The only compiled Mainnet filter checkpoint is BI3LYX Genesis. The controller
fails closed beyond the last trusted checkpoint; there are no later trusted
Mainnet checkpoints configured. Operator identities used for filter quorum
are caller-supplied labels, not cryptographic proof that peer operators are
independent. Peer discovery/reconnection and synchronization components are
experimental and have not been independently reviewed or validated on
Mainnet. Separate experimental desktop and Android shells use this shared
runtime for synchronization status, verified balances/history, and local
signing.

The Regtest integration test exercises two local peers, header/filter
synchronization, checkpoint-bounded scanning, UTXO discovery, local signing,
P2P relay, confirmation and encrypted-state restart. Both test peers are
controlled by the same test and do not demonstrate independent operators.
Merkle inclusion does not validate transaction scripts or all consensus
rules; those are checked by the full nodes. Local RPC is used only to set up
the isolated test chain and compare results. No Mainnet funds are involved.

## Local development

Requires Node.js 20 or newer:

```sh
npm ci
npm test
```

For the network integration test, point to a compiled BI3LYX node binary:

```sh
BI3LYX_NODE=/path/to/bi3lyx-node npm run test:p2p-regtest
```

No private key or recovery phrase is sent over a network by this package.
The 24-word English BIP39 mnemonic uses 256 bits of system-random entropy.
Mainnet derivation uses the user-selected, not-yet-SLIP-0044-assigned coin
type `20261109`:

- Legacy P2PKH: `m/44'/20261109'/account'/change/index`
- Native SegWit P2WPKH: `m/84'/20261109'/account'/change/index`

Regtest uses coin type `1'` and BI3LYX's `bi3t` address HRP.

## Backup behavior and limitations

`encryptWalletBackup` returns a versioned JSON envelope encrypted with
AES-256-GCM and a key derived using scrypt. `saveWalletBackupFile` writes the
encrypted envelope as a new file without overwriting an existing path, using
an atomic same-directory link. On POSIX, the file is created with mode 0600;
`restoreWalletBackupFile` rejects symlinks, oversized files, and
group/world-readable permissions. Windows ACL behavior has not been tested.
The supplied password is for encryption only; it is not the BIP39 recovery
phrase or its optional passphrase. Keep an offline copy of the recovery
phrase separately. Protect the password and backup file, verify backups by
restoring them, and do not send either to a service.

JavaScript strings and garbage-collected runtime memory cannot be reliably
zeroized. This package wipes several temporary byte buffers and HD key
objects, but cannot guarantee removal of secrets from process memory, swap,
crash dumps, or operating-system backups. It has not undergone an
independent security audit.

The unit tests cover published BIP39 seed vectors, deterministic derivation,
address-gap persistence, backup encryption/restoration, fee sizing,
block/Merkle validation, chain reorganization and ledger behavior. The
Regtest integration test exercises receive, scan, restore, sign, relay, and
confirmation with temporary local nodes. It does not establish safety against
coordinated malicious peers or replace a target-platform execution test.

The experimental desktop and Android apps are in `wallet-light-app/` and
`wallet-android/`. Mainnet checkpoint generation requirements and the
fail-closed trust policy are documented in `MAINNET-TRUST.md`. The generator
produces unsigned candidates only; no candidate is wallet-trusted.
