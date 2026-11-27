# BI3LYX Wallet Experimental — Android

This Cordova app calls the shared `wallet-light-core` runtime through the
local Node.js Mobile bridge. It supports 24-word BIP39 create/restore, BIP84
receive address display, AES-GCM encrypted backups in app-private storage,
manual multi-peer BIP157/BIP158 sync, verified balance/history, transaction
preparation, explicit confirmation, local signing and P2P relay.

**Experimental; do not use Mainnet funds.** The only compiled Mainnet filter
checkpoint is Genesis, so scanning and verified balances beyond Genesis are
blocked. Use Regtest. Peer endpoints and operator labels are configured by
the user; labels do not establish independent operators. Unconfirmed balances
and mempool fee estimates are unavailable. Signed-but-unsent transactions
are persisted in encrypted local sync state and can be retried after restart.
A successful socket write does not prove peer acceptance; confirmation is
reported only after verified block scanning. This is not a full-node consensus
validator or a Mainnet-ready wallet.

Recovery phrases are not sent over the network. The Node.js Mobile bridge
does not redirect stdout/stderr to logcat. JavaScript memory cannot be
reliably zeroized. A local AES-GCM/Scrypt-encrypted wallet vault is saved in
the app-private directory using a password of at least 12 characters; the
wallet can be locked manually or when the app is backgrounded. This does not
use Android Keystore or biometric protection and is not a hardware-security
guarantee. Backups also require a password of at least 12 characters.

## Install and test

The debug APK is `dist/bi3lyx-wallet-0.1.0-debug-local-vault.apk`. It is signed
with the standard Android debug key (for testing, not release distribution),
targets Android API 36, has minimum API 24, and includes ARM64, ARMv7, x86
and x86-64 native libraries.

```sh
adb install -r dist/bi3lyx-wallet-0.1.0-debug-local-vault.apk
```

Create a wallet or restore its phrase / encrypted backup. For Regtest, enter
two reachable P2P endpoints and trusted checkpoints from the local test chain,
then synchronize. Review the displayed recipient, amount and fee and confirm
before the local signer runs. The APK was built, alignment-checked and
signature-verified, but was not installed or run because no Android device
or emulator was connected.

The isolated end-to-end harness at
`wallet-light-core/integration/p2p-regtest.js` exercises shared-runtime
creation/restoration, verified filter sync, send, relay, block confirmation
and encrypted restart against two local Regtest nodes. It does not execute the
Android UI on a device.

## Build

Install a JDK, Android SDK/NDK and Gradle compatible with Cordova Android 15.
The build in this workspace used a local SDK/JDK/Gradle toolchain and ran:

```sh
gradle -p platforms/android app:assembleDebug
```

The APK output is under
`platforms/android/app/build/outputs/apk/debug/app-debug.apk`. `npm test`
runs the Android service tests. `cordova build android` may need its Gradle
distribution download to be reachable; the direct local-Gradle build avoids
that wrapper bootstrap step.
