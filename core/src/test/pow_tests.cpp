// Copyright (c) 2015-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <chain.h>
#include <chainparamsbase.h>
#include <chainparams.h>
#include <consensus/amount.h>
#include <node/miner.h>
#include <pow.h>
#include <test/data/asert_vectors.raw.h>
#include <test/util/random.h>
#include <test/util/common.h>
#include <test/util/setup_common.h>
#include <util/chaintype.h>
#include <util/time.h>
#include <validation.h>

#include <boost/test/unit_test.hpp>

#include <array>
#include <sstream>
#include <string>
#include <vector>

BOOST_FIXTURE_TEST_SUITE(pow_tests, BasicTestingSetup)

BOOST_AUTO_TEST_CASE(bi3lyx_mainnet_genesis)
{
    const auto chain_params{CreateChainParams(*m_node.args, ChainType::MAIN)};
    const auto& genesis{chain_params->GenesisBlock()};
    const auto& consensus{chain_params->GetConsensus()};
    const uint256 expected_hash{uint256::FromHex("000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8").value()};
    const uint256 expected_merkle{uint256::FromHex("96eafe59f7aea012e8ae203b905487eadddaad85b8eb304d41050058cfe886f2").value()};

    BOOST_CHECK_EQUAL(genesis.GetHash(), expected_hash);
    BOOST_CHECK_EQUAL(genesis.hashMerkleRoot, expected_merkle);
    BOOST_REQUIRE_EQUAL(genesis.vtx.size(), 1);
    BOOST_CHECK_EQUAL(genesis.vtx[0]->GetHash().ToUint256(), expected_merkle);
    BOOST_CHECK_EQUAL(genesis.nTime, 1794250150U);
    BOOST_CHECK_EQUAL(genesis.nBits, 0x1d04d37aU);
    BOOST_CHECK_EQUAL(genesis.nNonce, 249637893U);
    BOOST_CHECK_EQUAL(genesis.vtx[0]->version, 1);
    BOOST_CHECK_EQUAL(genesis.vtx[0]->nLockTime, 0U);
    BOOST_CHECK_EQUAL(genesis.vtx[0]->vout[0].nValue, 50 * COIN);
    BOOST_CHECK_EQUAL(HexStr(genesis.vtx[0]->vin[0].scriptSig),
                      "4c5b48756e6765722c20706f766572747920616e6420726973696e6720636f73747320746872656174656e206f7572206675747572652e2050726f74656374206f75722066726565646f6d2e2053656375726520746f6d6f72726f772e");
    BOOST_CHECK_EQUAL(HexStr(genesis.vtx[0]->vout[0].scriptPubKey),
                      "21025b80ca33eca1155a309b34d90bad0455f2dd38fc3b3b2ff2946ad2ad323b443fac");
    BOOST_CHECK_EQUAL(consensus.powLimit.GetHex(),
                      "00000004d37a0000000000000000000000000000000000000000000000000000");
    BOOST_CHECK_EQUAL(UintToArith256(consensus.powLimit).GetCompact(), genesis.nBits);
    BOOST_CHECK(CheckProofOfWork(uint256{}, genesis.nBits, consensus));
    BOOST_CHECK(!CheckProofOfWork(uint256{}, genesis.nBits + 1, consensus));
    BOOST_CHECK_EQUAL(consensus.nSubsidyHalvingInterval, 210000);
    BOOST_CHECK_EQUAL(GetBlockSubsidy(0, consensus), 50 * COIN);
    BOOST_CHECK_EQUAL(GetBlockSubsidy(210000, consensus), 25 * COIN);
    BOOST_CHECK(CheckProofOfWork(genesis.GetHash(), genesis.nBits, consensus));
    BOOST_CHECK_EQUAL(consensus.BIP34Height, 1);
    BOOST_CHECK(consensus.BIP34Hash.IsNull());
    BOOST_CHECK_EQUAL(consensus.BIP65Height, 1);
    BOOST_CHECK_EQUAL(consensus.BIP66Height, 1);
    BOOST_CHECK_EQUAL(consensus.CSVHeight, 1);
    BOOST_CHECK_EQUAL(consensus.SegwitHeight, 1);
    BOOST_CHECK_EQUAL(consensus.nMinimumBlockVersionHeight, 1);
    BOOST_CHECK_EQUAL(consensus.nMinimumBlockVersion, 4);
    BOOST_CHECK(consensus.IsBlockVersionAllowed(0, 1));
    BOOST_CHECK(!consensus.IsBlockVersionAllowed(1, 3));
    BOOST_CHECK(consensus.IsBlockVersionAllowed(1, 4));
}

