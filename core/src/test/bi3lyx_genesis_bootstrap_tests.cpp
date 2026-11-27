// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_genesis_bootstrap.h>

#include <random.h>
#include <util/strencodings.h>

#include <openssl/evp.h>

#include <array>
#include <chrono>
#include <memory>
#include <stdexcept>
#include <string>

#include <boost/test/unit_test.hpp>

namespace {

using PrivateKey = std::unique_ptr<EVP_PKEY, decltype(&EVP_PKEY_free)>;
using DigestContext = std::unique_ptr<EVP_MD_CTX, decltype(&EVP_MD_CTX_free)>;
using namespace bi3lyx::bootstrap;
using namespace bi3lyx::lease;

class TestCheckpoint final : public Checkpoint
{
public:
    CheckpointReadResult Read(CheckpointHead& head) noexcept override
    {
        if (!available) return CheckpointReadResult::UNAVAILABLE;
        if (!present) {
            head = {};
            return CheckpointReadResult::EMPTY;
        }
        head = current;
        return CheckpointReadResult::OK;
    }

    CheckpointResult Advance(const CheckpointHead& expected,
                             const CheckpointHead& next) noexcept override
    {
        if (!available || !advance_enabled) return CheckpointResult::UNAVAILABLE;
        if (present || expected.sequence != 0 || !expected.hash.IsNull() ||
            next.sequence != 1 || next.hash.IsNull()) {
            return CheckpointResult::CONFLICT;
        }
        current = next;
        present = true;
        return CheckpointResult::ADVANCED;
    }

    bool available{true};
    bool advance_enabled{true};
    bool present{false};
    CheckpointHead current;
};

struct SignedGrant {
    std::string payload;
    std::string signature;
    std::string public_key;
};

SignedGrant MakeSignedGrant(int64_t expiry)
{
    std::array<unsigned char, 32> seed{};
    seed.fill(0x31);
    PrivateKey key{EVP_PKEY_new_raw_private_key(EVP_PKEY_ED25519, nullptr,
                                                seed.data(), seed.size()),
                   EVP_PKEY_free};
    if (!key) throw std::runtime_error{"could not make test Ed25519 key"};

    std::array<unsigned char, 32> public_key{};
    size_t public_key_size{public_key.size()};
    if (EVP_PKEY_get_raw_public_key(key.get(), public_key.data(), &public_key_size) != 1 ||
        public_key_size != public_key.size()) {
        throw std::runtime_error{"could not extract test Ed25519 public key"};
    }

    SignedGrant grant;
    grant.payload =
        "BI3LYX-GENESIS-BOOTSTRAP-V1\n"
        "network=main\n"
        "genesis=000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8\n"
        "coordinator_id=coordinator-test\n"
        "build=test-build\n"
        "payout=bc1qbootstraprecipient\n"
        "expires_at=" +
        std::to_string(expiry) +
        "\nnonce=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef\n";

    DigestContext context{EVP_MD_CTX_new(), EVP_MD_CTX_free};
    if (!context ||
        EVP_DigestSignInit(context.get(), nullptr, nullptr, nullptr, key.get()) != 1) {
        throw std::runtime_error{"could not initialize test grant signature"};
    }
    std::array<unsigned char, 64> signature{};
    size_t signature_size{signature.size()};
    if (EVP_DigestSign(context.get(), signature.data(), &signature_size,
                       reinterpret_cast<const unsigned char*>(grant.payload.data()),
                       grant.payload.size()) != 1 ||
        signature_size != signature.size()) {
        throw std::runtime_error{"could not sign test grant"};
    }
    grant.signature = HexStr(signature);
    grant.public_key = HexStr(public_key);
    return grant;
}

} // namespace

BOOST_AUTO_TEST_SUITE(bi3lyx_genesis_bootstrap_tests)

BOOST_AUTO_TEST_CASE(eligibility_requires_exact_genesis_state)
{
    const uint256 genesis{uint256::FromHex(
        "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8").value()};
    GenesisBootstrapState state{
        .network = "main",
        .genesis = genesis,
        .tip_height = 0,
        .tip_hash = genesis,
        .header_height = 0,
        .header_hash = genesis,
        .initial_block_download = true,
        .loading = false,
        .minimum_work_satisfied = true,
        .has_peer = true,
    };
    BOOST_CHECK(IsEligibleGenesisBootstrap(state));

    const GenesisBootstrapState eligible{state};
    state.network = "test";
    BOOST_CHECK(!IsEligibleGenesisBootstrap(state));
    state = eligible;
    state.tip_height = 1;
    BOOST_CHECK(!IsEligibleGenesisBootstrap(state));
    state = eligible;
    state.header_hash.SetNull();
    BOOST_CHECK(!IsEligibleGenesisBootstrap(state));
    state = eligible;
    state.has_peer = false;
    BOOST_CHECK(!IsEligibleGenesisBootstrap(state));
    state = eligible;
    state.loading = true;
    BOOST_CHECK(!IsEligibleGenesisBootstrap(state));
    state = eligible;
    state.minimum_work_satisfied = false;
    BOOST_CHECK(!IsEligibleGenesisBootstrap(state));
    state = eligible;
    state.initial_block_download = false;
    BOOST_CHECK(!IsEligibleGenesisBootstrap(state));
}

