#!/usr/bin/env python3
# Copyright (c) 2026 The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or http://www.opensource.org/licenses/mit-license.php.
"""BI3-QS in the descriptor wallet (doc/bi3-qs.md, "Wallet").

node0: BI3-QS active (regtest default).
node1: BI3-QS activation height not reached, like mainnet before block 990.

Covers: createwalletdescriptor "bi3qs", getnewaddress "bi3qs", receiving, spending with the normal
wallet RPCs, post-quantum change, fee estimation, restart (cache reload), encryption, recovery from
the descriptor backup, legacy funds unaffected, and the mempool guard before activation.
"""
from decimal import Decimal

from test_framework.messages import tx_from_hex
from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import (
    assert_equal,
    assert_greater_than,
    assert_raises_rpc_error,
)

WITNESS_SIZES = [64, 2420, 33, 1312]


class WalletBI3QSTest(BitcoinTestFramework):
    def set_test_params(self):
        self.num_nodes = 2
        self.setup_clean_chain = True
        self.extra_args = [["-keypool=10"], ["-keypool=10", "-testactivationheight=bi3qs@100000"]]

    def skip_test_if_missing_module(self):
        self.skip_if_no_wallet()

    def setup_network(self):
        self.setup_nodes()  # independent chains: node1 must not see node0's BI3-QS blocks

    def is_bi3qs(self, addr, node):
        spk = node.getaddressinfo(addr)["scriptPubKey"]
        return spk.startswith("5220") and len(spk) == 68

    def check_bi3qs_witnesses(self, node, txid):
        tx = node.decoderawtransaction(node.gettransaction(txid)["hex"])
        n = 0
        for vin in tx["vin"]:
            prev = node.gettransaction(vin["txid"])["hex"]
            spk = tx_from_hex(prev).vout[vin["vout"]].scriptPubKey.hex()
            if spk.startswith("5220"):
                assert_equal([len(bytes.fromhex(x)) for x in vin["txinwitness"]], WITNESS_SIZES)
                n += 1
        return n

    def spend_qs(self, wallet, dest, amount):
        """Spend using only the wallet's BI3-QS coins."""
        coins = [{"txid": u["txid"], "vout": u["vout"]} for u in wallet.listunspent() if self.is_bi3qs(u["address"], wallet)]
        assert coins
        return wallet.send(outputs={dest: amount}, inputs=coins, add_inputs=False)["txid"]

    def run_test(self):
        node = self.nodes[0]
        node.createwallet("w")
        w = node.get_wallet_rpc("w")
        legacy_addr = w.getnewaddress("", "bech32")
        self.generatetoaddress(node, 110, legacy_addr, sync_fun=self.no_op)
        legacy_balance = w.getbalance()

        self.log.info("No BI3-QS descriptor until asked for")
        assert_raises_rpc_error(-12, "No bi3qs addresses available", w.getnewaddress, "", "bi3qs")
        assert not any(d["desc"].startswith("bi3qs(") for d in w.listdescriptors()["descriptors"])

        self.log.info("createwalletdescriptor bi3qs adds external + internal descriptors from the wallet seed")
        created = w.createwalletdescriptor("bi3qs")
        assert_equal(len(created["descs"]), 2)
        descs = [d for d in w.listdescriptors()["descriptors"] if d["desc"].startswith("bi3qs(")]
        assert_equal(sorted(d["internal"] for d in descs), [False, True])
        assert all(d["active"] for d in descs)
        assert all("/24377h/1h/0h]" in d["desc"] for d in descs), descs

        self.log.info("getnewaddress bi3qs")
        qs1 = w.getnewaddress("migration", "bi3qs")
        assert "1z" in qs1, qs1  
        info = w.getaddressinfo(qs1)
        assert_equal((info["ismine"], info["solvable"], info["iswitness"], info["witness_version"]), (True, True, True, 2))
        assert info["desc"].startswith("bi3qs(") or info["desc"].startswith("addr(")
        assert qs1 != w.getnewaddress("", "bi3qs")

        self.log.info("Receive on a BI3-QS address (migration of legacy funds)")
        txid = w.sendtoaddress(qs1, 20)
        self.generate(node, 1, sync_fun=self.no_op)
        utxos = [u for u in w.listunspent() if u["address"] == qs1]
        assert_equal(len(utxos), 1)
        assert_equal(utxos[0]["amount"], Decimal(20))
        assert_equal((utxos[0]["spendable"], utxos[0]["solvable"]), (True, True))

        self.log.info("Spend from BI3-QS with the normal wallet RPCs; change stays post-quantum")
        qs2 = w.getnewaddress("", "bi3qs")
        res = w.send(outputs={qs2: 5}, inputs=[{"txid": utxos[0]["txid"], "vout": utxos[0]["vout"]}], add_inputs=False, fee_rate=10)
        assert res["complete"]
        assert_equal(self.check_bi3qs_witnesses(w, res["txid"]), 1)
        tx = w.gettransaction(res["txid"], verbose=True)["decoded"]
        out_addrs = [o["scriptPubKey"].get("address") for o in tx["vout"]]
        assert qs2 in out_addrs
        change = [a for a in out_addrs if a != qs2]
        assert_equal(len(change), 1)
        assert self.is_bi3qs(change[0], w)
        assert w.getaddressinfo(change[0])["ischange"]

        self.log.info("Fee estimation accounts for the ~3.8 kB witness")
        vsize = tx["vsize"]
        assert_greater_than(vsize, 1000)
        fee_rate = -w.gettransaction(res["txid"])["fee"] * Decimal(1e8) / vsize
        assert Decimal("9.9") <= fee_rate <= Decimal("10.5"), fee_rate
        self.generate(node, 1, sync_fun=self.no_op)

        self.log.info("Spend to a legacy address too, and mix BI3-QS with legacy inputs")
        qs_utxos = [{"txid": u["txid"], "vout": u["vout"]} for u in w.listunspent() if self.is_bi3qs(u["address"], w)]
        txid2 = w.send(outputs={legacy_addr: 18}, inputs=qs_utxos, add_inputs=False)["txid"]
        self.generate(node, 1, sync_fun=self.no_op)
        assert_greater_than(self.check_bi3qs_witnesses(w, txid2), 0)
        # change of a spend from BI3-QS coins stays BI3-QS even when paying a legacy address
        dec = w.gettransaction(txid2, verbose=True)["decoded"]
        change2 = [o["scriptPubKey"]["address"] for o in dec["vout"] if o["scriptPubKey"].get("address") != legacy_addr]
        assert_equal(len(change2), 1)
        assert self.is_bi3qs(change2[0], w)
        txid3 = w.sendtoaddress(qs1, w.getbalance() - 1)  # forces legacy + BI3-QS inputs together
        self.generate(node, 1, sync_fun=self.no_op)
        assert_greater_than(self.check_bi3qs_witnesses(w, txid3), 0)

        self.log.info("Restart: BI3-QS addresses and coins reload from the wallet file")
        balance = w.getbalance()
        qs_before = sorted(u["address"] for u in w.listunspent() if self.is_bi3qs(u["address"], w))
        self.restart_node(0)
        node.loadwallet("w")
        w = node.get_wallet_rpc("w")
        assert_equal(w.getbalance(), balance)
        assert_equal(sorted(u["address"] for u in w.listunspent() if self.is_bi3qs(u["address"], w)), qs_before)
        txid4 = self.spend_qs(w, w.getnewaddress("", "bi3qs"), 3)
        self.generate(node, 1, sync_fun=self.no_op)
        assert_greater_than(self.check_bi3qs_witnesses(w, txid4), 0)

        self.log.info("Encrypted wallet: addresses from the keypool, spending needs the passphrase")
        w.encryptwallet("pass")
        qs_locked = w.getnewaddress("", "bi3qs")
        assert self.is_bi3qs(qs_locked, w)
        coins = [{"txid": u["txid"], "vout": u["vout"]} for u in w.listunspent() if self.is_bi3qs(u["address"], w)]
        locked = w.send(outputs={qs_locked: 1}, inputs=coins, add_inputs=False)
        assert_equal(locked["complete"], False)  # locked: nothing signed
        assert "txid" not in locked
        w.walletpassphrase("pass", 60)
        txid5 = self.spend_qs(w, qs_locked, 1)
        w.keypoolrefill(20)  # new BI3-QS keys need the private key once
        w.walletlock()
        self.generate(node, 1, sync_fun=self.no_op)
        assert_greater_than(self.check_bi3qs_witnesses(w, txid5), 0)

        self.log.info("Recovery: the wallet's private descriptors alone restore BI3-QS funds")
        w.walletpassphrase("pass", 60)
        priv_descs = w.listdescriptors(True)["descriptors"]
        w.walletlock()
        node.createwallet("restored", blank=True)
        r = node.get_wallet_rpc("restored")
        requests = []
        for d in priv_descs:
            req = {"desc": d["desc"], "timestamp": 0, "active": d["active"]}
            if "internal" in d:
                req["internal"] = d["internal"]
            if "range" in d:
                req["range"] = d["range"]
            requests.append(req)
        res = r.importdescriptors(requests)
        assert all(x["success"] for x in res)
        assert_equal(r.getbalance(), w.getbalance())
        qs_restored = [u for u in r.listunspent() if self.is_bi3qs(u["address"], r)]
        assert_greater_than(len(qs_restored), 0)
        txid6 = self.spend_qs(r, r.getnewaddress("", "bi3qs"), 2)
        self.generate(node, 1, sync_fun=self.no_op)
        assert_greater_than(self.check_bi3qs_witnesses(r, txid6), 0)

        self.log.info("Other address types are unchanged")
        assert_equal(legacy_balance > 0, True)
        for t in ["legacy", "p2sh-segwit", "bech32", "bech32m"]:
            assert not self.is_bi3qs(w.getnewaddress("", t), w)

        self.log.info("Before activation (node1): the wallet can derive addresses but the network refuses them")
        n1 = self.nodes[1]
        n1.createwallet("w")
        w1 = n1.get_wallet_rpc("w")
        self.generatetoaddress(n1, 110, w1.getnewaddress(), sync_fun=self.no_op)
        w1.createwalletdescriptor("bi3qs")
        qs_n1 = w1.getnewaddress("", "bi3qs")
        assert_raises_rpc_error(-6, "not active yet on this network (activation at block 100000)", w1.sendtoaddress, qs_n1, 1)
        # and the mempool guard holds for transactions built outside the wallet
        utxo = w1.listunspent()[0]
        raw = w1.createrawtransaction([{"txid": utxo["txid"], "vout": utxo["vout"]}], {qs_n1: utxo["amount"] - Decimal("0.001")})
        signed = w1.signrawtransactionwithwallet(raw)["hex"]
        assert_equal(n1.testmempoolaccept([signed])[0]["reject-reason"], "bi3qs-not-active")
        assert_equal(n1.getmempoolinfo()["size"], 0)


if __name__ == "__main__":
    WalletBI3QSTest(__file__).main()
