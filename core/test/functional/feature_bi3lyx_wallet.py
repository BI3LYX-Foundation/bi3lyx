#!/usr/bin/env python3
# Copyright (c) 2026-present The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or https://opensource.org/license/mit/.
"""Exercise BI3LYX wallet receive, spend, encryption, and restore flows."""

from decimal import Decimal

from test_framework.blocktools import COINBASE_MATURITY
from test_framework.segwit_addr import decode_segwit_address, encode_segwit_address
from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import assert_equal, assert_greater_than, assert_raises_rpc_error


class Bi3lyxWalletTest(BitcoinTestFramework):
    def set_test_params(self):
        self.chain = "regtest"
        self.setup_clean_chain = True
        self.num_nodes = 1

    def skip_test_if_missing_module(self):
        self.skip_if_no_wallet()

    def run_test(self):
        node = self.nodes[0]
        node.createwallet("sender")
        node.createwallet("receiver")
        sender = node.get_wallet_rpc("sender")
        receiver = node.get_wallet_rpc("receiver")

        receive_address = receiver.getnewaddress("payment", "bech32")
        assert receive_address.startswith("bi3t1")
        assert receiver.validateaddress(receive_address)["isvalid"]
        witness_version, witness_program = decode_segwit_address("bi3t", receive_address)
        foreign_address = encode_segwit_address("tbi3", witness_version, witness_program)
        assert foreign_address.startswith("tbi31")
        assert not receiver.validateaddress(foreign_address)["isvalid"]
        assert_raises_rpc_error(-5, "Invalid BI3LYX address", sender.sendtoaddress, "not-an-address", Decimal("1"))
        assert_raises_rpc_error(-5, "Invalid BI3LYX address", sender.sendtoaddress, foreign_address, Decimal("1"))
        assert_raises_rpc_error(-6, "Insufficient funds", sender.sendtoaddress, receive_address, Decimal("1"))

        mining_address = sender.getnewaddress("mining", "legacy")
        self.generatetoaddress(node, COINBASE_MATURITY + 1, mining_address)
        assert_equal(sender.getbalance(), Decimal("50"))
        sender_balances = sender.getbalances()["mine"]
        assert_greater_than(sender_balances["trusted"], Decimal("0"))
        assert_greater_than(sender_balances["immature"], Decimal("0"))

        passphrase = "BI3LYX-regtest-wallet-test-passphrase"
        sender.encryptwallet(passphrase)
        assert_equal(sender.getwalletinfo()["unlocked_until"], 0)
        assert_raises_rpc_error(-14, "wallet passphrase entered was incorrect", sender.walletpassphrase, "wrong passphrase", 60)
        assert_raises_rpc_error(-13, "Please enter the wallet passphrase", sender.sendtoaddress, receive_address, Decimal("1"))
        sender.walletpassphrase(passphrase, 120)

        txid = sender.sendtoaddress(receive_address, Decimal("1"))
        node.syncwithvalidationinterfacequeue()
        sent = sender.gettransaction(txid)
        fee = -sent["fee"]
        expected_sender_balance = Decimal("99") - fee
        assert_greater_than(fee, Decimal("0"))
        assert_equal(receiver.getbalances()["mine"]["untrusted_pending"], Decimal("1"))
        assert_equal(receiver.gettransaction(txid)["confirmations"], 0)
        assert node.getmempoolentry(txid)
        received_history = receiver.listtransactions("*", 10)
        assert any(
            item["txid"] == txid
            and item["category"] == "receive"
            and item["amount"] == Decimal("1")
            and item["confirmations"] == 0
            for item in received_history
        )

        self.generatetoaddress(node, 1, mining_address)
        assert_equal(receiver.getbalance(), Decimal("1"))
        assert_equal(receiver.gettransaction(txid)["confirmations"], 1)
        assert_equal(sender.getbalances()["mine"]["trusted"], expected_sender_balance)
        assert_raises_rpc_error(-6, "Insufficient funds", sender.sendtoaddress, receive_address, Decimal("1000"))
        assert any(item["txid"] == txid and item["confirmations"] == 1 for item in receiver.listtransactions("*", 10))

        backup = node.datadir_path / "sender-wallet.backup"
        sender.walletlock()
        sender.backupwallet(str(backup))
        node.unloadwallet("sender")
        node.loadwallet("sender")
        sender = node.get_wallet_rpc("sender")
        assert_equal(sender.getbalance(), expected_sender_balance)

        node.restorewallet("sender-restored", str(backup))
        restored = node.get_wallet_rpc("sender-restored")
        assert_equal(restored.getwalletinfo()["unlocked_until"], 0)
        assert_equal(restored.getbalance(), expected_sender_balance)
        assert_raises_rpc_error(-13, "Please enter the wallet passphrase", restored.sendtoaddress, receive_address, Decimal("1"))
        restored.walletpassphrase(passphrase, 60)
        assert_equal(restored.gettransaction(txid)["confirmations"], 1)

        first_utxo_address = receiver.getnewaddress("utxo-one", "bech32")
        second_utxo_address = receiver.getnewaddress("utxo-two", "bech32")
        first_txid = restored.sendtoaddress(first_utxo_address, Decimal("0.25"))
        second_txid = restored.sendtoaddress(second_utxo_address, Decimal("0.25"))
        node.syncwithvalidationinterfacequeue()
        self.generatetoaddress(node, 1, mining_address)
        assert_equal(receiver.gettransaction(first_txid)["confirmations"], 1)
        assert_equal(receiver.gettransaction(second_txid)["confirmations"], 1)
        receiver_utxos = receiver.listunspent(minconf=1)
        assert_greater_than(len([utxo for utxo in receiver_utxos if utxo["txid"] in (first_txid, second_txid)]), 1)

        balance_before_rescan = restored.getbalance()
        restored.rescanblockchain(0)
        assert_equal(restored.getbalance(), balance_before_rescan)


if __name__ == "__main__":
    Bi3lyxWalletTest(__file__).main()
