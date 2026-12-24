# BI3LYX Core Wallet

## What is available

The repository includes the BI3LYX-branded Bitcoin Core Qt wallet. It is a full-node wallet: it keeps wallet keys locally and uses the local node's validated chain state. It is not a light wallet and requires downloading and verifying the blockchain.

The independent desktop light wallet and Android wallet are not released. `wallet-light-core/` remains an experimental Node.js library, not an installable Mainnet wallet application. The Core Qt GUI has BIP39 creation and seed-based restoration on Mainnet and test chains. Mainnet uses proposed coin type **20261109**, which is not an official SLIP-0044 assignment; the interface warns users that a later assignment could differ and that this wallet should not hold significant funds before approval. The official [SLIP-0044 registry](https://github.com/satoshilabs/slips/blob/master/slip-0044.md) was checked on 2026-11-25 and does not assign this value or the BI3LYX symbol. Do not present the proposal as registered.

The requested BIP-44 legacy path is `m/44'/20261109'/0'/0/0`. Core's default address type is native SegWit (Bech32), whose corresponding path uses BIP-84 purpose: `m/84'/20261109'/0'/0/0`. Newly created BI3LYX mainnet descriptor wallets now use the proposed coin type with the purpose selected by address type. BI3LYX test chains continue to use the shared BIP-44 test coin type `1'`. Existing wallet descriptors are stored in their wallet database and are not rewritten by this change. A SLIP-0044 registration request must wait until the required BIP-44 wallet implementation exists and is submitted/accepted.

Do not treat the wallet encryption passphrase as a recovery phrase.

## Build on Linux

Install the prerequisites listed in `depends/README.md`, including a C/C++ toolchain, CMake, Make, Python, `pkgconf`, `gperf`, and Bison. Then build the Qt dependencies and configure the BI3LYX GUI:

```sh
make -C depends HOST=x86_64-pc-linux-gnu -j"$(nproc)"
cmake -S . -B build-wallet \
  --toolchain=depends/x86_64-pc-linux-gnu/toolchain.cmake \
  -DBUILD_GUI=ON -DENABLE_WALLET=ON
cmake --build build-wallet --target bitcoin-qt -j"$(nproc)"
```

Run `build-wallet/bin/bi3lyx-qt`. Windows and Android build instructions are not provided yet because those application targets and their toolchains have not been completed and verified.

## Debian package

After building the Qt target with the `depends` toolchain (Qt is linked
statically), stage the amd64 package without installing it on the build machine:

```sh
BUILD_DIR=build-wallet contrib/release/build-bi3lyx-wallet-deb.sh /tmp/bi3lyx-wallet-release
```

The package contains the Qt full-node wallet and its desktop launcher. It needs
glibc 2.38 or newer (Debian 13, Ubuntu 24.04 or later). Official packages are
listed in the release `SHA256SUMS` file, signed with the BI3LYX release key;
check both before installing.

BI3LYX Core 1.3.0 is a mandatory upgrade: from block 1800 blocks are mined with
yespower instead of SHA-256d (see `doc/yespower.md`), and older wallets stop
following the chain at that block.

BI3LYX Core 1.2.0 was a mandatory upgrade: from block 1500 the network uses
the new ASERT difficulty anchor, and older wallets stop following the chain.

## Create, receive, and send

1. In the GUI, choose **Create Wallet**. Wallet encryption is selected by default; set a strong, unique passphrase in the prompt. The option can still be unchecked, so verify it remains selected if at-rest encryption is required.
2. To use BIP39, enable **Use 24-word BIP39 wallet**. Leave the mnemonic blank to generate and confirm a 24-word phrase, or enter a valid 24-word phrase to restore it. On Mainnet, review the warning that coin type 20261109 is proposed and unregistered; do not use it for significant funds before approval. Enter the optional BIP39 passphrase separately from the wallet encryption password. After any future assignment, recovery of wallets created with the proposed path must remain supported.
3. Use **Receive** to generate a receiving address and verify the address and requested amount before sharing them.
4. Use **Send** to enter the recipient and amount. Review the destination, amount, and displayed fee before confirming.
5. BI3LYX uses eight decimal places. Mainnet addresses use the `bi3` human-readable prefix.

Mainnet DNS discovery is configured through `seed.bi3lyx.com.`. Before
relying on Mainnet, check the local node's `getblockchaininfo` and
`getpeerinfo` results: the wallet shows confirmed funds only once the node has
synchronized.

## Debian desktop with 4 GB RAM

Use the BI3LYX Core Qt wallet (`bi3lyx-qt`), not the separate experimental
Electron light-wallet prototype. Core validates the local chain and keeps keys
in its local wallet database. On a constrained Debian desktop, start with these
settings in the node configuration:

```ini
dbcache=128
maxmempool=25
maxconnections=8
prune=550
```

Pruning limits block-storage use; it does not reduce initial network
synchronization work, and it can prevent rescanning history whose old block
files have been pruned. Keep encrypted wallet backups in a separate,
access-controlled location.

The optional desktop miner communicates with the local node over RPC. Only
enable `server=1` when using that miner, keep RPC bound to localhost (the
default), and never expose the RPC port to the Internet. `getblocktemplate`
refuses work while the node is in initial sync. The miner must report that state and stop; it must not use
local block-generation RPCs to bypass it.

Coinbase rewards require 100 confirmations before they may be spent. The
wallet UI must distinguish immature coinbase rewards, pending/untrusted
outputs, and trusted/spendable outputs. This maturity rule is consensus logic;
it must not be weakened or displayed as a generic payment-confirmation policy.

The experimental Debian CPU-miner package is built from
`contrib/bi3lyx-miner/`. Its UI requires a manual confirmation for every start,
limits use to one or two CPU threads, and refuses to request work at Genesis
or while Core is syncing. Build and test it with Go 1.23 or newer from that
directory; the generated package is an unsigned local preview, not an official
release.

## Experimental light-client library

`wallet-light-core/` contains BIP39/BIP32 wallet primitives, BIP44/BIP84 address derivation, local SegWit signing, BI3LYX header validation, BIP157/BIP158 filter handling, a multi-peer P2P manager, block/Merkle checks, a local UTXO ledger, and encrypted state/backup helpers. It is not a user-facing wallet and has no automated address-gap scanner or complete sync controller.

The encrypted light-client snapshot stores headers, ledger/rollback state, and optionally compact filters. Restore revalidates the header chain and filter hashes/commitments, but the filter anchor must come from an independently trusted source. No authenticated BI3LYX Mainnet filter checkpoint is shipped; peer quorum alone does not establish operator independence or protect against a colluding majority. Treat this code as experimental and do not rely on it for Mainnet funds.

## Backup and restore

- Select **File → Backup Wallet…** and save the wallet backup to an offline, access-controlled location. Treat the backup as secret material even when the wallet is encrypted.
- Keep backups separate from the machine running the node. Test restoration with a copy in an isolated Regtest environment before relying on a backup.
- To restore, select **File → Restore Wallet…** and choose the backup file. Allow the node to synchronize/rescan as required before relying on the displayed balance or history.
- The wallet encryption passphrase protects keys in the wallet file; it is distinct from an optional BIP39 passphrase. It does not recreate a wallet from memory.
- Encrypting a wallet **after** creating it replaces its seed. If it was created with 24 words, those words then restore only the addresses created before encryption. Make a new wallet file backup right after encrypting, and keep both. A wallet encrypted at creation (the default) is not affected.
- Standard encrypted wallet backups restore the old wallet database and must not overwrite an existing wallet name. BIP39 restoration recreates the deterministic wallet from the phrase and optional BIP39 passphrase; Mainnet restoration uses the same proposed coin type 20261109 and requires BI3LYX Core until the type is officially assigned.

## Security and operating limits

Private keys are managed by the local Core wallet and are not sent to a wallet service. Do not expose the node's RPC interface to the public Internet; configure RPC credentials and access controls according to the Core documentation. Check the selected network in the window title before creating or restoring a wallet. Use temporary Regtest datadirs and isolated ports for testing; never use real funds in tests.
