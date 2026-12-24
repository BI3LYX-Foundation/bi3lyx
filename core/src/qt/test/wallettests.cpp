// Copyright (c) 2015-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <qt/test/wallettests.h>
#include <qt/test/util.h>

#include <wallet/coincontrol.h>
#include <interfaces/chain.h>
#include <interfaces/node.h>
#include <key_io.h>
#include <qt/askpassphrasedialog.h>
#include <qt/bip39.h>
#include <qt/bitcoinamountfield.h>
#include <qt/bitcoinunits.h>
#include <qt/clientmodel.h>
#include <qt/coincontroldialog.h>
#include <qt/createwalletdialog.h>
#include <qt/optionsmodel.h>
#include <qt/overviewpage.h>
#include <qt/platformstyle.h>
#include <qt/qvalidatedlineedit.h>
#include <qt/receivecoinsdialog.h>
#include <qt/receiverequestdialog.h>
#include <qt/recentrequeststablemodel.h>
#include <qt/sendcoinsdialog.h>
#include <qt/sendcoinsentry.h>
#include <qt/transactiontablemodel.h>
#include <qt/transactionview.h>
#include <qt/walletmodel.h>
#include <script/solver.h>
#include <test/util/setup_common.h>
#include <util/strencodings.h>
#include <validation.h>
#include <wallet/test/util.h>
#include <wallet/wallet.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <memory>
#include <vector>

#include <QAbstractButton>
#include <QAction>
#include <QApplication>
#include <univalue.h>
#include <rpc/server.h>
#include <QMessageBox>
#include <QComboBox>
#include <QCheckBox>
#include <QClipboard>
#include <QObject>
#include <QPushButton>
#include <QTimer>
#include <QVBoxLayout>
#include <QTextEdit>
#include <QListView>
#include <QDialogButtonBox>
#include <QLineEdit>
#include <QPlainTextEdit>
#include <QRadioButton>
#include <QTreeWidget>

using wallet::AddWallet;
using wallet::CWallet;
using wallet::CreateMockableWalletDatabase;
using wallet::RemoveWallet;
using wallet::WALLET_FLAG_DESCRIPTORS;
using wallet::WALLET_FLAG_DISABLE_PRIVATE_KEYS;
using wallet::WalletContext;
using wallet::WalletDescriptor;
using wallet::WalletRescanReserver;

