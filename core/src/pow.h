// Copyright (c) 2009-2010 Satoshi Nakamoto
// Copyright (c) 2009-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#ifndef BITCOIN_POW_H
#define BITCOIN_POW_H

#include <consensus/params.h>

#include <cstdint>
#include <optional>

class CBlockHeader;
class CBlockIndex;
class uint256;
class arith_uint256;

/**
 * Convert nBits value to target.
 *
 * @param[in] nBits     compact representation of the target
 * @param[in] pow_limit PoW limit (consensus parameter)
 *
 * @return              the proof-of-work target or nullopt if the nBits value
 *                      is invalid (due to overflow or exceeding pow_limit)
 */
std::optional<arith_uint256> DeriveTarget(unsigned int nBits, uint256 pow_limit);

unsigned int GetNextWorkRequired(const CBlockIndex* pindexLast, const CBlockHeader *pblock, const Consensus::Params&);
unsigned int CalculateNextWorkRequired(const CBlockIndex* pindexLast, int64_t nFirstBlockTime, const Consensus::Params&);

/**
 * Calculate the ASERT target for a candidate block, using the anchor block's
 * target and its parent's timestamp. Returns nullopt if the anchor target or
 * ASERT parameters are invalid.
 */
std::optional<uint32_t> CalculateASERTWorkRequired(uint64_t height, uint32_t time,
                                                   uint32_t anchor_bits, uint32_t anchor_parent_time,
                                                   const Consensus::Params& params);
/** ASERT with an explicit anchor height and half-life, used for the Mainnet re-anchor. */
std::optional<uint32_t> CalculateASERTWorkRequired(uint64_t height, uint32_t time,
                                                    uint32_t anchor_bits, uint32_t anchor_parent_time,
                                                    uint64_t anchor_height, int64_t half_life,
                                                    const Consensus::Params& params);

/** ASERT with an explicit anchor, half-life and proof-of-work limit, used for the yespower segment. */
std::optional<uint32_t> CalculateASERTWorkRequired(uint64_t height, uint32_t time,
                                                    uint32_t anchor_bits, uint32_t anchor_parent_time,
                                                    uint64_t anchor_height, int64_t half_life,
                                                    const uint256& pow_limit, const Consensus::Params& params);

/** Check whether a block hash satisfies the proof-of-work requirement specified by nBits */
bool CheckProofOfWork(uint256 hash, unsigned int nBits, const Consensus::Params&);
bool CheckProofOfWorkImpl(uint256 hash, unsigned int nBits, const Consensus::Params&);
/** Same as CheckProofOfWork with an explicit proof-of-work limit. */
bool CheckProofOfWork(uint256 hash, unsigned int nBits, const uint256& pow_limit);

/** yespower hash of the 80-byte header (crypto/yespower_bi3lyx.h), cached by block id.
 *  Returns nullopt if it could not be computed. */
std::optional<uint256> GetYespowerPoWHash(const CBlockHeader& header);

/** Proof of work of a header at a known height: SHA-256d below consensus.YespowerHeight,
 *  yespower from it on. */
bool CheckBlockProofOfWork(const CBlockHeader& header, int height, const Consensus::Params& params);

/** Context-free proof-of-work check, for headers whose height is not known yet: true if the header
 *  satisfies its nBits with SHA-256d (within powLimit) or with yespower (within yespowerPowLimit).
 *  The algorithm matching the height is enforced later by CheckBlockProofOfWork. */
bool CheckBlockProofOfWorkAnyAlgorithm(const CBlockHeader& header, const Consensus::Params& params);

/** Cheap sanity check for headers read back from our own disk, which were fully checked when accepted:
 *  SHA-256d proof of work, or (yespower enabled, height unknown or >= YespowerHeight) a valid target
 *  within yespowerPowLimit, without recomputing yespower. */
bool CheckStoredProofOfWork(const uint256& block_hash, unsigned int nBits, std::optional<int> height,
                            const Consensus::Params& params);

/**
 * Return false if the proof-of-work requirement specified by new_nbits at a
 * given height is not possible, given the proof-of-work on the prior block as
 * specified by old_nbits.
 *
 * This function only checks that the new value is within a factor of 4 of the
 * old value for blocks at the difficulty adjustment interval, and otherwise
 * requires the values to be the same.
 *
 * Always returns true on networks where min difficulty blocks are allowed,
 * such as regtest/testnet.
 */
bool PermittedDifficultyTransition(const Consensus::Params& params, int64_t height, uint32_t old_nbits, uint32_t new_nbits);

#endif // BITCOIN_POW_H
