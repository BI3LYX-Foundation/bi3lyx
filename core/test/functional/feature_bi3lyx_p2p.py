#!/usr/bin/env python3
# Copyright (c) 2026-present The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or https://opensource.org/license/mit/.
"""Test BI3LYX peer bootstrap, transaction/block relay, and reorganization."""

from test_framework.blocktools import create_block, create_coinbase
from test_framework.p2p import P2PDataStore
from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import assert_equal
from test_framework.wallet import MiniWallet


class Bi3lyxP2PTest(BitcoinTestFramework):
    def set_test_params(self):
        self.chain = "regtest"
        self.setup_clean_chain = True
        self.num_nodes = 3

    def setup_network(self):
        self.setup_nodes()
        self.connect_nodes(0, 1)
        self.connect_nodes(2, 1)
        self.sync_all()

    def run_test(self):
        node0, node1, node2 = self.nodes
        wallets = [MiniWallet(node) for node in self.nodes]

        self.log.info("Check three independent Regtest nodes connect through manual peer bootstrap")
        assert_equal([len(node.getpeerinfo()) for node in self.nodes], [1, 2, 1])
        assert all(node.getblockchaininfo()["chain"] == "regtest" for node in self.nodes)

        self.log.info("Relay a transaction across the three-node topology")
        self.generatetoaddress(node0, 101, wallets[0].get_address(), sync_fun=self.no_op)
        self.sync_blocks()
        wallets[0].rescan_utxos()
        tx = wallets[0].send_self_transfer(from_node=node0)
        self.sync_mempools()
        assert all(tx["txid"] in node.getrawmempool() for node in self.nodes)

        self.log.info("Mine and relay a block containing the transaction")
        self.generatetoaddress(node0, 1, wallets[0].get_address(), sync_fun=self.no_op)
        self.sync_blocks()
        block = node2.getblock(node2.getbestblockhash(), 2)
        assert_equal(block["tx"][1]["txid"], tx["txid"])

        self.log.info("Reject an over-reward block delivered over P2P")
        tip = node1.getblock(node1.getbestblockhash())
        height = tip["height"] + 1
        invalid_block = create_block(
            int(tip["hash"], 16),
            create_coinbase(height, nValue=100),
            ntime=tip["time"] + 1,
        )
        invalid_block.solve()
        peer = node1.add_p2p_connection(P2PDataStore())
        peer.send_blocks_and_test(
            [invalid_block],
            node1,
            success=False,
            reject_reason="bad-cb-amount",
            expect_disconnect=True,
        )
        assert_equal(node1.getbestblockhash(), block["hash"])

        self.log.info("Partition the network, build competing chains, and reconnect")
        self.disconnect_nodes(1, 2)
        self.generatetoaddress(node0, 2, wallets[0].get_address(), sync_fun=self.no_op)
        self.sync_blocks(self.nodes[:2])
        self.generatetoaddress(node2, 3, wallets[2].get_address(), sync_fun=self.no_op)
        node2_fork_tip = node2.getbestblockhash()
        assert node0.getbestblockhash() != node2_fork_tip
        assert_equal(len(node2.getpeerinfo()), 0)

        self.connect_nodes(2, 1)
        self.sync_blocks()
        assert all(node.getbestblockhash() == node2_fork_tip for node in self.nodes)
        assert_equal([len(node.getpeerinfo()) for node in self.nodes], [1, 2, 1])


if __name__ == "__main__":
    Bi3lyxP2PTest(__file__).main()
