// Copyright (c) 2009-2010 Satoshi Nakamoto
// Copyright (c) 2009-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <pow.h>

#include <arith_uint256.h>
#include <chain.h>
#include <crypto/yespower_bi3lyx.h>
#include <primitives/block.h>
#include <streams.h>
#include <sync.h>
#include <uint256.h>
#include <util/check.h>

#include <limits>
#include <map>

unsigned int GetNextWorkRequired(const CBlockIndex* pindexLast, const CBlockHeader *pblock, const Consensus::Params& params)
{
    assert(pindexLast != nullptr);
    unsigned int nProofOfWorkLimit = UintToArith256(params.powLimit).GetCompact();

    if (params.YespowerHeight != std::numeric_limits<int>::max() && pindexLast->nHeight >= 0 &&
        params.IsYespower(pindexLast->nHeight + 1)) {
        // yespower segment (doc/yespower.md): fixed bits for the first yespower block, then ASERT anchored
        // at it, with its own half-life and proof-of-work limit.
        const int height{pindexLast->nHeight + 1};
        // A zero half-life keeps the initial bits (regtest).
        if (height == params.YespowerHeight || params.nYespowerHalfLife <= 0) return params.nYespowerInitialBits;
        if (!pblock || params.YespowerHeight <= 0) return 0;
        const CBlockIndex* anchor{pindexLast->GetAncestor(params.YespowerHeight)};
        if (!anchor || !anchor->pprev) return 0;
        const auto required{CalculateASERTWorkRequired(static_cast<uint64_t>(height), pblock->nTime, anchor->nBits,
                                                        anchor->pprev->nTime, static_cast<uint64_t>(params.YespowerHeight),
                                                        params.nYespowerHalfLife, params.yespowerPowLimit, params)};
        return required.value_or(0);
    }

    if (params.nASERTHalfLife > 0) {
        if (params.nASERTAnchorHeight == 0 || pindexLast->nHeight < 0) return 0;
        const uint64_t height{static_cast<uint64_t>(pindexLast->nHeight) + 1};
        if (height <= params.nASERTAnchorHeight - 1) return nProofOfWorkLimit;
        if (height == params.nASERTAnchorHeight) return pindexLast->nBits;

        assert(pblock != nullptr);
        if (!pblock) return 0;
        if (params.nASERTAnchorHeight > std::numeric_limits<int>::max()) return 0;
        if (params.nASERTReanchorHeight > params.nASERTAnchorHeight && height > params.nASERTReanchorHeight) {
            if (params.nASERTReanchorHeight > std::numeric_limits<int>::max()) return 0;
            const CBlockIndex* reanchor{pindexLast->GetAncestor(static_cast<int>(params.nASERTReanchorHeight))};
            if (!reanchor || !reanchor->pprev) return 0;
            const auto required{CalculateASERTWorkRequired(height, pblock->nTime, reanchor->nBits,
                                                            reanchor->pprev->nTime, params.nASERTReanchorHeight,
                                                            params.nASERTReanchorHalfLife, params)};
            return required.value_or(0);
        }
        const CBlockIndex* anchor{pindexLast->GetAncestor(static_cast<int>(params.nASERTAnchorHeight))};
        if (!anchor || !anchor->pprev) return 0;
        const auto required{CalculateASERTWorkRequired(height, pblock->nTime, anchor->nBits,
                                                        anchor->pprev->nTime, params)};
        return required.value_or(0);
    }

    // Special rule for regtest: we never retarget.
    if (params.fPowNoRetargeting) {
        return pindexLast->nBits;
    }

    // Only change once per difficulty adjustment interval
    if ((pindexLast->nHeight+1) % params.DifficultyAdjustmentInterval() != 0)
    {
        if (params.fPowAllowMinDifficultyBlocks)
        {
            // Special difficulty rule for testnet:
            // If the new block's timestamp is more than 2* 10 minutes
            // then it MUST be a min-difficulty block.
            if (pblock->GetBlockTime() > pindexLast->GetBlockTime() + params.nPowTargetSpacing*2)
                return nProofOfWorkLimit;
            else
            {
                // Return the last non-special-min-difficulty-rules-block
                const CBlockIndex* pindex = pindexLast;
                while (pindex->pprev && pindex->nHeight % params.DifficultyAdjustmentInterval() != 0 && pindex->nBits == nProofOfWorkLimit)
                    pindex = pindex->pprev;
                return pindex->nBits;
            }
        }
        return pindexLast->nBits;
    }

    // Go back by what we want to be 14 days worth of blocks
    int nHeightFirst = pindexLast->nHeight - (params.DifficultyAdjustmentInterval()-1);
    assert(nHeightFirst >= 0);
    const CBlockIndex* pindexFirst = pindexLast->GetAncestor(nHeightFirst);
    assert(pindexFirst);

    return CalculateNextWorkRequired(pindexLast, pindexFirst->GetBlockTime(), params);
}

