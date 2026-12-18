# ASERT re-anchor at block 1500

Status: **proposed consensus change (hard fork)**. It is not active until a release
that contains it is published and every Mainnet node and miner runs it.

## Problem

BI3LYX Mainnet adjusts difficulty with ASERT (aserti3-2d). ASERT compares the chain
with a fixed schedule: one block every 600 seconds since the anchor block. The
original anchor is block 21 (23 November 2026) with a 2-day half-life.

Blocks have arrived more slowly than that schedule. On 18 December 2026, at height
1160, the chain was **17.0 days (2,449 blocks) behind**. ASERT makes the target easier
by a factor of 2 for every half-life of delay, so the target is clamped at `powLimit`:
the difficulty has never risen above its minimum (0.207) since genesis.

At the recent pace of about 8.6 minutes per block, the chain would need about 100
days to catch up, and every outage adds to the delay. Meanwhile the difficulty stays
at the minimum, so a single rented SHA-256d machine could mine the 2,449 missing
blocks in seconds and collect about 122,000 BI3, more than twice all the coins
mined so far.

## Change

Two new consensus parameters (`src/consensus/params.h`), set for Mainnet in
`src/kernel/chainparams.cpp`:

| Parameter | Mainnet value |
|---|---|
| `nASERTReanchorHeight` | **1500** |
| `nASERTReanchorHalfLife` | **43,200 s (12 hours)** |

- Up to and including block 1500, the original rules apply unchanged
  (anchor 21, half-life 2 days).
- From block 1501, ASERT restarts from block 1500: its bits and its parent's
  timestamp become the new reference, with a 12-hour half-life.

The ASERT formula, `powLimit`, the block reward and the halving schedule do not
change. `GetNextWorkRequired()` (`src/pow.cpp`) and the header pre-sync check
(`src/headerssync.cpp`) both apply the re-anchor.

### Why the history stays valid

The original rules still decide every block up to 1500. This matters: blocks 23 to
27 were mined slightly ahead of schedule and have bits a little harder than
`powLimit` (`1d04d2e6` to `1d04ccbf`). Simply moving the anchor to 1500 would have
made them invalid. With this design every existing block keeps exactly the target
it was mined with (checked by a unit test and by re-validating the real chain).

The rules differ from block 1501. Nodes that are not upgraded keep the old schedule,
which still requires `powLimit`, and reject harder blocks: **this is a hard fork**.

### Why a 12-hour half-life

With a 2-day half-life the difficulty doubles only after the chain gets 288 blocks
ahead of schedule. With 12 hours it doubles after 72 blocks, so a large new miner
gets far fewer cheap blocks before the difficulty catches up. 12 hours still
smooths out normal variation in block times on a small network.

## Simulation

`contrib/asert-sim/asert_sim.py` reproduces the ASERT code of `src/pow.cpp` exactly
(checked against the 14,000 official vectors in `src/test/data/asert_vectors.raw`).
It models a large miner that joins the network and always uses the latest timestamp
the network accepts. Expected results:

| Miner hashrate | Period | Original (anchor 21, 2 days) | Re-anchor (1500, 12 hours) |
|---|---|---|---|
| 0.1 TH/s (about 57,000 × today's network) | 24 h | 6,715 blocks, 335,750 BI3 | 1,281 blocks, 64,050 BI3 |
| 100 TH/s (one rented ASIC) | 1 h | 8,194 blocks, 409,700 BI3 | 1,591 blocks, 79,550 BI3 |
| 100 TH/s | 24 h | 9,585 blocks, 479,250 BI3 | 1,998 blocks, 99,900 BI3 |

Until block 1500 the original rules still apply, so the blocks left before the
re-anchor stay cheap for anyone. The earlier the re-anchor height, the smaller
that window.

The re-anchor cuts the windfall by about five times. It does not remove it: a
SHA-256d chain this small cannot stop a miner that has millions of times its
hashrate. After the ramp, that miner simply pays the full difficulty like everyone
else.

## Tests

- `src/test/pow_tests.cpp`
  - `bi3lyx_mainnet_reanchor_parameters`: Mainnet values;
  - `bi3lyx_mainnet_reanchor_keeps_history_valid`: on a chain shaped like the real
    one (early blocks harder than `powLimit`, then weeks behind), every block up to
    1500 gets the same target with and without the re-anchor;
  - `bi3lyx_mainnet_difficulty_rises_after_reanchor`: blocks ahead of the new
    schedule raise the difficulty, 72 blocks ahead at least double it, while the
    original rules would have stayed at `powLimit`;
  - `bi3lyx_mainnet_reanchor_reorg_uses_branch_block`: each branch uses its own
    block 1500;
  - the original ASERT tests and the 14,000 official vectors are unchanged.
- `src/test/headers_sync_chainwork_tests.cpp`
  - `asert_reanchor_is_checked_in_both_sync_phases`: header pre-sync and
    re-download accept re-anchored headers and reject a header above the
    re-anchor that still follows the original rules.
- Re-validation of a copy of the real Mainnet chain from genesis (`-reindex`)
  with a node built from this change.

## Activation checklist

1. Choose the final anchor height. It must leave enough time for every node and
   miner to upgrade (1500 was chosen on 18 December 2026 at height 1165, about 48 hours ahead).
2. Publish the release (GitHub and bi3lyx.com), with the signed `SHA256SUMS`.
3. Announce the height and the deadline on the official channels.
4. Upgrade the three Mainnet nodes and every miner before the anchor height.
5. After block 1501, check that all peers report the new version and follow the
   same tip.
