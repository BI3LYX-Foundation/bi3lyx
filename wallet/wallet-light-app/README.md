# BI3LYX Wallet Experimental — desktop

This Electron application uses the shared `wallet-light-core` runtime. It
supports local 24-word BIP39 creation/restoration, multi-account BIP44
P2PKH wallets using the proposed BI3LYX coin type `20261109`, and BIP84
restoration for existing wallets. It also provides AES-GCM encrypted wallet
backups, encrypted local sync snapshots, manual multi-peer BIP157/BIP158
synchronization, verified history/balances, coin selection, explicit
recipient/amount/fee confirmation, local P2PKH/P2WPKH signing, P2P relay and
pending-transaction display.

**Experimental; do not use Mainnet funds.** The only compiled Mainnet filter
checkpoint is Genesis, so the app will not scan or report a verified balance
beyond that anchor. Use Regtest for functional testing. The UI requires at
least two configured P2P peers. Operator IDs are user-entered labels, not
proof that operators are independent. Unconfirmed balances and mempool fee
estimates are not implemented. Signed-but-unsent transactions are retained in
the encrypted local sync state and can be retried after restart. A successful
socket write is not evidence that a peer accepted a transaction; confirmation
is reported only after verified block scanning.

Keys are derived and used locally. Recovery phrases are not sent to peers.
The renderer is sandboxed with context isolation and no Node integration.
JavaScript memory cannot be reliably zeroized. This is not a full-node
consensus validator and is not Mainnet-ready.

Public package contact: `bi3lyx@proton.me`.

## Install

On Debian/Ubuntu x86-64:

```sh
sudo apt install ./dist-mockup-20261112/bi3lyx-wallet-0.1.0-amd64.deb
```

The configured output directory is `dist-mockup-20261112`; the generated
package is an experimental preview, not a production release. It declares
Electron GTK/NSS and desktop runtime dependencies; installation and GUI
execution have not been verified on a supported Debian desktop.

For Windows x86-64, build the portable bundle with `npm run dist:windows`.
The generated archive is
`dist-windows/bi3lyx-wallet-0.1.0-x64-portable.zip`. Copy it to the Windows
computer, extract the complete archive to a user-writable folder, and run
`BI3LYX Wallet Experimental.exe` from that folder. Keep the adjacent
`resources` directory with the executable. This ZIP is portable and does not
install an application or create an uninstaller. The build command explicitly
disables publishing and writes to a Windows-only output directory.

## Create, restore and test

1. Select the network. For a first run, create a wallet and write the 24-word
   recovery phrase offline before continuing. For an existing wallet, restore
   from its 24 words or choose an encrypted `.bi3bak` file and enter its
   password. Confirm the restored receiving address against a trusted record.
2. Save an encrypted backup from the Security screen. Choose a password of at
   least 12 characters and store the `.bi3bak` file and password separately
   from the computer. To restore it, select **Restore from backup**, choose the
   file in the native file picker, and enter the backup password. Test
   restoration with a copy before relying on the backup.
3. Backups contain the mnemonic and optional BIP39 passphrase; sync state is
   stored separately and encrypted. Never send the recovery phrase, private
   keys, backup password or backup file to a peer, support contact or service.
4. For Regtest only, enter two P2P endpoints as `host:port|operator-id`, one
   per line, plus trusted filter checkpoints from the isolated local test
   chain. The wallet itself does not use RPC to validate balances.
5. Enter a password of at least 12 characters for encrypted sync state, then
   choose **Connect and synchronize**. The UI only reports balances after
   scanning through a trusted checkpoint.
6. To send, enter a BI3 address, amount and sat/vB rate. Review the native
   confirmation dialog; signing and P2P relay occur only after confirmation.

The application has no remote key-management service: mnemonic derivation,
backup encryption and transaction signing use the local wallet runtime. A
signed transaction may be relayed to configured P2P peers. Do not use Mainnet
funds: the wallet deliberately stops verified scanning at the compiled
Genesis checkpoint, and a public BI3LYX Mainnet bootstrap is not configured.

The real two-node Regtest workflow is documented by
`wallet-light-core/integration/p2p-regtest.js` and run with
`BI3LYX_NODE=/path/to/bi3lyx-node npm run test:p2p-regtest` from
`wallet-light-core`. It creates isolated nodes, derives checkpoints from their
local filter index, and tests receive, send, confirmation and encrypted
restart. Its two peers are local test nodes, not proof of independent
operators.

## Development

```sh
cd ../wallet-light-core
npm ci
npm test
cd ../wallet-light-app
npm ci
npm test
npm start
npm run dist:linux
npm run dist:windows
```

The desktop shell references the local `wallet-light-core` package, so install
the core dependencies before installing or testing the desktop package.

`dist:windows` creates an x86-64 application directory from Linux; it does not
test Windows installation or execution. A portable ZIP is built with
`npx electron-builder --win zip`.
