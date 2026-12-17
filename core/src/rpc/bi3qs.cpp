// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

// EXPERIMENTAL BI3-QS RPCs (hybrid ECDSA + ML-DSA-44, witness v2). See doc/bi3-qs.md.
// These commands handle raw secret seeds and are meant for regtest / test networks only.

#include <rpc/register.h> // IWYU pragma: associated

#include <addresstype.h>
#include <coins.h>
#include <core_io.h>
#include <crypto/mldsa44.h>
#include <deploymentstatus.h>
#include <hash.h>
#include <key.h>
#include <key_io.h>
#include <node/coin.h>
#include <node/context.h>
#include <policy/policy.h>
#include <primitives/transaction.h>
#include <random.h>
#include <rpc/rawtransaction_util.h>
#include <rpc/server.h>
#include <rpc/server_util.h>
#include <rpc/util.h>
#include <script/bi3qs.h>
#include <script/interpreter.h>
#include <script/script.h>
#include <support/cleanse.h>
#include <univalue.h>
#include <util/strencodings.h>
#include <validation.h>

#include <array>
#include <map>
#include <vector>

using node::FindCoins;
using node::NodeContext;

namespace {

/** Key material derived from one 32-byte BI3-QS master seed (doc/bi3-qs.md, section "Dérivation"). */
struct BI3QSKeys {
    CKey ecdsa_key;
    std::array<unsigned char, mldsa44::PUBKEY_SIZE> mldsa_pubkey{};
    std::array<unsigned char, mldsa44::SECKEY_SIZE> mldsa_seckey{};
    CPubKey ecdsa_pubkey;
    uint256 program;

    ~BI3QSKeys() { memory_cleanse(mldsa_seckey.data(), mldsa_seckey.size()); }

    CScript ScriptPubKey() const { return CScript() << OP_2 << std::vector<unsigned char>(program.begin(), program.end()); }
};

uint256 TaggedSeedHash(std::string_view tag, std::span<const unsigned char> seed)
{
    HashWriter hasher{TaggedHash(std::string{tag})};
    hasher.write(std::as_bytes(seed));
    return hasher.GetSHA256();
}

bool DeriveBI3QSKeys(std::span<const unsigned char> seed, BI3QSKeys& out)
{
    if (seed.size() != 32) return false;
    uint256 ecdsa_secret{TaggedSeedHash("BI3QS/ECDSA-key", seed)};
    uint256 mldsa_seed{TaggedSeedHash("BI3QS/MLDSA-seed", seed)};
    out.ecdsa_key.Set(ecdsa_secret.begin(), ecdsa_secret.end(), /*fCompressedIn=*/true);
    memory_cleanse(ecdsa_secret.begin(), ecdsa_secret.size());
    if (!out.ecdsa_key.IsValid()) {
        memory_cleanse(mldsa_seed.begin(), mldsa_seed.size());
        return false; // probability ~2^-128
    }
    out.ecdsa_pubkey = out.ecdsa_key.GetPubKey();
    mldsa44::KeyGen(std::span<const unsigned char, 32>{mldsa_seed.begin(), 32}, out.mldsa_pubkey, out.mldsa_seckey);
    memory_cleanse(mldsa_seed.begin(), mldsa_seed.size());
    out.program = bi3qs::ComputeCommitment(out.ecdsa_pubkey, out.mldsa_pubkey);
    return true;
}

void EnsureBI3QSActive(const JSONRPCRequest& request)
{
    ChainstateManager& chainman = EnsureAnyChainman(request.context);
    LOCK(cs_main);
    if (!DeploymentActiveAfter(chainman.ActiveChain().Tip(), chainman, Consensus::DEPLOYMENT_BI3QS)) {
        throw JSONRPCError(RPC_MISC_ERROR, "BI3-QS is not active on this network: witness v2 outputs would not be protected. Refusing.");
    }
}

std::vector<unsigned char> ParseSeed(const UniValue& v, std::string_view name)
{
    std::vector<unsigned char> seed{ParseHexV(v, name)};
    if (seed.size() != 32) throw JSONRPCError(RPC_INVALID_PARAMETER, strprintf("%s must be 32 bytes (64 hex characters)", name));
    return seed;
}

} // namespace

