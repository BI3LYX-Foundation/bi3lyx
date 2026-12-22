#!/usr/bin/env python3
# Copyright (c) 2026 The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or http://www.opensource.org/licenses/mit-license.php.
"""BI3-QS wallet fixes from the 2026-12-18 review (BI3LYX Core 1.3.1).

- encryptwallet moves BI3-QS to the new seed, like the other address types (review item 3);
- createwalletdescriptor "bi3qs" rescans from activation, so a restored wallet sees its
  BI3-QS coins again (item 4);
- a PSBT signed with finalize=false keeps the BI3-QS witness (item 5);
- witness v2 programs that are not 32 bytes are refused by the wallet and not relayed (item 7).
"""
from decimal import Decimal

from test_framework.messages import CTxOut, tx_from_hex
from test_framework.script import CScript, OP_2
from test_framework.segwit_addr import encode_segwit_address
from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import (
    assert_equal,
    assert_greater_than,
    assert_raises_rpc_error,
)


class WalletBI3QSFixesTest(BitcoinTestFramework):
    def set_test_params(self):
        self.num_nodes = 1
        self.setup_clean_chain = True
        self.extra_args = [["-keypool=10"]]

    def skip_test_if_missing_module(self):
        self.skip_if_no_wallet()

    def is_bi3qs(self, addr, wallet):
        spk = wallet.getaddressinfo(addr)["scriptPubKey"]
        return spk.startswith("5220") and len(spk) == 68

    def qs_coins(self, wallet):
        return [u for u in wallet.listunspent() if self.is_bi3qs(u["address"], wallet)]

    @staticmethod
    def active_bi3qs_descs(wallet):
        return sorted(d["desc"] for d in wallet.listdescriptors()["descriptors"] if d["desc"].startswith("bi3qs(") and d["active"])

    def run_test(self):
        node = self.nodes[0]
        node.createwallet("w")
        w = node.get_wallet_rpc("w")
        miner = w.getnewaddress("", "bech32")
        self.generatetoaddress(node, 110, miner, sync_fun=self.no_op)

        # Backup taken before BI3-QS was enabled.
        old_backup = w.listdescriptors(True)["descriptors"]

        w.createwalletdescriptor("bi3qs")
        qs = w.getnewaddress("", "bi3qs")
        w.sendtoaddress(qs, 10)
        self.generate(node, 1, sync_fun=self.no_op)
        assert_greater_than(len(self.qs_coins(w)), 0)

        self.log.info("Item 4: enabling BI3-QS on a restored wallet finds the existing BI3-QS coins")
        node.createwallet("restored", blank=True)
        r = node.get_wallet_rpc("restored")
        res = r.importdescriptors([{k: v for k, v in {"desc": d["desc"], "timestamp": 0, "active": d["active"],
                                                      "internal": d.get("internal"), "range": d.get("range")}.items() if v is not None}
                                   for d in old_backup])
        assert all(x["success"] for x in res)
        assert_equal(self.qs_coins(r), [])
        assert "warnings" not in r.createwalletdescriptor("bi3qs")
        assert_equal(sorted((u["txid"], u["vout"]) for u in self.qs_coins(r)), sorted((u["txid"], u["vout"]) for u in self.qs_coins(w)))

        self.log.info("Item 5: walletprocesspsbt with finalize=false keeps the BI3-QS witness")
        coin = self.qs_coins(w)[0]
        psbt = w.walletcreatefundedpsbt([{"txid": coin["txid"], "vout": coin["vout"]}], [{miner: 1}], 0, {"add_inputs": False})["psbt"]
        processed = w.walletprocesspsbt(psbt, True, "ALL", True, False)
        fin = node.finalizepsbt(processed["psbt"])
        assert fin["complete"]
        assert node.testmempoolaccept([fin["hex"]])[0]["allowed"]

        self.log.info("Item 7: witness v2 programs that are not 32 bytes")
        hrp = qs.split("1")[0]
        bad = encode_segwit_address(hrp, 2, bytes(20))
        assert bad is not None
        assert_raises_rpc_error(-6, "version 2 witness program must be 32 bytes", w.sendtoaddress, bad, 1)
        # Not relayed either, even when built by hand.
        utxo = [u for u in w.listunspent() if not self.is_bi3qs(u["address"], w)][0]
        raw = w.createrawtransaction([{"txid": utxo["txid"], "vout": utxo["vout"]}], {miner: utxo["amount"] - Decimal("1.001")})
        tx = tx_from_hex(raw)
        tx.vout.append(CTxOut(100_000_000, CScript([OP_2, bytes(20)])))
        signed = w.signrawtransactionwithwallet(tx.serialize().hex())["hex"]
        assert_equal(node.testmempoolaccept([signed])[0]["reject-reason"], "bi3qs-bad-program-size")
        # A real 32-byte BI3-QS output is still fine.
        good = w.createrawtransaction([{"txid": utxo["txid"], "vout": utxo["vout"]}], {qs: utxo["amount"] - Decimal("0.001")})
        assert node.testmempoolaccept([w.signrawtransactionwithwallet(good)["hex"]])[0]["allowed"]

        self.log.info("Item 3: encryptwallet moves BI3-QS to the new seed")
        before = self.active_bi3qs_descs(w)
        old_bech32_root = [d["desc"] for d in w.listdescriptors()["descriptors"] if d["desc"].startswith("wpkh(") and d["active"]][0].split("]")[0]
        balance = w.getbalance()
        w.encryptwallet("pass")
        after = self.active_bi3qs_descs(w)
        assert_equal(len(after), 2)
        assert not set(before) & set(after)
        new_bech32_root = [d["desc"] for d in w.listdescriptors()["descriptors"] if d["desc"].startswith("wpkh(") and d["active"]][0].split("]")[0]
        assert old_bech32_root != new_bech32_root
        new_fpr = new_bech32_root.split("(")[1].split("/")[0][1:]
        assert all(d.startswith(f"bi3qs([{new_fpr}/") for d in after), (new_fpr, after)
        # Coins on the old BI3-QS addresses are still the wallet's, and spendable.
        assert_equal(w.getbalance(), balance)
        w.walletpassphrase("pass", 60)
        new_qs = w.getnewaddress("", "bi3qs")
        coins = [{"txid": u["txid"], "vout": u["vout"]} for u in self.qs_coins(w)]
        assert_greater_than(len(coins), 0)
        txid = w.send(outputs={new_qs: 2}, inputs=coins, add_inputs=False)["txid"]
        self.generate(node, 1, sync_fun=self.no_op)
        assert_greater_than(w.gettransaction(txid)["confirmations"], 0)


if __name__ == "__main__":
    WalletBI3QSFixesTest(__file__).main()
