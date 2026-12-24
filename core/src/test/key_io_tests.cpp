// Copyright (c) 2011-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <test/data/key_io_invalid.json.h>
#include <test/data/key_io_valid.json.h>

#include <addresstype.h>
#include <chainparams.h>
#include <chainparamsbase.h>
#include <key.h>
#include <key_io.h>
#include <script/script.h>
#include <test/util/json.h>
#include <test/util/setup_common.h>
#include <univalue.h>
#include <util/chaintype.h>
#include <util/strencodings.h>

#include <boost/test/unit_test.hpp>

#include <algorithm>
#include <span>

BOOST_FIXTURE_TEST_SUITE(key_io_tests, BasicTestingSetup)

BOOST_AUTO_TEST_CASE(bi3lyx_network_parameters_and_address_isolation)
{
    SelectParams(ChainType::MAIN);
    const auto main_magic{Params().MessageStart()};
    const MessageStartChars expected_main_magic{0xb3, 0x13, 0x59, 0xa7};

    BOOST_CHECK(main_magic == expected_main_magic);
    BOOST_CHECK_EQUAL(Params().GetChainTypeString(), "main");
    BOOST_CHECK_EQUAL(Params().GetDefaultPort(), 19333);
    BOOST_CHECK_EQUAL(BaseParams().RPCPort(), 19332);
    BOOST_CHECK(BaseParams().DataDir().empty());
    BOOST_CHECK_EQUAL(Params().Bech32HRP(), "bi3");
    BOOST_REQUIRE_EQUAL(Params().DNSSeeds().size(), 1U);
    BOOST_CHECK_EQUAL(Params().DNSSeeds().front(), "seed.bi3lyx.com.");
    BOOST_CHECK(Params().FixedSeeds().empty());
    BOOST_CHECK(Params().GetAvailableSnapshotHeights().empty());
    BOOST_CHECK(Params().GetConsensus().nMinimumChainWork == uint256{"000000000000000000000000000000000000000000000000000001f8a5bcc202"});
    BOOST_CHECK(Params().GetConsensus().defaultAssumeValid.IsNull());
    BOOST_CHECK_EQUAL(Params().AssumedBlockchainSize(), 0);
    BOOST_CHECK_EQUAL(Params().AssumedChainStateSize(), 0);
    BOOST_CHECK(Params().Base58Prefix(CChainParams::PUBKEY_ADDRESS) == std::vector<unsigned char>{0x32});
    BOOST_CHECK(Params().Base58Prefix(CChainParams::SCRIPT_ADDRESS) == std::vector<unsigned char>{0x33});
    BOOST_CHECK(Params().Base58Prefix(CChainParams::SECRET_KEY) == std::vector<unsigned char>{0xb0});
    BOOST_CHECK(Params().Base58Prefix(CChainParams::EXT_PUBLIC_KEY) == (std::vector<unsigned char>{0x04, 0xb1, 0x3d, 0x01}));
    BOOST_CHECK(Params().Base58Prefix(CChainParams::EXT_SECRET_KEY) == (std::vector<unsigned char>{0x04, 0xb1, 0x3d, 0x02}));

    const auto key_bytes{ParseHex("0000000000000000000000000000000000000000000000000000000000000001")};
    CKey key;
    key.Set(key_bytes.begin(), key_bytes.end(), true);
    const CTxDestination legacy{PKHash{key.GetPubKey()}};
    const CTxDestination witness{WitnessV0KeyHash{key.GetPubKey()}};
    const std::string main_legacy{EncodeDestination(legacy)};
    const std::string main_witness{EncodeDestination(witness)};
    const std::string main_secret{EncodeSecret(key)};
    BOOST_CHECK(IsValidDestination(DecodeDestination(main_legacy)));
    BOOST_CHECK_EQUAL(EncodeDestination(DecodeDestination(main_legacy)), main_legacy);
    BOOST_CHECK(!main_legacy.starts_with("1"));
    BOOST_CHECK(!main_legacy.starts_with("3"));
    BOOST_CHECK(main_witness.starts_with("bi3"));
    BOOST_CHECK(IsValidDestination(DecodeDestination(main_witness)));
    BOOST_CHECK_EQUAL(EncodeDestination(DecodeDestination(main_witness)), main_witness);
    BOOST_CHECK(!main_witness.starts_with("bc1"));
    BOOST_CHECK(!main_secret.starts_with("5"));
    BOOST_CHECK(!main_secret.starts_with("K"));
    BOOST_CHECK(!main_secret.starts_with("L"));
    BOOST_CHECK(DecodeSecret(main_secret).IsValid());
    BOOST_CHECK_EQUAL(EncodeSecret(DecodeSecret(main_secret)), main_secret);

    const CTxDestination script_hash{ScriptHash(CScript() << OP_TRUE)};
    const std::string main_script_hash{EncodeDestination(script_hash)};
    BOOST_CHECK(IsValidDestination(DecodeDestination(main_script_hash)));
    BOOST_CHECK_EQUAL(EncodeDestination(DecodeDestination(main_script_hash)), main_script_hash);
    BOOST_CHECK(!main_script_hash.starts_with("3"));

    SelectParams(ChainType::TESTNET);
    const MessageStartChars expected_test_magic{0xb3, 0x13, 0x59, 0xa8};

    BOOST_CHECK(Params().MessageStart() == expected_test_magic);
    BOOST_CHECK_EQUAL(Params().GetChainTypeString(), "test");
    BOOST_CHECK_EQUAL(Params().GetDefaultPort(), 29333);
    BOOST_CHECK_EQUAL(BaseParams().RPCPort(), 29332);
    BOOST_CHECK_EQUAL(BaseParams().DataDir(), "testnet");
    BOOST_CHECK_EQUAL(Params().Bech32HRP(), "tbi3");
    BOOST_CHECK(Params().DNSSeeds().empty());
    BOOST_CHECK(Params().FixedSeeds().empty());
    BOOST_CHECK(Params().GetAvailableSnapshotHeights().empty());
    BOOST_CHECK(Params().GetConsensus().nMinimumChainWork.IsNull());
    BOOST_CHECK(Params().GetConsensus().defaultAssumeValid.IsNull());
    BOOST_CHECK_EQUAL(Params().AssumedBlockchainSize(), 0);
    BOOST_CHECK_EQUAL(Params().AssumedChainStateSize(), 0);
    BOOST_CHECK(Params().MessageStart() != main_magic);
    BOOST_CHECK(GetNetworkForMagic(main_magic) == ChainType::MAIN);
    BOOST_CHECK(GetNetworkForMagic(expected_test_magic) == ChainType::TESTNET);
    BOOST_CHECK(Params().Base58Prefix(CChainParams::PUBKEY_ADDRESS) == std::vector<unsigned char>{0x6a});
    BOOST_CHECK(Params().Base58Prefix(CChainParams::SCRIPT_ADDRESS) == std::vector<unsigned char>{0x6b});
    BOOST_CHECK(Params().Base58Prefix(CChainParams::SECRET_KEY) == std::vector<unsigned char>{0xf1});
    BOOST_CHECK(Params().Base58Prefix(CChainParams::EXT_PUBLIC_KEY) == (std::vector<unsigned char>{0x04, 0xb1, 0x3e, 0x01}));
    BOOST_CHECK(Params().Base58Prefix(CChainParams::EXT_SECRET_KEY) == (std::vector<unsigned char>{0x04, 0xb1, 0x3e, 0x02}));
    BOOST_CHECK(!IsValidDestination(DecodeDestination(main_legacy)));
    BOOST_CHECK(!IsValidDestination(DecodeDestination(main_witness)));
    BOOST_CHECK(!DecodeSecret(main_secret).IsValid());

    const std::string test_witness{EncodeDestination(witness)};
    BOOST_CHECK(test_witness.starts_with("tbi3"));
    SelectParams(ChainType::MAIN);
    BOOST_CHECK(!IsValidDestination(DecodeDestination(test_witness)));
}