namespace
{
//! Press "Yes" or "Cancel" buttons in modal send confirmation dialog.
void ConfirmSend(QString* text = nullptr, QMessageBox::StandardButton confirm_type = QMessageBox::Yes)
{
    QTimer::singleShot(0, [text, confirm_type]() {
        for (QWidget* widget : QApplication::topLevelWidgets()) {
            if (widget->inherits("SendConfirmationDialog")) {
                SendConfirmationDialog* dialog = qobject_cast<SendConfirmationDialog*>(widget);
                if (text) *text = dialog->text();
                QAbstractButton* button = dialog->button(confirm_type);
                button->setEnabled(true);
                button->click();
            }
        }
    });
}

//! Send coins to address and return txid.
Txid SendCoins(CWallet& wallet, SendCoinsDialog& sendCoinsDialog, const CTxDestination& address, CAmount amount,
                  QMessageBox::StandardButton confirm_type = QMessageBox::Yes)
{
    QVBoxLayout* entries = sendCoinsDialog.findChild<QVBoxLayout*>("entries");
    SendCoinsEntry* entry = qobject_cast<SendCoinsEntry*>(entries->itemAt(0)->widget());
    entry->findChild<QValidatedLineEdit*>("payTo")->setText(QString::fromStdString(EncodeDestination(address)));
    entry->findChild<BitcoinAmountField*>("payAmount")->setValue(amount);
    Txid txid;
    btcsignals::scoped_connection c(wallet.NotifyTransactionChanged.connect([&txid](const Txid& hash, ChangeType status) {
        if (status == CT_NEW) txid = hash;
    }));
    ConfirmSend(/*text=*/nullptr, confirm_type);
    bool invoked = QMetaObject::invokeMethod(&sendCoinsDialog, "sendButtonClicked", Q_ARG(bool, false));
    assert(invoked);
    return txid;
}

//! Find index of txid in transaction list.
QModelIndex FindTx(const QAbstractItemModel& model, const Txid& txid)
{
    QString hash = QString::fromStdString(txid.ToString());
    int rows = model.rowCount({});
    for (int row = 0; row < rows; ++row) {
        QModelIndex index = model.index(row, 0, {});
        if (model.data(index, TransactionTableModel::TxHashRole) == hash) {
            return index;
        }
    }
    return {};
}

//! Invoke bumpfee on txid and check results.
void BumpFee(TransactionView& view, const Txid& txid, bool expectDisabled, std::string expectError, bool cancel)
{
    QTableView* table = view.findChild<QTableView*>("transactionView");
    QModelIndex index = FindTx(*table->selectionModel()->model(), txid);
    QVERIFY2(index.isValid(), "Could not find BumpFee txid");

    // Select row in table, invoke context menu, and make sure bumpfee action is
    // enabled or disabled as expected.
    QAction* action = view.findChild<QAction*>("bumpFeeAction");
    table->selectionModel()->select(index, QItemSelectionModel::ClearAndSelect | QItemSelectionModel::Rows);
    action->setEnabled(expectDisabled);
    table->customContextMenuRequested({});
    QCOMPARE(action->isEnabled(), !expectDisabled);

    action->setEnabled(true);
    QString text;
    if (expectError.empty()) {
        ConfirmSend(&text, cancel ? QMessageBox::Cancel : QMessageBox::Yes);
    } else {
        ConfirmMessage(&text, 0ms);
    }
    action->trigger();
    QVERIFY(text.indexOf(QString::fromStdString(expectError)) != -1);
}

void CompareBalance(WalletModel& walletModel, CAmount expected_balance, QLabel* balance_label_to_check)
{
    BitcoinUnit unit = walletModel.getOptionsModel()->getDisplayUnit();
    QString balanceComparison = BitcoinUnits::formatWithUnit(unit, expected_balance, false, BitcoinUnits::SeparatorStyle::ALWAYS);
    QCOMPARE(balance_label_to_check->text().trimmed(), balanceComparison);
}

// Verify the 'useAvailableBalance' functionality. With and without manually selected coins.
// Case 1: No coin control selected coins.
// 'useAvailableBalance' should fill the amount edit box with the total available balance
// Case 2: With coin control selected coins.
// 'useAvailableBalance' should fill the amount edit box with the sum of the selected coins values.
void VerifyUseAvailableBalance(SendCoinsDialog& sendCoinsDialog, const WalletModel& walletModel)
{
    // Verify first entry amount and "useAvailableBalance" button
    QVBoxLayout* entries = sendCoinsDialog.findChild<QVBoxLayout*>("entries");
    QVERIFY(entries->count() == 1); // only one entry
    SendCoinsEntry* send_entry = qobject_cast<SendCoinsEntry*>(entries->itemAt(0)->widget());
    QVERIFY(send_entry->getValue().amount == 0);
    // Now click "useAvailableBalance", check updated balance (the entire wallet balance should be set)
    Q_EMIT send_entry->useAvailableBalance(send_entry);
    QVERIFY(send_entry->getValue().amount == walletModel.getCachedBalance().balance);

    // Now manually select two coins and click on "useAvailableBalance". Then check updated balance
    // (only the sum of the selected coins should be set).
    int COINS_TO_SELECT = 2;
    auto coins = walletModel.wallet().listCoins();
    CAmount sum_selected_coins = 0;
    int selected = 0;
    QVERIFY(coins.size() == 1); // context check, coins received only on one destination
    for (const auto& [outpoint, tx_out] : coins.begin()->second) {
        sendCoinsDialog.getCoinControl()->Select(outpoint);
        sum_selected_coins += tx_out.txout.nValue;
        if (++selected == COINS_TO_SELECT) break;
    }
    QVERIFY(selected == COINS_TO_SELECT);

    // Now that we have 2 coins selected, "useAvailableBalance" should update the balance label only with
    // the sum of them.
    Q_EMIT send_entry->useAvailableBalance(send_entry);
    QVERIFY(send_entry->getValue().amount == sum_selected_coins);
}

void SyncUpWallet(const std::shared_ptr<CWallet>& wallet, interfaces::Node& node)
{
    WalletRescanReserver reserver(*wallet);
    reserver.reserve();
    CWallet::ScanResult result = wallet->ScanForWalletTransactions(Params().GetConsensus().hashGenesisBlock, /*start_height=*/0, /*max_height=*/{}, reserver, /*save_progress=*/false);
    QCOMPARE(result.status, CWallet::ScanResult::SUCCESS);
    QCOMPARE(result.last_scanned_block, WITH_LOCK(node.context()->chainman->GetMutex(), return node.context()->chainman->ActiveChain().Tip()->GetBlockHash()));
    QVERIFY(result.last_failed_block.IsNull());
}

std::shared_ptr<CWallet> SetupDescriptorsWallet(interfaces::Node& node, TestChain100Setup& test, bool watch_only = false)
{
    std::shared_ptr<CWallet> wallet = std::make_shared<CWallet>(node.context()->chain.get(), "", CreateMockableWalletDatabase());
    LOCK(wallet->cs_wallet);
    wallet->SetWalletFlag(WALLET_FLAG_DESCRIPTORS);
    if (watch_only) {
        wallet->SetWalletFlag(WALLET_FLAG_DISABLE_PRIVATE_KEYS);
    } else {
        wallet->SetupDescriptorScriptPubKeyMans();
    }

    // Add the coinbase key
    FlatSigningProvider provider;
    std::string error;
    std::string key_str;
    if (watch_only) {
        key_str = HexStr(test.coinbaseKey.GetPubKey());
    } else {
        key_str = EncodeSecret(test.coinbaseKey);
    }
    auto descs = Parse("combo(" + key_str + ")", provider, error, /* require_checksum=*/ false);
    assert(!descs.empty());
    assert(descs.size() == 1);
    auto& desc = descs.at(0);
    WalletDescriptor w_desc(std::move(desc), 0, 0, 1, 1);
    Assert(wallet->AddWalletDescriptor(w_desc, provider, "", false));
    const PKHash dest{test.coinbaseKey.GetPubKey()};
    wallet->SetAddressBook(dest, "", wallet::AddressPurpose::RECEIVE);
    wallet->SetLastBlockProcessed(105, WITH_LOCK(node.context()->chainman->GetMutex(), return node.context()->chainman->ActiveChain().Tip()->GetBlockHash()));
    SyncUpWallet(wallet, node);
    wallet->SetBroadcastTransactions(true);
    return wallet;
}

struct MiniGUI {
public:
    SendCoinsDialog sendCoinsDialog;
    TransactionView transactionView;
    OptionsModel optionsModel;
    std::unique_ptr<ClientModel> clientModel;
    std::unique_ptr<WalletModel> walletModel;

    MiniGUI(interfaces::Node& node, const PlatformStyle* platformStyle) : sendCoinsDialog(platformStyle), transactionView(platformStyle), optionsModel(node) {
        bilingual_str error;
        QVERIFY(optionsModel.Init(error));
        clientModel = std::make_unique<ClientModel>(node, &optionsModel);
    }

