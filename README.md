# BI3LYX

BI3LYX is an independent proof-of-work blockchain. Its coin is **BI3**.
BI3LYX Core is based on Bitcoin Core 32.1 and adds **BI3-QS**, an optional
hybrid ECDSA + ML-DSA-44 output type that protects coins against a future
quantum computer.

- Website: https://bi3lyx.com
- Whitepaper (English, PDF): https://bi3lyx.com/downloads/BI3LYX-Whitepaper.pdf
- Block explorer: https://bi3lyx.com/en/explorer
- Downloads: https://bi3lyx.com/en/telechargements

## Main parameters

| | |
|---|---|
| Consensus | Proof of work, SHA-256d |
| Block time | 10 minutes, ASERT difficulty adjustment (half-life 2 days) |
| Supply | 21,000,000 BI3, 50 BI3 per block, halving every 210,000 blocks |
| Premine | None. Genesis 9 November 2026, public mining since 23 November 2026 |
| Addresses | `bi3…` (SegWit), `bi31z…` (BI3-QS, witness v2) |
| P2P port | 19333 |
| BI3-QS | Active on Mainnet since block 990 |

## Repository layout

| Folder | Content |
|---|---|
| [`core/`](core/) | BI3LYX Core: full node, wallet, Qt interface, command-line tools |
| [`wallet/`](wallet/) | BI3LYX wallet applications |
| [`miner/`](miner/) | Solo CPU miner (Go) |

Key documents:

- [BI3-QS specification](core/doc/bi3-qs.md) (French)
- [BI3LYX Core wallet guide](core/doc/bi3lyx-wallet.md)
- [Building BI3LYX Core](core/doc/bi3lyx-independent-build.md)
- [BI3-QS signature benchmark](core/contrib/bi3qs-bench/README.md)

## Build BI3LYX Core

```sh
cd core
cmake -B build
cmake --build build -j"$(nproc)"
```

See [`core/doc/`](core/doc/) for dependencies and platform notes.

## Verify downloads

Release files on bi3lyx.com come with a `SHA256SUMS` manifest signed with
the BI3LYX release key:

```
K. Khalyx (BI3LYX - Signature officielle 2026) <bi3lyx@proton.me>
80D7 F9EB BCFC C1D9 7629  6971 4CD4 F7D1 3656 0E34
```

```sh
gpg --import bi3lyx-signing-public-2026.asc
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS
```

Check the fingerprint before trusting the key. The public key is at
https://bi3lyx.com/downloads/bi3lyx-signing-public-2026.asc.

## Security

Report vulnerabilities privately to `bi3lyx@proton.me`. Never post private
keys, recovery phrases, wallet files or RPC credentials in an issue.

Known limitation of BI3-QS keys in the node wallet (1.1.0 to 1.3.2): an xpub or
a watch-only export contains no private key and cannot be used to spend BI3-QS
coins today. However, a future quantum attacker who obtained the xpub could
compute the private keys behind it, and from them the BI3-QS keys. Until this is
fixed, do not share the xpub or a watch-only export of a wallet that holds BI3-QS
coins, and keep copies of `wallet.dat` offline, even encrypted ones. Consensus
rules are not affected. A fix is planned for a later wallet release; see the
[BI3-QS specification](core/doc/bi3-qs.md), section 6 bis.

## License

BI3LYX is released under the MIT license; see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Code
inherited from Bitcoin Core keeps its MIT license and original notices
([`core/COPYING`](core/COPYING)). Third-party folders keep their own
licenses.

## Disclaimer

BI3LYX is experimental software provided without warranty. BI3 is not an
investment product. Use it at your own risk.
