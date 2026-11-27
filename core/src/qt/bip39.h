// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or https://opensource.org/license/mit/.

#ifndef BITCOIN_QT_BIP39_H
#define BITCOIN_QT_BIP39_H

#include <support/allocators/secure.h>
#include <util/result.h>

#include <QString>

#include <span>
#include <vector>

namespace wallet::bip39 {

using SecureBytes = std::vector<unsigned char, secure_allocator<unsigned char>>;

//! Convert valid BIP39 entropy to an English mnemonic.
util::Result<QString> EntropyToMnemonic(std::span<const unsigned char> entropy);

//! Generate a 24-word English mnemonic using the system cryptographic RNG.
util::Result<QString> GenerateMnemonic24();

//! Validate an English BIP39 mnemonic and recover its entropy.
util::Result<SecureBytes> MnemonicToEntropy(const QString& mnemonic);

//! Validate and derive the 64-byte BIP39 seed. Text is normalized using NFKD.
util::Result<SecureBytes> MnemonicToSeed(const QString& mnemonic, const QString& passphrase);

} // namespace wallet::bip39

#endif // BITCOIN_QT_BIP39_H
