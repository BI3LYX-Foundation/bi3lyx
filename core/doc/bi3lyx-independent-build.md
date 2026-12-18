# BI3LYX Core: independent build and verification

This guide covers building the BI3LYX Core full node (`bi3lyx-node`) for
Mainnet. It is not a release attestation, and it does not certify the
experimental DNS Seed or wallet applications.

## Current verification status

The checkout examined for this guide is branch
`bi3lyx-mainnet-genesis-asert`, at commit
`a9af239e9477d8280d6ca4ab72ca258ffaaf8a71`. It has no configured Git remote,
no tags, an unsigned HEAD commit, and a dirty worktree containing both tracked
and untracked changes. Consequently, this checkout cannot currently be
authenticated as a public release or reproduced from a clean public source
revision. Do not treat its existing binaries or the local checksum manifest
as official release artifacts.

No BI3LYX source-download URL, official release-signing key/fingerprint, or
signed release tag was found in the repository state examined. An independent
developer must obtain these values from an authenticated BI3LYX release
announcement before trusting a source download or binary.

## Verified consensus and wallet parameters

The examined source defines these implementation facts:

| Item | Mainnet | Testnet/Testnet4 | Regtest |
|---|---|---|---|
| Initial block subsidy | 50 BI3 | 50 BI3 in the inherited parameter model | 50 BI3 |
| Subsidy halving interval | 210,000 blocks | 210,000 blocks | 150 blocks |
| Coinbase maturity | 100 blocks | 100 blocks | 100 blocks |
| ASERT anchor height | 21 (half-life 2 days) | Not the Mainnet ASERT policy | No Mainnet ASERT policy |
| ASERT re-anchor | Above block 1500, half-life 12 hours (see `asert-reanchor.md`) | None | None |

Coinbase maturity means a coinbase output becomes spendable after 100
confirmations. Interfaces must distinguish immature, untrusted/pending, and
trusted funds. These values describe the source and tests; they are not a claim
that every public Mainnet block or peer state has been independently observed.

## Repository map and scope

- `src/`, `CMakeLists.txt`, and `depends/` contain the Core implementation and
  build system. Mainnet parameters are selected in the chain-parameter code;
  building the executable does not create a separate consensus configuration.
- `src/test/` contains unit tests; `test/functional/` contains functional
  tests.
- `contrib/bi3lyx-dnsseed/` is a separate Go service and is not required to
  build or run a Core node.
- `wallet-light-core/`, `wallet-light-app/`, `wallet-android/`, and `wallet-ui/`
  are separate wallet work. Their experimental or platform-specific status
  is described in `doc/bi3lyx-wallet.md`; a Core build does not release or
  validate those applications.

## Source authenticity

When BI3LYX publishes an official source URL, signed release tag, and public
signing-key fingerprint through authenticated channels:

1. Obtain the signing key independently and verify its fingerprint through a
   second authenticated channel. Do not infer or substitute a Bitcoin Core
   signing key.
2. Clone the published BI3LYX source repository and check out the published
   release tag:

   ```sh
   git clone "$BI3LYX_SOURCE_URL" bi3lyx
   cd bi3lyx
   git checkout --detach "$BI3LYX_RELEASE_TAG"
   git verify-tag "$BI3LYX_RELEASE_TAG"
   git status --porcelain
   ```

3. Continue only if the tag signature verifies to the independently confirmed
   BI3LYX key and `git status --porcelain` is empty. Record the tag, commit
   hash, and key fingerprint with the build record.

These are future-release instructions: the required URL, tag, and official
key are not available in the checkout described above. A Git commit hash by
itself identifies content but does not authenticate its publisher.

## Toolchain and dependencies

The inherited `doc/dependencies.md` and `doc/build-unix.md` state these
baseline requirements. They are repository documentation, not a separately
approved BI3LYX release toolchain policy:

| Component | Documented baseline | Notes |
|---|---:|---|
| GCC | 12.1 or newer | Clang 17+ is also listed by `doc/dependencies.md`. |
| CMake | 3.22 or newer | Used by the Core build. |
| Boost | 1.74 or newer | Required build dependency. |
| Python | 3.10 or newer | Used by build/test tooling. |
| glibc | 2.31 or newer | Documented runtime baseline for Linux. |
| SQLite | 3.7.17 or newer | Only required for a wallet-enabled build. |
| Qt | 6.2 or newer | Only required for the GUI; QR encoding has additional dependencies. |
| OpenSSL | 3.0 or newer | Required on Unix by the BI3LYX checkpoint service in this checkout. |
| Git | No BI3LYX minimum published | Needed to obtain and identify source revisions. |
| GnuPG | No BI3LYX minimum published | Needed to verify signed tags and release manifests. |
| `sha256sum` | No BI3LYX minimum published | Coreutils tool used to verify artifact hashes. |

The observed local host had GCC/G++ 14.2.0, CMake 3.31.6, Boost
`1.83.0.2+b2`, Python 3.13.5, SQLite `3.46.1-7+deb13u2`, and glibc 2.41.
Release-verification tools observed were Git 2.47.3, GnuPG 2.4.7, GNU
coreutils 9.7, and GNU Make 4.4.1. These are observations, not a pinned or
approved release environment. The existing CMake cache records
`RelWithDebInfo`, GUI disabled, wallet enabled, tests enabled, and ZMQ disabled.
No new Core build was run for this documentation change.