    void initModelForWallet(interfaces::Node& node, const std::shared_ptr<CWallet>& wallet, const PlatformStyle* platformStyle)
    {
        WalletContext& context = *node.walletLoader().context();
        AddWallet(context, wallet);
        walletModel = std::make_unique<WalletModel>(interfaces::MakeWallet(context, wallet), *clientModel, platformStyle);
        RemoveWallet(context, wallet, /* load_on_start= */ std::nullopt);
        sendCoinsDialog.setModel(walletModel.get());
        transactionView.setModel(walletModel.get());
    }

};

//! Simple qt wallet tests.
//
// Test widgets can be debugged interactively calling show() on them and
// manually running the event loop, e.g.:
//
//     sendCoinsDialog.show();
//     QEventLoop().exec();
//
// This also requires overriding the default minimal Qt platform:
//
//     QT_QPA_PLATFORM=xcb     build/bin/test_bitcoin-qt  # Linux
//     QT_QPA_PLATFORM=windows build/bin/test_bitcoin-qt  # Windows
//     QT_QPA_PLATFORM=cocoa   build/bin/test_bitcoin-qt  # macOS
void TestGUI(interfaces::Node& node, const std::shared_ptr<CWallet>& wallet)
{
    // Create widgets for sending coins and listing transactions.
    std::unique_ptr<const PlatformStyle> platformStyle(PlatformStyle::instantiate("other"));
    MiniGUI mini_gui(node, platformStyle.get());
    mini_gui.initModelForWallet(node, wallet, platformStyle.get());
    WalletModel& walletModel = *mini_gui.walletModel;
    SendCoinsDialog& sendCoinsDialog = mini_gui.sendCoinsDialog;
    TransactionView& transactionView = mini_gui.transactionView;

    // Update walletModel cached balance which will trigger an update for the 'labelBalance' QLabel.
    walletModel.pollBalanceChanged();
    // Check balance in send dialog
    CompareBalance(walletModel, walletModel.wallet().getBalance(), sendCoinsDialog.findChild<QLabel*>("labelBalance"));

    // Check 'UseAvailableBalance' functionality
    VerifyUseAvailableBalance(sendCoinsDialog, walletModel);

    // Send two transactions, and verify they are added to transaction list.
    TransactionTableModel* transactionTableModel = walletModel.getTransactionTableModel();
    QCOMPARE(transactionTableModel->rowCount({}), 105);
    Txid txid1 = SendCoins(*wallet.get(), sendCoinsDialog, PKHash(), 5 * COIN);
    Txid txid2 = SendCoins(*wallet.get(), sendCoinsDialog, PKHash(), 10 * COIN);
    // Transaction table model updates on a QueuedConnection, so process events to ensure it's updated.
    qApp->processEvents();
    QCOMPARE(transactionTableModel->rowCount({}), 107);
    QVERIFY(FindTx(*transactionTableModel, txid1).isValid());
    QVERIFY(FindTx(*transactionTableModel, txid2).isValid());

    // Call bumpfee. Test canceled fullrbf bump, canceled bip-125-rbf bump, passing bump, and then failing bump.
    BumpFee(transactionView, txid1, /*expectDisabled=*/false, /*expectError=*/{}, /*cancel=*/true);
    BumpFee(transactionView, txid2, /*expectDisabled=*/false, /*expectError=*/{}, /*cancel=*/true);
    BumpFee(transactionView, txid2, /*expectDisabled=*/false, /*expectError=*/{}, /*cancel=*/false);
    BumpFee(transactionView, txid2, /*expectDisabled=*/true, /*expectError=*/"already bumped", /*cancel=*/false);

    // Check current balance on OverviewPage
    OverviewPage overviewPage(platformStyle.get());
    overviewPage.setWalletModel(&walletModel);
    walletModel.pollBalanceChanged(); // Manual balance polling update
    CompareBalance(walletModel, walletModel.wallet().getBalance(), overviewPage.findChild<QLabel*>("labelBalance"));

    // Check Request Payment button
    ReceiveCoinsDialog receiveCoinsDialog(platformStyle.get());
    receiveCoinsDialog.setModel(&walletModel);
    RecentRequestsTableModel* requestTableModel = walletModel.getRecentRequestsTableModel();

    // Label input
    QLineEdit* labelInput = receiveCoinsDialog.findChild<QLineEdit*>("reqLabel");
    labelInput->setText("TEST_LABEL_1");

    // Amount input
    BitcoinAmountField* amountInput = receiveCoinsDialog.findChild<BitcoinAmountField*>("reqAmount");
    amountInput->setValue(1);

    // Message input
    QLineEdit* messageInput = receiveCoinsDialog.findChild<QLineEdit*>("reqMessage");
    messageInput->setText("TEST_MESSAGE_1");
    int initialRowCount = requestTableModel->rowCount({});
    QPushButton* requestPaymentButton = receiveCoinsDialog.findChild<QPushButton*>("receiveButton");
    requestPaymentButton->click();
    QString address;
    for (QWidget* widget : QApplication::topLevelWidgets()) {
        if (widget->inherits("ReceiveRequestDialog")) {
            ReceiveRequestDialog* receiveRequestDialog = qobject_cast<ReceiveRequestDialog*>(widget);
            QCOMPARE(receiveRequestDialog->QObject::findChild<QLabel*>("payment_header")->text(), QString("Payment information"));
            QCOMPARE(receiveRequestDialog->QObject::findChild<QLabel*>("uri_tag")->text(), QString("URI:"));
            QString uri = receiveRequestDialog->QObject::findChild<QLabel*>("uri_content")->text();
            QCOMPARE(uri.count("bi3lyx:"), 2);
            QCOMPARE(receiveRequestDialog->QObject::findChild<QLabel*>("address_tag")->text(), QString("Address:"));
            QVERIFY(address.isEmpty());
            address = receiveRequestDialog->QObject::findChild<QLabel*>("address_content")->text();
            QVERIFY(!address.isEmpty());

            QCOMPARE(uri.count("amount=0.00000001"), 2);
            QCOMPARE(receiveRequestDialog->QObject::findChild<QLabel*>("amount_tag")->text(), QString("Amount:"));
            QCOMPARE(receiveRequestDialog->QObject::findChild<QLabel*>("amount_content")->text(), QString::fromStdString("0.00000001 " + CURRENCY_UNIT));

            QCOMPARE(uri.count("label=TEST_LABEL_1"), 2);
            QCOMPARE(receiveRequestDialog->QObject::findChild<QLabel*>("label_tag")->text(), QString("Label:"));
            QCOMPARE(receiveRequestDialog->QObject::findChild<QLabel*>("label_content")->text(), QString("TEST_LABEL_1"));

            QCOMPARE(uri.count("message=TEST_MESSAGE_1"), 2);
            QCOMPARE(receiveRequestDialog->QObject::findChild<QLabel*>("message_tag")->text(), QString("Message:"));
            QCOMPARE(receiveRequestDialog->QObject::findChild<QLabel*>("message_content")->text(), QString("TEST_MESSAGE_1"));
        }
    }

    // Clear button
    QPushButton* clearButton = receiveCoinsDialog.findChild<QPushButton*>("clearButton");
    clearButton->click();
    QCOMPARE(labelInput->text(), QString(""));
    QCOMPARE(amountInput->value(), CAmount(0));
    QCOMPARE(messageInput->text(), QString(""));

    // Check addition to history
    int currentRowCount = requestTableModel->rowCount({});
    QCOMPARE(currentRowCount, initialRowCount+1);

    // Check addition to wallet
    std::vector<std::string> requests = walletModel.wallet().getAddressReceiveRequests();
    QCOMPARE(requests.size(), size_t{1});
    RecentRequestEntry entry;
    SpanReader{MakeByteSpan(requests[0])} >> entry;
    QCOMPARE(entry.nVersion, int{1});
    QCOMPARE(entry.id, int64_t{1});
    QVERIFY(entry.date.isValid());
    QCOMPARE(entry.recipient.address, address);
    QCOMPARE(entry.recipient.label, QString{"TEST_LABEL_1"});
    QCOMPARE(entry.recipient.amount, CAmount{1});
    QCOMPARE(entry.recipient.message, QString{"TEST_MESSAGE_1"});
    QCOMPARE(entry.recipient.sPaymentRequest, std::string{});
    QCOMPARE(entry.recipient.authenticatedMerchant, QString{});

    // Check Remove button
    QTableView* table = receiveCoinsDialog.findChild<QTableView*>("recentRequestsView");
    table->selectRow(currentRowCount-1);
    QPushButton* removeRequestButton = receiveCoinsDialog.findChild<QPushButton*>("removeRequestButton");
    removeRequestButton->click();
    QCOMPARE(requestTableModel->rowCount({}), currentRowCount-1);

    // Check removal from wallet
    QCOMPARE(walletModel.wallet().getAddressReceiveRequests().size(), size_t{0});
}

void TestGUIWatchOnly(interfaces::Node& node, TestChain100Setup& test)
{
    const std::shared_ptr<CWallet>& wallet = SetupDescriptorsWallet(node, test, /*watch_only=*/true);

    // Create widgets and init models
    std::unique_ptr<const PlatformStyle> platformStyle(PlatformStyle::instantiate("other"));
    MiniGUI mini_gui(node, platformStyle.get());
    mini_gui.initModelForWallet(node, wallet, platformStyle.get());
    WalletModel& walletModel = *mini_gui.walletModel;
    SendCoinsDialog& sendCoinsDialog = mini_gui.sendCoinsDialog;

    // Update walletModel cached balance which will trigger an update for the 'labelBalance' QLabel.
    walletModel.pollBalanceChanged();
    // Check balance in send dialog
    CompareBalance(walletModel, walletModel.wallet().getBalances().balance,
                   sendCoinsDialog.findChild<QLabel*>("labelBalance"));

    // Set change address
    sendCoinsDialog.getCoinControl()->destChange = PKHash{test.coinbaseKey.GetPubKey()};

    // Time to reject "save" PSBT dialog ('SendCoins' locks the main thread until the dialog receives the event).
    QTimer timer;
    timer.setInterval(500);
    QObject::connect(&timer, &QTimer::timeout, [&](){
        for (QWidget* widget : QApplication::topLevelWidgets()) {
            if (widget->inherits("QMessageBox") && widget->objectName().compare("psbt_copied_message") == 0) {
                QMessageBox* dialog = qobject_cast<QMessageBox*>(widget);
                QAbstractButton* button = dialog->button(QMessageBox::Discard);
                button->setEnabled(true);
                button->click();
                timer.stop();
                break;
            }
        }
    });
    timer.start(500);

    // Send tx and verify PSBT copied to the clipboard.
    SendCoins(*wallet.get(), sendCoinsDialog, PKHash(), 5 * COIN, QMessageBox::Save);
    const std::string& psbt_string = QApplication::clipboard()->text().toStdString();
    QVERIFY(!psbt_string.empty());

    // Decode psbt
    std::optional<std::vector<unsigned char>> decoded_psbt = DecodeBase64(psbt_string);
    QVERIFY(decoded_psbt);
    util::Result<PartiallySignedTransaction> psbt = DecodeRawPSBT(MakeByteSpan(*decoded_psbt));
    QVERIFY(psbt);
}

void TestGUI(interfaces::Node& node)
{
    // Set up wallet and chain with 105 blocks (5 mature blocks for spending).
    TestChain100Setup test;
    for (int i = 0; i < 5; ++i) {
        test.CreateAndProcessBlock({}, GetScriptForRawPubKey(test.coinbaseKey.GetPubKey()));
    }
    auto wallet_loader = interfaces::MakeWalletLoader(*test.m_node.chain, *Assert(test.m_node.args));
    test.m_node.wallet_loader = wallet_loader.get();
    node.setContext(&test.m_node);

    // "Full" GUI tests, use descriptor wallet
    const std::shared_ptr<CWallet>& desc_wallet = SetupDescriptorsWallet(node, test);
    TestGUI(node, desc_wallet);

    // Legacy watch-only wallet test
    // Verify PSBT creation.
    TestGUIWatchOnly(node, test);
}


//! Tick a mature BI3-QS mining reward in the coin control window, as a user does. Up to 1.3.1 this
//! threw "Trying to spend future segwit version script" and closed the application.
static void TestBI3QSCoinControl(interfaces::Node& node, TestChain100Setup& test, CWallet& wallet, WalletModel& walletModel, const PlatformStyle* platformStyle, const QString& address)
{
    const CScript reward_script{GetScriptForDestination(DecodeDestination(address.toStdString()))};
    const CBlock block{test.CreateAndProcessBlock({}, reward_script)};
    const int reward_height{WITH_LOCK(node.context()->chainman->GetMutex(), return node.context()->chainman->ActiveChain().Height())};
    for (int i = 0; i < COINBASE_MATURITY; ++i) {
        test.CreateAndProcessBlock({}, GetScriptForRawPubKey(test.coinbaseKey.GetPubKey()));
    }
    {
        LOCK(wallet.cs_wallet);
        const auto [height, hash] = WITH_LOCK(node.context()->chainman->GetMutex(), const auto& chain = node.context()->chainman->ActiveChain(); return std::make_pair(chain.Height(), chain.Tip()->GetBlockHash()));
        wallet.SetLastBlockProcessed(height, hash);
        QVERIFY(wallet.AddToWallet(block.vtx[0], wallet::TxStateConfirmed{block.GetHash(), reward_height, /*index=*/0}));
    }

    wallet::CCoinControl coin_control;
    CoinControlDialog dialog(coin_control, &walletModel, platformStyle);
    dialog.findChild<QRadioButton*>("radioListMode")->click();
    auto* tree = dialog.findChild<QTreeWidget*>("treeWidget");
    QCOMPARE(tree->topLevelItemCount(), 1);
    tree->topLevelItem(0)->setCheckState(/*column=*/0, Qt::Checked);
    QCOMPARE(coin_control.ListSelected().size(), size_t{1});
    QCOMPARE(dialog.findChild<QLabel*>("labelCoinControlQuantity")->text(), QString("1"));
    // 41 input bytes + 3838 / 4 witness bytes + two 34 byte outputs + 10 + 2 + 1
    QCOMPARE(dialog.findChild<QLabel*>("labelCoinControlBytes")->text(), QString::fromUtf8("\xe2\x89\x88") + "1081");
}

//! Click the real "Create" button of the receive tab with the post-quantum (BI3-QS) address type,
//! as a user does: on a wallet without BI3-QS, and on a wallet whose BI3-QS setup was interrupted
//! (descriptors present, external one not active: "Descriptor already exists" before 1.2.1).
static void TestBI3QSReceive(interfaces::Node& node, TestChain100Setup& test, bool interrupted)
{
    WalletContext& context = *node.walletLoader().context();
    const std::string name{interrupted ? "bi3qs-interrupted" : "bi3qs-new"};
    auto wallet = std::make_shared<CWallet>(node.context()->chain.get(), name, CreateMockableWalletDatabase());
    {
        LOCK(wallet->cs_wallet);
        wallet->SetWalletFlag(WALLET_FLAG_DESCRIPTORS);
        wallet->SetupDescriptorScriptPubKeyMans();
        wallet->SetLastBlockProcessed(105, WITH_LOCK(node.context()->chainman->GetMutex(), return node.context()->chainman->ActiveChain().Tip()->GetBlockHash()));
    }
    AddWallet(context, wallet);
    if (interrupted) {
        UniValue params(UniValue::VARR);
        params.push_back("bi3qs");
        node.executeRpc("createwalletdescriptor", params, "/wallet/" + name);
        auto* spkm = wallet->GetScriptPubKeyMan(OutputType::BI3QS, /*internal=*/false);
        QVERIFY(spkm);
        wallet->DeactivateScriptPubKeyMan(spkm->GetID(), OutputType::BI3QS, /*internal=*/false);
        QVERIFY(!wallet->GetScriptPubKeyMan(OutputType::BI3QS, /*internal=*/false));
    }

    std::unique_ptr<const PlatformStyle> platformStyle(PlatformStyle::instantiate("other"));
    MiniGUI mini_gui(node, platformStyle.get());
    WalletModel walletModel(interfaces::MakeWallet(context, wallet), *mini_gui.clientModel, platformStyle.get());
    QVERIFY(!walletModel.wallet().bi3qsEnabled());

    ReceiveCoinsDialog receiveCoinsDialog(platformStyle.get());
    receiveCoinsDialog.setModel(&walletModel);
    QComboBox* addressType = receiveCoinsDialog.findChild<QComboBox*>("addressType");
    const int index = addressType->findData(int(OutputType::BI3QS));
    QVERIFY(index >= 0);
    addressType->setCurrentIndex(index);

    // Answer "Yes" to the confirmation and record any error message box.
    QStringList seen;
    QTimer clicker;
    QObject::connect(&clicker, &QTimer::timeout, [&seen]() {
        for (QWidget* widget : QApplication::topLevelWidgets()) {
            auto* box = qobject_cast<QMessageBox*>(widget);
            if (!box || !box->isVisible()) continue;
            seen << box->text();
            if (QAbstractButton* yes = box->button(QMessageBox::Yes)) yes->click();
            else if (QAbstractButton* ok = box->button(QMessageBox::Ok)) ok->click();
        }
    });
    clicker.start(20);

    receiveCoinsDialog.findChild<QPushButton*>("receiveButton")->click();
    clicker.stop();

    QString address;
    for (QWidget* widget : QApplication::topLevelWidgets()) {
        if (auto* dialog = qobject_cast<ReceiveRequestDialog*>(widget)) {
            address = dialog->findChild<QLabel*>("address_content")->text();
            dialog->close();
        }
    }
    for (const QString& text : seen) {
        QVERIFY2(!text.contains("Impossible"), qPrintable(text));
        QVERIFY2(!text.contains("Could not"), qPrintable(text));
    }
    QVERIFY2(address.startsWith("bi3t1z"), qPrintable("address: " + address + " messages: " + seen.join(" | ")));
    QVERIFY(walletModel.wallet().bi3qsEnabled());
    QVERIFY(wallet->GetScriptPubKeyMan(OutputType::BI3QS, /*internal=*/true));
    if (!interrupted) TestBI3QSCoinControl(node, test, *wallet, walletModel, platformStyle.get(), address);
    RemoveWallet(context, wallet, /*load_on_start=*/std::nullopt);
}

static void TestBI3QSReceiveAll(interfaces::Node& node)
{
    TestChain100Setup test;
    for (int i = 0; i < 5; ++i) {
        test.CreateAndProcessBlock({}, GetScriptForRawPubKey(test.coinbaseKey.GetPubKey()));
    }
    auto wallet_loader = interfaces::MakeWalletLoader(*test.m_node.chain, *Assert(test.m_node.args));
    test.m_node.wallet_loader = wallet_loader.get();
    node.setContext(&test.m_node);
    wallet_loader->registerRpcs();
    // The real application finishes RPC warm-up before the main window is shown.
    SetRPCWarmupFinished();
    TestBI3QSReceive(node, test, /*interrupted=*/false);
    TestBI3QSReceive(node, test, /*interrupted=*/true);
}

} // namespace

