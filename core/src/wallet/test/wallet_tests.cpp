// Copyright (c) 2012-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <wallet/wallet.h>

#include <array>
#include <cstdint>
#include <future>
#include <fstream>
#include <memory>
#include <vector>

#include <addresstype.h>
#include <common/args.h>
#include <interfaces/chain.h>
#include <kernel/chainparams.h>
#include <key.h>
#include <key_io.h>
#include <node/blockstorage.h>
#include <node/types.h>
#include <policy/policy.h>
#include <rpc/server.h>
#include <script/solver.h>
#include <test/util/common.h>
#include <test/util/logging.h>
#include <test/util/random.h>
#include <test/util/setup_common.h>
#include <util/bip32.h>
#include <util/translation.h>
#include <validation.h>
#include <validationinterface.h>
#include <wallet/coincontrol.h>
#include <wallet/context.h>
#include <wallet/receive.h>
#include <wallet/spend.h>
#include <wallet/test/util.h>
#include <wallet/test/wallet_test_fixture.h>
#include <wallet/walletutil.h>

#include <boost/test/unit_test.hpp>
#include <univalue.h>

#include <stdexcept>

using node::MAX_BLOCKFILE_SIZE;

namespace wallet {

// Ensure that fee levels defined in the wallet are at least as high
// as the default levels for node policy.
static_assert(DEFAULT_TRANSACTION_MINFEE >= DEFAULT_MIN_RELAY_TX_FEE, "wallet minimum fee is smaller than default relay fee");
static_assert(WALLET_INCREMENTAL_RELAY_FEE >= DEFAULT_INCREMENTAL_RELAY_FEE, "wallet incremental fee is smaller than default incremental relay fee");

struct RegtestWalletTestingSetup : WalletTestingSetup {
    RegtestWalletTestingSetup() : WalletTestingSetup(ChainType::REGTEST) {}
};

BOOST_FIXTURE_TEST_SUITE(wallet_tests, WalletTestingSetup)

BOOST_AUTO_TEST_CASE(bi3lyx_wallet_descriptor_uses_proposed_coin_type)
{
    struct RestoreChainParams {
        ChainType original;
        ~RestoreChainParams() { SelectParams(original); }
    } restore_chain_params{Params().GetChainType()};
    CExtKey master_key;
    master_key.SetSeed(std::array<std::byte, 32>{});

    SelectParams(ChainType::MAIN);
    const auto mainnet_descriptor{GenerateWalletDescriptor(master_key.Neuter(), OutputType::BECH32, false)};
    BOOST_CHECK(mainnet_descriptor.descriptor->ToString().find("/84h/20261109h/0h/0/*") != std::string::npos);
    const auto legacy_descriptor{GenerateWalletDescriptor(master_key.Neuter(), OutputType::LEGACY, false)};
    BOOST_CHECK(legacy_descriptor.descriptor->ToString().find("/44h/20261109h/0h/0/*") != std::string::npos);
    const auto mainnet_account_one{GenerateWalletDescriptor(master_key.Neuter(), OutputType::LEGACY, false, 1)};
    BOOST_CHECK(mainnet_account_one.descriptor->ToString().find("/44h/20261109h/1h/0/*") != std::string::npos);
    const auto mainnet_account_one_change{GenerateWalletDescriptor(master_key.Neuter(), OutputType::LEGACY, true, 1)};
    BOOST_CHECK(mainnet_account_one_change.descriptor->ToString().find("/44h/20261109h/1h/1/*") != std::string::npos);

    SelectParams(ChainType::TESTNET);
    const auto testnet_account_one{GenerateWalletDescriptor(master_key.Neuter(), OutputType::LEGACY, false, 1)};
    BOOST_CHECK(testnet_account_one.descriptor->ToString().find("/44h/1h/1h/0/*") != std::string::npos);

    SelectParams(ChainType::REGTEST);
    const auto regtest_descriptor{GenerateWalletDescriptor(master_key.Neuter(), OutputType::BECH32, false)};
    BOOST_CHECK(regtest_descriptor.descriptor->ToString().find("/84h/1h/0h/0/*") != std::string::npos);
    const auto check_account_path = [&](OutputType type, const std::string& purpose) {
        const auto receive{GenerateWalletDescriptor(master_key.Neuter(), type, false, 1)};
        const auto change{GenerateWalletDescriptor(master_key.Neuter(), type, true, 1)};
        BOOST_CHECK(receive.descriptor->ToString().find(purpose + "/1h/1h/0/*") != std::string::npos);
        BOOST_CHECK(change.descriptor->ToString().find(purpose + "/1h/1h/1/*") != std::string::npos);
    };
    check_account_path(OutputType::LEGACY, "/44h");
    check_account_path(OutputType::P2SH_SEGWIT, "/49h");
    check_account_path(OutputType::BECH32, "/84h");
    check_account_path(OutputType::BECH32M, "/86h");
    BOOST_CHECK_THROW(GenerateWalletDescriptor(master_key.Neuter(), OutputType::BECH32, false, BIP32_HARDENED_FLAG), std::invalid_argument);
    const auto regtest_account_one{GenerateWalletDescriptor(master_key.Neuter(), OutputType::BECH32, true, 1)};
    BOOST_CHECK(regtest_account_one.descriptor->ToString().find("/84h/1h/1h/1/*") != std::string::npos);
}

BOOST_AUTO_TEST_CASE(bip39_wallet_creation_and_restore_use_mainnet_path)
{
    struct StopWalletLoader {
        interfaces::WalletLoader& loader;
        ~StopWalletLoader() { loader.stop(); }
    } stop_wallet_loader{*m_wallet_loader};

    const std::array<std::byte, 64> seed{};
    SecureString passphrase{"synthetic-mainnet-wallet-password"};
    std::vector<bilingual_str> warnings;

    auto created_result = m_wallet_loader->createWalletWithSeed(
        "bip39-mainnet-created", passphrase, WALLET_FLAG_DESCRIPTORS, seed, warnings);
    BOOST_REQUIRE_MESSAGE(created_result, util::ErrorString(created_result).original);
    auto created_wallet = std::move(created_result.value());
    BOOST_REQUIRE(created_wallet);
    BOOST_CHECK(created_wallet->isCrypted());
    BOOST_CHECK(created_wallet->unlock(passphrase));
    auto created_address = created_wallet->getNewDestination(OutputType::BECH32, "");
    BOOST_REQUIRE(created_address);
    const std::string created_address_string = EncodeDestination(created_address.value());
    BOOST_CHECK(created_address_string.starts_with("bi31"));

    created_wallet.reset();
    auto restored_result = m_wallet_loader->createWalletWithSeed(
        "bip39-mainnet-restored", passphrase, WALLET_FLAG_DESCRIPTORS, seed, warnings);
    BOOST_REQUIRE_MESSAGE(restored_result, util::ErrorString(restored_result).original);
    auto restored_wallet = std::move(restored_result.value());
    BOOST_REQUIRE(restored_wallet);
    BOOST_CHECK(restored_wallet->isCrypted());
    BOOST_CHECK(restored_wallet->unlock(passphrase));
    auto restored_address = restored_wallet->getNewDestination(OutputType::BECH32, "");
    BOOST_REQUIRE(restored_address);
    BOOST_CHECK_EQUAL(EncodeDestination(restored_address.value()), created_address_string);
}

BOOST_AUTO_TEST_CASE(old_wallet_restore_refuses_existing_wallet_name)
{
    const std::optional<std::string> previous_wallet_dir{gArgs.GetArg("-walletdir")};
    const fs::path wallet_dir{fs::temp_directory_path() / "bi3lyx-old-new-restore-test"};
    fs::remove_all(wallet_dir);
    fs::create_directories(wallet_dir);
    m_args.ForceSetArg("-walletdir", fs::PathToString(wallet_dir));
    gArgs.ForceSetArg("-walletdir", fs::PathToString(wallet_dir));

    const fs::path backup_file{wallet_dir / "synthetic-backup.dat"};
    std::ofstream backup{fs::PathToString(backup_file)};
    backup << "synthetic-test-only";
    backup.close();

    const fs::path existing_wallet{wallet_dir / "existing-old-wallet"};
    fs::create_directory(existing_wallet);
    std::ofstream wallet_dat{fs::PathToString(existing_wallet / "wallet.dat")};
    wallet_dat << "existing-test-only";
    wallet_dat.close();

    std::vector<bilingual_str> warnings;
    auto restored{m_wallet_loader->restoreWallet(
        backup_file, "existing-old-wallet", warnings, /*load_after_restore=*/false)};
    BOOST_REQUIRE(!restored);

    std::ifstream preserved{fs::PathToString(existing_wallet / "wallet.dat")};
    std::string preserved_contents;
    std::getline(preserved, preserved_contents);
    BOOST_CHECK_EQUAL(preserved_contents, "existing-test-only");
    preserved.close(); // Windows cannot delete a file that is still open

    fs::remove_all(wallet_dir);
    if (previous_wallet_dir) gArgs.ForceSetArg("-walletdir", *previous_wallet_dir);
}

BOOST_FIXTURE_TEST_CASE(bip39_seed_is_preserved_when_encrypting, RegtestWalletTestingSetup)
{
    struct StopWalletLoader {
        interfaces::WalletLoader& loader;
        ~StopWalletLoader() { loader.stop(); }
    } stop_wallet_loader{*m_wallet_loader};

    const std::array<std::byte, 64> seed{};
    const std::array<std::byte, 32> invalid_seed{};
    SecureString passphrase{"test-only-wallet-password"};
    SecureString no_passphrase;
    std::vector<bilingual_str> warnings;

    auto invalid_result = m_wallet_loader->createWalletWithSeed("bip39-invalid-seed", no_passphrase, WALLET_FLAG_DESCRIPTORS, invalid_seed, warnings);
    BOOST_CHECK(!invalid_result);

    auto unencrypted_result = m_wallet_loader->createWalletWithSeed("bip39-unencrypted", no_passphrase, WALLET_FLAG_DESCRIPTORS, seed, warnings);
    BOOST_REQUIRE(unencrypted_result);
    auto unencrypted_wallet = std::move(unencrypted_result.value());
    BOOST_REQUIRE(unencrypted_wallet);
    BOOST_CHECK(!unencrypted_wallet->isCrypted());

    auto encrypted_result = m_wallet_loader->createWalletWithSeed("bip39-encrypted", passphrase, WALLET_FLAG_DESCRIPTORS, seed, warnings);
    BOOST_REQUIRE(encrypted_result);
    auto encrypted_wallet = std::move(encrypted_result.value());
    BOOST_REQUIRE(encrypted_wallet);
    BOOST_CHECK(encrypted_wallet->isCrypted());
    BOOST_CHECK(encrypted_wallet->isLocked());
    BOOST_CHECK(!encrypted_wallet->createNewBIP44Account());
    BOOST_CHECK(encrypted_wallet->unlock(passphrase));
    BOOST_CHECK(!encrypted_wallet->isLocked());

    auto unencrypted_address = unencrypted_wallet->getNewDestination(OutputType::BECH32, "");
    auto encrypted_address = encrypted_wallet->getNewDestination(OutputType::BECH32, "");
    BOOST_REQUIRE(unencrypted_address);
    BOOST_REQUIRE(encrypted_address);
    BOOST_CHECK_EQUAL(EncodeDestination(unencrypted_address.value()), EncodeDestination(encrypted_address.value()));

    auto unencrypted_account_result = unencrypted_wallet->createNewBIP44Account();
    BOOST_REQUIRE_MESSAGE(unencrypted_account_result, util::ErrorString(unencrypted_account_result).original);
    BOOST_CHECK_EQUAL(unencrypted_account_result.value(), 1);
    auto encrypted_account_result = encrypted_wallet->createNewBIP44Account();
    BOOST_REQUIRE(encrypted_account_result);
    BOOST_CHECK_EQUAL(encrypted_account_result.value(), 1);
    BOOST_REQUIRE(encrypted_wallet->lock());
    BOOST_CHECK(!encrypted_wallet->createNewBIP44Account());
    BOOST_CHECK(encrypted_wallet->unlock(passphrase));
    auto account_zero_address = unencrypted_wallet->getNewDestination(OutputType::BECH32, "");
    BOOST_REQUIRE(account_zero_address);
    BOOST_REQUIRE(unencrypted_wallet->selectBIP44Account(1));
    BOOST_REQUIRE(encrypted_wallet->selectBIP44Account(1));
    BOOST_REQUIRE(unencrypted_wallet->ensureBIP44AddressGap(1));
    BOOST_REQUIRE(encrypted_wallet->ensureBIP44AddressGap(1));

    auto unencrypted_account_address = unencrypted_wallet->getNewDestinationForAccount(1, OutputType::BECH32, "");
    auto encrypted_account_address = encrypted_wallet->getNewDestinationForAccount(1, OutputType::BECH32, "");
    BOOST_REQUIRE(unencrypted_account_address);
    BOOST_REQUIRE(encrypted_account_address);
    BOOST_CHECK_EQUAL(EncodeDestination(unencrypted_account_address.value()), EncodeDestination(encrypted_account_address.value()));
    BOOST_CHECK_NE(EncodeDestination(account_zero_address.value()), EncodeDestination(unencrypted_account_address.value()));

    encrypted_wallet.reset();
    unencrypted_wallet.reset();
    m_wallet_loader->stop();

    auto reloaded_unencrypted_result = m_wallet_loader->loadWallet("bip39-unencrypted", warnings);
    BOOST_REQUIRE(reloaded_unencrypted_result);
    auto reloaded_unencrypted_wallet = std::move(reloaded_unencrypted_result.value());
    BOOST_REQUIRE(reloaded_unencrypted_wallet);

    auto reloaded_encrypted_result = m_wallet_loader->loadWallet("bip39-encrypted", warnings);
    BOOST_REQUIRE(reloaded_encrypted_result);
    auto reloaded_encrypted_wallet = std::move(reloaded_encrypted_result.value());
    BOOST_REQUIRE(reloaded_encrypted_wallet);
    BOOST_CHECK(reloaded_encrypted_wallet->isLocked());
    BOOST_CHECK(!reloaded_encrypted_wallet->createNewBIP44Account());
    BOOST_CHECK(reloaded_encrypted_wallet->unlock(passphrase));
    BOOST_CHECK_EQUAL(reloaded_unencrypted_wallet->getSelectedBIP44Account(), 1);
    BOOST_CHECK_EQUAL(reloaded_encrypted_wallet->getSelectedBIP44Account(), 1);

    auto reloaded_unencrypted_address = reloaded_unencrypted_wallet->getNewDestination(OutputType::BECH32, "");
    auto reloaded_encrypted_address = reloaded_encrypted_wallet->getNewDestination(OutputType::BECH32, "");
    BOOST_REQUIRE(reloaded_unencrypted_address);
    BOOST_REQUIRE(reloaded_encrypted_address);
    BOOST_CHECK_EQUAL(EncodeDestination(reloaded_unencrypted_address.value()), EncodeDestination(reloaded_encrypted_address.value()));

    auto reloaded_unencrypted_account_address = reloaded_unencrypted_wallet->getNewDestinationForAccount(1, OutputType::BECH32, "");
    auto reloaded_encrypted_account_address = reloaded_encrypted_wallet->getNewDestinationForAccount(1, OutputType::BECH32, "");
    BOOST_REQUIRE(reloaded_unencrypted_account_address);
    BOOST_REQUIRE(reloaded_encrypted_account_address);
    BOOST_CHECK_EQUAL(EncodeDestination(reloaded_unencrypted_account_address.value()), EncodeDestination(reloaded_encrypted_account_address.value()));

    auto next_account_result = reloaded_unencrypted_wallet->createNewBIP44Account();
    BOOST_REQUIRE_MESSAGE(next_account_result, util::ErrorString(next_account_result).original);
    BOOST_CHECK_EQUAL(next_account_result.value(), 2);
    auto encrypted_next_account_result = reloaded_encrypted_wallet->createNewBIP44Account();
    BOOST_REQUIRE_MESSAGE(encrypted_next_account_result, util::ErrorString(encrypted_next_account_result).original);
    BOOST_CHECK_EQUAL(encrypted_next_account_result.value(), 2);
    auto reloaded_unencrypted_next_account_address = reloaded_unencrypted_wallet->getNewDestinationForAccount(2, OutputType::BECH32, "");
    auto reloaded_encrypted_next_account_address = reloaded_encrypted_wallet->getNewDestinationForAccount(2, OutputType::BECH32, "");
    BOOST_REQUIRE(reloaded_unencrypted_next_account_address);
    BOOST_REQUIRE(reloaded_encrypted_next_account_address);
    BOOST_CHECK_EQUAL(EncodeDestination(reloaded_unencrypted_next_account_address.value()), EncodeDestination(reloaded_encrypted_next_account_address.value()));
}

BOOST_FIXTURE_TEST_CASE(available_coins_respect_selected_bip44_account_zero, RegtestWalletTestingSetup)
{
    const std::array<std::byte, 64> seed{};
    CExtKey master_key;
    master_key.SetSeed(seed);

    WalletContext context;
    context.args = &m_args;
    context.chain = m_node.chain.get();
    context.scheduler = m_node.scheduler.get();
    bilingual_str error;
    std::vector<bilingual_str> warnings;
    auto wallet = CWallet::CreateNew(context, "bip44-selection", CreateMockableWalletDatabase(),
                                     WALLET_FLAG_DESCRIPTORS, /*born_encrypted=*/false, error, warnings, &master_key);
    BOOST_REQUIRE_MESSAGE(wallet, error.original);
    NotifyWalletLoaded(context, wallet);
    wallet->postInitProcess();

    auto account_one = wallet->CreateNewBIP44Account();
    BOOST_REQUIRE(account_one);
    BOOST_CHECK_EQUAL(account_one.value(), 1);
    auto account_zero_address = wallet->GetNewDestinationForAccount(0, OutputType::BECH32, "");
    auto account_one_address = wallet->GetNewDestinationForAccount(1, OutputType::BECH32, "");
    BOOST_REQUIRE(account_zero_address);
    BOOST_REQUIRE(account_one_address);

    const auto tip_height = m_node.chain->getHeight();
    BOOST_REQUIRE(tip_height);
    const uint256 tip_hash = m_node.chain->getBlockHash(*tip_height);
    const TxState state{TxStateConfirmed{tip_hash, *tip_height, /*index=*/0}};
    CMutableTransaction tx;
    tx.vout.emplace_back(3 * COIN, GetScriptForDestination(account_zero_address.value()));
    tx.vout.emplace_back(5 * COIN, GetScriptForDestination(account_one_address.value()));
    BOOST_REQUIRE(wallet->AddToWallet(MakeTransactionRef(tx), state, [&](CWalletTx& wtx, bool) {
        wtx.m_state = state;
        return true;
    }));

    BOOST_CHECK_EQUAL(WITH_LOCK(wallet->cs_wallet, return AvailableCoins(*wallet).GetTotalAmount()), 3 * COIN);
    BOOST_REQUIRE(wallet->SelectBIP44Account(1));
    BOOST_CHECK_EQUAL(WITH_LOCK(wallet->cs_wallet, return AvailableCoins(*wallet).GetTotalAmount()), 5 * COIN);

    TestUnloadWallet(std::move(wallet));
}

static CMutableTransaction TestSimpleSpend(const CTransaction& from, uint32_t index, const CKey& key, const CScript& pubkey)
{
    CMutableTransaction mtx;
    mtx.vout.emplace_back(from.vout[index].nValue - DEFAULT_TRANSACTION_MAXFEE, pubkey);
    mtx.vin.push_back({CTxIn{from.GetHash(), index}});
    FillableSigningProvider keystore;
    keystore.AddKey(key);
    std::map<COutPoint, Coin> coins;
    coins[mtx.vin[0].prevout].out = from.vout[index];
    std::map<int, bilingual_str> input_errors;
    BOOST_CHECK(SignTransaction(mtx, &keystore, coins, {.sighash_type = SIGHASH_ALL}, input_errors));
    return mtx;
}

static void AddKey(CWallet& wallet, const CKey& key)
{
    LOCK(wallet.cs_wallet);
    FlatSigningProvider provider;
    std::string error;
    auto descs = Parse("combo(" + EncodeSecret(key) + ")", provider, error, /* require_checksum=*/ false);
    assert(descs.size() == 1);
    auto& desc = descs.at(0);
    WalletDescriptor w_desc(std::move(desc), 0, 0, 1, 1);
    Assert(wallet.AddWalletDescriptor(w_desc, provider, "", false));
}

BOOST_FIXTURE_TEST_CASE(update_non_range_descriptor, TestingSetup)
{
    CWallet wallet(m_node.chain.get(), "", CreateMockableWalletDatabase());
    {
        LOCK(wallet.cs_wallet);
        wallet.SetWalletFlag(WALLET_FLAG_DESCRIPTORS);
        auto key{GenerateRandomKey()};
        auto desc_str{"combo(" + EncodeSecret(key) + ")"};
        FlatSigningProvider provider;
        std::string error;
        auto descs{Parse(desc_str, provider, error, /* require_checksum=*/ false)};
        auto& desc{descs.at(0)};
        WalletDescriptor w_desc{std::move(desc), 0, 0, 0, 0};
        BOOST_CHECK(wallet.AddWalletDescriptor(w_desc, provider, "", false));
        // Wallet should update the non-range descriptor successfully
        BOOST_CHECK(wallet.AddWalletDescriptor(w_desc, provider, "", false));
    }
}

BOOST_FIXTURE_TEST_CASE(scan_for_wallet_transactions, TestChain100Setup)
{
    // Cap last block file size, and mine new block in a new block file.
    CBlockIndex* oldTip = WITH_LOCK(Assert(m_node.chainman)->GetMutex(), return m_node.chainman->ActiveChain().Tip());
    WITH_LOCK(::cs_main, m_node.chainman->m_blockman.GetBlockFileInfo(oldTip->GetBlockPos().nFile)->nSize = MAX_BLOCKFILE_SIZE);
    CreateAndProcessBlock({}, GetScriptForRawPubKey(coinbaseKey.GetPubKey()));
    CBlockIndex* newTip = WITH_LOCK(Assert(m_node.chainman)->GetMutex(), return m_node.chainman->ActiveChain().Tip());

    // Verify ScanForWalletTransactions fails to read an unknown start block.
    {
        CWallet wallet(m_node.chain.get(), "", CreateMockableWalletDatabase());
        {
            LOCK(wallet.cs_wallet);
            LOCK(Assert(m_node.chainman)->GetMutex());
            wallet.SetWalletFlag(WALLET_FLAG_DESCRIPTORS);
            wallet.SetLastBlockProcessed(m_node.chainman->ActiveChain().Height(), m_node.chainman->ActiveChain().Tip()->GetBlockHash());
        }
        AddKey(wallet, coinbaseKey);
        WalletRescanReserver reserver(wallet);
        reserver.reserve();
        CWallet::ScanResult result = wallet.ScanForWalletTransactions(/*start_block=*/{}, /*start_height=*/0, /*max_height=*/{}, reserver, /*save_progress=*/false);
        BOOST_CHECK_EQUAL(result.status, CWallet::ScanResult::FAILURE);
        BOOST_CHECK(result.last_failed_block.IsNull());
        BOOST_CHECK(result.last_scanned_block.IsNull());
        BOOST_CHECK(!result.last_scanned_height);
        BOOST_CHECK_EQUAL(GetBalance(wallet).m_mine_immature, 0);
    }

    // Verify ScanForWalletTransactions picks up transactions in both the old
    // and new block files.
    {
        CWallet wallet(m_node.chain.get(), "", CreateMockableWalletDatabase());
        {
            LOCK(wallet.cs_wallet);
            LOCK(Assert(m_node.chainman)->GetMutex());
            wallet.SetWalletFlag(WALLET_FLAG_DESCRIPTORS);
            wallet.SetLastBlockProcessed(newTip->nHeight, newTip->GetBlockHash());
        }
        AddKey(wallet, coinbaseKey);
        WalletRescanReserver reserver(wallet);
        std::chrono::steady_clock::time_point fake_time;
        reserver.setNow([&] { fake_time += 60s; return fake_time; });
        reserver.reserve();

        {
            CBlockLocator locator;
            BOOST_CHECK(WalletBatch{wallet.GetDatabase()}.ReadBestBlock(locator));
            BOOST_REQUIRE(!locator.IsNull());
            BOOST_CHECK(locator.vHave.front() == newTip->GetBlockHash());
        }

        CWallet::ScanResult result = wallet.ScanForWalletTransactions(/*start_block=*/oldTip->GetBlockHash(), /*start_height=*/oldTip->nHeight, /*max_height=*/{}, reserver, /*save_progress=*/true);
        BOOST_CHECK_EQUAL(result.status, CWallet::ScanResult::SUCCESS);
        BOOST_CHECK(result.last_failed_block.IsNull());
        BOOST_CHECK_EQUAL(result.last_scanned_block, newTip->GetBlockHash());
        BOOST_CHECK_EQUAL(*result.last_scanned_height, newTip->nHeight);
        BOOST_CHECK_EQUAL(GetBalance(wallet).m_mine_immature, 100 * COIN);

        {
            CBlockLocator locator;
            BOOST_CHECK(WalletBatch{wallet.GetDatabase()}.ReadBestBlock(locator));
            BOOST_REQUIRE(!locator.IsNull());
            BOOST_CHECK(locator.vHave.front() == newTip->GetBlockHash());
        }
    }

    // Prune the older block file.
    int file_number;
    {
        LOCK(cs_main);
        file_number = oldTip->GetBlockPos().nFile;
        Assert(m_node.chainman)->m_blockman.PruneOneBlockFile(file_number);
    }
    m_node.chainman->m_blockman.UnlinkPrunedFiles({file_number});

    // Verify ScanForWalletTransactions only picks transactions in the new block
    // file.
    {
        CWallet wallet(m_node.chain.get(), "", CreateMockableWalletDatabase());
        {
            LOCK(wallet.cs_wallet);
            LOCK(Assert(m_node.chainman)->GetMutex());
            wallet.SetWalletFlag(WALLET_FLAG_DESCRIPTORS);
            wallet.SetLastBlockProcessed(m_node.chainman->ActiveChain().Height(), m_node.chainman->ActiveChain().Tip()->GetBlockHash());
        }
        AddKey(wallet, coinbaseKey);
        WalletRescanReserver reserver(wallet);
        reserver.reserve();
        CWallet::ScanResult result = wallet.ScanForWalletTransactions(/*start_block=*/oldTip->GetBlockHash(), /*start_height=*/oldTip->nHeight, /*max_height=*/{}, reserver, /*save_progress=*/false);
        BOOST_CHECK_EQUAL(result.status, CWallet::ScanResult::FAILURE);
        BOOST_CHECK_EQUAL(result.last_failed_block, oldTip->GetBlockHash());
        BOOST_CHECK_EQUAL(result.last_scanned_block, newTip->GetBlockHash());
        BOOST_CHECK_EQUAL(*result.last_scanned_height, newTip->nHeight);
        BOOST_CHECK_EQUAL(GetBalance(wallet).m_mine_immature, 50 * COIN);
    }

    // Prune the remaining block file.
    {
        LOCK(cs_main);
        file_number = newTip->GetBlockPos().nFile;
        Assert(m_node.chainman)->m_blockman.PruneOneBlockFile(file_number);
    }
    m_node.chainman->m_blockman.UnlinkPrunedFiles({file_number});

    // Verify ScanForWalletTransactions scans no blocks.
    {
        CWallet wallet(m_node.chain.get(), "", CreateMockableWalletDatabase());
        {
            LOCK(wallet.cs_wallet);
            LOCK(Assert(m_node.chainman)->GetMutex());
            wallet.SetWalletFlag(WALLET_FLAG_DESCRIPTORS);
            wallet.SetLastBlockProcessed(m_node.chainman->ActiveChain().Height(), m_node.chainman->ActiveChain().Tip()->GetBlockHash());
        }
        AddKey(wallet, coinbaseKey);
        WalletRescanReserver reserver(wallet);
        reserver.reserve();
        CWallet::ScanResult result = wallet.ScanForWalletTransactions(/*start_block=*/oldTip->GetBlockHash(), /*start_height=*/oldTip->nHeight, /*max_height=*/{}, reserver, /*save_progress=*/false);
        BOOST_CHECK_EQUAL(result.status, CWallet::ScanResult::FAILURE);
        BOOST_CHECK_EQUAL(result.last_failed_block, newTip->GetBlockHash());
        BOOST_CHECK(result.last_scanned_block.IsNull());
        BOOST_CHECK(!result.last_scanned_height);
        BOOST_CHECK_EQUAL(GetBalance(wallet).m_mine_immature, 0);
    }
}

BOOST_FIXTURE_TEST_CASE(scan_for_wallet_transactions_abort, TestChain100Setup)
{
    CWallet wallet(m_node.chain.get(), "", CreateMockableWalletDatabase());
    uint256 genesis_hash;
    {
        LOCK(wallet.cs_wallet);
        LOCK(Assert(m_node.chainman)->GetMutex());
        wallet.SetWalletFlag(WALLET_FLAG_DESCRIPTORS);
        wallet.SetLastBlockProcessed(m_node.chainman->ActiveChain().Height(), m_node.chainman->ActiveChain().Tip()->GetBlockHash());
        genesis_hash = m_node.chainman->ActiveChain().Genesis()->GetBlockHash();
    }

    // An abort requested while no rescan is held is stale and must
    // not cancel a later scan.
    wallet.AbortRescan();
    WalletRescanReserver reserver(wallet);
    BOOST_CHECK(reserver.reserve());
    BOOST_CHECK(!wallet.IsAbortingRescan());

    // An abort requested after the reservation but before the scan starts
    // (e.g. while importdescriptors is still deriving keys) must cancel the
    // scan.
    wallet.AbortRescan();
    CWallet::ScanResult result = wallet.ScanForWalletTransactions(genesis_hash, /*start_height=*/0, /*max_height=*/{}, reserver, /*save_progress=*/false);
    BOOST_CHECK_EQUAL(result.status, CWallet::ScanResult::USER_ABORT);
    BOOST_CHECK(result.last_scanned_block.IsNull());
    BOOST_CHECK(!result.last_scanned_height);
    BOOST_CHECK(result.last_failed_block.IsNull());
}

// This test verifies that wallet settings can be added and removed
// concurrently, ensuring no race conditions occur during either process.
BOOST_FIXTURE_TEST_CASE(write_wallet_settings_concurrently, TestingSetup)
{
    auto chain = m_node.chain.get();
    const auto NUM_WALLETS{5};

    // Since we're counting the number of wallets, ensure we start without any.
    BOOST_REQUIRE(chain->getRwSetting("wallet").isNull());

    const auto& check_concurrent_wallet = [&](const auto& settings_function, int num_expected_wallets) {
        std::vector<std::thread> threads;
        threads.reserve(NUM_WALLETS);
        for (auto i{0}; i < NUM_WALLETS; ++i) threads.emplace_back(settings_function, i);
        for (auto& t : threads) t.join();

        auto wallets = chain->getRwSetting("wallet");
        BOOST_CHECK_EQUAL(wallets.getValues().size(), num_expected_wallets);
    };

    // Add NUM_WALLETS wallets concurrently, ensure we end up with NUM_WALLETS stored.
    check_concurrent_wallet([&chain](int i) {
        Assert(AddWalletSetting(*chain, strprintf("wallet_%d", i)));
    },
                            /*num_expected_wallets=*/NUM_WALLETS);

    // Remove NUM_WALLETS wallets concurrently, ensure we end up with 0 wallets.
    check_concurrent_wallet([&chain](int i) {
        Assert(RemoveWalletSetting(*chain, strprintf("wallet_%d", i)));
    },
                            /*num_expected_wallets=*/0);
}

static int64_t AddTx(ChainstateManager& chainman, CWallet& wallet, uint32_t lockTime, std::chrono::seconds mock_time, int64_t blockTime)
{
    CMutableTransaction tx;
    TxState state = TxStateInactive{};
    tx.nLockTime = lockTime;
    FakeNodeClock clock{mock_time};
    CBlockIndex* block = nullptr;
    if (blockTime > 0) {
        LOCK(cs_main);
        auto inserted = chainman.BlockIndex().emplace(std::piecewise_construct, std::make_tuple(GetRandHash()), std::make_tuple());
        assert(inserted.second);
        const uint256& hash = inserted.first->first;
        block = &inserted.first->second;
        block->nTime = blockTime;
        block->phashBlock = &hash;
        state = TxStateConfirmed{hash, block->nHeight, /*index=*/0};
    }
    return wallet.AddToWallet(MakeTransactionRef(tx), state, [&](CWalletTx& wtx, bool /* new_tx */) {
        // Assign wtx.m_state to simplify test and avoid the need to simulate
        // reorg events. Without this, AddToWallet asserts false when the same
        // transaction is confirmed in different blocks.
        wtx.m_state = state;
        return true;
    })->nTimeSmart;
}

// Simple test to verify assignment of CWalletTx::nSmartTime value. Could be
// expanded to cover more corner cases of smart time logic.
BOOST_AUTO_TEST_CASE(ComputeTimeSmart)
{
    // New transaction should use clock time if lower than block time.
    BOOST_CHECK_EQUAL(AddTx(*m_node.chainman, m_wallet, 1, 100s, 120), 100);

    // Test that updating existing transaction does not change smart time.
    BOOST_CHECK_EQUAL(AddTx(*m_node.chainman, m_wallet, 1, 200s, 220), 100);

    // New transaction should use clock time if there's no block time.
    BOOST_CHECK_EQUAL(AddTx(*m_node.chainman, m_wallet, 2, 300s, 0), 300);

    // New transaction should use block time if lower than clock time.
    BOOST_CHECK_EQUAL(AddTx(*m_node.chainman, m_wallet, 3, 420s, 400), 400);

    // New transaction should use latest entry time if higher than
    // min(block time, clock time).
    BOOST_CHECK_EQUAL(AddTx(*m_node.chainman, m_wallet, 4, 500s, 390), 400);

    // If there are future entries, new transaction should use time of the
    // newest entry that is no more than 300 seconds ahead of the clock time.
    BOOST_CHECK_EQUAL(AddTx(*m_node.chainman, m_wallet, 5, 50s, 600), 300);
}

void TestLoadWallet(const std::string& name, DatabaseFormat format, std::function<void(std::shared_ptr<CWallet>)> f)
{
    node::NodeContext node;
    auto chain{interfaces::MakeChain(node)};
    DatabaseOptions options;
    options.require_format = format;
    DatabaseStatus status;
    bilingual_str error;
    std::vector<bilingual_str> warnings;
    auto database{MakeWalletDatabase(name, options, status, error)};
    auto wallet{std::make_shared<CWallet>(chain.get(), "", std::move(database))};
    BOOST_CHECK_EQUAL(wallet->PopulateWalletFromDB(error, warnings), DBErrors::LOAD_OK);
    WITH_LOCK(wallet->cs_wallet, f(wallet));
}

BOOST_FIXTURE_TEST_CASE(LoadReceiveRequests, TestingSetup)
{
    for (DatabaseFormat format : DATABASE_FORMATS) {
        const std::string name{strprintf("receive-requests-%i", format)};
        TestLoadWallet(name, format, [](std::shared_ptr<CWallet> wallet) EXCLUSIVE_LOCKS_REQUIRED(wallet->cs_wallet) {
            BOOST_CHECK(!wallet->IsAddressPreviouslySpent(PKHash()));
            WalletBatch batch{wallet->GetDatabase()};
            BOOST_CHECK(batch.WriteAddressPreviouslySpent(PKHash(), true));
            BOOST_CHECK(batch.WriteAddressPreviouslySpent(ScriptHash(), true));
            BOOST_CHECK(wallet->SetAddressReceiveRequest(batch, PKHash(), "0", "val_rr00"));
            BOOST_CHECK(wallet->EraseAddressReceiveRequest(batch, PKHash(), "0"));
            BOOST_CHECK(wallet->SetAddressReceiveRequest(batch, PKHash(), "1", "val_rr10"));
            BOOST_CHECK(wallet->SetAddressReceiveRequest(batch, PKHash(), "1", "val_rr11"));
            BOOST_CHECK(wallet->SetAddressReceiveRequest(batch, ScriptHash(), "2", "val_rr20"));
        });
        TestLoadWallet(name, format, [](std::shared_ptr<CWallet> wallet) EXCLUSIVE_LOCKS_REQUIRED(wallet->cs_wallet) {
            BOOST_CHECK(wallet->IsAddressPreviouslySpent(PKHash()));
            BOOST_CHECK(wallet->IsAddressPreviouslySpent(ScriptHash()));
            auto requests = wallet->GetAddressReceiveRequests();
            auto erequests = {"val_rr11", "val_rr20"};
            BOOST_CHECK_EQUAL_COLLECTIONS(requests.begin(), requests.end(), std::begin(erequests), std::end(erequests));
            RunWithinTxn(wallet->GetDatabase(), /*process_desc=*/"test", [](WalletBatch& batch){
                BOOST_CHECK(batch.WriteAddressPreviouslySpent(PKHash(), false));
                BOOST_CHECK(batch.EraseAddressData(ScriptHash()));
                return true;
            });
        });
        TestLoadWallet(name, format, [](std::shared_ptr<CWallet> wallet) EXCLUSIVE_LOCKS_REQUIRED(wallet->cs_wallet) {
            BOOST_CHECK(!wallet->IsAddressPreviouslySpent(PKHash()));
            BOOST_CHECK(!wallet->IsAddressPreviouslySpent(ScriptHash()));
            auto requests = wallet->GetAddressReceiveRequests();
            auto erequests = {"val_rr11"};
            BOOST_CHECK_EQUAL_COLLECTIONS(requests.begin(), requests.end(), std::begin(erequests), std::end(erequests));
        });
    }
}

class ListCoinsTestingSetup : public TestChain100Setup
{
public:
    ListCoinsTestingSetup()
    {
        CreateAndProcessBlock({}, GetScriptForRawPubKey(coinbaseKey.GetPubKey()));
        wallet = CreateSyncedWallet(*m_node.chain, WITH_LOCK(Assert(m_node.chainman)->GetMutex(), return m_node.chainman->ActiveChain()), coinbaseKey);
    }

