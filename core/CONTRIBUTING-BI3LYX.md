# Contributing to BI3LYX Core

BI3LYX Core inherits Bitcoin Core's build and test practices. Preserve upstream
licensing notices and do not infer ownership from a commit or filename.

## Before a change

- isolate a reproducible issue;
- preserve consensus compatibility unless the change is explicitly approved;
- add focused unit or functional coverage;
- document Mainnet, testnet and Regtest behavior separately;
- never add real secrets or wallet data to fixtures.

## Validation

```sh
cmake -S . -B build \
  -DBUILD_GUI=OFF \
  -DBUILD_TESTS=ON \
  -DENABLE_IPC=OFF \
  -DENABLE_WALLET=OFF
cmake --build build --parallel 2
ctest --test-dir build --output-on-failure
```

GUI and wallet builds require the additional dependencies described by
`doc/build-unix.md` and `doc/bi3lyx-independent-build.md`.