void WalletTests::monetaryUnitTests()
{
    QCOMPARE(BitcoinUnits::factor(BitcoinUnit::BTC), qint64{100'000'000});
    QCOMPARE(BitcoinUnits::factor(BitcoinUnit::mBTC), qint64{100'000});
    QCOMPARE(BitcoinUnits::factor(BitcoinUnit::uBTC), qint64{100});
    QCOMPARE(BitcoinUnits::factor(BitcoinUnit::SAT), qint64{1});
    QCOMPARE(BitcoinUnits::decimals(BitcoinUnit::BTC), 8);
    QCOMPARE(BitcoinUnits::longName(BitcoinUnit::mBTC), QStringLiteral("mBI3"));
    QCOMPARE(BitcoinUnits::shortName(BitcoinUnit::uBTC), QStringLiteral("bits"));
    QCOMPARE(BitcoinUnits::longName(BitcoinUnit::SAT), QStringLiteral("atom"));
    QCOMPARE(BitcoinUnits::shortName(BitcoinUnit::SAT), QStringLiteral("atom"));

    CAmount amount{0};
    QVERIFY(BitcoinUnits::parse(BitcoinUnit::BTC, QStringLiteral("1.00000000"), &amount));
    QCOMPARE(amount, COIN);
    QCOMPARE(BitcoinUnits::format(BitcoinUnit::BTC, amount), QStringLiteral("1.00000000"));

    QVERIFY(BitcoinUnits::parse(BitcoinUnit::BTC, QStringLiteral("0.00000001"), &amount));
    QCOMPARE(amount, CAmount{1});
    QCOMPARE(BitcoinUnits::format(BitcoinUnit::SAT, amount), QStringLiteral("1"));
    QVERIFY(!BitcoinUnits::parse(BitcoinUnit::BTC, QStringLiteral("0.000000001"), &amount));
}

void WalletTests::createWalletDefaultsToEncryption()
{
    const CreateWalletDialog dialog{nullptr};
    QVERIFY(dialog.isEncryptWalletChecked());
}

void WalletTests::encryptExistingWalletWarnsAboutRecoveryPhrase()
{
    // Encrypting an existing wallet replaces its seed: the first question must say that the 24 words no
    // longer cover new addresses. The question for a wallet encrypted at creation must not say it.
    for (const bool at_creation : {false, true}) {
        SecureString passphrase;
        AskPassphraseDialog dialog{AskPassphraseDialog::Encrypt, nullptr, at_creation ? &passphrase : nullptr};
        dialog.findChild<QLineEdit*>("passEdit2")->setText("test");
        dialog.findChild<QLineEdit*>("passEdit3")->setText("test");
        QString question;
        QTimer::singleShot(0, [&question] {
            auto* box{qobject_cast<QMessageBox*>(QApplication::activeModalWidget())};
            if (!box) return;
            question = box->text();
            box->button(QMessageBox::Cancel)->click();
        });
        dialog.accept();
        QVERIFY(!question.isEmpty());
        QCOMPARE(question.contains(AskPassphraseDialog::recoveryPhraseWarning()), !at_creation);
        QVERIFY(passphrase.empty());
    }
}

void WalletTests::bip39WalletDefaultsToDisabled()
{
    const CreateWalletDialog dialog{nullptr};
    QVERIFY(!dialog.isBIP39WalletChecked());
    QVERIFY(dialog.bip39Mnemonic().isEmpty());
    QVERIFY(dialog.bip39Passphrase().isEmpty());
}

void WalletTests::bip39WalletMasksPassphraseAndClearsSecrets()
{
    CreateWalletDialog dialog{nullptr};
    auto* bip39_checkbox = dialog.findChild<QCheckBox*>("bip39_wallet_checkbox");
    auto* passphrase_edit = dialog.findChild<QLineEdit*>("bip39_passphrase_edit");
    auto* mnemonic_edit = dialog.findChild<QPlainTextEdit*>("bip39_mnemonic_edit");
    QVERIFY(bip39_checkbox);
    QVERIFY(passphrase_edit);
    QVERIFY(mnemonic_edit);

    bip39_checkbox->setChecked(true);
    passphrase_edit->setText(QStringLiteral("test-only-passphrase"));
    mnemonic_edit->setPlainText(QStringLiteral("test mnemonic"));
    QCOMPARE(passphrase_edit->echoMode(), QLineEdit::Password);

    dialog.clearBIP39Secrets();
    QVERIFY(dialog.bip39Mnemonic().isEmpty());
    QVERIFY(dialog.bip39Passphrase().isEmpty());
}

void WalletTests::bip39Converts256BitEntropyTo24Words()
{
    const std::array<unsigned char, 32> entropy{};
    auto mnemonic = wallet::bip39::EntropyToMnemonic(entropy);
    QVERIFY(mnemonic);
    QCOMPARE(mnemonic.value(), QStringLiteral(
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon "
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art"));

    auto recovered_entropy = wallet::bip39::MnemonicToEntropy(mnemonic.value());
    QVERIFY(recovered_entropy);
    QCOMPARE(recovered_entropy->size(), entropy.size());
    QVERIFY(std::equal(recovered_entropy->begin(), recovered_entropy->end(), entropy.begin()));

    for (const size_t entropy_size : {16, 20, 24, 28, 32}) {
        auto standard_mnemonic = wallet::bip39::EntropyToMnemonic(
            std::span<const unsigned char>{entropy.data(), entropy_size});
        QVERIFY(standard_mnemonic);
        QCOMPARE(standard_mnemonic->split(QLatin1Char(' ')).size(), static_cast<qsizetype>(entropy_size * 3 / 4));
        auto standard_entropy = wallet::bip39::MnemonicToEntropy(standard_mnemonic.value());
        QVERIFY(standard_entropy);
        QCOMPARE(standard_entropy->size(), entropy_size);
        QVERIFY(std::equal(standard_entropy->begin(), standard_entropy->end(), entropy.begin()));
    }
}

void WalletTests::bip39ValidatesChecksumAndWords()
{
    const QString bad_checksum = QStringLiteral(
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon "
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon");
    QVERIFY(!wallet::bip39::MnemonicToEntropy(bad_checksum));

    QString unknown_word = QStringLiteral(
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon "
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon");
    unknown_word += QStringLiteral(" notaword");
    QVERIFY(!wallet::bip39::MnemonicToEntropy(unknown_word));

    const std::array<unsigned char, 17> invalid_entropy{};
    QVERIFY(!wallet::bip39::EntropyToMnemonic(invalid_entropy));
}

void WalletTests::bip39DerivesPublishedSeedVector()
{
    struct PublishedVector {
        const char* entropy;
        const char* mnemonic;
        const char* seed;
    };
    // Published English vectors from trezor/python-mnemonic; their passphrase is "TREZOR".
    static constexpr std::array<PublishedVector, 24> vectors{{
        {"00000000000000000000000000000000", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", "c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04"},
        {"7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f", "legal winner thank year wave sausage worth useful legal winner thank yellow", "2e8905819b8723fe2c1d161860e5ee1830318dbf49a83bd451cfb8440c28bd6fa457fe1296106559a3c80937a1c1069be3a3a5bd381ee6260e8d9739fce1f607"},
        {"80808080808080808080808080808080", "letter advice cage absurd amount doctor acoustic avoid letter advice cage above", "d71de856f81a8acc65e6fc851a38d4d7ec216fd0796d0a6827a3ad6ed5511a30fa280f12eb2e47ed2ac03b5c462a0358d18d69fe4f985ec81778c1b370b652a8"},
        {"ffffffffffffffffffffffffffffffff", "zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong", "ac27495480225222079d7be181583751e86f571027b0497b5b5d11218e0a8a13332572917f0f8e5a589620c6f15b11c61dee327651a14c34e18231052e48c069"},
        {"000000000000000000000000000000000000000000000000", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon agent", "035895f2f481b1b0f01fcf8c289c794660b289981a78f8106447707fdd9666ca06da5a9a565181599b79f53b844d8a71dd9f439c52a3d7b3e8a79c906ac845fa"},
        {"7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f", "legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth useful legal will", "f2b94508732bcbacbcc020faefecfc89feafa6649a5491b8c952cede496c214a0c7b3c392d168748f2d4a612bada0753b52a1c7ac53c1e93abd5c6320b9e95dd"},
        {"808080808080808080808080808080808080808080808080", "letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic avoid letter always", "107d7c02a5aa6f38c58083ff74f04c607c2d2c0ecc55501dadd72d025b751bc27fe913ffb796f841c49b1d33b610cf0e91d3aa239027f5e99fe4ce9e5088cd65"},
        {"ffffffffffffffffffffffffffffffffffffffffffffffff", "zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo when", "0cd6e5d827bb62eb8fc1e262254223817fd068a74b5b449cc2f667c3f1f985a76379b43348d952e2265b4cd129090758b3e3c2c49103b5051aac2eaeb890a528"},
        {"0000000000000000000000000000000000000000000000000000000000000000", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art", "bda85446c68413707090a52022edd26a1c9462295029f2e60cd7c4f2bbd3097170af7a4d73245cafa9c3cca8d561a7c3de6f5d4a10be8ed2a5e608d68f92fcc8"},
        {"7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f"
         "7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f", "legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth title", "bc09fca1804f7e69da93c2f2028eb238c227f2e9dda30cd63699232578480a4021b146ad717fbb7e451ce9eb835f43620bf5c514db0f8add49f5d121449d3e87"},
        {"8080808080808080808080808080808080808080808080808080808080808080", "letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic bless", "c0c519bd0e91a2ed54357d9d1ebef6f5af218a153624cf4f2da911a0ed8f7a09e2ef61af0aca007096df430022f7a2b6fb91661a9589097069720d015e4e982f"},
        {"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff", "zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo vote", "dd48c104698c30cfe2b6142103248622fb7bb0ff692eebb00089b32d22484e1613912f0a5b694407be899ffd31ed3992c456cdf60f5d4564b8ba3f05a69890ad"},
        {"9e885d952ad362caeb4efe34a8e91bd2", "ozone drill grab fiber curtain grace pudding thank cruise elder eight picnic", "274ddc525802f7c828d8ef7ddbcdc5304e87ac3535913611fbbfa986d0c9e5476c91689f9c8a54fd55bd38606aa6a8595ad213d4c9c9f9aca3fb217069a41028"},
        {"6610b25967cdcca9d59875f5cb50b0ea75433311869e930b", "gravity machine north sort system female filter attitude volume fold club stay feature office ecology stable narrow fog", "628c3827a8823298ee685db84f55caa34b5cc195a778e52d45f59bcf75aba68e4d7590e101dc414bc1bbd5737666fbbef35d1f1903953b66624f910feef245ac"},
        {"68a79eaca2324873eacc50cb9c6eca8cc68ea5d936f98787c60c7ebc74e6ce7c", "hamster diagram private dutch cause delay private meat slide toddler razor book happy fancy gospel tennis maple dilemma loan word shrug inflict delay length", "64c87cde7e12ecf6704ab95bb1408bef047c22db4cc7491c4271d170a1b213d20b385bc1588d9c7b38f1b39d415665b8a9030c9ec653d75e65f847d8fc1fc440"},
        {"c0ba5a8e914111210f2bd131f3d5e08d", "scheme spot photo card baby mountain device kick cradle pact join borrow", "ea725895aaae8d4c1cf682c1bfd2d358d52ed9f0f0591131b559e2724bb234fca05aa9c02c57407e04ee9dc3b454aa63fbff483a8b11de949624b9f1831a9612"},
        {"6d9be1ee6ebd27a258115aad99b7317b9c8d28b6d76431c3", "horn tenant knee talent sponsor spell gate clip pulse soap slush warm silver nephew swap uncle crack brave", "fd579828af3da1d32544ce4db5c73d53fc8acc4ddb1e3b251a31179cdb71e853c56d2fcb11aed39898ce6c34b10b5382772db8796e52837b54468aeb312cfc3d"},
        {"9f6a2878b2520799a44ef18bc7df394e7061a224d2c33cd015b157d746869863", "panda eyebrow bullet gorilla call smoke muffin taste mesh discover soft ostrich alcohol speed nation flash devote level hobby quick inner drive ghost inside", "72be8e052fc4919d2adf28d5306b5474b0069df35b02303de8c1729c9538dbb6fc2d731d5f832193cd9fb6aeecbc469594a70e3dd50811b5067f3b88b28c3e8d"},
        {"23db8160a31d3e0dca3688ed941adbf3", "cat swing flag economy stadium alone churn speed unique patch report train", "deb5f45449e615feff5640f2e49f933ff51895de3b4381832b3139941c57b59205a42480c52175b6efcffaa58a2503887c1e8b363a707256bdd2b587b46541f5"},
        {"8197a4a47f0425faeaa69deebc05ca29c0a5b5cc76ceacc0", "light rule cinnamon wrap drastic word pride squirrel upgrade then income fatal apart sustain crack supply proud access", "4cbdff1ca2db800fd61cae72a57475fdc6bab03e441fd63f96dabd1f183ef5b782925f00105f318309a7e9c3ea6967c7801e46c8a58082674c860a37b93eda02"},
        {"066dca1a2bb7e8a1db2832148ce9933eea0f3ac9548d793112d9a95c9407efad", "all hour make first leader extend hole alien behind guard gospel lava path output census museum junior mass reopen famous sing advance salt reform", "26e975ec644423f4a4c4f4215ef09b4bd7ef924e85d1d17c4cf3f136c2863cf6df0a475045652c57eb5fb41513ca2a2d67722b77e954b4b3fc11f7590449191d"},
        {"f30f8c1da665478f49b001d94c5fc452", "vessel ladder alter error federal sibling chat ability sun glass valve picture", "2aaa9242daafcee6aa9d7269f17d4efe271e1b9a529178d7dc139cd18747090bf9d60295d0ce74309a78852a9caadf0af48aae1c6253839624076224374bc63f"},
        {"c10ec20dc3cd9f652c7fac2f1230f7a3c828389a14392f05", "scissors invite lock maple supreme raw rapid void congress muscle digital elegant little brisk hair mango congress clump", "7b4a10be9d98e6cba265566db7f136718e1398c71cb581e1b2f464cac1ceedf4f3e274dc270003c670ad8d02c4558b2f8e39edea2775c9e232c7cb798b069e88"},
        {"f585c11aec520db57dd353c69554b21a89b20fb0650966fa0a9d6f74fd989d8f", "void come effort suffer camp survey warrior heavy shoot primary clutch crush open amazing screen patrol group space point ten exist slush involve unfold", "01f5bced59dec48e362f2c45b5de68b9fd6c92c6634f44d6d40aab69056506f0e35524a518034ddc1192e1dacd32c1ed3eaa3c3b131c88ed8e7e54c49a5d0998"},
    }};

    for (const PublishedVector& vector : vectors) {
        const std::vector<unsigned char> expected_entropy = ParseHex(vector.entropy);
        const std::vector<unsigned char> expected_seed = ParseHex(vector.seed);
        auto mnemonic = wallet::bip39::EntropyToMnemonic(expected_entropy);
        QVERIFY(mnemonic);
        QCOMPARE(mnemonic.value(), QString::fromLatin1(vector.mnemonic));

        auto recovered_entropy = wallet::bip39::MnemonicToEntropy(mnemonic.value());
        QVERIFY(recovered_entropy);
        QCOMPARE(recovered_entropy->size(), expected_entropy.size());
        QVERIFY(std::equal(recovered_entropy->begin(), recovered_entropy->end(), expected_entropy.begin()));

        auto seed = wallet::bip39::MnemonicToSeed(mnemonic.value(), QStringLiteral("TREZOR"));
        QVERIFY(seed);
        QCOMPARE(seed->size(), expected_seed.size());
        QVERIFY(std::equal(seed->begin(), seed->end(), expected_seed.begin()));
    }

    const QString mnemonic_12_words = QStringLiteral(
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about");
    auto seed_no_passphrase = wallet::bip39::MnemonicToSeed(mnemonic_12_words, {});
    QVERIFY(seed_no_passphrase);
    const std::vector<unsigned char> expected_no_passphrase = ParseHex(
        "5eb00bbddcf069084889a8ab9155568165f5c453ccb85e70811aaed6f6da5fc1"
        "9a5ac40b389cd370d086206dec8aa6c43daea6690f20ad3d8d48b2d2ce9e38e4");
    QCOMPARE(seed_no_passphrase->size(), expected_no_passphrase.size());
    QVERIFY(std::equal(seed_no_passphrase->begin(), seed_no_passphrase->end(), expected_no_passphrase.begin()));

    QString invalid_unicode_passphrase;
    invalid_unicode_passphrase.append(QChar{0xd800});
    QVERIFY(!wallet::bip39::MnemonicToSeed(mnemonic_12_words, invalid_unicode_passphrase));
}

void WalletTests::bip39NormalizesUnicodePassphrase()
{
    const QString mnemonic = QStringLiteral(
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon "
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art");
    const QString composed = QString::fromUtf8("\xc3\xa9");
    const QString decomposed = QString::fromUtf8("e\xcc\x81");
    auto seed_composed = wallet::bip39::MnemonicToSeed(mnemonic, composed);
    auto seed_decomposed = wallet::bip39::MnemonicToSeed(mnemonic, decomposed);
    QVERIFY(seed_composed);
    QVERIFY(seed_decomposed);
    QCOMPARE(seed_composed->size(), seed_decomposed->size());
    QVERIFY(std::equal(seed_composed->begin(), seed_composed->end(), seed_decomposed->begin()));

    QString irregular_spacing = mnemonic;
    irregular_spacing.replace(QLatin1Char(' '), QStringLiteral("  "));
    auto seed_irregular_spacing = wallet::bip39::MnemonicToSeed(irregular_spacing, composed);
    QVERIFY(seed_irregular_spacing);
    QVERIFY(std::equal(seed_composed->begin(), seed_composed->end(), seed_irregular_spacing->begin()));
}

void WalletTests::walletTests()
{
    TestGUI(m_node);
}

void WalletTests::bi3qsReceiveButton()
{
    TestBI3QSReceiveAll(m_node);
}
