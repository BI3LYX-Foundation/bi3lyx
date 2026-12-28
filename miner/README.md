# BI3LYX Miner for Debian

This is an experimental, solo CPU miner for BI3LYX Mainnet. It uses one CPU
thread unless you ask for more; it does not use a pool, GPU, or external
mining service. It never starts automatically.

## Proof of work: yespower from block 1800

From block 1800, BI3LYX blocks are mined with yespower (CPU-friendly; see
`core/doc/yespower.md`). The miner reads the algorithm from Core's block template
(`powalgorithm`), so it needs **BI3LYX Core 1.3.0 or newer**; with an older Core it
stops with a message, because the network would reject its blocks. Each thread uses
about 8 MiB of memory.

## Requirements

- Debian 13 (amd64), BI3LYX Core running locally, and a BI3LYX Mainnet SegWit
  receive address (`bi3...`).
- The Core data directory must be the same one used by the running node.
- Core RPC must remain local. Add these settings to `bi3lyx.conf`, then restart
  Core:

  ```ini
  server=1
  rpcbind=127.0.0.1
  rpcallowip=127.0.0.1
  rpcport=19332
  ```

  The miner reads Core's automatically generated `.cookie` file. Do not copy
  RPC credentials into the miner, expose RPC to the Internet, or change the
  RPC bind address to a public interface.

## Clock

Let the system set its clock automatically (NTP, or "Set time automatically" in
Windows). Blocks carry the computer's time, and the network refuses a block dated more
than two hours ahead. The miner warns if the clock is more than a minute off.

## Start manually

Launch **BI3LYX Miner** from the desktop menu, enter a receiving address, and
confirm the start prompt. The default is one CPU thread; you can choose up to the
number of logical CPUs. Leave one or two free for Core and the desktop. The miner
checks Core's chain and sync state before requesting work. It changes its work as
soon as a new block arrives, refreshes it every 30 seconds to pick up new
transactions, and submits a solved block only to the local Core node. If all 2^32 header nonces are exhausted without a solution, it requests a
fresh template, changes the coinbase extranonce (which produces a new merkle
root), and continues searching automatically. Before submission it checks that
the header hash meets the template target; Core performs full consensus
validation before accepting a block.

Core's `getblocktemplate` also requires at least one active P2P peer on
Mainnet, even when the RPC interface is reachable and the chain is synchronized.
If the miner reports that Core is not connected, inspect `getpeerinfo` and
restore peer connectivity; the miner already sends the required `segwit` rule.

If Core is stopped, syncing or without peers, the miner prints what it is waiting
for and starts again by itself. You do not need to restart it.

By default, the miner refuses work at Genesis and while Core is syncing. Do not
use `generatetoaddress`, `generateblock`, a test chain, or another RPC to bypass
the Mainnet bootstrap blocker. A CPU miner does not guarantee a reward and may
consume substantial power.

Block rewards minted as coinbase outputs become spendable only after 100
confirmations (100 additional blocks). Mining software must not treat a newly
mined reward as an immediately spendable wallet balance.

An operator may use `--bootstrap-once` only after Core has been configured with
the separately approved, one-use Genesis bootstrap authorization. This mode
requires the exact Mainnet Genesis tip, one CPU thread, and a height-1 template
extending that Genesis. It submits one block, verifies that Core activated it
as the tip, then exits; it does not continue mining. Core remains responsible
for validating the block under the normal consensus rules.

For command-line use:

```sh
bi3lyx-miner --address 'bi3...' --datadir "$HOME/.bi3lyx" --threads 1
```

`--threads` accepts 1 up to the number of logical CPUs. Several miners may use the
same address: each one searches its own range. Press Ctrl+C to stop. No private key, seed phrase, or wallet backup is required
by the miner; it only needs a public payout address.

The explicit one-block bootstrap invocation is:

```sh
bi3lyx-miner --bootstrap-once --address 'bi3...' --datadir "$HOME/.bi3lyx" --threads 1
```

## Build a local Debian package

With Go 1.23 or newer and Debian packaging tools installed:

```sh
./build-deb.sh
```

The resulting `.deb` is an unsigned local preview, not an official release.
Its `.sha256` file is also unsigned and is only useful when the checksum comes
from a trusted channel. Do not publish it as an official download until the
BI3LYX release signing key and artifact-verification process have been approved.