BOOST_AUTO_TEST_CASE(bi3lyx_mainnet_initial_asert_schedule)
{
    const auto chain_params{CreateChainParams(*m_node.args, ChainType::MAIN)};
    const auto& consensus{chain_params->GetConsensus()};
    const uint32_t initial_bits{chain_params->GenesisBlock().nBits};
    constexpr int64_t genesis_time{1794250150};
    std::vector<CBlockIndex> chain(24);
    for (int height = 0; height <= 23; ++height) {
        chain[height].nHeight = height;
        chain[height].nTime = genesis_time + height * 600;
        chain[height].nBits = initial_bits;
        chain[height].pprev = height == 0 ? nullptr : &chain[height - 1];
    }

    for (int height = 1; height <= 20; ++height) {
        CBlockHeader candidate;
        candidate.nTime = chain[height - 1].nTime + 600;
        BOOST_CHECK_EQUAL(GetNextWorkRequired(&chain[height - 1], &candidate, consensus), initial_bits);
    }
    CBlockHeader block21;
    block21.nTime = chain[20].nTime + 600;
    BOOST_CHECK_EQUAL(GetNextWorkRequired(&chain[20], &block21, consensus), chain[20].nBits);

    CBlockHeader block22;
    block22.nTime = chain[21].nTime + 600;
    const uint32_t block22_bits{GetNextWorkRequired(&chain[21], &block22, consensus)};
    BOOST_CHECK_EQUAL(block22_bits, initial_bits);
    chain[22].nBits = block22_bits;
    CBlockHeader block23;
    block23.nTime = chain[22].nTime + 600;
    BOOST_CHECK_EQUAL(GetNextWorkRequired(&chain[22], &block23, consensus), initial_bits);
}

BOOST_AUTO_TEST_CASE(asert_official_reference_vectors)
{
    auto params{CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus()};
    params.powLimit = uint256{"00000000ffffffffffffffffffffffffffffffffffffffffffffffffffffffff"};

    const auto data{test::data::asert_vectors};
    std::istringstream input{std::string{reinterpret_cast<const char*>(data.data()), data.size()}};
    std::string line;
    uint64_t anchor_height{0};
    uint32_t anchor_parent_time{0};
    uint32_t anchor_bits{0};
    size_t vectors_tested{0};

    while (std::getline(input, line)) {
        if (line.empty()) continue;
        if (line[0] == '#') {
            const auto parse_metadata = [&line](const std::string& key, const int base) -> std::optional<uint64_t> {
                const auto position{line.find(key)};
                if (position == std::string::npos) return std::nullopt;
                const auto value_start{line.find(':', position) + 1};
                return std::stoull(line.substr(value_start), nullptr, base);
            };
            if (const auto value{parse_metadata("anchor height", 10)}) {
                anchor_height = *value;
                params.nASERTAnchorHeight = anchor_height;
            }
            auto parent_time{parse_metadata("anchor ancestor time", 10)};
            if (!parent_time) parent_time = parse_metadata("anchor parent time", 10);
            if (parent_time) {
                anchor_parent_time = static_cast<uint32_t>(*parent_time);
            }
            if (const auto value{parse_metadata("anchor nBits", 0)}) {
                anchor_bits = static_cast<uint32_t>(*value);
            }
            continue;
        }

        int iteration{0};
        uint64_t height{0};
        uint32_t time{0};
        std::string expected_bits;
        std::istringstream row{line};
        row >> iteration >> height >> time >> expected_bits;
        BOOST_REQUIRE(!row.fail());
        (void)iteration;
        BOOST_REQUIRE_MESSAGE(anchor_height != 0, "missing anchor metadata before vector row: " << line);
        const auto actual{CalculateASERTWorkRequired(height, time, anchor_bits, anchor_parent_time, params)};
        BOOST_REQUIRE(actual);
        BOOST_CHECK_EQUAL(*actual, std::stoul(expected_bits, nullptr, 0));
        ++vectors_tested;
    }
    BOOST_CHECK_EQUAL(vectors_tested, 14000U);
}

