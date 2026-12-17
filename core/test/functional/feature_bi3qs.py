#!/usr/bin/env python3
# Copyright (c) 2026 The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or http://www.opensource.org/licenses/mit-license.php.
"""BI3-QS: hybrid ECDSA + ML-DSA-44 witness v2 outputs (doc/bi3-qs.md).

node0: BI3-QS active (regtest default).
node1: BI3-QS activation height not reached (-testactivationheight=bi3qs@100000), simulating
       mainnet before block 990.
The two nodes are deliberately NOT connected: they follow different rules.
"""
from decimal import Decimal

from test_framework.messages import tx_from_hex
from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import (
    assert_equal,
    assert_greater_than,
    assert_raises_rpc_error,
)



class BI3QSTest(BitcoinTestFramework):
    def set_test_params(self):
        self.num_nodes = 2
        self.setup_clean_chain = True
        self.extra_args = [["-txindex"], ["-testactivationheight=bi3qs@100000"]]

    def skip_test_if_missing_module(self):
        self.skip_if_no_wallet()

    def setup_network(self):
        self.setup_nodes()  # no connections between the two nodes

    # ---------------------------------------------------------------- helpers
    def fund_v2(self, node, address, amount):
        """Send `amount` to `address` from the wallet, mine it and return (txid, vout, amount)."""
        txid = node.sendtoaddress(address, amount)
        self.generate(node, 1, sync_fun=self.no_op)
        tx = node.getrawtransaction(txid, True)
        vout = next(o["n"] for o in tx["vout"] if o["scriptPubKey"].get("address") == address)
        return txid, vout, Decimal(amount)

    def spend_raw(self, node, utxo, fee=Decimal("0.0002")):
        txid, vout, amount = utxo
        dest = node.getnewaddress(address_type="bech32")
        return node.createrawtransaction([{"txid": txid, "vout": vout}], [{dest: amount - fee}])

    def tamper(self, tx_hex, item, byte_index, mask=0x01, replacement=None):
        tx = tx_from_hex(tx_hex)
        stack = tx.wit.vtxinwit[0].scriptWitness.stack
        if replacement is not None:
            stack[item] = replacement
        else:
            b = bytearray(stack[item])
            b[byte_index] ^= mask
            stack[item] = bytes(b)
        return tx.serialize().hex()

    def assert_rejected_everywhere(self, node, tx_hex, reason_fragment):
        """Rejected by the mempool AND inside a block (consensus)."""
        res = node.testmempoolaccept([tx_hex])[0]
        assert_equal(res["allowed"], False)
        assert reason_fragment in res["reject-reason"], res["reject-reason"]
        assert_raises_rpc_error(-25, reason_fragment, self.generateblock, node, output=node.getnewaddress(), transactions=[tx_hex], sync_fun=self.no_op)

    # ------------------------------------------------------------------- test
    def run_test(self):
        node, legacy = self.nodes
        self.generate(node, 110, sync_fun=self.no_op)
        self.generate(legacy, 110, sync_fun=self.no_op)

        self.log.info("Deployment status")
        assert_equal(node.getdeploymentinfo()["deployments"]["bi3qs"]["active"], True)
        # Before its activation height (mainnet before block 990) it is listed but inactive.
        assert_equal(legacy.getdeploymentinfo()["deployments"]["bi3qs"], {"type": "buried", "active": False, "height": 100000})

        self.log.info("Key generation is deterministic and yields a witness v2 bech32m address")
        k1 = node.bi3qs_keygen()
        again = node.bi3qs_keygen(k1["seed"])
        assert_equal(k1, again)
        assert k1["address"].startswith("bi3t1z"), k1["address"]
        assert_equal(len(k1["mldsa_pubkey"]), 2 * 1312)
        assert_equal(len(k1["ecdsa_pubkey"]), 2 * 33)
        info = node.getaddressinfo(k1["address"])
        assert_equal(info["witness_version"], 2)
        assert_equal(info["scriptPubKey"], k1["scriptPubKey"])

        self.log.info("Receive funds on a BI3-QS address and spend them")
        utxo = self.fund_v2(node, k1["address"], 10)
        raw = self.spend_raw(node, utxo)
        signed = node.bi3qs_signrawtransaction(raw, [k1["seed"]])
        assert_equal(signed["signed"], 1)
        assert_equal(signed["complete"], True)
        accept = node.testmempoolaccept([signed["hex"]])[0]
        assert accept["allowed"], accept
        self.log.info(f"  BI3-QS 1-in/1-out transaction: {accept['vsize']} vbytes")
        assert_greater_than(1100, accept["vsize"])
        spend_txid = node.sendrawtransaction(signed["hex"])
        self.generate(node, 1, sync_fun=self.no_op)
        assert_equal(node.getrawtransaction(spend_txid, True)["confirmations"], 1)

        self.log.info("Forged spends are rejected by the mempool and inside blocks")
        k2 = node.bi3qs_keygen()
        attacker = node.bi3qs_keygen()
        utxo2 = self.fund_v2(node, k2["address"], 5)
        good = node.bi3qs_signrawtransaction(self.spend_raw(node, utxo2), [k2["seed"]])["hex"]

        self.log.info("  - quantum attacker forging only the ECDSA half")
        self.assert_rejected_everywhere(node, self.tamper(good, 1, 1000, 0x10), "BI3-QS ML-DSA-44")
        self.log.info("  - attacker breaking only the ML-DSA half")
        self.assert_rejected_everywhere(node, self.tamper(good, 0, 5), "BI3-QS ECDSA")
        self.log.info("  - attacker substituting his own keys")
        forged = node.bi3qs_signrawtransaction(self.spend_raw(node, utxo2), [attacker["seed"]], [
            {"txid": utxo2[0], "vout": utxo2[1], "scriptPubKey": k2["scriptPubKey"], "amount": utxo2[2]}])
        assert_equal(forged["signed"], 0)  # the attacker's keys do not match the output
        swapped = self.tamper(good, 3, 0, replacement=bytes.fromhex(attacker["mldsa_pubkey"]))
        self.assert_rejected_everywhere(node, swapped, "Witness program hash mismatch")
        self.log.info("  - malformed witness (missing item)")
        tx = tx_from_hex(good)
        tx.wit.vtxinwit[0].scriptWitness.stack = tx.wit.vtxinwit[0].scriptWitness.stack[:3]
        self.assert_rejected_everywhere(node, tx.serialize().hex(), "BI3-QS witness")

        self.log.info("  - the genuine transaction still confirms")
        node.sendrawtransaction(good)
        self.generate(node, 1, sync_fun=self.no_op)

        self.log.info("Existing (legacy P2WPKH) funds are unaffected after activation")
        addr = node.getnewaddress(address_type="bech32")
        txid = node.sendtoaddress(addr, 3)
        self.generate(node, 1, sync_fun=self.no_op)
        assert_equal(node.gettransaction(txid)["confirmations"], 1)
        node.sendall([node.getnewaddress(address_type="bech32")], inputs=[
            {"txid": txid, "vout": next(o["n"] for o in node.getrawtransaction(txid, True)["vout"] if o["scriptPubKey"].get("address") == addr)}])
        self.generate(node, 1, sync_fun=self.no_op)

        self.log.info("Mixed transaction: one legacy input + one BI3-QS input")
        k3 = node.bi3qs_keygen()
        utxo3 = self.fund_v2(node, k3["address"], 2)
        legacy_utxo = next(u for u in node.listunspent() if u["amount"] > 1 and u["spendable"])
        dest = node.getnewaddress(address_type="bech32")
        raw = node.createrawtransaction(
            [{"txid": utxo3[0], "vout": utxo3[1]}, {"txid": legacy_utxo["txid"], "vout": legacy_utxo["vout"]}],
            [{dest: utxo3[2] + legacy_utxo["amount"] - Decimal("0.001")}])
        part = node.bi3qs_signrawtransaction(raw, [k3["seed"]])
        assert_equal((part["signed"], part["complete"]), (1, False))
        full = node.signrawtransactionwithwallet(part["hex"])
        assert full["complete"], full.get("errors")
        # Signing order does not matter: the BI3-QS signature does not cover other inputs' witnesses.
        assert_equal(node.testmempoolaccept([full["hex"]])[0]["allowed"], True)
        node.sendrawtransaction(full["hex"])
        self.generate(node, 1, sync_fun=self.no_op)

        self.log.info("Mixed transaction, reverse order: wallet signs first, BI3-QS second")
        k4 = node.bi3qs_keygen()
        utxo4 = self.fund_v2(node, k4["address"], 2)
        legacy_utxo = next(u for u in node.listunspent() if u["amount"] > 1 and u["spendable"])
        raw = node.createrawtransaction(
            [{"txid": legacy_utxo["txid"], "vout": legacy_utxo["vout"]}, {"txid": utxo4[0], "vout": utxo4[1]}],
            [{node.getnewaddress(address_type="bech32"): utxo4[2] + legacy_utxo["amount"] - Decimal("0.001")}])
        first = node.signrawtransactionwithwallet(raw)
        assert_equal(first["complete"], False)  # BI3-QS input still unsigned
        final = node.bi3qs_signrawtransaction(first["hex"], [k4["seed"]])
        assert_equal((final["signed"], final["complete"]), (1, True))
        node.sendrawtransaction(final["hex"])
        self.generate(node, 1, sync_fun=self.no_op)

        self.log.info("Before activation (node1): BI3-QS is refused so that no real funds can be lost")
        assert_raises_rpc_error(-1, "BI3-QS is not active", legacy.bi3qs_keygen)
        v2_address = node.bi3qs_keygen()["address"]
        raw = legacy.createrawtransaction([], [{v2_address: 1}])
        # the wallet refuses to build it...
        assert_raises_rpc_error(-4, "not active yet on this network", legacy.fundrawtransaction, raw)
        # ...and the mempool refuses one built by hand
        utxo = legacy.listunspent()[0]
        raw = legacy.createrawtransaction([{"txid": utxo["txid"], "vout": utxo["vout"]}], [{v2_address: utxo["amount"] - Decimal("0.001")}])
        signed = legacy.signrawtransactionwithwallet(raw)["hex"]
        res = legacy.testmempoolaccept([signed])[0]
        assert_equal((res["allowed"], res["reject-reason"]), (False, "bi3qs-not-active"))
        # Legacy behaviour on node1 is unchanged.
        legacy.sendtoaddress(legacy.getnewaddress(address_type="bech32"), 1)
        self.generate(legacy, 1, sync_fun=self.no_op)
        assert_equal(legacy.getmempoolinfo()["size"], 0)


if __name__ == "__main__":
    BI3QSTest(__file__).main()
