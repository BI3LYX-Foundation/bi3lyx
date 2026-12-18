/* BI3-QS micro-benchmark: ML-DSA-44 keygen/sign/verify (BI3LYX vendored PQClean code)
 * and secp256k1 compact ECDSA verify, i.e. the two signature checks of one BI3-QS input.
 * Single thread, wall clock (CLOCK_MONOTONIC), median of N runs. */
#define _POSIX_C_SOURCE 199309L
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <time.h>
#include "api.h"
#include <secp256k1.h>

static double now_us(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e6 + t.tv_nsec / 1e3; }
static int cmp(const void *a, const void *b) { double x = *(const double *)a, y = *(const double *)b; return (x > y) - (x < y); }
static double median(double *v, int n) { qsort(v, n, sizeof *v, cmp); return v[n / 2]; }

#define N 3000
static double t[N];

int main(void) {
    uint8_t seed[32], pk[1312], sk[2560], sig[2420], msg[32], rnd[32];
    const uint8_t ctx[] = "BI3LYX-QS-v2";
    size_t siglen;
    for (int i = 0; i < 32; i++) { seed[i] = (uint8_t)i; msg[i] = (uint8_t)(255 - i); rnd[i] = (uint8_t)(7 * i); }

    for (int i = 0; i < N; i++) { seed[0] = (uint8_t)i; double a = now_us(); PQCLEAN_MLDSA44_CLEAN_crypto_sign_keypair_from_seed(pk, sk, seed); t[i] = now_us() - a; }
    double kg = median(t, N);
    for (int i = 0; i < N; i++) { rnd[0] = (uint8_t)i; double a = now_us(); PQCLEAN_MLDSA44_CLEAN_crypto_sign_signature_ctx(sig, &siglen, msg, 32, ctx, 12, sk, rnd); t[i] = now_us() - a; }
    double sg = median(t, N);
    int bad = 0;
    for (int i = 0; i < N; i++) { double a = now_us(); bad |= PQCLEAN_MLDSA44_CLEAN_crypto_sign_verify_ctx(sig, siglen, msg, 32, ctx, 12, pk); t[i] = now_us() - a; }
    double vf = median(t, N);

    secp256k1_context *c = secp256k1_context_create(SECP256K1_CONTEXT_NONE);
    uint8_t esk[32]; for (int i = 0; i < 32; i++) esk[i] = (uint8_t)(i + 1);
    secp256k1_pubkey epk; secp256k1_ecdsa_signature es;
    if (!secp256k1_ec_pubkey_create(c, &epk, esk)) return 2;
    secp256k1_ecdsa_sign(c, &es, msg, esk, NULL, NULL);
    uint8_t comp[64], pk33[33]; size_t l33 = 33;
    secp256k1_ecdsa_signature_serialize_compact(c, comp, &es);
    secp256k1_ec_pubkey_serialize(c, pk33, &l33, &epk, SECP256K1_EC_COMPRESSED);
    for (int i = 0; i < N; i++) {
        double a = now_us();
        secp256k1_ecdsa_signature s2; secp256k1_pubkey p2;
        secp256k1_ecdsa_signature_parse_compact(c, &s2, comp);
        bad |= !secp256k1_ec_pubkey_parse(c, &p2, pk33, 33);
        bad |= !secp256k1_ecdsa_verify(c, &s2, msg, &p2);
        t[i] = now_us() - a;
    }
    double ev = median(t, N);
    secp256k1_context_destroy(c);

    printf("runs per measure     : %d (median, 1 thread)\n", N);
    printf("ML-DSA-44 keygen     : %8.1f us\n", kg);
    printf("ML-DSA-44 sign       : %8.1f us\n", sg);
    printf("ML-DSA-44 verify     : %8.1f us\n", vf);
    printf("ECDSA compact verify : %8.1f us\n", ev);
    printf("one BI3-QS input     : %8.1f us (ML-DSA + ECDSA verify)\n", vf + ev);
    printf("1,000 inputs, 1 core : %8.0f ms (about one full block of BI3-QS inputs)\n", 1000 * (vf + ev) / 1000);
    printf("all signatures valid : %s\n", bad ? "NO" : "yes");
    return bad;
}
