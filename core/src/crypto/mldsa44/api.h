#ifndef PQCLEAN_MLDSA44_CLEAN_API_H
#define PQCLEAN_MLDSA44_CLEAN_API_H
/* BI3LYX: reduced API. Randomness is always supplied by the caller
 * (no randombytes() dependency), see doc/bi3-qs.md. */
#include <stddef.h>
#include <stdint.h>

#ifndef PQCLEAN_MLDSA44_CLEAN_CRYPTO_PUBLICKEYBYTES
#define PQCLEAN_MLDSA44_CLEAN_CRYPTO_PUBLICKEYBYTES 1312
#endif
#ifndef PQCLEAN_MLDSA44_CLEAN_CRYPTO_SECRETKEYBYTES
#define PQCLEAN_MLDSA44_CLEAN_CRYPTO_SECRETKEYBYTES 2560
#endif
#ifndef PQCLEAN_MLDSA44_CLEAN_CRYPTO_BYTES
#define PQCLEAN_MLDSA44_CLEAN_CRYPTO_BYTES 2420
#endif
#define PQCLEAN_MLDSA44_CLEAN_CRYPTO_SEEDBYTES 32
#define PQCLEAN_MLDSA44_CLEAN_CRYPTO_RNDBYTES 32
#define PQCLEAN_MLDSA44_CLEAN_CRYPTO_ALGNAME "ML-DSA-44"

#ifdef __cplusplus
extern "C" {
#endif

/* FIPS 204 ML-DSA.KeyGen_internal(seed), seed = 32 bytes. Returns 0. */
int PQCLEAN_MLDSA44_CLEAN_crypto_sign_keypair_from_seed(uint8_t *pk, uint8_t *sk, const uint8_t *seed);

/* FIPS 204 ML-DSA.Sign (pure, with context), rnd = 32 bytes (hedged) or all-zero (deterministic). */
int PQCLEAN_MLDSA44_CLEAN_crypto_sign_signature_ctx(uint8_t *sig, size_t *siglen,
        const uint8_t *m, size_t mlen,
        const uint8_t *ctx, size_t ctxlen,
        const uint8_t *sk, const uint8_t *rnd);

/* FIPS 204 ML-DSA.Verify (pure, with context). Returns 0 iff valid. */
int PQCLEAN_MLDSA44_CLEAN_crypto_sign_verify_ctx(const uint8_t *sig, size_t siglen,
        const uint8_t *m, size_t mlen,
        const uint8_t *ctx, size_t ctxlen,
        const uint8_t *pk);

#ifdef __cplusplus
}
#endif
#endif
