# Changelog

This repository is based on Bitcoin Core 32.1.0 and has independent BI3LYX
integration changes.

## Candidate - 2026-11-26

### BI3LYX integration

- Mainnet Genesis and ASERT integration
- BI3LYX network identity and P2P changes
- Mainnet and Regtest mining coverage
- Bitcoin-compatible SegWit wallet integration
- BI3LYX checkpoint and bootstrap source components
- Functional and unit tests for Genesis, mining, P2P and wallet behavior

### Known limitations

- No authenticated public source URL or signed release tag
- No BI3LYX release-signing key established in a public trust process
- No fixed seeds or DNS seed is verified for automatic peer discovery
- Fresh source build still requires the documented native toolchain
- Existing binaries and Debian previews are not official releases
