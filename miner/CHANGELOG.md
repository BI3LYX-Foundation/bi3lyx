# Changelog

## 0.2.2

Fixes:

- The miner stopped with `RPC getblockchaininfo: ... EOF` (or "connection reset by
  peer"). Core closes an idle RPC connection after 30 seconds, which is also how often
  the miner asks for work. Each call now opens its own connection.
- The miner stopped when Core was restarted, still syncing or without peers, or when a
  block arrived between two of its calls. It now says what it waits for and goes on by
  itself. It still stops for problems that waiting cannot solve.
- A solved block was lost if the connection to Core failed while it was being
  submitted, or on Ctrl+C at that moment. The submission is now repeated for up to about
  a minute (10 seconds after Ctrl+C).
- The miner could work for up to 30 seconds on top of an outdated block. It now checks
  the best block every second and changes its work at once.
- Two miners with the same address could hash exactly the same headers, so the second
  one added nothing. Each miner now starts from a random extranonce.
- A solved block that arrives just after another one ("inconclusive"), or that Core
  refuses, no longer stops the miner; three refusals in a row do.
- "Nonce space exhausted" was often printed when a template had simply run out of time.
- yespower work memory was never given back, so memory use grew above 8 MiB per thread.
- Payout addresses that BI3LYX cannot spend safely are refused: version 2 (BI3-QS)
  addresses must hold 32 bytes, and versions above 2 are not in use.
- A Core older than 1.3.0 is reported instead of mining blocks the network rejects.

New:

- `--threads` goes up to the number of logical CPUs (it was limited to 2). The default
  stays 1.
- The hash rate line also gives the average time per block at the current difficulty.
- A warning when the computer's clock differs from the network's by more than a minute:
  the network refuses blocks dated more than two hours ahead.
- `--version`.
- Windows: `start-miner.bat`, to start the miner with a double-click.
- Debian window: English and French, all CPU threads.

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
