# ML-DSA-44 (vendored)

Source: PQClean, `crypto_sign/ml-dsa-44/clean` + `common/fips202.{c,h}`,
commit 0586a824fc0d49df0b6b6e9179d8d15d06d0974f (2026-08-04). License: CC0 (see LICENSE).

BI3LYX modifications (keep this list up to date when updating the vendored copy):
- sign.c: `crypto_sign_keypair` -> `crypto_sign_keypair_from_seed(pk, sk, seed)` (FIPS 204 KeyGen_internal);
  `crypto_sign_signature_ctx` takes caller-supplied 32-byte `rnd`; `randombytes()` removed;
  unused wrappers (`crypto_sign`, `crypto_sign_open`, non-ctx variants) removed.
- api.h / sign.h: reduced to the three functions above.
- fips202.h: all exported Keccak symbols prefixed with `BI3QS_` via macros.
No change to the arithmetic, packing, sampling or verification code.
See doc/bi3-qs.md for the cross-check against OpenSSL 3.5.
