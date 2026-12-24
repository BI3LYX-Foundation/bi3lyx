// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <arith_uint256.h>
#include <chain.h>
#include <chainparams.h>
#include <crypto/yespower/yespower.h>
#include <crypto/yespower_bi3lyx.h>
#include <pow.h>
#include <primitives/block.h>
#include <streams.h>
#include <test/util/setup_common.h>
#include <uint256.h>
#include <util/chaintype.h>
#include <util/strencodings.h>

#include <boost/test/unit_test.hpp>

#include <array>
#include <cstdint>
#include <limits>
#include <set>
#include <thread>
#include <vector>

BOOST_FIXTURE_TEST_SUITE(yespower_tests, BasicTestingSetup)

namespace {
std::string BytesHex(const uint256& hash) { return HexStr(std::span{hash.data(), 32}); }

uint256 HashBytes(const std::array<uint8_t, 80>& input)
{
    uint256 out;
    BOOST_REQUIRE(YespowerHashBI3LYX(std::as_bytes(std::span{input}), out));
    return out;
}

//! A mainnet header template; only nNonce changes while mining in these tests.
CBlockHeader TestHeader()
{
    CBlockHeader header;
    header.nVersion = 4;
    header.hashPrevBlock = uint256{"00000000000000000000000000000000000000000000000000000000000000aa"};
    header.hashMerkleRoot = uint256{"00000000000000000000000000000000000000000000000000000000000000bb"};
    header.nTime = 1800000000;
    header.nNonce = 0;
    return header;
}
} // namespace

BOOST_AUTO_TEST_CASE(upstream_vector)
{
    // TESTS-OK of yespower-1.0.1: yespower(10, 2048, 32, NULL), input bytes i * 3.
    std::array<uint8_t, 80> src;
    for (size_t i = 0; i < src.size(); ++i) src[i] = uint8_t(i * 3);
    const yespower_params_t params{YESPOWER_1_0, 2048, 32, nullptr, 0};
    yespower_binary_t out;
    BOOST_REQUIRE_EQUAL(yespower_tls(src.data(), src.size(), &params, &out), 0);
    BOOST_CHECK_EQUAL(HexStr(std::span{out.uc, 32}), "d5efb813cd263e9b34540130233cbbc6a921fbff3431e5ec1a1abde2aea6ff4d");
}

BOOST_AUTO_TEST_CASE(bi3lyx_vectors)
{
    // Computed with both yespower-ref.c (reference) and yespower-opt.c from yespower-1.0.1,
    // parameters 1.0 / N=2048 / r=32 / "BI3LYX".
    std::array<uint8_t, 80> counting;
    for (size_t i = 0; i < counting.size(); ++i) counting[i] = uint8_t(i);
    BOOST_CHECK_EQUAL(BytesHex(HashBytes(counting)), "0a4d406fce572a075a0425fab49e993b3bcdcf2bf68af6a7c93986ab192b4a31");
    std::array<uint8_t, 80> zeros{};
    BOOST_CHECK_EQUAL(BytesHex(HashBytes(zeros)), "54fbd7b8e209677a975f416a365e687686f6e534b436661f38a0f7f12a85a1b4");
}

BOOST_AUTO_TEST_CASE(threads_agree)
{
    // yespower_tls keeps one work area per thread: results must not depend on the thread.
    std::array<uint8_t, 80> counting;
    for (size_t i = 0; i < counting.size(); ++i) counting[i] = uint8_t(i);
    const uint256 expected{HashBytes(counting)};
    std::vector<uint256> results(4);
    std::vector<std::thread> threads;
    for (size_t t = 0; t < results.size(); ++t) {
        threads.emplace_back([&, t] {
            for (int i = 0; i < 3; ++i) YespowerHashBI3LYX(std::as_bytes(std::span{counting}), results[t]);
        });
    }
    for (auto& thread : threads) thread.join();
    for (const auto& result : results) BOOST_CHECK(result == expected);
}

BOOST_AUTO_TEST_CASE(header_hash_is_80_byte_serialization)
{
    const CBlockHeader header{TestHeader()};
    DataStream stream;
    stream << header;
    BOOST_REQUIRE_EQUAL(stream.size(), 80U);
    std::array<uint8_t, 80> raw;
    std::memcpy(raw.data(), stream.data(), 80);
    const auto pow_hash{GetYespowerPoWHash(header)};
    BOOST_REQUIRE(pow_hash);
    BOOST_CHECK(*pow_hash == HashBytes(raw));
    // Cached result is the same.
    BOOST_CHECK(*GetYespowerPoWHash(header) == *pow_hash);
}