    ~ListCoinsTestingSetup()
    {
        wallet.reset();
    }

    CWalletTx& AddTx(CRecipient recipient)
    {
        CTransactionRef tx;
        CCoinControl dummy;
        {
            auto res = CreateTransaction(*wallet, {recipient}, /*change_pos=*/std::nullopt, dummy);
            BOOST_CHECK(res);
            tx = res->tx;
        }
        wallet->CommitTransaction(tx);
        CMutableTransaction blocktx;
        {
            LOCK(wallet->cs_wallet);
            blocktx = CMutableTransaction(*wallet->mapWallet.at(tx->GetHash()).GetTx());
        }
        CreateAndProcessBlock({CMutableTransaction(blocktx)}, GetScriptForRawPubKey(coinbaseKey.GetPubKey()));

        LOCK(wallet->cs_wallet);
        LOCK(Assert(m_node.chainman)->GetMutex());
        wallet->SetLastBlockProcessed(wallet->GetLastBlockHeight() + 1, m_node.chainman->ActiveChain().Tip()->GetBlockHash());
        auto it = wallet->mapWallet.find(tx->GetHash());
        BOOST_CHECK(it != wallet->mapWallet.end());
        it->second.m_state = TxStateConfirmed{m_node.chainman->ActiveChain().Tip()->GetBlockHash(), m_node.chainman->ActiveChain().Height(), /*index=*/1};
        return it->second;
    }