BOOST_AUTO_TEST_CASE(bi3lyx_regtest_bech32_prefix)
{
    SelectParams(ChainType::REGTEST);
    BOOST_CHECK_EQUAL(Params().Bech32HRP(), "bi3t");

    BOOST_CHECK(Params().Base58Prefix(CChainParams::PUBKEY_ADDRESS) == std::vector<unsigned char>{111});
    BOOST_CHECK(Params().Base58Prefix(CChainParams::SCRIPT_ADDRESS) == std::vector<unsigned char>{196});
    BOOST_CHECK(Params().Base58Prefix(CChainParams::SECRET_KEY) == std::vector<unsigned char>{239});
    BOOST_CHECK(Params().Base58Prefix(CChainParams::EXT_PUBLIC_KEY) == (std::vector<unsigned char>{0x04, 0x35, 0x87, 0xCF}));
    BOOST_CHECK(Params().Base58Prefix(CChainParams::EXT_SECRET_KEY) == (std::vector<unsigned char>{0x04, 0x35, 0x83, 0x94}));

    const auto key_bytes{ParseHex("0000000000000000000000000000000000000000000000000000000000000001")};
    CKey key;
    key.Set(key_bytes.begin(), key_bytes.end(), true);
    const CTxDestination witness{WitnessV0KeyHash{key.GetPubKey()}};
    const std::string address{EncodeDestination(witness)};

    BOOST_CHECK(address.starts_with("bi3t1"));
    BOOST_CHECK(IsValidDestination(DecodeDestination(address)));
    BOOST_CHECK_EQUAL(EncodeDestination(DecodeDestination(address)), address);

    SelectParams(ChainType::MAIN);
    BOOST_CHECK(!IsValidDestination(DecodeDestination(address)));
    SelectParams(ChainType::REGTEST);

    const std::string secret{EncodeSecret(key)};
    BOOST_CHECK(DecodeSecret(secret).IsValid());
    BOOST_CHECK_EQUAL(EncodeSecret(DecodeSecret(secret)), secret);

    SelectParams(ChainType::MAIN);
}

