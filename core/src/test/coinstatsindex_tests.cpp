// Copyright (c) 2020-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <chain.h>
#include <consensus/consensus.h>
#include <index/coinstatsindex.h>
#include <interfaces/chain.h>
#include <kernel/coinstats.h>
#include <key.h>
#include <primitives/block.h>
#include <primitives/transaction.h>
#include <script/script.h>
#include <streams.h>
#include <sync.h>
#include <test/util/setup_common.h>
#include <util/check.h>
#include <util/strencodings.h>
#include <validation.h>

#include <boost/test/unit_test.hpp>

#include <memory>
#include <optional>
#include <span>
#include <utility>
#include <vector>

BOOST_AUTO_TEST_SUITE(coinstatsindex_tests)

BOOST_FIXTURE_TEST_CASE(coinstatsindex_initial_sync, TestChain100Setup)
{
    CoinStatsIndex coin_stats_index{interfaces::MakeChain(m_node), 1_MiB, true};
    BOOST_REQUIRE(coin_stats_index.Init());

    const CBlockIndex* block_index;
    {
        LOCK(cs_main);
        block_index = m_node.chainman->ActiveChain().Tip();
    }

    // CoinStatsIndex should not be found before it is started.
    BOOST_CHECK(!coin_stats_index.LookUpStats(*block_index));

    // BlockUntilSyncedToCurrentChain should return false before CoinStatsIndex
    // is started.
    BOOST_CHECK(!coin_stats_index.BlockUntilSyncedToCurrentChain());

    coin_stats_index.Sync();

    // Check that CoinStatsIndex works for genesis block.
    const CBlockIndex* genesis_block_index;
    {
        LOCK(cs_main);
        genesis_block_index = m_node.chainman->ActiveChain().Genesis();
    }
    BOOST_CHECK(coin_stats_index.LookUpStats(*genesis_block_index));

    // Check that CoinStatsIndex updates with new blocks.
    BOOST_CHECK(coin_stats_index.LookUpStats(*block_index));

    const CScript script_pub_key{CScript() << ToByteVector(coinbaseKey.GetPubKey()) << OP_CHECKSIG};
    std::vector<CMutableTransaction> noTxns;
    CreateAndProcessBlock(noTxns, script_pub_key);

    // Let the CoinStatsIndex to catch up again.
    BOOST_CHECK(coin_stats_index.BlockUntilSyncedToCurrentChain());

    const CBlockIndex* new_block_index;
    {
        LOCK(cs_main);
        new_block_index = m_node.chainman->ActiveChain().Tip();
    }
    BOOST_CHECK(coin_stats_index.LookUpStats(*new_block_index));

    BOOST_CHECK(block_index != new_block_index);

    // Shutdown sequence (c.f. Shutdown() in init.cpp)
    coin_stats_index.Stop();
}

BOOST_FIXTURE_TEST_CASE(bi3lyx_mainnet_genesis_reward_excluded, TestingSetup)
{
    CoinStatsIndex coin_stats_index{interfaces::MakeChain(m_node), 1_MiB, true};
    BOOST_REQUIRE(coin_stats_index.Init());
    coin_stats_index.Sync();

    const CBlock& genesis{Params().GenesisBlock()};
    const CBlockIndex* genesis_index;
    {
        LOCK(cs_main);
        genesis_index = m_node.chainman->ActiveChain().Genesis();
    }
    BOOST_REQUIRE(genesis_index);
    BOOST_CHECK(!WITH_LOCK(cs_main, return m_node.chainman->ActiveChainstate().CoinsTip().HaveCoin(
        COutPoint{genesis.vtx[0]->GetHash(), 0})));

    const auto stats{coin_stats_index.LookUpStats(*genesis_index)};
    BOOST_REQUIRE(stats);
    BOOST_CHECK_EQUAL(stats->total_unspendables_genesis_block, 50 * COIN);
    BOOST_CHECK_EQUAL(stats->total_amount.value_or(-1), 0);
    BOOST_CHECK_EQUAL(stats->coins_count, 0U);
    coin_stats_index.Stop();
}

