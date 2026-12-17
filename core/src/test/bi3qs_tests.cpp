// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <addresstype.h>
#include <bi3qs_keys.h>
#include <crypto/mldsa44.h>
#include <crypto/sha256.h>
#include <key.h>
#include <key_io.h>
#include <policy/policy.h>
#include <primitives/transaction.h>
#include <pubkey.h>
#include <script/bi3qs.h>
#include <script/descriptor.h>
#include <script/signingprovider.h>
#include <script/interpreter.h>
#include <script/script.h>
#include <script/script_error.h>
#include <test/util/setup_common.h>
#include <util/strencodings.h>

#include <secp256k1.h>

#include <boost/test/unit_test.hpp>

#include <array>
#include <vector>

namespace {

std::string SHA256Hex(std::span<const unsigned char> data)
{
    unsigned char out[CSHA256::OUTPUT_SIZE];
    CSHA256().Write(data.data(), data.size()).Finalize(out);
    return HexStr(out);
}

struct HybridKey {
    CKey ecdsa;
    CPubKey ecdsa_pub;
    std::array<unsigned char, mldsa44::PUBKEY_SIZE> mldsa_pub{};
    std::array<unsigned char, mldsa44::SECKEY_SIZE> mldsa_sec{};
    CScript spk;

    explicit HybridKey(unsigned char tag)
    {
        std::array<unsigned char, 32> secret{};
        secret.fill(tag);
        ecdsa.Set(secret.begin(), secret.end(), /*fCompressedIn=*/true);
        ecdsa_pub = ecdsa.GetPubKey();
        std::array<unsigned char, 32> seed{};
        seed.fill(static_cast<unsigned char>(tag ^ 0x5a));
        mldsa44::KeyGen(seed, mldsa_pub, mldsa_sec);
        const uint256 program{bi3qs::ComputeCommitment(ecdsa_pub, mldsa_pub)};
        spk = CScript() << OP_2 << std::vector<unsigned char>(program.begin(), program.end());
    }
};

/** A one-input, one-output transaction spending `spent` (input 0) plus an optional second input. */
struct Spend {
    CMutableTransaction mtx;
    std::vector<CTxOut> spent;

    explicit Spend(const CTxOut& prev)
    {
        mtx.version = 2;
        mtx.vin.emplace_back(COutPoint{Txid::FromUint256(uint256::ONE), 0});
        mtx.vout.emplace_back(prev.nValue - 1000, CScript() << OP_TRUE);
        spent.push_back(prev);
    }

    uint256 Message(unsigned int nin, const std::vector<CTxOut>& spent_outputs) const
    {
        PrecomputedTransactionData txdata;
        txdata.Init(mtx, std::vector<CTxOut>{spent_outputs}, /*force=*/true);
        ScriptExecutionData execdata;
        execdata.m_annex_init = true;
        execdata.m_annex_present = false;
        uint256 sighash;
        BOOST_REQUIRE(SignatureHashSchnorr(sighash, execdata, mtx, nin, SIGHASH_DEFAULT, SigVersion::TAPROOT, txdata, MissingDataBehavior::FAIL));
        return bi3qs::ComputeMessage(sighash);
    }

    void Sign(const HybridKey& key, unsigned int nin = 0)
    {
        const uint256 msg{Message(nin, spent)};
        std::vector<unsigned char> ecdsa_sig;
        BOOST_REQUIRE(key.ecdsa.SignECDSACompact(msg, ecdsa_sig));
        std::vector<unsigned char> mldsa_sig(mldsa44::SIGNATURE_SIZE);
        const std::array<unsigned char, mldsa44::RND_SIZE> rnd{};
        BOOST_REQUIRE(mldsa44::Sign(std::span<unsigned char, mldsa44::SIGNATURE_SIZE>{mldsa_sig.data(), mldsa44::SIGNATURE_SIZE}, msg, bi3qs::MLDSAContext(), key.mldsa_sec, rnd));
        mtx.vin[nin].scriptWitness.stack = {ecdsa_sig, mldsa_sig,
                                            std::vector<unsigned char>(key.ecdsa_pub.begin(), key.ecdsa_pub.end()),
                                            std::vector<unsigned char>(key.mldsa_pub.begin(), key.mldsa_pub.end())};
    }

