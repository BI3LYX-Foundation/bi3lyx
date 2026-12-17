// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <crypto/mldsa44.h>

#include <crypto/mldsa44/api.h>

static_assert(mldsa44::PUBKEY_SIZE == PQCLEAN_MLDSA44_CLEAN_CRYPTO_PUBLICKEYBYTES);
static_assert(mldsa44::SECKEY_SIZE == PQCLEAN_MLDSA44_CLEAN_CRYPTO_SECRETKEYBYTES);
static_assert(mldsa44::SIGNATURE_SIZE == PQCLEAN_MLDSA44_CLEAN_CRYPTO_BYTES);
static_assert(mldsa44::SEED_SIZE == PQCLEAN_MLDSA44_CLEAN_CRYPTO_SEEDBYTES);
static_assert(mldsa44::RND_SIZE == PQCLEAN_MLDSA44_CLEAN_CRYPTO_RNDBYTES);

namespace mldsa44 {

void KeyGen(std::span<const unsigned char, SEED_SIZE> seed,
            std::span<unsigned char, PUBKEY_SIZE> pubkey,
            std::span<unsigned char, SECKEY_SIZE> seckey)
{
    PQCLEAN_MLDSA44_CLEAN_crypto_sign_keypair_from_seed(pubkey.data(), seckey.data(), seed.data());
}

bool Sign(std::span<unsigned char, SIGNATURE_SIZE> sig,
          std::span<const unsigned char> msg,
          std::span<const unsigned char> ctx,
          std::span<const unsigned char, SECKEY_SIZE> seckey,
          std::span<const unsigned char, RND_SIZE> rnd)
{
    if (ctx.size() > MAX_CONTEXT_SIZE) return false;
    size_t siglen{0};
    const int ret{PQCLEAN_MLDSA44_CLEAN_crypto_sign_signature_ctx(sig.data(), &siglen, msg.data(), msg.size(),
                                                                  ctx.data(), ctx.size(), seckey.data(), rnd.data())};
    return ret == 0 && siglen == SIGNATURE_SIZE;
}

bool Verify(std::span<const unsigned char> sig,
            std::span<const unsigned char> msg,
            std::span<const unsigned char> ctx,
            std::span<const unsigned char> pubkey)
{
    if (sig.size() != SIGNATURE_SIZE || pubkey.size() != PUBKEY_SIZE || ctx.size() > MAX_CONTEXT_SIZE) return false;
    return PQCLEAN_MLDSA44_CLEAN_crypto_sign_verify_ctx(sig.data(), sig.size(), msg.data(), msg.size(),
                                                       ctx.data(), ctx.size(), pubkey.data()) == 0;
}

} // namespace mldsa44