BOOST_AUTO_TEST_CASE(algorithm_by_height)
{
    auto params{CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus()};
    BOOST_CHECK_EQUAL(params.YespowerHeight, 1800);
    params.YespowerHeight = 2000;
    BOOST_CHECK(!params.IsYespower(1999));
    BOOST_CHECK(params.IsYespower(2000));

    // Mining at the mainnet yespowerPowLimit takes about 2^17 tries, too many for a unit test: raise the
    // limit in this copy of the parameters to 2^248 (about 256 tries).
    CBlockHeader header{TestHeader()};
    params.yespowerPowLimit = uint256{"00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"};
    header.nBits = UintToArith256(params.yespowerPowLimit).GetCompact();
    while (!CheckBlockProofOfWork(header, 2000, params)) ++header.nNonce;

    // A yespower solution is valid from the fork height on, not before (the SHA-256d powLimit of
    // mainnet is far harder and the target is above it).
    BOOST_CHECK(CheckBlockProofOfWork(header, 2000, params));
    BOOST_CHECK(CheckBlockProofOfWork(header, 2500, params));
    BOOST_CHECK(!CheckBlockProofOfWork(header, 1999, params));
    BOOST_CHECK(CheckBlockProofOfWorkAnyAlgorithm(header, params));

    // A nonce that fails yespower is rejected at the fork height.
    CBlockHeader bad{header};
    do {
        ++bad.nNonce;
    } while (CheckBlockProofOfWork(bad, 2000, params));
    BOOST_CHECK(!CheckBlockProofOfWork(bad, 2000, params));

    // A target above yespowerPowLimit is rejected without computing yespower.
    CBlockHeader too_easy{header};
    too_easy.nBits = 0x207fffff;
    BOOST_CHECK(!CheckBlockProofOfWork(too_easy, 2000, params));

    // With yespower disabled, the context-free check only accepts SHA-256d.
    params.YespowerHeight = std::numeric_limits<int>::max();
    BOOST_CHECK(!CheckBlockProofOfWorkAnyAlgorithm(header, params));
}

BOOST_AUTO_TEST_CASE(sha256d_block_rejected_after_fork)
{
    // On regtest both limits are 0x207fffff: find a header that passes SHA-256d and fails yespower.
    auto params{CreateChainParams(*m_node.args, ChainType::REGTEST)->GetConsensus()};
    params.YespowerHeight = 10;
    CBlockHeader header{TestHeader()};
    header.nBits = 0x207fffff;
    while (!(CheckProofOfWork(header.GetHash(), header.nBits, params) && !CheckBlockProofOfWork(header, 10, params))) {
        ++header.nNonce;
    }
    BOOST_CHECK(CheckBlockProofOfWork(header, 9, params));
    BOOST_CHECK(!CheckBlockProofOfWork(header, 10, params));
    // The context-free check accepts it; the height check is what rejects it.
    BOOST_CHECK(CheckBlockProofOfWorkAnyAlgorithm(header, params));
}

BOOST_AUTO_TEST_CASE(stored_header_check)
{
    auto params{CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus()};
    const uint256 random_hash{uint256{"1111111111111111111111111111111111111111111111111111111111111111"}};
    // Yespower disabled: the stored check is the SHA-256d check.
    params.YespowerHeight = std::numeric_limits<int>::max();
    BOOST_CHECK(!CheckStoredProofOfWork(random_hash, params.nYespowerInitialBits, 5, params));
    BOOST_CHECK(!CheckStoredProofOfWork(random_hash, params.nYespowerInitialBits, std::nullopt, params));
    params.YespowerHeight = 2000;
    BOOST_CHECK(!CheckStoredProofOfWork(random_hash, params.nYespowerInitialBits, 1999, params));
    BOOST_CHECK(CheckStoredProofOfWork(random_hash, params.nYespowerInitialBits, 2000, params));
    BOOST_CHECK(CheckStoredProofOfWork(random_hash, params.nYespowerInitialBits, std::nullopt, params));
    BOOST_CHECK(!CheckStoredProofOfWork(random_hash, 0x207fffff, 2000, params));
}

