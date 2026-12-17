// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <bi3qs_keys.h>

#include <hash.h>
#include <script/bi3qs.h>
#include <support/cleanse.h>

#include <string>

static uint256 TaggedSecretHash(const std::string& tag, std::span<const unsigned char> secret)
{
    HashWriter hasher{TaggedHash(tag)};
    hasher.write(std::as_bytes(secret));
    return hasher.GetSHA256();
}

BI3QSKeys::~BI3QSKeys()
{
    memory_cleanse(mldsa_seckey.data(), mldsa_seckey.size());
}

CScript BI3QSKeys::ScriptPubKey() const
{
    return CScript() << OP_2 << std::vector<unsigned char>(program.begin(), program.end());
}

bool DeriveBI3QSKeys(std::span<const unsigned char> secret32, BI3QSKeys& out)
{
    if (secret32.size() != 32) return false;
    uint256 ecdsa_secret{TaggedSecretHash("BI3QS/ECDSA-key", secret32)};
    uint256 mldsa_seed{TaggedSecretHash("BI3QS/MLDSA-seed", secret32)};
    out.ecdsa_key.Set(ecdsa_secret.begin(), ecdsa_secret.end(), /*fCompressedIn=*/true);
    memory_cleanse(ecdsa_secret.begin(), ecdsa_secret.size());
    if (!out.ecdsa_key.IsValid()) {
        memory_cleanse(mldsa_seed.begin(), mldsa_seed.size());
        return false;
    }
    out.ecdsa_pubkey = out.ecdsa_key.GetPubKey();
    mldsa44::KeyGen(std::span<const unsigned char, 32>{mldsa_seed.begin(), 32}, out.mldsa_pubkey, out.mldsa_seckey);
    memory_cleanse(mldsa_seed.begin(), mldsa_seed.size());
    out.program = bi3qs::ComputeCommitment(out.ecdsa_pubkey, out.mldsa_pubkey);
    return true;
}

bool SignBI3QS(const BI3QSKeys& keys, const uint256& msg, std::span<const unsigned char, mldsa44::RND_SIZE> rnd, std::vector<std::vector<unsigned char>>& stack)
{
    std::vector<unsigned char> ecdsa_sig;
    if (!keys.ecdsa_key.SignECDSACompact(msg, ecdsa_sig)) return false;
    std::vector<unsigned char> mldsa_sig(mldsa44::SIGNATURE_SIZE);
    if (!mldsa44::Sign(std::span<unsigned char, mldsa44::SIGNATURE_SIZE>{mldsa_sig.data(), mldsa44::SIGNATURE_SIZE}, msg, bi3qs::MLDSAContext(), keys.mldsa_seckey, rnd)) return false;
    // Self-check before releasing anything.
    if (!mldsa44::Verify(mldsa_sig, msg, bi3qs::MLDSAContext(), keys.mldsa_pubkey)) return false;
    if (!keys.ecdsa_pubkey.VerifyECDSACompactLowS(msg, ecdsa_sig)) return false;
    stack = {std::move(ecdsa_sig), std::move(mldsa_sig),
             std::vector<unsigned char>(keys.ecdsa_pubkey.begin(), keys.ecdsa_pubkey.end()),
             std::vector<unsigned char>(keys.mldsa_pubkey.begin(), keys.mldsa_pubkey.end())};
    return true;
}