static RPCMethod bi3qs_keygen()
{
    return RPCMethod{
        "bi3qs_keygen",
        "EXPERIMENTAL (regtest). Derive a BI3-QS hybrid ECDSA + ML-DSA-44 key pair and its witness v2 address\n"
        "from a 32-byte master seed (random if omitted). The seed is the ONLY secret: keep it safe.\n",
        {
            {"seed", RPCArg::Type::STR_HEX, RPCArg::Optional::OMITTED, "32-byte master seed (hex). A fresh random seed is generated if omitted."},
        },
        RPCResult{
            RPCResult::Type::OBJ, "", "",
            {
                {RPCResult::Type::STR_HEX, "seed", "the 32-byte master seed (SECRET)"},
                {RPCResult::Type::STR, "address", "the bech32m witness v2 address"},
                {RPCResult::Type::STR_HEX, "scriptPubKey", "OP_2 <32-byte commitment>"},
                {RPCResult::Type::STR_HEX, "ecdsa_pubkey", "33-byte compressed secp256k1 public key"},
                {RPCResult::Type::STR_HEX, "mldsa_pubkey", "1312-byte ML-DSA-44 public key"},
            }},
        RPCExamples{HelpExampleCli("bi3qs_keygen", "") + HelpExampleRpc("bi3qs_keygen", "")},
        [&](const RPCMethod& self, const JSONRPCRequest& request) -> UniValue {
            EnsureBI3QSActive(request);
            std::vector<unsigned char> seed;
            if (request.params[0].isNull()) {
                seed.resize(32);
                GetStrongRandBytes(seed);
            } else {
                seed = ParseSeed(request.params[0], "seed");
            }
            BI3QSKeys keys;
            if (!DeriveBI3QSKeys(seed, keys)) throw JSONRPCError(RPC_INTERNAL_ERROR, "Invalid derived ECDSA key, use another seed");
            UniValue result(UniValue::VOBJ);
            result.pushKV("seed", HexStr(seed));
            result.pushKV("address", EncodeDestination(WitnessUnknown{bi3qs::WITNESS_VERSION, std::vector<unsigned char>(keys.program.begin(), keys.program.end())}));
            result.pushKV("scriptPubKey", HexStr(keys.ScriptPubKey()));
            result.pushKV("ecdsa_pubkey", HexStr(keys.ecdsa_pubkey));
            result.pushKV("mldsa_pubkey", HexStr(keys.mldsa_pubkey));
            memory_cleanse(seed.data(), seed.size());
            return result;
        },
    };
}

