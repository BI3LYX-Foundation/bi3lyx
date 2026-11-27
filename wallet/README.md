# BI3LYX Wallet

BI3LYX Wallet is an experimental multi-platform wallet implementation built
around a shared JavaScript core.

**Status: experimental.** Do not use Mainnet funds. The compiled Mainnet filter
checkpoint only covers BI3LYX Genesis; verified scanning beyond that anchor is
not implemented. The software has not undergone an independent security audit.

## Components

| Component | Purpose | Status |
|---|---|---|
| `wallet-light-core/` | BIP39/BIP32/BIP44/BIP84 derivation, backups, UTXO ledger and P2P filtering | Experimental |
| `wallet-light-app/` | Electron Desktop application | Experimental |
| `wallet-ui/` | Shared HTML/CSS/JavaScript UI assets | Experimental |
| `wallet-android/` | Cordova/Node.js Mobile Android application | Experimental |

## Features

- 24-word English BIP39 mnemonic creation and restoration
- BIP44 legacy P2PKH and BIP84 native SegWit derivation
- Proposed BI3LYX coin type `20261109`; not officially registered in SLIP-0044
- Sequential account discovery and persisted account selection
- BIP157/BIP158 compact-filter synchronization
- AES-GCM encrypted wallet backups
- Local P2PKH/P2WPKH signing
- Regtest receive, send, confirmation and encrypted-restart tests

## Supported build targets

- Desktop Linux and Windows: Electron
- Android: Cordova with Android API 24+
- Shared core: Node.js 20+

## Development

```sh
cd wallet-light-core
npm ci
npm test

cd ../wallet-light-app
npm ci
npm test
npm start

cd ../wallet-android
npm ci
npm test
```

For the two-node Regtest integration test:

```sh
cd wallet-light-core
BI3LYX_NODE=/path/to/bi3lyx-node npm run test:p2p-regtest
```

## Security and limitations

- Never use an undocumented or unverified seed, backup or binary with funds.
- Recovery phrases and private keys remain local to the wallet runtime.
- JavaScript process memory cannot be reliably zeroized.
- Mainnet synchronization stops at the compiled Genesis checkpoint.
- Peer operator names are labels, not independent-operator proof.
- Unconfirmed balance and mempool fee estimates are not implemented.
- A successful socket write is not proof that a peer accepted a transaction.

Read `wallet-light-core/README.md`, `wallet-light-app/README.md`,
`wallet-android/README.md`, `SECURITY.md` and `LICENSE-STATUS.md`.

## License status

No component license or confirmed rights-holder chain was established in the
source review. Do not infer a license from Bitcoin Core, upstream dependencies,
or the proposed publication. `LICENSE-STATUS.md` records the required decision.