BOOST_AUTO_TEST_CASE(asert_negative_rounding_and_saturation)
{
    auto params{CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus()};
    params.powLimit = uint256{"00000000ffffffffffffffffffffffffffffffffffffffffffffffffffffffff"};
    params.nASERTAnchorHeight = 1;

    BOOST_CHECK_EQUAL(CalculateASERTWorkRequired(2, 0, 0x1d00ffff, 0, params).value(), 0x1d00fec5U);
    BOOST_CHECK_EQUAL(CalculateASERTWorkRequired(2, 174000, 0x01010000, 0, params).value(), 0x01020000U);
    BOOST_CHECK_EQUAL(CalculateASERTWorkRequired(100000, 0, 0x1d00ffff, 0, params).value(), 0x01010000U);
    BOOST_CHECK_EQUAL(CalculateASERTWorkRequired(2, UINT32_MAX, 0x1d00ffff, 0, params).value(), 0x1d00ffffU);
}

BOOST_AUTO_TEST_CASE(asert_reorg_uses_branch_anchor)
{
    const auto chain_params{CreateChainParams(*m_node.args, ChainType::MAIN)};
    const auto& consensus{chain_params->GetConsensus()};
    const uint32_t initial_bits{0x1d04d37a};
    std::vector<CBlockIndex> first_branch(22);
    std::vector<CBlockIndex> second_branch(22);
    const auto initialize_branch = [initial_bits](std::vector<CBlockIndex>& branch, const int64_t anchor_parent_time) {
        for (int height = 0; height <= 21; ++height) {
            branch[height].nHeight = height;
            branch[height].nTime = anchor_parent_time - 20 * 600 + height * 600;
            branch[height].nBits = initial_bits;
            branch[height].pprev = height == 0 ? nullptr : &branch[height - 1];
        }
    };
    initialize_branch(first_branch, 1700000000);
    initialize_branch(second_branch, 1700086400);

    CBlockHeader candidate;
    candidate.nTime = 1700001200;
    const auto first_target{GetNextWorkRequired(&first_branch.back(), &candidate, consensus)};
    const auto second_target{GetNextWorkRequired(&second_branch.back(), &candidate, consensus)};
    BOOST_CHECK_EQUAL(first_target, initial_bits);
    BOOST_CHECK_NE(second_target, first_target);
}

BOOST_AUTO_TEST_CASE(asert_template_time_update_recomputes_target)
{
    const auto chain_params{CreateChainParams(*m_node.args, ChainType::MAIN)};
    const auto& consensus{chain_params->GetConsensus()};
    const uint32_t now{static_cast<uint32_t>(GetTime())};
    std::vector<CBlockIndex> chain(22);
    for (int height = 0; height <= 21; ++height) {
        chain[height].nHeight = height;
        chain[height].nTime = now - (21 - height) * 600;
        chain[height].nBits = 0x1d04d37a;
        chain[height].pprev = height == 0 ? nullptr : &chain[height - 1];
    }

    CBlockHeader candidate;
    candidate.nBits = 0xdeadbeef;
    node::UpdateTime(&candidate, consensus, &chain.back());
    BOOST_CHECK_EQUAL(candidate.nBits, GetNextWorkRequired(&chain.back(), &candidate, consensus));
    BOOST_CHECK_NE(candidate.nBits, 0xdeadbeefU);
}