static RPCMethod bi3qs_signrawtransaction()
{
    return RPCMethod{
        "bi3qs_signrawtransaction",
        "EXPERIMENTAL (regtest). Sign the BI3-QS (witness v2) inputs of a raw transaction with the given master seeds.\n"
        "Other inputs are left untouched (sign them with the usual commands, in any order).\n"
        "Previous outputs are looked up in the UTXO set and mempool, or taken from prevtxs.\n",
        {
            {"hexstring", RPCArg::Type::STR, RPCArg::Optional::NO, "The transaction hex string"},
            {"seeds", RPCArg::Type::ARR, RPCArg::Optional::NO, "BI3-QS master seeds (hex, 32 bytes each)",
                {
                    {"seed", RPCArg::Type::STR_HEX, RPCArg::Optional::OMITTED, ""},
                },
            },
            {"prevtxs", RPCArg::Type::ARR, RPCArg::Optional::OMITTED, "Previous outputs not yet known to the node",
                {
                    {"", RPCArg::Type::OBJ, RPCArg::Optional::OMITTED, "",
                        {
                            {"txid", RPCArg::Type::STR_HEX, RPCArg::Optional::NO, "The transaction id"},
                            {"vout", RPCArg::Type::NUM, RPCArg::Optional::NO, "The output number"},
                            {"scriptPubKey", RPCArg::Type::STR_HEX, RPCArg::Optional::NO, "output script"},
                            {"amount", RPCArg::Type::AMOUNT, RPCArg::Optional::NO, "the amount spent"},
                        },
                    },
                },
            },
        },
        RPCResult{
            RPCResult::Type::OBJ, "", "",
            {
                {RPCResult::Type::STR_HEX, "hex", "The transaction with BI3-QS witnesses"},
                {RPCResult::Type::NUM, "signed", "Number of BI3-QS inputs signed"},
                {RPCResult::Type::BOOL, "complete", "Whether every input now passes standard script verification"},
            }},
        RPCExamples{HelpExampleCli("bi3qs_signrawtransaction", "\"rawtx\" '[\"seedhex\"]'")},
        [&](const RPCMethod& self, const JSONRPCRequest& request) -> UniValue {
            EnsureBI3QSActive(request);
            CMutableTransaction mtx;
            if (!DecodeHexTx(mtx, request.params[0].get_str())) {
                throw JSONRPCError(RPC_DESERIALIZATION_ERROR, "TX decode failed");
            }

            // Index keys by their scriptPubKey.
            std::map<CScript, std::unique_ptr<BI3QSKeys>> keys_by_spk;
            for (const UniValue& v : request.params[1].get_array().getValues()) {
                std::vector<unsigned char> seed{ParseSeed(v, "seed")};
                auto keys{std::make_unique<BI3QSKeys>()};
                const bool ok{DeriveBI3QSKeys(seed, *keys)};
                memory_cleanse(seed.data(), seed.size());
                if (!ok) throw JSONRPCError(RPC_INVALID_PARAMETER, "Invalid seed");
                keys_by_spk.emplace(keys->ScriptPubKey(), std::move(keys));
            }

            // The BIP341 sighash commits to every spent output, so all of them are required.
            std::map<COutPoint, Coin> coins;
            for (const CTxIn& txin : mtx.vin) coins[txin.prevout];
            NodeContext& node = EnsureAnyNodeContext(request.context);
            FindCoins(node, coins);
            if (!request.params[2].isNull()) {
                for (const UniValue& p : request.params[2].get_array().getValues()) {
                    const UniValue& o = p.get_obj();
                    const COutPoint out{Txid::FromUint256(ParseHashO(o, "txid")), o.find_value("vout").getInt<uint32_t>()};
                    std::vector<unsigned char> spk{ParseHexO(o, "scriptPubKey")};
                    coins[out] = Coin{CTxOut{AmountFromValue(o.find_value("amount")), CScript(spk.begin(), spk.end())}, /*nHeightIn=*/1, /*fCoinBaseIn=*/false};
                }
            }
            std::vector<CTxOut> spent_outputs;
            for (const CTxIn& txin : mtx.vin) {
                const Coin& coin{coins.at(txin.prevout)};
                if (coin.IsSpent()) throw JSONRPCError(RPC_INVALID_PARAMETER, strprintf("Unknown or spent input %s", txin.prevout.ToString()));
                spent_outputs.push_back(coin.out);
            }

            PrecomputedTransactionData txdata;
            txdata.Init(mtx, std::vector<CTxOut>{spent_outputs}, /*force=*/true);

            int signed_count{0};
            for (unsigned int i = 0; i < mtx.vin.size(); ++i) {
                const auto it{keys_by_spk.find(spent_outputs[i].scriptPubKey)};
                if (it == keys_by_spk.end()) continue;
                const BI3QSKeys& keys{*it->second};

                ScriptExecutionData execdata;
                execdata.m_annex_init = true;
                execdata.m_annex_present = false;
                uint256 sighash;
                if (!SignatureHashSchnorr(sighash, execdata, mtx, i, SIGHASH_DEFAULT, SigVersion::TAPROOT, txdata, MissingDataBehavior::FAIL)) {
                    throw JSONRPCError(RPC_INTERNAL_ERROR, "Cannot compute sighash");
                }
                const uint256 msg{bi3qs::ComputeMessage(sighash)};

                std::vector<unsigned char> ecdsa_sig;
                if (!keys.ecdsa_key.SignECDSACompact(msg, ecdsa_sig)) throw JSONRPCError(RPC_INTERNAL_ERROR, "ECDSA signing failed");

                std::vector<unsigned char> mldsa_sig(mldsa44::SIGNATURE_SIZE);
                std::array<unsigned char, mldsa44::RND_SIZE> rnd;
                GetStrongRandBytes(rnd); // hedged signing (FIPS 204 default)
                if (!mldsa44::Sign(std::span<unsigned char, mldsa44::SIGNATURE_SIZE>{mldsa_sig.data(), mldsa44::SIGNATURE_SIZE}, msg, bi3qs::MLDSAContext(), keys.mldsa_seckey, rnd) ||
                    !mldsa44::Verify(mldsa_sig, msg, bi3qs::MLDSAContext(), keys.mldsa_pubkey)) {
                    throw JSONRPCError(RPC_INTERNAL_ERROR, "ML-DSA signing failed");
                }

                mtx.vin[i].scriptWitness.stack = {
                    ecdsa_sig,
                    mldsa_sig,
                    std::vector<unsigned char>(keys.ecdsa_pubkey.begin(), keys.ecdsa_pubkey.end()),
                    std::vector<unsigned char>(keys.mldsa_pubkey.begin(), keys.mldsa_pubkey.end()),
                };
                ++signed_count;
            }

            // Check every input with the standard flags.
            bool complete{true};
            const CTransaction tx_const{mtx};
            PrecomputedTransactionData verify_txdata;
            verify_txdata.Init(tx_const, std::vector<CTxOut>{spent_outputs});
            for (unsigned int i = 0; i < tx_const.vin.size(); ++i) {
                ScriptError serror{SCRIPT_ERR_OK};
                if (!VerifyScript(tx_const.vin[i].scriptSig, spent_outputs[i].scriptPubKey, &tx_const.vin[i].scriptWitness, STANDARD_SCRIPT_VERIFY_FLAGS,
                                  TransactionSignatureChecker(&tx_const, i, spent_outputs[i].nValue, verify_txdata, MissingDataBehavior::FAIL), &serror)) {
                    complete = false;
                }
            }

            UniValue result(UniValue::VOBJ);
            result.pushKV("hex", EncodeHexTx(tx_const));
            result.pushKV("signed", signed_count);
            result.pushKV("complete", complete);
            return result;
        },
    };
}

void RegisterBI3QSRPCCommands(CRPCTable& t)
{
    static const CRPCCommand commands[]{
        {"bi3qs", &bi3qs_keygen},
        {"bi3qs", &bi3qs_signrawtransaction},
    };
    for (const auto& c : commands) {
        t.appendCommand(c.name, &c);
    }
}
