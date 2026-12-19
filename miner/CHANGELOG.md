# Changelog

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