BOOST_AUTO_TEST_CASE(bi3lyx_extended_key_network_isolation)
{
    const auto seed{ParseHex<std::byte>("000102030405060708090a0b0c0d0e0f")};
    CExtKey extended_private;
    extended_private.SetSeed(seed);
    const CExtPubKey extended_public{extended_private.Neuter()};

    SelectParams(ChainType::MAIN);
    const std::string main_private{EncodeExtKey(extended_private)};
    const std::string main_public{EncodeExtPubKey(extended_public)};
    BOOST_CHECK(DecodeExtKey(main_private) == extended_private);
    BOOST_CHECK(DecodeExtPubKey(main_public) == extended_public);

    SelectParams(ChainType::TESTNET);
    const std::string test_private{EncodeExtKey(extended_private)};
    const std::string test_public{EncodeExtPubKey(extended_public)};
    BOOST_CHECK(test_private != main_private);
    BOOST_CHECK(test_public != main_public);
    BOOST_CHECK(DecodeExtKey(test_private) == extended_private);
    BOOST_CHECK(DecodeExtPubKey(test_public) == extended_public);
    BOOST_CHECK(!DecodeExtKey(main_private).key.IsValid());
    BOOST_CHECK(!DecodeExtPubKey(main_public).pubkey.IsValid());

    SelectParams(ChainType::MAIN);
    BOOST_CHECK(!DecodeExtKey(test_private).key.IsValid());
    BOOST_CHECK(!DecodeExtPubKey(test_public).pubkey.IsValid());
}

// Goal: check that parsed keys match test payload
BOOST_AUTO_TEST_CASE(key_io_valid_parse)
{
    UniValue tests = read_json(json_tests::key_io_valid);
    CKey privkey;
    CTxDestination destination;
    SelectParams(ChainType::MAIN);

    for (unsigned int idx = 0; idx < tests.size(); idx++) {
        const UniValue& test = tests[idx];
        std::string strTest = test.write();
        if (test.size() < 3) { // Allow for extra stuff (useful for comments)
            BOOST_ERROR("Bad test: " << strTest);
            continue;
        }
        std::string exp_base58string = test[0].get_str();
        const std::vector<std::byte> exp_payload{ParseHex<std::byte>(test[1].get_str())};
        const UniValue &metadata = test[2].get_obj();
        bool isPrivkey = metadata.find_value("isPrivkey").get_bool();
        const auto chain{ChainTypeFromString(metadata.find_value("chain").get_str()).value()};
        if (chain == ChainType::MAIN || chain == ChainType::TESTNET) continue;
        SelectParams(chain);
        bool try_case_flip = metadata.find_value("tryCaseFlip").isNull() ? false : metadata.find_value("tryCaseFlip").get_bool();
        if (isPrivkey) {
            bool isCompressed = metadata.find_value("isCompressed").get_bool();
            // Must be valid private key
            privkey = DecodeSecret(exp_base58string);
            BOOST_CHECK_MESSAGE(privkey.IsValid(), "!IsValid:" + strTest);
            BOOST_CHECK_MESSAGE(privkey.IsCompressed() == isCompressed, "compressed mismatch:" + strTest);
            BOOST_CHECK_MESSAGE(std::ranges::equal(privkey, exp_payload), "key mismatch:" + strTest);

            // Private key must be invalid public key
            destination = DecodeDestination(exp_base58string);
            BOOST_CHECK_MESSAGE(!IsValidDestination(destination), "IsValid privkey as pubkey:" + strTest);
        } else {
            // Must be valid public key
            destination = DecodeDestination(exp_base58string);
            CScript script = GetScriptForDestination(destination);
            BOOST_CHECK_MESSAGE(IsValidDestination(destination), "!IsValid:" + strTest);
            BOOST_CHECK_EQUAL(HexStr(script), HexStr(exp_payload));

            // Try flipped case version
            for (char& c : exp_base58string) {
                if (c >= 'a' && c <= 'z') {
                    c = (c - 'a') + 'A';
                } else if (c >= 'A' && c <= 'Z') {
                    c = (c - 'A') + 'a';
                }
            }
            destination = DecodeDestination(exp_base58string);
            BOOST_CHECK_MESSAGE(IsValidDestination(destination) == try_case_flip, "!IsValid case flipped:" + strTest);
            if (IsValidDestination(destination)) {
                script = GetScriptForDestination(destination);
                BOOST_CHECK_EQUAL(HexStr(script), HexStr(exp_payload));
            }

            // Public key must be invalid private key
            privkey = DecodeSecret(exp_base58string);
            BOOST_CHECK_MESSAGE(!privkey.IsValid(), "IsValid pubkey as privkey:" + strTest);
        }
    }
}