BOOST_AUTO_TEST_CASE(difficulty_transition)
{
    auto params{CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus()};
    // The ASERT arithmetic needs the limit below 2^239.
    BOOST_CHECK((UintToArith256(params.yespowerPowLimit) >> 239) == 0);
    BOOST_CHECK(DeriveTarget(params.nYespowerInitialBits, params.yespowerPowLimit));
    BOOST_CHECK_GT(params.nYespowerHalfLife, 0);

    const int fork{1600};
    params.YespowerHeight = fork;
    const uint32_t sha_bits{0x1d04d37a};
    std::vector<CBlockIndex> chain(fork + 50);
    const uint32_t start_time{1800000000};
    for (int height = 0; height < fork; ++height) {
        chain[height].nHeight = height;
        chain[height].nTime = start_time + height * 600;
        chain[height].nBits = sha_bits;
        chain[height].pprev = height == 0 ? nullptr : &chain[height - 1];
    }
    CBlockHeader candidate;

    // The first yespower block has the fixed initial target, whatever its time.
    candidate.nTime = chain[fork - 1].nTime + 600;
    BOOST_CHECK_EQUAL(GetNextWorkRequired(&chain[fork - 1], &candidate, params), params.nYespowerInitialBits);
    candidate.nTime = chain[fork - 1].nTime + 86400;
    BOOST_CHECK_EQUAL(GetNextWorkRequired(&chain[fork - 1], &candidate, params), params.nYespowerInitialBits);

    // Extend the chain on schedule: the target stays at the initial one (ASERT ideal schedule).
    for (int height = fork; height < fork + 10; ++height) {
        candidate.nTime = chain[height - 1].nTime + 600;
        const uint32_t bits{GetNextWorkRequired(&chain[height - 1], &candidate, params)};
        BOOST_CHECK_EQUAL(bits, params.nYespowerInitialBits);
        chain[height].nHeight = height;
        chain[height].nTime = candidate.nTime;
        chain[height].nBits = bits;
        chain[height].pprev = &chain[height - 1];
    }

    // Blocks 12 hours (one half-life) late double the target; 12 hours early halve it.
    const arith_uint256 initial_target{*DeriveTarget(params.nYespowerInitialBits, params.yespowerPowLimit)};
    candidate.nTime = chain[fork + 9].nTime + 600 + 12 * 60 * 60;
    const auto late_bits{GetNextWorkRequired(&chain[fork + 9], &candidate, params)};
    const arith_uint256 late_target{*DeriveTarget(late_bits, params.yespowerPowLimit)};
    BOOST_CHECK(late_target > initial_target * 199 / 100 && late_target < initial_target * 201 / 100);
    candidate.nTime = chain[fork + 9].nTime + 600 - 12 * 60 * 60;
    const auto early_bits{GetNextWorkRequired(&chain[fork + 9], &candidate, params)};
    const arith_uint256 early_target{*DeriveTarget(early_bits, params.yespowerPowLimit)};
    BOOST_CHECK(early_target > initial_target * 49 / 100 && early_target < initial_target * 51 / 100);

    // Long stall: the target is capped at yespowerPowLimit.
    candidate.nTime = chain[fork + 9].nTime + 60 * 24 * 60 * 60;
    BOOST_CHECK_EQUAL(GetNextWorkRequired(&chain[fork + 9], &candidate, params),
                      UintToArith256(params.yespowerPowLimit).GetCompact());

    // Before the fork the SHA-256d rules are unchanged (the re-anchored ASERT of mainnet).
    params.YespowerHeight = std::numeric_limits<int>::max();
    candidate.nTime = chain[fork - 1].nTime + 600;
    BOOST_CHECK_NE(GetNextWorkRequired(&chain[fork - 1], &candidate, params), params.nYespowerInitialBits);
}

BOOST_AUTO_TEST_CASE(mainnet_checkpoints)
{
    const auto params{CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus()};
    // Every SHA-256d block is listed, without a gap: a chain that replaces any of them is refused at the
    // first block that differs, whatever its length and work.
    for (int height{1}; height < params.YespowerHeight; ++height) {
        BOOST_REQUIRE_MESSAGE(params.checkpoints.contains(height), height);
    }
    // Their ids meet the SHA-256d limit and are all different.
    std::set<uint256> hashes;
    for (const auto& [height, hash] : params.checkpoints) {
        if (height < params.YespowerHeight) BOOST_CHECK(UintToArith256(hash) <= UintToArith256(params.powLimit));
        BOOST_CHECK(hashes.insert(hash).second);
    }
    BOOST_CHECK(params.checkpoints.at(1000) == uint256{"000000026cd387554e027a05ec24e99d99fb9ea6d00f7caf634efd4e484df900"});
    BOOST_CHECK(params.checkpoints.at(1450) == uint256{"00000001fcf416f27bd166a21d655033627c6cb516cc02e171529f4dc7b29c92"});
    BOOST_CHECK_GT(params.checkpoints.rbegin()->first, params.YespowerHeight + Consensus::Params::YESPOWER_FINALITY_DEPTH);
    BOOST_CHECK(UintToArith256(params.nMinimumChainWork) > 0);
}

BOOST_AUTO_TEST_SUITE_END()
