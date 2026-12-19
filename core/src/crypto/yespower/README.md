# yespower 1.0.1 (vendored)

Proof of work for BI3LYX blocks from `consensus.YespowerHeight` on (see `doc/yespower.md`).

- Source: https://www.openwall.com/yespower/yespower-1.0.1.tar.gz
- SHA-256 of the tarball: `0e1eb612e3fa23a0b19aa5bbe944000b501b17d8bbb38cfa383a1f4376ead029`
- Signature `yespower-1.0.1.tar.gz.sign` verified with the Openwall offline signing key
  `297A D21C F86C 9480 8152  0C18 05C0 27FD 4BDC 136E`.
- License: BSD 2-clause style, see the header of each file
  (Copyright 2009 Colin Percival, 2012-2019 Alexander Peslyak).

Files are copied unmodified: `yespower.h`, `yespower-opt.c`, `yespower-platform.c`,
`sha256.c`, `sha256.h`, `sysendian.h`, `insecure_memzero.h`.
Only `yespower-opt.c` and `sha256.c` are compiled (`yespower-opt.c` includes
`yespower-platform.c`).

BI3LYX parameters (`crypto/yespower_bi3lyx.cpp`): yespower 1.0, N = 2048, r = 32,
personalization string `BI3LYX`.