The DNS Seed and wallet applications have separate toolchains. The DNS Seed
module declares Go 1.12 and its README records earlier tests with Go 1.27.4;
Go is not installed on the current host, so that component was not rebuilt or
retested here. Node.js 22.23.4 and npm 10.9.9 are installed, but are not Core
build dependencies and no wallet application build was run.

For a minimal headless node build, install the required packages for the
chosen distribution as listed in `doc/build-unix.md`. On Debian/Ubuntu the
documented package set is `build-essential cmake python3 libboost-dev`.
Add `libsqlite3-dev` for a wallet-enabled build and `libssl-dev` (OpenSSL 3.0
or newer) for the BI3LYX checkpoint service; add the Qt and QR-code dependencies
only for the GUI. Check the actual installed versions against the baseline
above. The exact dependency revisions are not currently pinned in a BI3LYX
release lockfile.

## Build and test a clean Mainnet-capable node

From the verified, clean release checkout:

```sh
cmake -S . -B build-mainnet \
  -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_GUI=OFF \
  -DENABLE_WALLET=OFF \
  -DBUILD_TESTS=ON \
  -DENABLE_IPC=OFF \
  -DWITH_ZMQ=OFF
cmake --build build-mainnet --parallel 2
ctest --test-dir build-mainnet --output-on-failure
build-mainnet/bin/test_bitcoin \
  --run_test=pow_tests/bi3lyx_mainnet_genesis \
  --log_level=nothing --report_level=detailed
build-mainnet/bin/bi3lyx-node -version
```

`ENABLE_WALLET=OFF` omits SQLite and does not prevent P2P node operation.
`BUILD_GUI=OFF` avoids desktop UI dependencies. A successful build or unit test
does not attest the release source, establish a reproducible build, or prove
that a node has synchronized with Mainnet.

The repository includes Guix-related release scripts inherited from Bitcoin
Core. They have not been independently qualified here as a BI3LYX release
process. Do not claim bit-for-bit reproducibility until the exact BI3LYX
source revision, build inputs, outputs, and independent builder attestations
are recorded and verified.

## Prepare a SHA-256 manifest and verify artifacts

`contrib/release/SHA256SUMS.local-unreleased` fingerprints the pre-existing
local `bi3lyx-node` binary. Check it from the repository root with:

```sh
sha256sum -c contrib/release/SHA256SUMS.local-unreleased
```

That file is a local integrity fingerprint only: the binary's build
provenance and relationship to the current source tree are unverified. A
checksum proves equality with the listed digest, not who produced the file.
Do not distribute it as an official release.

For a future release, generate a fresh `SHA256SUMS` from the exact published
artifact set, publish it with the signed release tag and a detached signature
made by an approved release key, and have independent builders verify both
the signature and every artifact hash. A consumer should:

```sh
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum -c SHA256SUMS
```

The official signing key and fingerprint must first be authenticated
independently. For stronger reproducibility evidence, at least two independent
builders should build the same signed source revision in documented,
equivalent environments, compare output hashes, and publish their signed
attestations. DNS, P2P peer count, or matching unsigned checksums are not
substitutes for release-signature verification.

## Run a node without Contabo or Webdock

Mainnet's `vSeeds` and `vFixedSeeds` lists are empty in the examined source.
Thus, a fresh node does not have an automatic peer-discovery source. The
operator needs an independently obtained and approved BI3LYX Mainnet P2P peer
address. No peer address is supplied or implied by this guide. Without one,
the node may start locally but cannot discover or synchronize with the
network.

After verifying the source and build, create a dedicated data directory and
provide an approved peer address:

```sh
install -d -m 700 "$HOME/.bi3lyx-mainnet"
: "${BI3LYX_BOOTSTRAP:?Set this to an independently approved BI3LYX Mainnet peer IP}"
build-mainnet/bin/bi3lyx-node \
  -datadir="$HOME/.bi3lyx-mainnet" \
  -printtoconsole \
  "-addnode=${BI3LYX_BOOTSTRAP}:19333"
```

The command runs the node in the foreground and uses P2P port `19333`. It
does not enable RPC. Do not expose RPC publicly. Do not use a Regtest address
as a Mainnet peer. This procedure has not been run as part of this work.

## Release blockers

- No authenticated public source location, signed BI3LYX release tag, or
  official release-signing key/fingerprint is configured or documented.
- The current source checkout is dirty and has no Git remote; it is not a
  clean, externally verifiable release snapshot.
- The local binary fingerprint has unknown provenance. No release binary
  was rebuilt or tested in this work.
- Mainnet has no configured DNS or fixed seeds. An independently approved
  peer is required for a new node to synchronize; public peer-discovery
  infrastructure is not part of this build guide.
- The documented toolchain minimums are inherited, and the repository does
  not yet pin the full release dependency environment or provide verified
  BI3LYX independent-build attestations.
