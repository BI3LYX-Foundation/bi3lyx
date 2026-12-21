# Changelog

## 0.2.1

- Fix: a solved block could be thrown away. When a worker found a nonce, the
  "all workers finished" signal could be picked before the found nonce, so the
  miner reported "Nonce space exhausted", dropped the valid block and asked
  Core for new work. All platforms and thread counts were affected. The found
  nonce now always wins, and a hashing error is reported instead of being
  shown as an exhausted nonce space.
- Windows: by default, use the same data folder as BI3LYX Core
  (`%APPDATA%\BI3LYX` if it exists, otherwise `%LOCALAPPDATA%\BI3LYX`)
  instead of `~/.bi3lyx`, so the miner finds Core's `.cookie` without
  `--datadir`.
- Windows zip: ships `README-Windows.md` instead of the Debian README.
- `build-win64.sh` builds the Windows zip.

## 0.2.0

- yespower proof of work: from block 1800 BI3LYX blocks are mined with yespower 1.0
  (N=2048, r=32, personalization "BI3LYX"). The miner follows the `powalgorithm` field of
  Core's `getblocktemplate` (`sha256d` before block 1800, `yespower` from it), so the same
  binary mines on both sides of the fork. Requires BI3LYX Core 1.3.0 or newer.
- yespower 1.0.1 from Openwall vendored in `yespower/` (built with cgo); 8 MiB of memory per thread.
- Windows build.

## 0.1.0 preview

- Experimental local Mainnet CPU mining loop
- One to two CPU threads
- Local RPC cookie authentication
- `rules:["segwit"]` for `getblocktemplate`
- Explicit `-9` peer-connectivity diagnostic
- Genesis and synchronization fail-closed behavior
- One-block `--bootstrap-once` guarded mode
- Debian build script and desktop launcher