    std::unique_ptr<CWallet> wallet;
};

BOOST_FIXTURE_TEST_CASE(ListCoinsTest, ListCoinsTestingSetup)
{
    std::string coinbaseAddress = coinbaseKey.GetPubKey().GetID().ToString();

    // Confirm ListCoins initially returns 1 coin grouped under coinbaseKey
    // address.
    std::map<CTxDestination, std::vector<COutput>> list;
    {
        LOCK(wallet->cs_wallet);
        list = ListCoins(*wallet);
    }
    BOOST_CHECK_EQUAL(list.size(), 1U);
    BOOST_CHECK_EQUAL(std::get<PKHash>(list.begin()->first).ToString(), coinbaseAddress);
    BOOST_CHECK_EQUAL(list.begin()->second.size(), 1U);

    // Check initial balance from one mature coinbase transaction.
    BOOST_CHECK_EQUAL(50 * COIN, WITH_LOCK(wallet->cs_wallet, return AvailableCoins(*wallet).GetTotalAmount()));

    // Add a transaction creating a change address, and confirm ListCoins still
    // returns the coin associated with the change address underneath the
    // coinbaseKey pubkey, even though the change address has a different
    // pubkey.
    AddTx(CRecipient{PubKeyDestination{{}}, 1 * COIN, /*subtract_fee=*/false});
    {
        LOCK(wallet->cs_wallet);
        list = ListCoins(*wallet);
    }
    BOOST_CHECK_EQUAL(list.size(), 1U);
    BOOST_CHECK_EQUAL(std::get<PKHash>(list.begin()->first).ToString(), coinbaseAddress);
    BOOST_CHECK_EQUAL(list.begin()->second.size(), 2U);

    // Lock both coins. Confirm number of available coins drops to 0.
    {
        LOCK(wallet->cs_wallet);
        BOOST_CHECK_EQUAL(AvailableCoins(*wallet).Size(), 2U);
    }
    for (const auto& group : list) {
        for (const auto& coin : group.second) {
            LOCK(wallet->cs_wallet);
            wallet->LockCoin(coin.outpoint, /*persist=*/false);
        }
    }
    {
        LOCK(wallet->cs_wallet);
        BOOST_CHECK_EQUAL(AvailableCoins(*wallet).Size(), 0U);
    }
    // Confirm ListCoins still returns same result as before, despite coins
    // being locked.
    {
        LOCK(wallet->cs_wallet);
        list = ListCoins(*wallet);
    }
    BOOST_CHECK_EQUAL(list.size(), 1U);
    BOOST_CHECK_EQUAL(std::get<PKHash>(list.begin()->first).ToString(), coinbaseAddress);
    BOOST_CHECK_EQUAL(list.begin()->second.size(), 2U);
}

void TestCoinsResult(ListCoinsTest& context, OutputType out_type, CAmount amount,
                     std::map<OutputType, size_t>& expected_coins_sizes)
{
    LOCK(context.wallet->cs_wallet);
    util::Result<CTxDestination> dest = Assert(context.wallet->GetNewDestination(out_type, ""));
    CWalletTx& wtx = context.AddTx(CRecipient{*dest, amount, /*fSubtractFeeFromAmount=*/true});
    CoinFilterParams filter;
    filter.skip_locked = false;
    CoinsResult available_coins = AvailableCoins(*context.wallet, nullptr, std::nullopt, filter);
    // Lock outputs so they are not spent in follow-up transactions
    for (uint32_t i = 0; i < wtx.GetTx()->vout.size(); i++) context.wallet->LockCoin({wtx.GetHash(), i}, /*persist=*/false);
    for (const auto& [type, size] : expected_coins_sizes) BOOST_CHECK_EQUAL(size, available_coins.coins[type].size());
}

BOOST_FIXTURE_TEST_CASE(BasicOutputTypesTest, ListCoinsTest)
{
    std::map<OutputType, size_t> expected_coins_sizes;
    for (const auto& out_type : OUTPUT_TYPES) { expected_coins_sizes[out_type] = 0U; }

    // Verify our wallet has one usable coinbase UTXO before starting
    // This UTXO is a P2PK, so it should show up in the Other bucket
    expected_coins_sizes[OutputType::UNKNOWN] = 1U;
    CoinsResult available_coins = WITH_LOCK(wallet->cs_wallet, return AvailableCoins(*wallet));
    BOOST_CHECK_EQUAL(available_coins.Size(), expected_coins_sizes[OutputType::UNKNOWN]);
    BOOST_CHECK_EQUAL(available_coins.coins[OutputType::UNKNOWN].size(), expected_coins_sizes[OutputType::UNKNOWN]);

    // We will create a self transfer for each of the OutputTypes and
    // verify it is put in the correct bucket after running GetAvailablecoins
    //
    // For each OutputType, We expect 2 UTXOs in our wallet following the self transfer:
    //   1. One UTXO as the recipient
    //   2. One UTXO from the change, due to payment address matching logic

    for (const auto& out_type : OUTPUT_TYPES) {
        if (out_type == OutputType::UNKNOWN) continue;
        expected_coins_sizes[out_type] = 2U;
        TestCoinsResult(*this, out_type, 1 * COIN, expected_coins_sizes);
    }
}

BOOST_FIXTURE_TEST_CASE(wallet_disableprivkeys, TestChain100Setup)
{
    const std::shared_ptr<CWallet> wallet = std::make_shared<CWallet>(m_node.chain.get(), "", CreateMockableWalletDatabase());
    LOCK(wallet->cs_wallet);
    wallet->SetWalletFlag(WALLET_FLAG_DESCRIPTORS);
    wallet->SetWalletFlag(WALLET_FLAG_DISABLE_PRIVATE_KEYS);
    BOOST_CHECK(!wallet->GetNewDestination(OutputType::BECH32, ""));
}

// Explicit calculation which is used to test the wallet constant
// We get the same virtual size due to rounding(weight/4) for both use_max_sig values
static size_t CalculateNestedKeyhashInputSize(bool use_max_sig)
{
    // Generate ephemeral valid pubkey
    CKey key = GenerateRandomKey();
    CPubKey pubkey = key.GetPubKey();

    // Generate pubkey hash
    uint160 key_hash(Hash160(pubkey));

    // Create inner-script to enter into keystore. Key hash can't be 0...
    CScript inner_script = CScript() << OP_0 << std::vector<unsigned char>(key_hash.begin(), key_hash.end());

    // Create outer P2SH script for the output
    uint160 script_id(Hash160(inner_script));
    CScript script_pubkey = CScript() << OP_HASH160 << std::vector<unsigned char>(script_id.begin(), script_id.end()) << OP_EQUAL;

    // Add inner-script to key store and key to watchonly
    FillableSigningProvider keystore;
    keystore.AddCScript(inner_script);
    keystore.AddKeyPubKey(key, pubkey);

    // Fill in dummy signatures for fee calculation.
    SignatureData sig_data;

    if (!ProduceSignature(keystore, use_max_sig ? DUMMY_MAXIMUM_SIGNATURE_CREATOR : DUMMY_SIGNATURE_CREATOR, script_pubkey, sig_data)) {
        // We're hand-feeding it correct arguments; shouldn't happen
        assert(false);
    }

    CTxIn tx_in;
    UpdateInput(tx_in, sig_data);
    return (size_t)GetVirtualTransactionInputSize(tx_in);
}

BOOST_FIXTURE_TEST_CASE(dummy_input_size_test, TestChain100Setup)
{
    BOOST_CHECK_EQUAL(CalculateNestedKeyhashInputSize(false), DUMMY_NESTED_P2WPKH_INPUT_SIZE);
    BOOST_CHECK_EQUAL(CalculateNestedKeyhashInputSize(true), DUMMY_NESTED_P2WPKH_INPUT_SIZE);
}

bool malformed_descriptor(std::ios_base::failure e)
{
    std::string s(e.what());
    return s.find("Missing checksum") != std::string::npos;
}

BOOST_FIXTURE_TEST_CASE(wallet_descriptor_test, BasicTestingSetup)
{
    std::vector<unsigned char> malformed_record;
    VectorWriter vw{malformed_record, 0};
    vw << std::string("notadescriptor");
    vw << uint64_t{0};
    vw << int32_t{0};
    vw << int32_t{0};
    vw << int32_t{1};

    SpanReader vr{malformed_record};
    std::optional<WalletDescriptor> w_desc;
    BOOST_CHECK_EXCEPTION(w_desc.emplace(WalletDescriptor::FromStream(deserialize, vr)), std::ios_base::failure, malformed_descriptor);
}

//! Test CWallet::CreateNew() and its behavior handling potential race
//! conditions if it's called the same time an incoming transaction shows up in
//! the mempool or a new block.
//!
//! It isn't possible to verify there aren't race condition in every case, so
//! this test just checks two specific cases and ensures that timing of
//! notifications in these cases doesn't prevent the wallet from detecting
//! transactions.
//!
//! In the first case, block and mempool transactions are created before the
//! wallet is loaded, but notifications about these transactions are delayed
//! until after it is loaded. The notifications are superfluous in this case, so
//! the test verifies the transactions are detected before they arrive.
//!
//! In the second case, block and mempool transactions are created after the
//! wallet rescan and notifications are immediately synced, to verify the wallet
//! must already have a handler in place for them, and there's no gap after
//! rescanning where new transactions in new blocks could be lost.
BOOST_FIXTURE_TEST_CASE(CreateWallet, TestChain100Setup)
{
    m_args.ForceSetArg("-unsafesqlitesync", "1");
    // Create new wallet with known key and unload it.
    WalletContext context;
    context.args = &m_args;
    context.chain = m_node.chain.get();
    auto wallet = TestCreateWallet(context);
    CKey key = GenerateRandomKey();
    AddKey(*wallet, key);
    TestUnloadWallet(std::move(wallet));


    // Add log hook to detect AddToWallet events from rescans, blockConnected,
    // and transactionAddedToMempool notifications
    int addtx_count = 0;
    DebugLogHelper addtx_counter("[default wallet] AddToWallet", [&](const std::string* s) {
        if (s) ++addtx_count;
        return false;
    });


    bool rescan_completed = false;
    DebugLogHelper rescan_check("[default wallet] Rescan completed", [&](const std::string* s) {
        if (s) rescan_completed = true;
        return false;
    });


    // Block the queue to prevent the wallet receiving blockConnected and
    // transactionAddedToMempool notifications, and create block and mempool
    // transactions paying to the wallet
    std::promise<void> promise;
    m_node.validation_signals->CallFunctionInValidationInterfaceQueue([&promise] {
        promise.get_future().wait();
    });
    std::string error;
    m_coinbase_txns.push_back(CreateAndProcessBlock({}, GetScriptForRawPubKey(coinbaseKey.GetPubKey())).vtx[0]);
    auto block_tx = TestSimpleSpend(*m_coinbase_txns[0], 0, coinbaseKey, GetScriptForRawPubKey(key.GetPubKey()));
    m_coinbase_txns.push_back(CreateAndProcessBlock({block_tx}, GetScriptForRawPubKey(coinbaseKey.GetPubKey())).vtx[0]);
    auto mempool_tx = TestSimpleSpend(*m_coinbase_txns[1], 0, coinbaseKey, GetScriptForRawPubKey(key.GetPubKey()));
    BOOST_CHECK(m_node.chain->broadcastTransaction(MakeTransactionRef(mempool_tx), DEFAULT_TRANSACTION_MAXFEE, node::TxBroadcast::MEMPOOL_NO_BROADCAST, error));


    // Reload wallet and make sure new transactions are detected despite events
    // being blocked
    // Loading will also ask for current mempool transactions
    wallet = TestLoadWallet(context);
    BOOST_CHECK(rescan_completed);
    // AddToWallet events for block_tx and mempool_tx (x2)
    BOOST_CHECK_EQUAL(addtx_count, 3);
    {
        LOCK(wallet->cs_wallet);
        BOOST_CHECK(wallet->mapWallet.contains(block_tx.GetHash()));
        BOOST_CHECK(wallet->mapWallet.contains(mempool_tx.GetHash()));
    }


    // Unblock notification queue and make sure stale blockConnected and
    // transactionAddedToMempool events are processed
    promise.set_value();
    m_node.validation_signals->SyncWithValidationInterfaceQueue();
    // AddToWallet events for block_tx and mempool_tx events are counted a
    // second time as the notification queue is processed
    BOOST_CHECK_EQUAL(addtx_count, 5);


    TestUnloadWallet(std::move(wallet));


    // Load wallet again, this time creating new block and mempool transactions
    // paying to the wallet as the wallet finishes loading and syncing the
    // queue so the events have to be handled immediately. Releasing the wallet
    // lock during the sync is a little artificial but is needed to avoid a
    // deadlock during the sync and simulates a new block notification happening
    // as soon as possible.
    addtx_count = 0;
    auto handler = HandleLoadWallet(context, [&](std::unique_ptr<interfaces::Wallet> wallet) {
            BOOST_CHECK(rescan_completed);
            m_coinbase_txns.push_back(CreateAndProcessBlock({}, GetScriptForRawPubKey(coinbaseKey.GetPubKey())).vtx[0]);
            block_tx = TestSimpleSpend(*m_coinbase_txns[2], 0, coinbaseKey, GetScriptForRawPubKey(key.GetPubKey()));
            m_coinbase_txns.push_back(CreateAndProcessBlock({block_tx}, GetScriptForRawPubKey(coinbaseKey.GetPubKey())).vtx[0]);
            mempool_tx = TestSimpleSpend(*m_coinbase_txns[3], 0, coinbaseKey, GetScriptForRawPubKey(key.GetPubKey()));
            BOOST_CHECK(m_node.chain->broadcastTransaction(MakeTransactionRef(mempool_tx), DEFAULT_TRANSACTION_MAXFEE, node::TxBroadcast::MEMPOOL_NO_BROADCAST, error));
            m_node.validation_signals->SyncWithValidationInterfaceQueue();
        });
    wallet = TestLoadWallet(context);
    // Since mempool transactions are requested at the end of loading, there will
    // be 2 additional AddToWallet calls, one from the previous test, and a duplicate for mempool_tx
    BOOST_CHECK_EQUAL(addtx_count, 2 + 2);
    {
        LOCK(wallet->cs_wallet);
        BOOST_CHECK(wallet->mapWallet.contains(block_tx.GetHash()));
        BOOST_CHECK(wallet->mapWallet.contains(mempool_tx.GetHash()));
    }


    TestUnloadWallet(std::move(wallet));
}

BOOST_FIXTURE_TEST_CASE(CreateWalletWithoutChain, BasicTestingSetup)
{
    WalletContext context;
    context.args = &m_args;
    auto wallet = TestCreateWallet(context);
    BOOST_CHECK(wallet);
    WaitForDeleteWallet(std::move(wallet));
}

BOOST_FIXTURE_TEST_CASE(RemoveTxs, TestChain100Setup)
{
    m_args.ForceSetArg("-unsafesqlitesync", "1");
    WalletContext context;
    context.args = &m_args;
    context.chain = m_node.chain.get();
    auto wallet = TestCreateWallet(context);
    CKey key = GenerateRandomKey();
    AddKey(*wallet, key);

    m_coinbase_txns.push_back(CreateAndProcessBlock({}, GetScriptForRawPubKey(coinbaseKey.GetPubKey())).vtx[0]);
    auto block_tx = TestSimpleSpend(*m_coinbase_txns[0], 0, coinbaseKey, GetScriptForRawPubKey(key.GetPubKey()));
    CreateAndProcessBlock({block_tx}, GetScriptForRawPubKey(coinbaseKey.GetPubKey()));

    m_node.validation_signals->SyncWithValidationInterfaceQueue();

    {
        auto block_hash = block_tx.GetHash();
        auto prev_tx = m_coinbase_txns[0];

        LOCK(wallet->cs_wallet);
        BOOST_CHECK(wallet->HasWalletSpend(prev_tx));
        BOOST_CHECK(wallet->mapWallet.contains(block_hash));

        std::vector<Txid> vHashIn{ block_hash };
        BOOST_CHECK(wallet->RemoveTxs(vHashIn));

        BOOST_CHECK(!wallet->HasWalletSpend(prev_tx));
        BOOST_CHECK(!wallet->mapWallet.contains(block_hash));
    }

    TestUnloadWallet(std::move(wallet));
}

BOOST_AUTO_TEST_SUITE_END()
} // namespace wallet
