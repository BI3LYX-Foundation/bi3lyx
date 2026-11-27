# Changelog

All notable public-source changes in this candidate should be recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
where practical.

## Candidate - 2026-11-26

### Added

- 24-word BIP39 mnemonic creation/restoration
- BIP44 account derivation for proposed coin type `20261109`
- BIP84 restoration support
- Sequential account discovery and persisted selection
- AES-GCM wallet backups and encrypted local sync state
- Desktop, Android and shared UI components
- Regtest P2P synchronization and signing tests

### Known limitations

- Not Mainnet-ready
- Mainnet compact-filter sync stops at Genesis
- No independent security audit
- No confirmed public license or rights-holder chain
- Android UI device testing is limited