    ScriptError Verify(script_verify_flags flags = STANDARD_SCRIPT_VERIFY_FLAGS, unsigned int nin = 0, const std::vector<CTxOut>* override_spent = nullptr) const
    {
        const std::vector<CTxOut>& outs{override_spent ? *override_spent : spent};
        const CTransaction tx{mtx};
        PrecomputedTransactionData txdata;
        txdata.Init(tx, std::vector<CTxOut>{outs});
        ScriptError err{SCRIPT_ERR_UNKNOWN_ERROR};
        const bool ok{VerifyScript(tx.vin[nin].scriptSig, outs[nin].scriptPubKey, &tx.vin[nin].scriptWitness, flags,
                                   TransactionSignatureChecker(&tx, nin, outs[nin].nValue, txdata, MissingDataBehavior::FAIL), &err)};
        BOOST_CHECK_EQUAL(ok, err == SCRIPT_ERR_OK);
        return err;
    }
};

} // namespace

BOOST_FIXTURE_TEST_SUITE(bi3qs_tests, BasicTestingSetup)

// Known-answer vectors, cross-checked with OpenSSL 3.5 (ML-DSA-44, seed = 32 zero bytes,
// context "BI3LYX-QS-v2", deterministic signature of the ASCII message "BI3LYX-KAT").
BOOST_AUTO_TEST_CASE(mldsa44_known_answer)
{
    const std::array<unsigned char, 32> seed{};
    std::array<unsigned char, mldsa44::PUBKEY_SIZE> pk;
    std::array<unsigned char, mldsa44::SECKEY_SIZE> sk;
    mldsa44::KeyGen(seed, pk, sk);
    BOOST_CHECK_EQUAL(SHA256Hex(pk), "eb4e7302842153b0fa19e8620739ad258af4929c26dd89079a7ec7d4282208e1");

    const std::string m{"BI3LYX-KAT"};
    const std::span<const unsigned char> msg{reinterpret_cast<const unsigned char*>(m.data()), m.size()};
    std::array<unsigned char, mldsa44::SIGNATURE_SIZE> sig;
    const std::array<unsigned char, mldsa44::RND_SIZE> zero_rnd{};
    BOOST_REQUIRE(mldsa44::Sign(sig, msg, bi3qs::MLDSAContext(), sk, zero_rnd));
    BOOST_CHECK_EQUAL(SHA256Hex(sig), "97c33ed8ce0c00a0d8b02378c0eb94476aaabc99eb50f95bb37db5895086421e");
    BOOST_CHECK(mldsa44::Verify(sig, msg, bi3qs::MLDSAContext(), pk));

    // Context string is bound into the signature.
    const std::string other_ctx{"BI3LYX-QS-v3"};
    BOOST_CHECK(!mldsa44::Verify(sig, msg, std::span{reinterpret_cast<const unsigned char*>(other_ctx.data()), other_ctx.size()}, pk));
    // Size mismatches are rejected without reading out of bounds.
    BOOST_CHECK(!mldsa44::Verify(std::span{sig}.first(mldsa44::SIGNATURE_SIZE - 1), msg, bi3qs::MLDSAContext(), pk));
    BOOST_CHECK(!mldsa44::Verify(sig, msg, bi3qs::MLDSAContext(), std::span{pk}.first(mldsa44::PUBKEY_SIZE - 1)));
}

BOOST_AUTO_TEST_CASE(mldsa44_hedged_roundtrip)
{
    for (int i = 0; i < 16; ++i) {
        std::array<unsigned char, 32> seed;
        std::array<unsigned char, mldsa44::RND_SIZE> rnd;
        m_rng.fillrand(std::as_writable_bytes(std::span{seed}));
        m_rng.fillrand(std::as_writable_bytes(std::span{rnd}));
        std::array<unsigned char, mldsa44::PUBKEY_SIZE> pk;
        std::array<unsigned char, mldsa44::SECKEY_SIZE> sk;
        mldsa44::KeyGen(seed, pk, sk);
        const uint256 msg{m_rng.rand256()};
        std::array<unsigned char, mldsa44::SIGNATURE_SIZE> sig;
        BOOST_REQUIRE(mldsa44::Sign(sig, msg, bi3qs::MLDSAContext(), sk, rnd));
        BOOST_CHECK(mldsa44::Verify(sig, msg, bi3qs::MLDSAContext(), pk));
        sig[m_rng.randrange(sig.size())] ^= 1 << m_rng.randrange(8);
        BOOST_CHECK(!mldsa44::Verify(sig, msg, bi3qs::MLDSAContext(), pk));
    }
}