std::optional<uint32_t> CalculateASERTWorkRequired(const uint64_t height, const uint32_t time,
                                                    const uint32_t anchor_bits, const uint32_t anchor_parent_time,
                                                    const Consensus::Params& params)
{
    return CalculateASERTWorkRequired(height, time, anchor_bits, anchor_parent_time,
                                      params.nASERTAnchorHeight, params.nASERTHalfLife, params);
}

std::optional<uint32_t> CalculateASERTWorkRequired(const uint64_t height, const uint32_t time,
                                                    const uint32_t anchor_bits, const uint32_t anchor_parent_time,
                                                    const uint64_t anchor_height, const int64_t half_life,
                                                    const Consensus::Params& params)
{
    return CalculateASERTWorkRequired(height, time, anchor_bits, anchor_parent_time, anchor_height, half_life,
                                      params.powLimit, params);
}

std::optional<uint32_t> CalculateASERTWorkRequired(const uint64_t height, const uint32_t time,
                                                    const uint32_t anchor_bits, const uint32_t anchor_parent_time,
                                                    const uint64_t anchor_height, const int64_t half_life,
                                                    const uint256& pow_limit_param, const Consensus::Params& params)
{
    if (half_life <= 0 || params.nPowTargetSpacing <= 0 ||
        anchor_height == 0 ||
        height < anchor_height) {
        return std::nullopt;
    }

    const auto anchor_target{DeriveTarget(anchor_bits, pow_limit_param)};
    if (!anchor_target) return std::nullopt;

    const arith_uint256 pow_limit{UintToArith256(pow_limit_param)};
    if ((pow_limit >> 239) != 0) return std::nullopt;

    const int64_t time_diff{int64_t{time} - int64_t{anchor_parent_time}};
    const uint64_t height_diff_unsigned{height - anchor_height};
    const int64_t max_schedule_error{std::numeric_limits<int64_t>::max() / 65536};
    const int64_t max_blocks_time{max_schedule_error - std::numeric_limits<uint32_t>::max()};
    const int64_t max_block_count{max_blocks_time / params.nPowTargetSpacing};
    if (max_block_count <= 0 || height_diff_unsigned >= static_cast<uint64_t>(max_block_count)) return std::nullopt;
    const int64_t height_diff{static_cast<int64_t>(height_diff_unsigned)};
    const int64_t schedule_error{time_diff - params.nPowTargetSpacing * (height_diff + 1)};
    const int64_t exponent{(schedule_error * 65536) / half_life};

    static_assert(int64_t(-1) >> 1 == int64_t(-1),
                  "ASERT requires arithmetic right shifts for signed integers");
    int64_t shifts{exponent >> 16};
    const uint16_t fraction{static_cast<uint16_t>(exponent)};
    assert(exponent == shifts * 65536 + fraction);

    const uint64_t factor{65536 + ((
        195766423245049ull * fraction +
        971821376ull * fraction * fraction +
        5127ull * fraction * fraction * fraction +
        (1ull << 47)) >> 48)};
    arith_uint256 next_target{*anchor_target * factor};

    shifts -= 16;
    if (shifts <= -256) {
        next_target = 1;
    } else if (shifts < 0) {
        next_target >>= -shifts;
    } else if (shifts >= 256) {
        next_target = pow_limit;
    } else {
        const arith_uint256 shifted{next_target << shifts};
        if ((shifted >> shifts) != next_target) {
            next_target = pow_limit;
        } else {
            next_target = shifted;
        }
    }

    if (next_target == 0) next_target = 1;
    if (next_target > pow_limit) next_target = pow_limit;
    return next_target.GetCompact();
}