BOOST_AUTO_TEST_CASE(secondary_network_pow_settings_unchanged)
{
    struct ExpectedParams {
        ChainType chain_type;
        const char* genesis_hash;
        const char* pow_limit;
        uint32_t genesis_bits;
        int halving_interval;
        int bip34_height;
        int bip65_height;
        int bip66_height;
        int csv_height;
        int segwit_height;
        bool allow_min_difficulty;
        bool no_retargeting;
        std::array<unsigned char, 4> message_start;
        uint16_t p2p_port;
        uint16_t rpc_port;
    };
    const std::array expected{
        ExpectedParams{ChainType::TESTNET,
                       "000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943",
                       "00000000ffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
                       0x1d00ffff, 210000, 21111, 581885, 330776, 770112, 834624, true, false,
                       {0xb3, 0x13, 0x59, 0xa8}, 29333, 29332},
        ExpectedParams{ChainType::TESTNET4,
                       "00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043",
                       "00000000ffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
                       0x1d00ffff, 210000, 1, 1, 1, 1, 1, true, false,
                       {0x1c, 0x16, 0x3f, 0x28}, 48333, 48332},
        ExpectedParams{ChainType::SIGNET,
                       "00000008819873e925422c1ff0f99f7cc9bbb232af63a077a480a3633bee1ef6",
                       "00000377ae000000000000000000000000000000000000000000000000000000",
                       0x1e0377ae, 210000, 1, 1, 1, 1, 1, false, false,
                       {0x0a, 0x03, 0xcf, 0x40}, 38333, 38332},
        ExpectedParams{ChainType::REGTEST,
                       "0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206",
                       "7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
                       0x207fffff, 150, 1, 1, 1, 1, 0, true, true,
                       {0xfa, 0xbf, 0xb5, 0xda}, 18444, 18443},
    };

    for (const auto& expected_params : expected) {
        const auto chain_params{CreateChainParams(*m_node.args, expected_params.chain_type)};
        const auto& consensus{chain_params->GetConsensus()};
        const auto base_params{CreateBaseChainParams(expected_params.chain_type)};
        BOOST_CHECK_EQUAL(consensus.hashGenesisBlock, uint256::FromHex(expected_params.genesis_hash).value());
        BOOST_CHECK_EQUAL(chain_params->GenesisBlock().GetHash(), consensus.hashGenesisBlock);
        BOOST_CHECK_EQUAL(consensus.powLimit.GetHex(), expected_params.pow_limit);
        BOOST_CHECK_EQUAL(chain_params->GenesisBlock().nBits, expected_params.genesis_bits);
        BOOST_CHECK(chain_params->MessageStart() == expected_params.message_start);
        BOOST_CHECK_EQUAL(chain_params->GetDefaultPort(), expected_params.p2p_port);
        BOOST_CHECK_EQUAL(base_params->RPCPort(), expected_params.rpc_port);
        BOOST_CHECK(GetNetworkForMagic(chain_params->MessageStart()) == expected_params.chain_type);
        BOOST_CHECK_EQUAL(consensus.nSubsidyHalvingInterval, expected_params.halving_interval);
        BOOST_CHECK_EQUAL(consensus.BIP34Height, expected_params.bip34_height);
        BOOST_CHECK_EQUAL(consensus.BIP65Height, expected_params.bip65_height);
        BOOST_CHECK_EQUAL(consensus.BIP66Height, expected_params.bip66_height);
        BOOST_CHECK_EQUAL(consensus.CSVHeight, expected_params.csv_height);
        BOOST_CHECK_EQUAL(consensus.SegwitHeight, expected_params.segwit_height);
        BOOST_CHECK_EQUAL(consensus.fPowAllowMinDifficultyBlocks, expected_params.allow_min_difficulty);
        BOOST_CHECK_EQUAL(consensus.fPowNoRetargeting, expected_params.no_retargeting);
        BOOST_CHECK_EQUAL(consensus.nASERTHalfLife, 0);
        BOOST_CHECK_EQUAL(consensus.nASERTAnchorHeight, 0);
        BOOST_CHECK_EQUAL(consensus.nMinimumBlockVersion, 0);
        BOOST_CHECK_EQUAL(consensus.nMinimumBlockVersionHeight, 0);

        CBlockIndex genesis_index;
        genesis_index.nHeight = 0;
        genesis_index.nTime = chain_params->GenesisBlock().nTime;
        genesis_index.nBits = chain_params->GenesisBlock().nBits;
        CBlockHeader next_block;
        next_block.nTime = genesis_index.nTime + consensus.nPowTargetSpacing;
        BOOST_CHECK_EQUAL(GetNextWorkRequired(&genesis_index, &next_block, consensus), genesis_index.nBits);

        std::vector<CBlockIndex> period(consensus.DifficultyAdjustmentInterval());
        for (int height = 0; height < static_cast<int>(period.size()); ++height) {
            period[height].nHeight = height;
            period[height].nTime = height * consensus.nPowTargetSpacing;
            period[height].nBits = expected_params.genesis_bits;
            period[height].pprev = height == 0 ? nullptr : &period[height - 1];
        }
        CBlockHeader retarget;
        retarget.nTime = period.back().nTime + consensus.nPowTargetSpacing;
        const uint32_t expected_nbits = consensus.fPowNoRetargeting
            ? period.back().nBits
            : CalculateNextWorkRequired(&period.back(), period.front().nTime, consensus);
        BOOST_CHECK_EQUAL(GetNextWorkRequired(&period.back(), &retarget, consensus), expected_nbits);
    }
}

