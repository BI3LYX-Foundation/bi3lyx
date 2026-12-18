# BI3-QS signature benchmark

Measures the cost of the two signature checks in one BI3-QS input:

- ML-DSA-44 key generation, signing and verification, using the code in
  `src/crypto/mldsa44/` (PQClean "clean" ML-DSA-44 with the BI3LYX changes listed
  in `doc/bi3-qs.md`), with the context string `BI3LYX-QS-v2`;
- secp256k1 compact ECDSA verification, using the bundled `libsecp256k1`.

Each figure is the median of 3,000 runs, measured on one thread with
`CLOCK_MONOTONIC`. The program exits with a non-zero status if a signature
fails to verify.

## Build and run

From the `core/` folder, after a normal CMake build in `build/`:

```sh
gcc -O2 -std=c11 \
  -Isrc/crypto/mldsa44 -Isrc/secp256k1/include \
  contrib/bi3qs-bench/bench_bi3qs.c src/crypto/mldsa44/*.c \
  build/src/secp256k1/lib/libsecp256k1.a \
  -o bench_bi3qs
./bench_bi3qs
```

Change `build/` if your build folder has another name.

## Reference results

Measured in December 2026 on a VPS with 8 vCPU (AMD EPYC), Debian 13,
GCC with `-O2`, BI3LYX Core 1.1.0. Ranges cover three separate runs.

| Operation | Median |
|---|---|
| ML-DSA-44 key generation | ~163 µs |
| ML-DSA-44 signing | ~656 µs |
| ML-DSA-44 verification | 175–193 µs |
| ECDSA compact verification | 54–58 µs |
| One BI3-QS input (both checks) | 230–250 µs |

A BI3-QS input weighs about 4,000 weight units, so a 4,000,000 WU block holds
about 1,000 of them. Checking all of them on one core takes about 0.25 s;
the node spreads script checks over several threads.

Results depend on the CPU, the compiler and the machine load. Please publish
your own figures with the hardware and compiler you used.