unsigned int CalculateNextWorkRequired(const CBlockIndex* pindexLast, int64_t nFirstBlockTime, const Consensus::Params& params)
{
    if (params.fPowNoRetargeting)
        return pindexLast->nBits;

    // Limit adjustment step
    int64_t nActualTimespan = pindexLast->GetBlockTime() - nFirstBlockTime;
    if (nActualTimespan < params.nPowTargetTimespan/4)
        nActualTimespan = params.nPowTargetTimespan/4;
    if (nActualTimespan > params.nPowTargetTimespan*4)
        nActualTimespan = params.nPowTargetTimespan*4;

    // Retarget
    const arith_uint256 bnPowLimit = UintToArith256(params.powLimit);
    arith_uint256 bnNew;

    // Special difficulty rule for Testnet4
    if (params.enforce_BIP94) {
        // Here we use the first block of the difficulty period. This way
        // the real difficulty is always preserved in the first block as
        // it is not allowed to use the min-difficulty exception.
        int nHeightFirst = pindexLast->nHeight - (params.DifficultyAdjustmentInterval()-1);
        const CBlockIndex* pindexFirst = pindexLast->GetAncestor(nHeightFirst);
        bnNew.SetCompact(pindexFirst->nBits);
    } else {
        bnNew.SetCompact(pindexLast->nBits);
    }

    bnNew *= nActualTimespan;
    bnNew /= params.nPowTargetTimespan;

    if (bnNew > bnPowLimit)
        bnNew = bnPowLimit;

    return bnNew.GetCompact();
}

// Check that on difficulty adjustments, the new difficulty does not increase
// or decrease beyond the permitted limits.
bool PermittedDifficultyTransition(const Consensus::Params& params, int64_t height, uint32_t old_nbits, uint32_t new_nbits)
{
    if (params.fPowAllowMinDifficultyBlocks) return true;

    if (height % params.DifficultyAdjustmentInterval() == 0) {
        int64_t smallest_timespan = params.nPowTargetTimespan/4;
        int64_t largest_timespan = params.nPowTargetTimespan*4;

        const arith_uint256 pow_limit = UintToArith256(params.powLimit);
        arith_uint256 observed_new_target;
        observed_new_target.SetCompact(new_nbits);

        // Calculate the largest difficulty value possible:
        arith_uint256 largest_difficulty_target;
        largest_difficulty_target.SetCompact(old_nbits);
        largest_difficulty_target *= largest_timespan;
        largest_difficulty_target /= params.nPowTargetTimespan;

        if (largest_difficulty_target > pow_limit) {
            largest_difficulty_target = pow_limit;
        }

        // Round and then compare this new calculated value to what is
        // observed.
        arith_uint256 maximum_new_target;
        maximum_new_target.SetCompact(largest_difficulty_target.GetCompact());
        if (maximum_new_target < observed_new_target) return false;

        // Calculate the smallest difficulty value possible:
        arith_uint256 smallest_difficulty_target;
        smallest_difficulty_target.SetCompact(old_nbits);
        smallest_difficulty_target *= smallest_timespan;
        smallest_difficulty_target /= params.nPowTargetTimespan;

        if (smallest_difficulty_target > pow_limit) {
            smallest_difficulty_target = pow_limit;
        }

        // Round and then compare this new calculated value to what is
        // observed.
        arith_uint256 minimum_new_target;
        minimum_new_target.SetCompact(smallest_difficulty_target.GetCompact());
        if (minimum_new_target > observed_new_target) return false;
    } else if (old_nbits != new_nbits) {
        return false;
    }
    return true;
}