/* Test calculation of next difficulty target with no constraints applying */
BOOST_AUTO_TEST_CASE(get_next_work)
{
    const auto chainParams = CreateChainParams(*m_node.args, ChainType::MAIN);
    int64_t nLastRetargetTime = 1261130161; // Block #30240
    CBlockIndex pindexLast;
    pindexLast.nHeight = 32255;
    pindexLast.nTime = 1262152739;  // Block #32255
    pindexLast.nBits = 0x1d00ffff;

    // Here (and below): expected_nbits is calculated in
    // CalculateNextWorkRequired(); redoing the calculation here would be just
    // reimplementing the same code that is written in pow.cpp. Rather than
    // copy that code, we just hardcode the expected result.
    unsigned int expected_nbits = 0x1d00d86aU;
    BOOST_CHECK_EQUAL(CalculateNextWorkRequired(&pindexLast, nLastRetargetTime, chainParams->GetConsensus()), expected_nbits);
    BOOST_CHECK(PermittedDifficultyTransition(chainParams->GetConsensus(), pindexLast.nHeight+1, pindexLast.nBits, expected_nbits));
}

/* Test the constraint on the upper bound for next work */
BOOST_AUTO_TEST_CASE(get_next_work_pow_limit)
{
    const auto chainParams = CreateChainParams(*m_node.args, ChainType::MAIN);
    int64_t nLastRetargetTime = 1231006505; // Block #0
    CBlockIndex pindexLast;
    pindexLast.nHeight = 2015;
    pindexLast.nTime = 1233061996;  // Block #2015
    pindexLast.nBits = 0x1d04d37aU;
    unsigned int expected_nbits = 0x1d04d37aU;
    BOOST_CHECK_EQUAL(CalculateNextWorkRequired(&pindexLast, nLastRetargetTime, chainParams->GetConsensus()), expected_nbits);
    BOOST_CHECK(PermittedDifficultyTransition(chainParams->GetConsensus(), pindexLast.nHeight+1, pindexLast.nBits, expected_nbits));
}

/* Test the constraint on the lower bound for actual time taken */
BOOST_AUTO_TEST_CASE(get_next_work_lower_limit_actual)
{
    const auto chainParams = CreateChainParams(*m_node.args, ChainType::MAIN);
    int64_t nLastRetargetTime = 1279008237; // Block #66528
    CBlockIndex pindexLast;
    pindexLast.nHeight = 68543;
    pindexLast.nTime = 1279297671;  // Block #68543
    pindexLast.nBits = 0x1c05a3f4;
    unsigned int expected_nbits = 0x1c0168fdU;
    BOOST_CHECK_EQUAL(CalculateNextWorkRequired(&pindexLast, nLastRetargetTime, chainParams->GetConsensus()), expected_nbits);
    BOOST_CHECK(PermittedDifficultyTransition(chainParams->GetConsensus(), pindexLast.nHeight+1, pindexLast.nBits, expected_nbits));
    // Test that reducing nbits further would not be a PermittedDifficultyTransition.
    unsigned int invalid_nbits = expected_nbits-1;
    BOOST_CHECK(!PermittedDifficultyTransition(chainParams->GetConsensus(), pindexLast.nHeight+1, pindexLast.nBits, invalid_nbits));
}

/* Test the constraint on the upper bound for actual time taken */
BOOST_AUTO_TEST_CASE(get_next_work_upper_limit_actual)
{
    const auto chainParams = CreateChainParams(*m_node.args, ChainType::MAIN);
    int64_t nLastRetargetTime = 1263163443; // NOTE: Not an actual block time
    CBlockIndex pindexLast;
    pindexLast.nHeight = 46367;
    pindexLast.nTime = 1269211443;  // Block #46367
    pindexLast.nBits = 0x1c387f6f;
    unsigned int expected_nbits = 0x1d00e1fdU;
    BOOST_CHECK_EQUAL(CalculateNextWorkRequired(&pindexLast, nLastRetargetTime, chainParams->GetConsensus()), expected_nbits);
    BOOST_CHECK(PermittedDifficultyTransition(chainParams->GetConsensus(), pindexLast.nHeight+1, pindexLast.nBits, expected_nbits));
    // Test that increasing nbits further would not be a PermittedDifficultyTransition.
    unsigned int invalid_nbits = expected_nbits+1;
    BOOST_CHECK(!PermittedDifficultyTransition(chainParams->GetConsensus(), pindexLast.nHeight+1, pindexLast.nBits, invalid_nbits));
}

