// Copyright (c) 2020-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <chain.h>
#include <consensus/consensus.h>
#include <consensus/merkle.h>
#include <index/coinstatsindex.h>
#include <interfaces/chain.h>
#include <kernel/coinstats.h>
#include <key.h>
#include <primitives/block.h>
#include <primitives/transaction.h>
#include <script/script.h>
#include <sync.h>
#include <test/util/setup_common.h>
#include <util/check.h>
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

    const auto make_block = [](const bool include_height, const int32_t version) {
        CMutableTransaction coinbase;
        coinbase.version = 1;
        coinbase.vin.resize(1);
        coinbase.vin[0].scriptSig = include_height ? (CScript{} << 1 << OP_0) : (CScript{} << OP_0 << OP_0);
        coinbase.vout.resize(1);
        coinbase.vout[0].nValue = 50 * COIN;
        coinbase.vout[0].scriptPubKey = CScript{} << OP_TRUE;

        CBlock block;
        block.nVersion = version;
        block.hashPrevBlock = Params().GenesisBlock().GetHash();
        block.nTime = Params().GenesisBlock().nTime + 1;
        block.nBits = Params().GenesisBlock().nBits;
        block.vtx.push_back(MakeTransactionRef(std::move(coinbase)));
        block.hashMerkleRoot = BlockMerkleRoot(block);
        return block;
    };

    const auto valid{make_block(true, 4)};
    const auto valid_state{WITH_LOCK(cs_main, return TestBlockValidity(
        m_node.chainman->ActiveChainstate(), valid, /*check_pow=*/false, /*check_merkle_root=*/true))};
    BOOST_CHECK(valid_state.IsValid());

    const auto missing_height{make_block(false, 4)};
    const auto missing_height_state{WITH_LOCK(cs_main, return TestBlockValidity(
        m_node.chainman->ActiveChainstate(), missing_height, /*check_pow=*/false, /*check_merkle_root=*/true))};
    BOOST_CHECK(!missing_height_state.IsValid());

    const auto old_version{make_block(true, 3)};
    const auto old_version_state{WITH_LOCK(cs_main, return TestBlockValidity(
        m_node.chainman->ActiveChainstate(), old_version, /*check_pow=*/false, /*check_merkle_root=*/true))};
    BOOST_CHECK(!old_version_state.IsValid());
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
