// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#ifndef BITCOIN_BI3QS_KEYS_H
#define BITCOIN_BI3QS_KEYS_H

#include <crypto/mldsa44.h>
#include <key.h>
#include <pubkey.h>
#include <script/script.h>
#include <uint256.h>

#include <array>
#include <span>
#include <vector>

/** BI3-QS key material derived from one 32-byte secret S (doc/bi3-qs.md, "Dérivation"):
 *    ecdsa secret = TaggedHash("BI3QS/ECDSA-key", S)
 *    mldsa seed   = TaggedHash("BI3QS/MLDSA-seed", S)
 *  In descriptor wallets, S is the private key of the bi3qs() key expression at the given index. */
struct BI3QSKeys {
    CKey ecdsa_key;
    CPubKey ecdsa_pubkey;
    std::array<unsigned char, mldsa44::PUBKEY_SIZE> mldsa_pubkey{};
    std::array<unsigned char, mldsa44::SECKEY_SIZE> mldsa_seckey{};
    uint256 program;

    BI3QSKeys() = default;
    BI3QSKeys(const BI3QSKeys&) = delete;
    BI3QSKeys& operator=(const BI3QSKeys&) = delete;
    ~BI3QSKeys();

    CScript ScriptPubKey() const;
};

/** Derive everything from S. Returns false only if the derived ECDSA scalar is invalid (~2^-128). */
bool DeriveBI3QSKeys(std::span<const unsigned char> secret32, BI3QSKeys& out);

/** Sign `msg` (bi3qs::ComputeMessage output) with both halves; returns the 4-item witness stack.
 *  `rnd` feeds ML-DSA hedged signing. Both signatures are verified before returning. */
bool SignBI3QS(const BI3QSKeys& keys, const uint256& msg, std::span<const unsigned char, mldsa44::RND_SIZE> rnd, std::vector<std::vector<unsigned char>>& stack);

#endif // BITCOIN_BI3QS_KEYS_H
