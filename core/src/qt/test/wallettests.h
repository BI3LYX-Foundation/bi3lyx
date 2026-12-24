// Copyright (c) 2017-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#ifndef BITCOIN_QT_TEST_WALLETTESTS_H
#define BITCOIN_QT_TEST_WALLETTESTS_H

#include <QObject>
#include <QTest>

namespace interfaces {
class Node;
} // namespace interfaces

class WalletTests : public QObject
{
 public:
    explicit WalletTests(interfaces::Node& node) : m_node(node) {}
    interfaces::Node& m_node;

    Q_OBJECT

private Q_SLOTS:
    void monetaryUnitTests();
    void createWalletDefaultsToEncryption();
    void encryptExistingWalletWarnsAboutRecoveryPhrase();
    void bip39WalletDefaultsToDisabled();
    void bip39WalletMasksPassphraseAndClearsSecrets();
    void bip39Converts256BitEntropyTo24Words();
    void bip39ValidatesChecksumAndWords();
    void bip39DerivesPublishedSeedVector();
    void bip39NormalizesUnicodePassphrase();
    void walletTests();
    void bi3qsReceiveButton();
};

#endif // BITCOIN_QT_TEST_WALLETTESTS_H
