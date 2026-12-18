#!/usr/bin/env python3
"""Simulate a large SHA-256d miner joining BI3LYX Mainnet, under the original ASERT
settings (anchor 21, half-life 2 days) and under the re-anchor (anchor 1440, half-life 12 h).

The ASERT formula is a line-by-line port of CalculateASERTWorkRequired() in src/pow.cpp.
The miner always uses the latest timestamp the network accepts (now + 2 hours), which makes
the target as easy as the rules allow. Block finding is modelled with its expected time
(hashes needed / hashrate), so the results are averages, not a random run.

Usage: asert_sim.py [hashrate_in_TH_per_s ...]
"""
import sys

POW_LIMIT = 0x00000004d37a0000000000000000000000000000000000000000000000000000
SPACING = 600
MAX_FUTURE = 2 * 60 * 60


def compact_to_target(bits):
    size, word = bits >> 24, bits & 0x007fffff
    return word >> (8 * (3 - size)) if size <= 3 else word << (8 * (size - 3))


def target_to_compact(target):
    size = (target.bit_length() + 7) // 8
    compact = target << (8 * (3 - size)) if size <= 3 else target >> (8 * (size - 3))
    if compact & 0x00800000:
        compact >>= 8
        size += 1
    return compact | (size << 24)


def asert_bits(height, time, anchor_height, anchor_bits, anchor_parent_time, half_life):
    anchor_target = compact_to_target(anchor_bits)
    time_diff = time - anchor_parent_time
    height_diff = height - anchor_height
    schedule_error = time_diff - SPACING * (height_diff + 1)
    exponent = int(schedule_error * 65536 / half_life)  # C++ division truncates toward zero
    shifts = exponent >> 16
    fraction = exponent & 0xFFFF
    factor = 65536 + ((195766423245049 * fraction + 971821376 * fraction ** 2 +
                       5127 * fraction ** 3 + (1 << 47)) >> 48)
    target = anchor_target * factor
    shifts -= 16
    target = target >> -shifts if shifts < 0 else target << shifts
    target = max(1, min(target, POW_LIMIT))
    return target_to_compact(target)


def simulate(label, tip_height, tip_time, anchor_height, anchor_parent_time, half_life,
             hashrate, horizon):
    pow_limit_bits = target_to_compact(POW_LIMIT)
    now, height, mined, cost = tip_time, tip_height, 0, 0.0
    while now < tip_time + horizon:
        height += 1
        stamp = now + MAX_FUTURE
        if height <= anchor_height:
            bits = pow_limit_bits
        else:
            bits = asert_bits(height, stamp, anchor_height, pow_limit_bits, anchor_parent_time, half_life)
        hashes = (1 << 256) / (compact_to_target(bits) + 1)
        now += hashes / hashrate
        mined += 1
    difficulty = compact_to_target(pow_limit_bits) / compact_to_target(bits)
    print(f"  {label:<32} {mined:>7,} blocks = {mined * 50:>10,} BI3 in {horizon // 3600} h;"
          f" difficulty x{difficulty:,.0f} at the end")


def main():
    rates = [float(x) for x in sys.argv[1:]] or [0.1, 100.0]
    # Mainnet on 18 Dec 2026: tip 1160 at 1797605564, block 20 (parent of the old anchor) at 1795451879.
    tip_height, tip_time, old_anchor_parent = 1160, 1797605564, 1795451879
    for th in rates:
        hashrate = th * 1e12
        print(f"Miner with {th:g} TH/s ({th * 1e12 / 1.75e6:,.0f} x today's network):")
        for horizon in (3600, 24 * 3600, 72 * 3600):
            simulate("original (anchor 21, 2 days)", tip_height, tip_time, 21, old_anchor_parent,
                     172800, hashrate, horizon)
            # Re-anchor: the miner arrives right after block 1439, mined at tip_time.
            simulate("re-anchor (1440, 12 hours)", 1439, tip_time, 1440, tip_time,
                     43200, hashrate, horizon)
        print()


if __name__ == "__main__":
    main()
