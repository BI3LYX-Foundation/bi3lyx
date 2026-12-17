// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#ifndef BITCOIN_CRYPTO_MLDSA44_H
#define BITCOIN_CRYPTO_MLDSA44_H

#include <cstddef>
#include <cstdint>
#include <span>

/** ML-DSA-44 (NIST FIPS 204, security category 2), pure mode with context string.
 *  Backed by the vendored PQClean "clean" implementation in src/crypto/mldsa44/.
 *  Randomness is never drawn internally: key generation takes a 32-byte seed and
 *  signing takes 32 bytes of caller-supplied randomness (all-zero = deterministic). */
namespace mldsa44 {
inline constexpr size_t PUBKEY_SIZE{1312};
inline constexpr size_t SECKEY_SIZE{2560};
inline constexpr size_t SIGNATURE_SIZE{2420};
inline constexpr size_t SEED_SIZE{32};
inline constexpr size_t RND_SIZE{32};
inline constexpr size_t MAX_CONTEXT_SIZE{255};

/** FIPS 204 ML-DSA.KeyGen_internal(seed). Deterministic. */
void KeyGen(std::span<const unsigned char, SEED_SIZE> seed,
            std::span<unsigned char, PUBKEY_SIZE> pubkey,
            std::span<unsigned char, SECKEY_SIZE> seckey);

/** FIPS 204 ML-DSA.Sign. Returns false only if ctx is longer than 255 bytes. */
bool Sign(std::span<unsigned char, SIGNATURE_SIZE> sig,
          std::span<const unsigned char> msg,
          std::span<const unsigned char> ctx,
          std::span<const unsigned char, SECKEY_SIZE> seckey,
          std::span<const unsigned char, RND_SIZE> rnd);

/** FIPS 204 ML-DSA.Verify. Any size mismatch yields false. */
bool Verify(std::span<const unsigned char> sig,
            std::span<const unsigned char> msg,
            std::span<const unsigned char> ctx,
            std::span<const unsigned char> pubkey);
} // namespace mldsa44

#endif // BITCOIN_CRYPTO_MLDSA44_H