// Bypasses the actual proof of work check during fuzz testing with a simplified validation checking whether
// the most significant bit of the last byte of the hash is set.
bool CheckProofOfWork(uint256 hash, unsigned int nBits, const Consensus::Params& params)
{
    if (EnableFuzzDeterminism()) return (hash.data()[31] & 0x80) == 0;
    return CheckProofOfWorkImpl(hash, nBits, params);
}

std::optional<arith_uint256> DeriveTarget(unsigned int nBits, const uint256 pow_limit)
{
    bool fNegative;
    bool fOverflow;
    arith_uint256 bnTarget;

    bnTarget.SetCompact(nBits, &fNegative, &fOverflow);

    // Check range
    if (fNegative || bnTarget == 0 || fOverflow || bnTarget > UintToArith256(pow_limit))
        return {};

    return bnTarget;
}

bool CheckProofOfWorkImpl(uint256 hash, unsigned int nBits, const Consensus::Params& params)
{
    return CheckProofOfWork(hash, nBits, params.powLimit);
}

bool CheckProofOfWork(uint256 hash, unsigned int nBits, const uint256& pow_limit)
{
    auto bnTarget{DeriveTarget(nBits, pow_limit)};
    if (!bnTarget) return false;

    // Check proof of work matches claimed amount
    if (UintToArith256(hash) > bnTarget)
        return false;

    return true;
}

namespace {
Mutex g_yespower_cache_mutex;
//! yespower costs milliseconds and 8 MiB per thread, and a header is checked several times on its way
//! (headers message, header acceptance, block acceptance): remember recent results by block id.
std::map<uint256, uint256> g_yespower_cache GUARDED_BY(g_yespower_cache_mutex);
constexpr size_t YESPOWER_CACHE_SIZE{8192};
} // namespace

std::optional<uint256> GetYespowerPoWHash(const CBlockHeader& header)
{
    const uint256 id{header.GetHash()};
    {
        LOCK(g_yespower_cache_mutex);
        const auto it{g_yespower_cache.find(id)};
        if (it != g_yespower_cache.end()) return it->second;
    }
    DataStream stream;
    stream << header;
    Assume(stream.size() == 80);
    uint256 pow_hash;
    if (!YespowerHashBI3LYX(std::span{stream}, pow_hash)) return std::nullopt;
    LOCK(g_yespower_cache_mutex);
    if (g_yespower_cache.size() >= YESPOWER_CACHE_SIZE) g_yespower_cache.clear();
    g_yespower_cache.emplace(id, pow_hash);
    return pow_hash;
}

static bool CheckYespowerProofOfWork(const CBlockHeader& header, const Consensus::Params& params)
{
    if (EnableFuzzDeterminism()) return (header.GetHash().data()[31] & 0x80) == 0;
    // Reject an impossible target before spending a yespower computation on it.
    if (!DeriveTarget(header.nBits, params.yespowerPowLimit)) return false;
    const auto pow_hash{GetYespowerPoWHash(header)};
    return pow_hash && CheckProofOfWork(*pow_hash, header.nBits, params.yespowerPowLimit);
}

bool CheckBlockProofOfWork(const CBlockHeader& header, const int height, const Consensus::Params& params)
{
    if (params.IsYespower(height)) return CheckYespowerProofOfWork(header, params);
    return CheckProofOfWork(header.GetHash(), header.nBits, params);
}

bool CheckStoredProofOfWork(const uint256& block_hash, unsigned int nBits, std::optional<int> height,
                            const Consensus::Params& params)
{
    if (params.YespowerHeight != std::numeric_limits<int>::max() && (!height || params.IsYespower(*height))) {
        if (DeriveTarget(nBits, params.yespowerPowLimit)) return true;
    }
    if (height && params.IsYespower(*height)) return false;
    return CheckProofOfWork(block_hash, nBits, params);
}

bool CheckBlockProofOfWorkAnyAlgorithm(const CBlockHeader& header, const Consensus::Params& params)
{
    if (CheckProofOfWork(header.GetHash(), header.nBits, params)) return true;
    if (params.YespowerHeight == std::numeric_limits<int>::max()) return false;
    return CheckYespowerProofOfWork(header, params);
}
