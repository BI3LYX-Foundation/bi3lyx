# Changelog

This repository is based on Bitcoin Core 32.1.0 and has independent BI3LYX
integration changes.

## 1.3.3 - 2026-12-25 (recommended for new installations)

No consensus change: 1.3.0 to 1.3.3 nodes follow the same chain.

### Node

- Initial synchronisation is stricter: the hashes of all blocks mined before the
  yespower fork (1 to 1799) and of block 2700 are built in, with a minimum chain
  work. A new node only follows the existing chain history.
- At start-up, stored blocks that contradict these hashes are dropped and the node
  synchronises the right chain again.

Nodes that are already synchronised are not affected and can upgrade when convenient.

## 1.3.2 - 2026-12-24 (wallet fix, recommended for the Qt wallet)

No consensus change: 1.3.0, 1.3.1 and 1.3.2 nodes follow the same chain.

### Qt wallet

- Selecting a BI3-QS (post-quantum) coin in the coin control window no longer
  closes the application, and its size is now counted correctly in the fee estimate.
- Encrypting an existing wallet now warns that a 24-word recovery phrase does not
  restore the addresses created after encryption: a new wallet file backup is needed.
  Wallets encrypted at creation (the default) are not affected.

## 1.3.1 - 2026-12-22 (wallet fixes, recommended)

No consensus change: 1.3.0 and 1.3.1 nodes follow the same chain.

### Wallet

- `encryptwallet` now moves BI3-QS (post-quantum) addresses to the new seed, like
  every other address type. Before, they stayed on the old seed.
- Enabling BI3-QS rescans from its activation block, so a wallet restored from an
  older backup shows the BI3-QS coins it already owns.
- The wallet refuses to send to version 2 addresses that are not 32 bytes long:
  anyone could spend coins sent to them.
- `walletprocesspsbt` with `finalize=false` keeps the BI3-QS signature.
- Watch-only export and `importdescriptors` handle public `bi3qs()` descriptors.
- `bi3qs_keygen` and `bi3qs_signrawtransaction` are kept out of the GUI console
  history.

### Relay policy

- Transactions that create a version 2 output that is not 32 bytes long are not
  relayed (`bi3qs-bad-program-size`). They stay valid in blocks.

## 1.3.0 - 2026-12-19 (mandatory before block 1800)

### Consensus: yespower proof of work from block 1800

- From block 1800 a block's proof of work is yespower 1.0 (N = 2048, r = 32,
  personalization "BI3LYX") of its 80-byte header instead of SHA-256d. yespower
  is designed for CPUs (8 MiB of memory per hash) and is inefficient on GPUs;
  Bitcoin SHA-256d ASICs can no longer mine BI3LYX. The block id stays SHA-256d.
- Block 1800 has a fixed target sized for about 1,000 yespower hashes per second
  (one block per 10 minutes); later blocks use ASERT anchored at block 1800 with
  a 12-hour half-life.
- Every node, wallet and miner must run 1.3.0 or newer before block 1800. Older
  versions stop following the network at that block.
- The SHA-256d history cannot be rewritten by SHA-256d hardware after the fork:
  once a node is 10 blocks past block 1800 it refuses chains that replace a block
  below 1800, and checkpoints at blocks 1000 and 1450 protect nodes that
  synchronise from scratch.
- yespower 1.0.1 from Openwall is vendored unmodified (signature verified).
- `getblocktemplate` returns `powalgorithm` ("sha256d" or "yespower");
  `getdeploymentinfo` lists the buried deployment `yespower` (height 1800).
- Details: `doc/yespower.md`.

### Miner

- BI3LYX Miner 0.2.0 mines SHA-256d before block 1800 and yespower from block
  1800, following `powalgorithm`. Linux and Windows builds.

## 1.2.1 - 2026-12-19 (wallet fix, recommended)

### Wallet

- Enabling BI3-QS (post-quantum) addresses now writes all new descriptors and
  their keypool in one database transaction. Before, every keypool entry was a
  separate synced write (about 8,000 for BI3-QS): on a hard disk this froze the
  Qt wallet for 5 to 15 minutes. It now takes a few seconds.
- A wallet whose BI3-QS setup was interrupted (descriptors present but not
  active, Qt error "Descriptor already exists") is repaired: enabling BI3-QS
  again activates the existing descriptors.
- Qt: enabling post-quantum addresses runs in the background with a progress
  window, so the wallet window no longer freezes; any error is shown in a
  message instead of stopping the application, and each step is written to
  debug.log.
- BI3-QS descriptors keep a look-ahead of 100 keys instead of 1,000 (each key
  caches a 1,312-byte ML-DSA-44 public key), which keeps wallets light on
  modest computers.
- Wallet: a BI3-QS setup interrupted part way (application closed, computer
  stopped) no longer stops the wallet with an assertion when it is unlocked
  later; the wallet repairs itself and creates its post-quantum addresses.
- Wallet: sending from a wallet that holds a descriptor without an account path
  (for example an imported tr(xpub/*)) no longer crashes the node.
- The Qt wallet uses the BI3LYX logo instead of the Bitcoin one.
- No consensus change: 1.2.0 and 1.2.1 nodes follow the same chain.

## 1.2.0 - 2026-12-18 (mandatory upgrade before block 1500)

### Consensus (hard fork at block 1501)

- ASERT difficulty re-anchor: above block 1500, ASERT restarts from that block
  with a 12-hour half-life. Blocks up to 1500 keep the original rules (anchor 21,
  2-day half-life), so the existing chain stays valid. See `doc/asert-reanchor.md`.
- Reason: the chain was 17 days behind the original schedule, which held the
  difficulty at its minimum and left about 2,449 blocks open to a single
  rented SHA-256d miner.
- Header pre-sync checks the same rule.

### Upgrade

- Every node and every miner must run 1.2.0 **before block 1500**. A 1.1.0 node
  will reject the first harder block after 1500 and stop following the chain.
- Peers running 1.2.0 report the user agent `/BI3LYX:1.2.0/`.

### Tools and documentation

- `contrib/asert-sim/asert_sim.py`: simulation of a large miner under the old and
  new rules, checked against the official ASERT vectors.
- `contrib/bi3qs-bench/`: BI3-QS signature benchmark.

## Candidate - 2026-11-26

### BI3LYX integration

- Mainnet Genesis and ASERT integration
- BI3LYX network identity and P2P changes
- Mainnet and Regtest mining coverage
- Bitcoin-compatible SegWit wallet integration
- BI3LYX checkpoint and bootstrap source components
- Functional and unit tests for Genesis, mining, P2P and wallet behavior

### Known limitations

- No authenticated public source URL or signed release tag
- No BI3LYX release-signing key established in a public trust process
- No fixed seeds or DNS seed is verified for automatic peer discovery
- Fresh source build still requires the documented native toolchain
- Existing binaries and Debian previews are not official releases
