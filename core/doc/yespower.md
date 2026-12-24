# yespower proof of work

From block `YespowerHeight` on, a BI3LYX block's proof of work is computed with
[yespower](https://www.openwall.com/yespower/) instead of SHA-256d. This is a hard fork:
nodes that do not know the rule follow a different chain from that height.

Why: SHA-256d is mined by Bitcoin ASICs. A very small amount of Bitcoin hash power could
take over a young SHA-256d chain. yespower is designed for CPUs: it needs 8 MiB of fast
memory per hash and is inefficient on GPUs. ASICs for it are possible but far less useful
than for SHA-256d.

## Parameters

| Parameter | Value |
|---|---|
| Algorithm | yespower 1.0 (`YESPOWER_1_0`) |
| N | 2048 |
| r | 32 (8 MiB per hash) |
| Personalization | `BI3LYX` (6 bytes, ASCII) |
| Input | the 80-byte serialized block header |
| Comparison | the 32 output bytes, read as a little-endian 256-bit number, must be ≤ the target of `nBits` |

The personalization makes BI3LYX hashes different from those of every other yespower
coin: work done for another coin cannot be reused here.

The **block id does not change**: it is still the SHA-256d of the header (block hashes,
`hashPrevBlock`, explorers and RPCs are unaffected). Only the proof-of-work check uses yespower.

The source is yespower 1.0.1 from Openwall, vendored unmodified in
`src/crypto/yespower/` (tarball SHA-256 and signature in its `README.md`).

## Difficulty

| Height | Target |
|---|---|
| below `YespowerHeight` | unchanged (SHA-256d, ASERT re-anchored at block 1500) |
| `YespowerHeight` | `nYespowerInitialBits` (mainnet `0x1e1bf647`: about 1,000 yespower hashes per second for one block every 10 minutes) |
| above | ASERT anchored at block `YespowerHeight` (its bits and its parent's time), half-life `nYespowerHalfLife` (mainnet 12 hours), capped at `yespowerPowLimit` |

`yespowerPowLimit` on mainnet is `00007fff…ff`, the largest limit the ASERT arithmetic
accepts (below 2^239). The SHA-256d `powLimit` is unchanged and still applies to blocks below
the fork.

Chain work keeps being computed from `nBits` as before. yespower blocks have much easier
targets than SHA-256d blocks, so each adds less chain work; the comparison between competing
chains is unchanged because both sides of a fork at the same height use the same algorithm.

## Validation

- Context-free checks (`CheckBlockHeader`, headers messages): the header must satisfy its
  `nBits` with SHA-256d or with yespower; the height is not known yet.
- `AcceptBlockHeader`, once the parent is known: the header must satisfy its `nBits` with the
  algorithm of its height (`CheckBlockProofOfWork`). A SHA-256d-only block at or above the
  fork, or a yespower-only block below it, is rejected as `high-hash`.
- Headers pre-sync (`headerssync.cpp`) applies the same difficulty rule as
  `GetNextWorkRequired` for the yespower segment.
- Headers and blocks read back from the node's own disk were fully checked when accepted:
  for heights at or above the fork only the target is checked again, without recomputing
  yespower (`CheckStoredProofOfWork`). This keeps start-up and `-reindex` fast.
- yespower results are cached by block id (8,192 entries), because a header is checked
  several times on its way.

## Protecting the SHA-256d history

Blocks below the fork were mined with SHA-256d at a very low difficulty. A single Bitcoin
ASIC could re-mine that history in seconds, and since chain work is summed over the whole
chain, such a rewrite would outweigh weeks of yespower blocks. These rules stop this:

- **Fork finality.** Once a node's active chain is `YESPOWER_FINALITY_DEPTH` (10) blocks past
  `YespowerHeight`, it refuses any header below `YespowerHeight` that is not already on its
  chain (`bad-fork-prior-to-yespower`). Such a header can only start a chain that replaces
  SHA-256d blocks. A reorganisation across the fork is therefore possible only during the
  first 10 yespower blocks.
- **Checkpoints.** `consensus.checkpoints` lists block hashes. A header at a listed height must
  have that hash (`checkpoint-mismatch`), and once a listed block is known no other header
  below it is accepted (`bad-fork-prior-to-checkpoint`). They protect nodes that synchronise
  from scratch, which have not seen the fork yet. Since 1.3.3 mainnet lists **every** block
  from 1 to 1799 (`kernel/bi3lyx_sha256d_history.h`) and block 2700.
- **Minimum chain work** (since 1.3.3): the work of the chain at block 2700.

At start-up, stored blocks that contradict a checkpoint are dropped together with the blocks
built on them, and the node returns to the best chain that matches
(`DropCheckpointConflicts`). None of this changes the rules for the existing chain: nodes from
1.3.0 on follow the same chain.

On regtest, `-testcheckpoint=height@hash` sets checkpoints (test only).

## Mining

`getblocktemplate` returns `"powalgorithm": "sha256d"` or `"yespower"` for the next block.
Miners must hash the 80-byte header with the parameters above and compare the result with
`target`. The node's internal miner (`generatetoaddress`, `generateblock`) follows the height.

## Activation

Mainnet: **block 1800** (`YespowerHeight = 1800`, BI3LYX Core 1.3.0). Every node and wallet
must run 1.3.0 or newer before block 1800; older versions stop following the network there.

On regtest yespower is disabled unless `-testactivationheight=yespower@N` is given; its
target is fixed at `0x207fffff` (no ASERT). It shows in `getdeploymentinfo` as the buried
deployment `yespower`.

## Tests

- `src/test/yespower_tests.cpp`: upstream yespower test vector, BI3LYX vectors computed with
  both the reference and the optimized implementations, thread safety, algorithm by height,
  stored-header check, difficulty at and after the fork (on schedule, one half-life late or
  early, long stall).
- `test/functional/feature_bi3lyx_yespower.py`: two regtest nodes across the fork; rejection of
  SHA-256d-only blocks by `submitblock` and over P2P; RPCs; restart and `-reindex`; fork
  finality (side branch below the fork accepted before the depth, refused after it);
  checkpoint mismatch and forks below a checkpoint.
- `test/functional/feature_bi3lyx_checkpoints.py`: a node that syncs from scratch refuses a
  longer chain that ends below the last checkpoint; a node that already stored such a chain
  drops it at start-up and syncs the checkpointed chain, also with `-reindex` and
  `-reindex-chainstate`.