BOOST_FIXTURE_TEST_CASE(bi3lyx_mainnet_block_one_rules, TestingSetup)
{
    const CBlockIndex* genesis_index;
    {
        LOCK(cs_main);
        genesis_index = m_node.chainman->ActiveChain().Genesis();
    }
    BOOST_REQUIRE(genesis_index);
    BOOST_CHECK(DeploymentActiveAfter(genesis_index, *m_node.chainman, Consensus::DEPLOYMENT_HEIGHTINCB));
    BOOST_CHECK(DeploymentActiveAfter(genesis_index, *m_node.chainman, Consensus::DEPLOYMENT_CLTV));
    BOOST_CHECK(DeploymentActiveAfter(genesis_index, *m_node.chainman, Consensus::DEPLOYMENT_DERSIG));
    BOOST_CHECK(DeploymentActiveAfter(genesis_index, *m_node.chainman, Consensus::DEPLOYMENT_CSV));
    BOOST_CHECK(DeploymentActiveAfter(genesis_index, *m_node.chainman, Consensus::DEPLOYMENT_SEGWIT));

    // Version 4 is required from block 1 on.
    const auto& consensus{m_node.chainman->GetConsensus()};
    BOOST_CHECK(consensus.IsBlockVersionAllowed(1, 4));
    BOOST_CHECK(!consensus.IsBlockVersionAllowed(1, 3));

    // The first mainnet block follows the rules.
    CBlock block;
    SpanReader{ParseHex(
        "00000020b8fe6b4acc075be5b33a16080d4bd14ba1f448c1123de99b9112b62d010000009815c391d73b88e73501b9bb9393"
        "f374db2d38d013b894b81094b3dfee5fc5cb4a02046b7ad3041d6fe9f2940102000000000101000000000000000000000000"
        "0000000000000000000000000000000000000000ffffffff025100ffffffff0200f2052a010000001600148a891511a24689"
        "256bc9e33f3ac5470c1af4b6220000000000000000266a24aa21a9ede2f61c3f71d1defd3fa999dfa36953755c6906897999"
        "62b48bebd836974e8cf90120000000000000000000000000000000000000000000000000000000000000000000000000")} >> TX_WITH_WITNESS(block);
    BOOST_REQUIRE(block.hashPrevBlock == Params().GenesisBlock().GetHash());
    const auto check{[&](const CBlock& candidate) {
        return WITH_LOCK(cs_main, return TestBlockValidity(
            m_node.chainman->ActiveChainstate(), candidate, /*check_pow=*/false, /*check_merkle_root=*/true));
    }};
    BOOST_CHECK(check(block).IsValid());

    // Any other block 1 is refused, even if it follows every other rule.
    ++block.nTime;
    BOOST_CHECK_EQUAL(check(block).GetRejectReason(), "checkpoint-mismatch");
}

BOOST_FIXTURE_TEST_CASE(bi3lyx_mainnet_script_flags_from_genesis, TestingSetup)
{
    const CBlockIndex* genesis_index;
    {
        LOCK(cs_main);
        genesis_index = m_node.chainman->ActiveChain().Genesis();
    }
    BOOST_REQUIRE(genesis_index);

    BOOST_CHECK_EQUAL(m_node.chainman->GetConsensus().SegwitHeight, 1);
    BOOST_CHECK(m_node.chainman->GetConsensus().script_flag_exceptions.empty());
    const auto check_mainnet_script_rules = [](const script_verify_flags flags) {
        BOOST_CHECK((flags & SCRIPT_VERIFY_P2SH).as_int() != 0);
        BOOST_CHECK((flags & SCRIPT_VERIFY_WITNESS).as_int() != 0);
        BOOST_CHECK((flags & SCRIPT_VERIFY_TAPROOT).as_int() != 0);
    };
    const uint256 synthetic_block_hash{
        uint256{"0000000000000000000000000000000000000000000000000000000000000001"}};
    const auto flags_at_height = [&](const int height) {
        CBlockIndex block_index{Params().GenesisBlock()};
        block_index.nHeight = height;
        block_index.phashBlock = &synthetic_block_hash;
        return GetBlockScriptFlags(block_index, *m_node.chainman);
    };

    const auto genesis_flags{GetBlockScriptFlags(*genesis_index, *m_node.chainman)};
    check_mainnet_script_rules(genesis_flags);
    BOOST_CHECK_EQUAL(genesis_flags.as_int(),
                      (SCRIPT_VERIFY_P2SH | SCRIPT_VERIFY_WITNESS | SCRIPT_VERIFY_TAPROOT).as_int());
    BOOST_CHECK(!DeploymentActiveAt(*genesis_index, *m_node.chainman, Consensus::DEPLOYMENT_SEGWIT));

    const auto block_one_flags{flags_at_height(1)};
    check_mainnet_script_rules(block_one_flags);
    BOOST_CHECK((block_one_flags & SCRIPT_VERIFY_NULLDUMMY).as_int() != 0);

    // The Genesis reward is unspendable; a block-1 coinbase first matures at height 101.
    const auto first_spend_height{1 + COINBASE_MATURITY};
    const auto first_spend_flags{flags_at_height(first_spend_height)};
    check_mainnet_script_rules(first_spend_flags);
    BOOST_CHECK((first_spend_flags & SCRIPT_VERIFY_NULLDUMMY).as_int() != 0);
}

BOOST_AUTO_TEST_SUITE_END()