BOOST_AUTO_TEST_CASE(signed_bootstrap_grant_is_bound_to_coordinator_and_build)
{
    const int64_t now = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    const SignedGrant grant{MakeSignedGrant(now + 300)};
    const GenesisBootstrapGrant parsed{ParseGenesisBootstrapGrant(
        grant.payload, grant.signature, grant.public_key, "coordinator-test", "test-build")};
    BOOST_CHECK_EQUAL(parsed.payout_address, "bc1qbootstraprecipient");
    BOOST_CHECK(!parsed.hash.IsNull());

    BOOST_CHECK_THROW(ParseGenesisBootstrapGrant(
                          grant.payload, grant.signature, grant.public_key,
                          "different-coordinator", "test-build"),
                      std::invalid_argument);
    BOOST_CHECK_THROW(ParseGenesisBootstrapGrant(
                          grant.payload, grant.signature, grant.public_key,
                          "coordinator-test", "different-build"),
                      std::invalid_argument);
    BOOST_CHECK_THROW(ParseGenesisBootstrapGrant(
                          grant.payload, std::string(128, '0'), grant.public_key,
                          "coordinator-test", "test-build"),
                      std::invalid_argument);
}

BOOST_AUTO_TEST_CASE(rfc8032_raw_ed25519_signature_verifies)
{
    const std::string public_key{
        "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c"};
    const std::string signature{
        "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da"
        "085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00"};
    const std::string_view message{"\x72", 1};

    BOOST_CHECK_NO_THROW(
        VerifyGenesisBootstrapSignature(signature, public_key, message));
    BOOST_CHECK_THROW(
        VerifyGenesisBootstrapSignature(signature, public_key, std::string_view{"\x73", 1}),
        std::invalid_argument);
}

BOOST_AUTO_TEST_CASE(modified_payload_is_rejected)
{
    const int64_t now = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    const SignedGrant grant{MakeSignedGrant(now + 300)};
    std::string modified_payload{grant.payload};
    modified_payload.replace(modified_payload.find("nonce=0"), 7, "nonce=1");

    BOOST_CHECK_THROW(ParseGenesisBootstrapGrant(
                          modified_payload, grant.signature, grant.public_key,
                          "coordinator-test", "test-build"),
                      std::invalid_argument);
}

BOOST_AUTO_TEST_CASE(expired_grants_are_rejected)
{
    const int64_t now = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    const SignedGrant grant{MakeSignedGrant(now - 1)};
    BOOST_CHECK_THROW(ParseGenesisBootstrapGrant(
                          grant.payload, grant.signature, grant.public_key,
                          "coordinator-test", "test-build"),
                      std::invalid_argument);
}

BOOST_AUTO_TEST_CASE(witness_allows_only_one_grant_consumption)
{
    TestCheckpoint witness;
    TestCheckpoint anchor;
    const uint256 grant_hash{GetRandHash()};
    BOOST_CHECK(ConsumeGrantOnce(witness, anchor, grant_hash));
    BOOST_CHECK_EQUAL(witness.current.sequence, 1);
    BOOST_CHECK(witness.current.hash == grant_hash);
    BOOST_CHECK(anchor.current == witness.current);
    BOOST_CHECK(!ConsumeGrantOnce(witness, anchor, grant_hash));

    TestCheckpoint unavailable;
    unavailable.available = false;
    TestCheckpoint available_anchor;
    BOOST_CHECK(!ConsumeGrantOnce(unavailable, available_anchor, grant_hash));
    BOOST_CHECK(!ConsumeGrantOnce(witness, anchor, uint256{}));

    TestCheckpoint empty_witness;
    TestCheckpoint already_used;
    already_used.present = true;
    already_used.current = CheckpointHead{1, GetRandHash()};
    BOOST_CHECK(!ConsumeGrantOnce(empty_witness, already_used, grant_hash));
    BOOST_CHECK(!empty_witness.present);

    TestCheckpoint partial_witness;
    TestCheckpoint unavailable_anchor;
    unavailable_anchor.advance_enabled = false;
    BOOST_CHECK(!ConsumeGrantOnce(partial_witness, unavailable_anchor, grant_hash));
    BOOST_CHECK(partial_witness.present);
    BOOST_CHECK(!unavailable_anchor.present);
}

BOOST_AUTO_TEST_SUITE_END()
