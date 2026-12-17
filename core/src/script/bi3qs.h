// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#ifndef BITCOIN_SCRIPT_BI3QS_H
#define BITCOIN_SCRIPT_BI3QS_H

#include <crypto/mldsa44.h>
#include <uint256.h>

#include <cstddef>
#include <span>
#include <string_view>

class CScript;

/** BI3-QS: hybrid ECDSA(secp256k1) + ML-DSA-44 witness version 2 outputs.
 *  Specification: doc/bi3-qs.md.
 *
 *  scriptPubKey : OP_2 <32-byte program>
 *  program      : TaggedHash("BI3QS/Commit", ecdsa_pubkey(33) || mldsa_pubkey(1312))
 *  witness      : [ecdsa_sig(64) , mldsa_sig(2420) , ecdsa_pubkey(33) , mldsa_pubkey(1312)]
 *  message      : TaggedHash("BI3QS/Sighash", BIP341 key-path sighash with SIGHASH_DEFAULT)
 *  Both signatures must be valid over the same message. */
namespace bi3qs {
inline constexpr int WITNESS_VERSION{2};
inline constexpr size_t PROGRAM_SIZE{32};
inline constexpr size_t WITNESS_STACK_SIZE{4};
inline constexpr size_t ECDSA_SIG_SIZE{64};     //!< compact r||s, low-S, no hashtype byte
inline constexpr size_t ECDSA_PUBKEY_SIZE{33};  //!< compressed secp256k1 point
inline constexpr size_t MLDSA_SIG_SIZE{mldsa44::SIGNATURE_SIZE};
inline constexpr size_t MLDSA_PUBKEY_SIZE{mldsa44::PUBKEY_SIZE};
/** FIPS 204 context string bound into every ML-DSA signature. */
inline constexpr std::string_view MLDSA_CONTEXT{"BI3LYX-QS-v2"};

/** Witness program committing to both public keys. */
uint256 ComputeCommitment(std::span<const unsigned char> ecdsa_pubkey, std::span<const unsigned char> mldsa_pubkey);

/** Domain-separated message signed by both schemes. */
uint256 ComputeMessage(const uint256& bip341_sighash);

std::span<const unsigned char> MLDSAContext();

/** True for OP_2 <32 bytes> (not P2SH-wrapped). */
bool IsBI3QSScript(const CScript& script);
} // namespace bi3qs

#endif // BITCOIN_SCRIPT_BI3QS_H