BOOST_AUTO_TEST_CASE(bi3qs_valid_spend)
{
    const HybridKey key{0x11};
    Spend s{CTxOut{50 * COIN, key.spk}};
    s.Sign(key);
    BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_OK);
    // Consensus-only flags (as used in blocks once active) accept it too.
    BOOST_CHECK_EQUAL(s.Verify(SCRIPT_VERIFY_P2SH | SCRIPT_VERIFY_WITNESS | SCRIPT_VERIFY_TAPROOT | SCRIPT_VERIFY_BI3QS), SCRIPT_ERR_OK);
}

BOOST_AUTO_TEST_CASE(bi3qs_not_active)
{
    const HybridKey key{0x12};
    Spend s{CTxOut{COIN, key.spk}};
    s.mtx.vin[0].scriptWitness.stack = {{0x01}}; // garbage
    // Before activation a v2 program is an unknown witness program: valid by consensus...
    BOOST_CHECK_EQUAL(s.Verify(SCRIPT_VERIFY_P2SH | SCRIPT_VERIFY_WITNESS | SCRIPT_VERIFY_TAPROOT), SCRIPT_ERR_OK);
    // ...but never standard.
    BOOST_CHECK_EQUAL(s.Verify(SCRIPT_VERIFY_P2SH | SCRIPT_VERIFY_WITNESS | SCRIPT_VERIFY_DISCOURAGE_UPGRADABLE_WITNESS_PROGRAM), SCRIPT_ERR_DISCOURAGE_UPGRADABLE_WITNESS_PROGRAM);
    // Once active, the same garbage is rejected.
    BOOST_CHECK_EQUAL(s.Verify(SCRIPT_VERIFY_P2SH | SCRIPT_VERIFY_WITNESS | SCRIPT_VERIFY_BI3QS), SCRIPT_ERR_BI3QS_WITNESS_SIZE);
}

BOOST_AUTO_TEST_CASE(bi3qs_witness_shape)
{
    const HybridKey key{0x13};
    Spend s{CTxOut{COIN, key.spk}};
    s.Sign(key);
    const auto good{s.mtx.vin[0].scriptWitness.stack};

    for (size_t drop = 0; drop < good.size(); ++drop) {
        auto st{good};
        st.erase(st.begin() + drop);
        s.mtx.vin[0].scriptWitness.stack = st;
        BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_BI3QS_WITNESS_SIZE);
    }
    {
        auto st{good};
        st.push_back({});
        s.mtx.vin[0].scriptWitness.stack = st;
        BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_BI3QS_WITNESS_SIZE);
    }
    for (size_t item = 0; item < good.size(); ++item) {
        auto st{good};
        st[item].push_back(0x00); // one byte too long
        s.mtx.vin[0].scriptWitness.stack = st;
        BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_BI3QS_WITNESS_SIZE);
    }
    {
        // Swapped order of the two signatures.
        auto st{good};
        std::swap(st[0], st[1]);
        s.mtx.vin[0].scriptWitness.stack = st;
        BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_BI3QS_WITNESS_SIZE);
    }
}

BOOST_AUTO_TEST_CASE(bi3qs_each_half_is_required)
{
    const HybridKey key{0x14};
    const HybridKey other{0x24};
    Spend s{CTxOut{COIN, key.spk}};
    s.Sign(key);
    const auto good{s.mtx.vin[0].scriptWitness.stack};

    // Any bit flip in the ECDSA signature.
    for (size_t i = 0; i < bi3qs::ECDSA_SIG_SIZE; i += 7) {
        auto st{good};
        st[0][i] ^= 0x01;
        s.mtx.vin[0].scriptWitness.stack = st;
        BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_BI3QS_ECDSA_SIG);
    }
    // Any bit flip in the ML-DSA signature.
    for (size_t i = 0; i < bi3qs::MLDSA_SIG_SIZE; i += 97) {
        auto st{good};
        st[1][i] ^= 0x80;
        s.mtx.vin[0].scriptWitness.stack = st;
        BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_BI3QS_MLDSA_SIG);
    }
    // A key not committed to in the output (attacker substitutes his own keys).
    {
        Spend forged{CTxOut{COIN, key.spk}};
        forged.Sign(other);
        BOOST_CHECK_EQUAL(forged.Verify(), SCRIPT_ERR_WITNESS_PROGRAM_MISMATCH);
    }
    // Valid ECDSA half + ML-DSA half from another key: commitment fails.
    {
        auto st{good};
        st[3].assign(other.mldsa_pub.begin(), other.mldsa_pub.end());
        s.mtx.vin[0].scriptWitness.stack = st;
        BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_WITNESS_PROGRAM_MISMATCH);
    }
    // Empty / all-zero signatures.
    {
        auto st{good};
        std::fill(st[0].begin(), st[0].end(), 0);
        s.mtx.vin[0].scriptWitness.stack = st;
        BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_BI3QS_ECDSA_SIG);
        st = good;
        std::fill(st[1].begin(), st[1].end(), 0);
        s.mtx.vin[0].scriptWitness.stack = st;
        BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_BI3QS_MLDSA_SIG);
    }
}