BOOST_AUTO_TEST_CASE(CheckProofOfWork_test_negative_target)
{
    const auto consensus = CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus();
    uint256 hash;
    unsigned int nBits;
    nBits = UintToArith256(consensus.powLimit).GetCompact(true);
    hash = uint256{1};
    BOOST_CHECK(!CheckProofOfWork(hash, nBits, consensus));
}

BOOST_AUTO_TEST_CASE(CheckProofOfWork_test_overflow_target)
{
    const auto consensus = CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus();
    uint256 hash;
    unsigned int nBits{~0x00800000U};
    hash = uint256{1};
    BOOST_CHECK(!CheckProofOfWork(hash, nBits, consensus));
}

BOOST_AUTO_TEST_CASE(CheckProofOfWork_test_too_easy_target)
{
    const auto consensus = CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus();
    uint256 hash;
    unsigned int nBits;
    arith_uint256 nBits_arith = UintToArith256(consensus.powLimit);
    nBits_arith *= 2;
    nBits = nBits_arith.GetCompact();
    hash = uint256{1};
    BOOST_CHECK(!CheckProofOfWork(hash, nBits, consensus));
}

BOOST_AUTO_TEST_CASE(CheckProofOfWork_test_biger_hash_than_target)
{
    const auto consensus = CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus();
    uint256 hash;
    unsigned int nBits;
    arith_uint256 hash_arith = UintToArith256(consensus.powLimit);
    nBits = hash_arith.GetCompact();
    hash_arith *= 2; // hash > nBits
    hash = ArithToUint256(hash_arith);
    BOOST_CHECK(!CheckProofOfWork(hash, nBits, consensus));
}

BOOST_AUTO_TEST_CASE(CheckProofOfWork_test_zero_target)
{
    const auto consensus = CreateChainParams(*m_node.args, ChainType::MAIN)->GetConsensus();
    uint256 hash;
    unsigned int nBits;
    arith_uint256 hash_arith{0};
    nBits = hash_arith.GetCompact();
    hash = ArithToUint256(hash_arith);
    BOOST_CHECK(!CheckProofOfWork(hash, nBits, consensus));
}

BOOST_AUTO_TEST_CASE(GetBlockProofEquivalentTime_test)
{
    const auto chainParams = CreateChainParams(*m_node.args, ChainType::MAIN);
    std::vector<CBlockIndex> blocks(10000);
    for (int i = 0; i < 10000; i++) {
        blocks[i].pprev = i ? &blocks[i - 1] : nullptr;
        blocks[i].nHeight = i;
        blocks[i].nTime = 1269211443 + i * chainParams->GetConsensus().nPowTargetSpacing;
        blocks[i].nBits = 0x207fffff; /* target 0x7fffff000... */
        blocks[i].nChainWork = i ? blocks[i - 1].nChainWork + GetBlockProof(blocks[i - 1]) : arith_uint256(0);
    }

    for (int j = 0; j < 1000; j++) {
        CBlockIndex *p1 = &blocks[m_rng.randrange(10000)];
        CBlockIndex *p2 = &blocks[m_rng.randrange(10000)];
        CBlockIndex *p3 = &blocks[m_rng.randrange(10000)];

        int64_t tdiff = GetBlockProofEquivalentTime(*p1, *p2, *p3, chainParams->GetConsensus());
        BOOST_CHECK_EQUAL(tdiff, p1->GetBlockTime() - p2->GetBlockTime());
    }
}