// Goal: check that generated keys match test vectors
BOOST_AUTO_TEST_CASE(key_io_valid_gen)
{
    UniValue tests = read_json(json_tests::key_io_valid);

    for (unsigned int idx = 0; idx < tests.size(); idx++) {
        const UniValue& test = tests[idx];
        std::string strTest = test.write();
        if (test.size() < 3) // Allow for extra stuff (useful for comments)
        {
            BOOST_ERROR("Bad test: " << strTest);
            continue;
        }
        std::string exp_base58string = test[0].get_str();
        std::vector<unsigned char> exp_payload = ParseHex(test[1].get_str());
        const UniValue &metadata = test[2].get_obj();
        bool isPrivkey = metadata.find_value("isPrivkey").get_bool();
        const auto chain{ChainTypeFromString(metadata.find_value("chain").get_str()).value()};
        if (chain == ChainType::MAIN || chain == ChainType::TESTNET) continue;
        SelectParams(chain);
        if (isPrivkey) {
            bool isCompressed = metadata.find_value("isCompressed").get_bool();
            CKey key;
            key.Set(exp_payload.begin(), exp_payload.end(), isCompressed);
            assert(key.IsValid());
            BOOST_CHECK_MESSAGE(EncodeSecret(key) == exp_base58string, "result mismatch: " + strTest);
        } else {
            CTxDestination dest;
            CScript exp_script(exp_payload.begin(), exp_payload.end());
            BOOST_CHECK(ExtractDestination(exp_script, dest));
            std::string address = EncodeDestination(dest);

            BOOST_CHECK_EQUAL(address, exp_base58string);
        }
    }

    SelectParams(ChainType::MAIN);
}


// Goal: check that base58 parsing code is robust against a variety of corrupted data
BOOST_AUTO_TEST_CASE(key_io_invalid)
{
    UniValue tests = read_json(json_tests::key_io_invalid); // Negative testcases
    CKey privkey;
    CTxDestination destination;

    for (unsigned int idx = 0; idx < tests.size(); idx++) {
        const UniValue& test = tests[idx];
        std::string strTest = test.write();
        if (test.size() < 1) // Allow for extra stuff (useful for comments)
        {
            BOOST_ERROR("Bad test: " << strTest);
            continue;
        }
        std::string exp_base58string = test[0].get_str();

        // must be invalid as public and as private key
        for (const auto& chain : {ChainType::MAIN, ChainType::TESTNET, ChainType::SIGNET, ChainType::REGTEST}) {
            SelectParams(chain);
            destination = DecodeDestination(exp_base58string);
            BOOST_CHECK_MESSAGE(!IsValidDestination(destination), "IsValid pubkey in mainnet:" + strTest);
            privkey = DecodeSecret(exp_base58string);
            BOOST_CHECK_MESSAGE(!privkey.IsValid(), "IsValid privkey in mainnet:" + strTest);
        }
    }
}

BOOST_AUTO_TEST_SUITE_END()