BOOST_AUTO_TEST_CASE(bi3qs_ecdsa_high_s_rejected)
{
    const HybridKey key{0x15};
    Spend s{CTxOut{COIN, key.spk}};
    s.Sign(key);
    auto st{s.mtx.vin[0].scriptWitness.stack};
    // s -> n - s: mathematically valid ECDSA, but malleated encoding.
    unsigned char* sval{st[0].data() + 32};
    BOOST_REQUIRE(secp256k1_ec_seckey_negate(secp256k1_context_static, sval));
    s.mtx.vin[0].scriptWitness.stack = st;
    BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_BI3QS_ECDSA_SIG);
}

BOOST_AUTO_TEST_CASE(bi3qs_signature_commits_to_transaction)
{
    const HybridKey key{0x16};
    Spend s{CTxOut{COIN, key.spk}};
    s.Sign(key);
    BOOST_REQUIRE_EQUAL(s.Verify(), SCRIPT_ERR_OK);

    // Lying about the spent amount (hardware-wallet fee attack) invalidates the signature.
    std::vector<CTxOut> lie{s.spent};
    lie[0].nValue -= 1;
    BOOST_CHECK(s.Verify(STANDARD_SCRIPT_VERIFY_FLAGS, 0, &lie) != SCRIPT_ERR_OK);

    // Changing an output invalidates the signature.
    Spend changed{s};
    changed.mtx.vout[0].nValue -= 1;
    BOOST_CHECK_EQUAL(changed.Verify(), SCRIPT_ERR_BI3QS_ECDSA_SIG);

    // Changing nLockTime invalidates the signature.
    Spend locked{s};
    locked.mtx.nLockTime = 1;
    BOOST_CHECK_EQUAL(locked.Verify(), SCRIPT_ERR_BI3QS_ECDSA_SIG);
}

BOOST_AUTO_TEST_CASE(bi3qs_no_cross_input_replay)
{
    // Same key used in two inputs: the signature of input 0 must not validate input 1.
    const HybridKey key{0x17};
    Spend s{CTxOut{COIN, key.spk}};
    s.mtx.vin.emplace_back(COutPoint{Txid::FromUint256(uint256::ONE), 1});
    s.spent.push_back(CTxOut{COIN, key.spk});
    s.Sign(key, 0);
    s.mtx.vin[1].scriptWitness = s.mtx.vin[0].scriptWitness;
    BOOST_CHECK_EQUAL(s.Verify(STANDARD_SCRIPT_VERIFY_FLAGS, 0), SCRIPT_ERR_OK);
    BOOST_CHECK_EQUAL(s.Verify(STANDARD_SCRIPT_VERIFY_FLAGS, 1), SCRIPT_ERR_BI3QS_ECDSA_SIG);
    s.Sign(key, 1);
    BOOST_CHECK_EQUAL(s.Verify(STANDARD_SCRIPT_VERIFY_FLAGS, 1), SCRIPT_ERR_OK);
}

BOOST_AUTO_TEST_CASE(bi3qs_p2sh_wrapped_is_not_bi3qs)
{
    // P2SH-wrapped v2 is deliberately NOT given BI3-QS semantics (like Taproot): it stays an unknown,
    // non-standard program. Wallets must never create it.
    const HybridKey key{0x18};
    const CScript redeem{key.spk};
    const CScript p2sh{GetScriptForDestination(ScriptHash(redeem))};
    Spend s{CTxOut{COIN, p2sh}};
    s.mtx.vin[0].scriptSig = CScript() << std::vector<unsigned char>(redeem.begin(), redeem.end());
    s.mtx.vin[0].scriptWitness.stack = {{0x01}};
    BOOST_CHECK_EQUAL(s.Verify(), SCRIPT_ERR_DISCOURAGE_UPGRADABLE_WITNESS_PROGRAM);
}