void sanity_check_chainparams(const ArgsManager& args, ChainType chain_type)
{
    const auto chainParams = CreateChainParams(args, chain_type);
    const auto consensus = chainParams->GetConsensus();

    // hash genesis is correct
    BOOST_CHECK_EQUAL(consensus.hashGenesisBlock, chainParams->GenesisBlock().GetHash());

    // target timespan is an even multiple of spacing
    BOOST_CHECK_EQUAL(consensus.nPowTargetTimespan % consensus.nPowTargetSpacing, 0);

    // genesis nBits is positive, doesn't overflow and is lower than powLimit
    arith_uint256 pow_compact;
    bool neg, over;
    pow_compact.SetCompact(chainParams->GenesisBlock().nBits, &neg, &over);
    BOOST_CHECK(!neg);
    BOOST_CHECK(pow_compact != 0);
    BOOST_CHECK(!over);
    BOOST_CHECK(UintToArith256(consensus.powLimit) >= pow_compact);

    // check max target * 4*nPowTargetTimespan doesn't overflow -- see pow.cpp:CalculateNextWorkRequired()
    if (!consensus.fPowNoRetargeting) {
        arith_uint256 targ_max{UintToArith256(uint256{"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"})};
        targ_max /= consensus.nPowTargetTimespan*4;
        BOOST_CHECK(UintToArith256(consensus.powLimit) < targ_max);
    }
}

BOOST_AUTO_TEST_CASE(ChainParams_MAIN_sanity)
{
    sanity_check_chainparams(*m_node.args, ChainType::MAIN);
}

BOOST_AUTO_TEST_CASE(ChainParams_REGTEST_sanity)
{
    sanity_check_chainparams(*m_node.args, ChainType::REGTEST);
}

BOOST_AUTO_TEST_CASE(ChainParams_TESTNET_sanity)
{
    sanity_check_chainparams(*m_node.args, ChainType::TESTNET);
}

BOOST_AUTO_TEST_CASE(ChainParams_TESTNET4_sanity)
{
    sanity_check_chainparams(*m_node.args, ChainType::TESTNET4);
}

BOOST_AUTO_TEST_CASE(ChainParams_SIGNET_sanity)
{
    sanity_check_chainparams(*m_node.args, ChainType::SIGNET);
}

BOOST_AUTO_TEST_CASE(bi3lyx_mainnet_reanchor_parameters)
{
    const auto chain_params{CreateChainParams(*m_node.args, ChainType::MAIN)};
    const auto& consensus{chain_params->GetConsensus()};
    BOOST_CHECK_EQUAL(consensus.nASERTAnchorHeight, 21U);
    BOOST_CHECK_EQUAL(consensus.nASERTHalfLife, 172800);
    BOOST_CHECK_EQUAL(consensus.nASERTReanchorHeight, 1500U);
    BOOST_CHECK_EQUAL(consensus.nASERTReanchorHalfLife, 12 * 60 * 60);
}

namespace {
//! Mainnet-like chain up to and including the re-anchor block. It copies the real history:
//! blocks 22-27 came quickly (slightly harder than powLimit), then the chain fell far behind.
//! The vector must already hold at least last_height + 1 entries (CBlockIndex cannot be moved).
void BuildMainnetLikeChain(std::vector<CBlockIndex>& chain, const Consensus::Params& consensus, const int last_height)
{
    const uint32_t pow_limit_bits{UintToArith256(consensus.powLimit).GetCompact()};
    for (int height = 0; height <= last_height; ++height) {
        chain[height].nHeight = height;
        chain[height].pprev = height == 0 ? nullptr : &chain[height - 1];
        if (height == 0) {
            chain[height].nTime = 1794250150;
        } else if (height == 1) {
            chain[height].nTime = 1795424842;
        } else if (height <= 27) {
            chain[height].nTime = chain[height - 1].nTime + 150;
        } else {
            chain[height].nTime = chain[height - 1].nTime + 1800;
        }
        if (height == 0) {
            chain[height].nBits = pow_limit_bits;
        } else {
            CBlockHeader candidate;
            candidate.nTime = chain[height].nTime;
            chain[height].nBits = GetNextWorkRequired(&chain[height - 1], &candidate, consensus);
        }
    }
}
} // namespace