BOOST_AUTO_TEST_CASE(bi3qs_descriptor)
{
    // BIP32 test vector 1 seed, encoded with this chain's version bytes
    CExtKey master;
    const auto seed{ParseHex("000102030405060708090a0b0c0d0e0f")};
    master.SetSeed(std::as_bytes(std::span{seed}));
    const std::string xprv{EncodeExtKey(master)};
    FlatSigningProvider keys;
    std::string error;
    auto descs = Parse("bi3qs(" + xprv + "/24377h/1h/0h/0/*)", keys, error, /*require_checksum=*/false);
    BOOST_REQUIRE_MESSAGE(descs.size() == 1, error);
    const auto& desc = descs[0];
    BOOST_CHECK(desc->IsRange());
    BOOST_CHECK(desc->IsSolvable());
    BOOST_CHECK(desc->GetOutputType() == OutputType::BI3QS);
    BOOST_CHECK_EQUAL(*desc->MaxSatisfactionWeight(true), 3837);
    BOOST_CHECK_EQUAL(*desc->MaxSatisfactionElems(), 4);

    // Expansion needs the private key; it fills the cache with the public result.
    std::vector<CScript> scripts;
    FlatSigningProvider out;
    DescriptorCache cache;
    BOOST_REQUIRE(desc->Expand(7, keys, scripts, out, &cache));
    BOOST_REQUIRE_EQUAL(scripts.size(), 1U);
    BOOST_CHECK(bi3qs::IsBI3QSScript(scripts[0]));
    BOOST_REQUIRE_EQUAL(out.bi3qs_infos.size(), 1U);
    BOOST_CHECK_EQUAL(cache.GetCachedBI3QSPubs().size(), 1U);

    // The derived keys match DeriveBI3QSKeys on the BIP32 private key at that index.
    FlatSigningProvider priv;
    desc->ExpandPrivate(7, keys, priv);
    const BI3QSPubInfo& info{out.bi3qs_infos.begin()->second};
    CKey secret;
    BOOST_REQUIRE(priv.GetKey(info.secret_keyid, secret));
    BI3QSKeys derived;
    BOOST_REQUIRE(DeriveBI3QSKeys(std::span<const unsigned char>{UCharCast(secret.data()), secret.size()}, derived));
    BOOST_CHECK(derived.ScriptPubKey() == scripts[0]);
    BOOST_CHECK(derived.ecdsa_pubkey == info.ecdsa_pubkey);

    // From the cache alone (no private keys) the same script comes back.
    std::vector<CScript> cached_scripts;
    FlatSigningProvider cached_out;
    BOOST_REQUIRE(desc->ExpandFromCache(7, cache, cached_scripts, cached_out));
    BOOST_CHECK(cached_scripts == scripts);
    BOOST_CHECK(cached_out.bi3qs_infos.begin()->first == out.bi3qs_infos.begin()->first);

    // Without the private key and without cache, there is no address (cannot be derived from an xpub).
    std::string pub_str;
    BOOST_REQUIRE(desc->ToNormalizedString(keys, pub_str, &cache));
    auto pub_descs = Parse(pub_str, keys, error);
    BOOST_REQUIRE(!pub_descs.empty());
    FlatSigningProvider empty;
    std::vector<CScript> none;
    FlatSigningProvider none_out;
    BOOST_CHECK(!pub_descs[0]->Expand(8, empty, none, none_out));

    // Different indexes give different addresses; the string form round-trips.
    std::vector<CScript> scripts8;
    FlatSigningProvider out8;
    BOOST_REQUIRE(desc->Expand(8, keys, scripts8, out8));
    BOOST_CHECK(scripts8 != scripts);
    BOOST_CHECK(desc->ToString().starts_with("bi3qs("));

    // Only at top level.
    BOOST_CHECK(Parse("sh(bi3qs(" + xprv + "))", keys, error, false).empty());
    BOOST_CHECK(Parse("wsh(bi3qs(" + xprv + "))", keys, error, false).empty());
}

BOOST_AUTO_TEST_SUITE_END()