BOOST_AUTO_TEST_CASE(bi3lyx_mainnet_reanchor_keeps_history_valid)
{
    const auto chain_params{CreateChainParams(*m_node.args, ChainType::MAIN)};
    const auto& consensus{chain_params->GetConsensus()};
    auto original{consensus};
    original.nASERTReanchorHeight = 0;
    const int reanchor{static_cast<int>(consensus.nASERTReanchorHeight)};
    const uint32_t pow_limit_bits{UintToArith256(consensus.powLimit).GetCompact()};

    std::vector<CBlockIndex> chain(reanchor + 1);
    BuildMainnetLikeChain(chain, original, reanchor);
    // Like the real chain, some early blocks are harder than powLimit.
    BOOST_CHECK_NE(chain[23].nBits, pow_limit_bits);
    // Every block up to and including the re-anchor gets exactly the same target as before.
    for (int height = 1; height <= reanchor; ++height) {
        for (const uint32_t delta : {0U, 1U, 600U, 86400U}) {
            CBlockHeader candidate;
            candidate.nTime = chain[height - 1].nTime + delta;
            BOOST_CHECK_EQUAL(GetNextWorkRequired(&chain[height - 1], &candidate, consensus),
                              GetNextWorkRequired(&chain[height - 1], &candidate, original));
        }
    }
}

BOOST_AUTO_TEST_CASE(bi3lyx_mainnet_difficulty_rises_after_reanchor)
{
    const auto chain_params{CreateChainParams(*m_node.args, ChainType::MAIN)};
    const auto& consensus{chain_params->GetConsensus()};
    auto original{consensus};
    original.nASERTReanchorHeight = 0;
    const int reanchor{static_cast<int>(consensus.nASERTReanchorHeight)};
    const int blocks_per_half_life{static_cast<int>(consensus.nASERTReanchorHalfLife / consensus.nPowTargetSpacing)};
    BOOST_CHECK_EQUAL(blocks_per_half_life, 72);
    const arith_uint256 pow_limit{UintToArith256(consensus.powLimit)};
    const uint32_t pow_limit_bits{pow_limit.GetCompact()};

    std::vector<CBlockIndex> chain(reanchor + 1 + blocks_per_half_life);
    BuildMainnetLikeChain(chain, original, reanchor);
    BOOST_CHECK_EQUAL(chain[reanchor].nBits, pow_limit_bits);

    // On schedule right after the re-anchor: the target stays at the re-anchor block's bits.
    CBlockHeader on_schedule;
    on_schedule.nTime = chain[reanchor].nTime + 600;
    BOOST_CHECK_EQUAL(GetNextWorkRequired(&chain[reanchor], &on_schedule, consensus), pow_limit_bits);

    // A burst of blocks at the same second runs ahead of the new schedule.
    for (int height = reanchor + 1; height < static_cast<int>(chain.size()); ++height) {
        chain[height].nHeight = height;
        chain[height].pprev = &chain[height - 1];
        chain[height].nTime = chain[reanchor - 1].nTime;
        CBlockHeader candidate;
        candidate.nTime = chain[height].nTime;
        chain[height].nBits = GetNextWorkRequired(&chain[height - 1], &candidate, consensus);
        // The original rules, weeks behind schedule, would still give powLimit.
        BOOST_CHECK_EQUAL(GetNextWorkRequired(&chain[height - 1], &candidate, original), pow_limit_bits);
    }
    arith_uint256 first_target, last_target;
    first_target.SetCompact(chain[reanchor + 1].nBits);
    last_target.SetCompact(chain.back().nBits);
    BOOST_CHECK(first_target < pow_limit);
    // 72 blocks ahead of the new schedule (one half-life) at least doubles the difficulty.
    BOOST_CHECK(last_target * 2 <= pow_limit);
}

BOOST_AUTO_TEST_CASE(bi3lyx_mainnet_reanchor_reorg_uses_branch_block)
{
    const auto chain_params{CreateChainParams(*m_node.args, ChainType::MAIN)};
    const auto& consensus{chain_params->GetConsensus()};
    auto original{consensus};
    original.nASERTReanchorHeight = 0;
    const int reanchor{static_cast<int>(consensus.nASERTReanchorHeight)};
    std::vector<CBlockIndex> first(reanchor + 1);
    std::vector<CBlockIndex> second(reanchor + 1);
    BuildMainnetLikeChain(first, original, reanchor);
    BuildMainnetLikeChain(second, original, reanchor);
    second[reanchor - 1].nTime += 86400; // the second branch's re-anchor parent is one day later
    second[reanchor].nTime += 86400;
    CBlockHeader candidate;
    candidate.nTime = first[reanchor].nTime + 600;
    BOOST_CHECK_NE(GetNextWorkRequired(&first[reanchor], &candidate, consensus),
                   GetNextWorkRequired(&second[reanchor], &candidate, consensus));
}

BOOST_AUTO_TEST_SUITE_END()
