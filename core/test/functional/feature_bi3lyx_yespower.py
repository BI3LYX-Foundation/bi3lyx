#!/usr/bin/env python3
# Copyright (c) 2026 The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or http://www.opensource.org/licenses/mit-license.php.
"""yespower proof of work (doc/yespower.md).

node0 and node1 activate yespower at height FORK (-testactivationheight=yespower@FORK).
Checks:
- getblocktemplate announces sha256d before FORK and yespower from FORK on;
- the internal miner crosses the fork, node1 follows over P2P;
- after the fork a block that only has SHA-256d proof of work is rejected ("high-hash"),
  while the same kind of block is accepted before the fork;
- restart and -reindex reload the yespower chain;
- RPCs that show the target work for yespower blocks.
"""
from test_framework.blocktools import (
    add_witness_commitment,
    create_block,
    create_coinbase,
)
from test_framework.messages import msg_block, uint256_from_compact
from test_framework.p2p import P2PDataStore
from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import (
    assert_equal,
)

FORK = 120


class YespowerTest(BitcoinTestFramework):
    def set_test_params(self):
        self.num_nodes = 2
        self.setup_clean_chain = True
        self.extra_args = [[f"-testactivationheight=yespower@{FORK}"]] * 2

    def sha256d_only_block(self, node):
        """A block on node's tip whose SHA-256d meets the target. Returns it unsolved for yespower."""
        tmpl = node.getblocktemplate({"rules": ["segwit"]})
        block = create_block(tmpl=tmpl, coinbase=create_coinbase(height=tmpl["height"]))
        add_witness_commitment(block)
        block.solve()
        return block

    def find_sha256d_only_block(self, node):
        """Submit SHA-256d-solved blocks on node's tip until one is rejected as high-hash; return it.

        Regtest targets are 0x207fffff for both algorithms, so a SHA-256d solution also satisfies
        yespower about half of the time: such a block is valid and simply becomes the next block."""
        for _ in range(40):
            assert node.getblockcount() + 1 >= FORK
            block = self.sha256d_only_block(node)
            assert block.hash_int <= uint256_from_compact(block.nBits)
            result = node.submitblock(block.serialize().hex())
            if result == "high-hash":
                return block
            assert_equal(result, None)
            assert_equal(node.getbestblockhash(), block.hash_hex)
        raise AssertionError("no SHA-256d-only block found in 40 tries")

    def run_test(self):
        node0, node1 = self.nodes
        addr = node0.get_deterministic_priv_key().address

        info = node0.getdeploymentinfo()["deployments"]["yespower"]
        assert_equal(info["type"], "buried")
        assert_equal(info["height"], FORK)
        assert_equal(info["active"], False)

        self.log.info("Before the fork: SHA-256d")
        self.generatetoaddress(node0, FORK - 2, addr)
        assert_equal(node0.getblocktemplate({"rules": ["segwit"]})["powalgorithm"], "sha256d")
        block = self.sha256d_only_block(node0)
        assert_equal(node0.submitblock(block.serialize().hex()), None)
        self.sync_blocks()
        assert_equal(node0.getblockcount(), FORK - 1)

        self.log.info("At the fork: the template asks for yespower")
        tmpl = node0.getblocktemplate({"rules": ["segwit"]})
        assert_equal(tmpl["height"], FORK)
        assert_equal(tmpl["powalgorithm"], "yespower")

        self.log.info("After the fork, a block with only SHA-256d proof of work is rejected")
        bad = self.find_sha256d_only_block(node0)
        assert node0.getblockcount() >= FORK - 1
        self.sync_blocks()

        self.log.info("The same block sent over P2P is rejected by the other node")
        peer = node1.add_p2p_connection(P2PDataStore())
        with node1.assert_debug_log(expected_msgs=["proof of work does not match the algorithm of height", "Misbehaving"]):
            peer.send_without_ping(msg_block(bad))
            peer.wait_for_disconnect()
        assert_equal(node1.getbestblockhash(), node0.getbestblockhash())

        self.log.info("The node mines yespower blocks")
        self.generatetoaddress(node0, 15, addr)
        assert node0.getblockcount() >= FORK + 14
        info = node0.getdeploymentinfo()["deployments"]["yespower"]
        assert_equal(info["active"], True)
        assert_equal(node1.getbestblockhash(), node0.getbestblockhash())

        self.log.info("RPCs show yespower targets")
        best = node0.getbestblockhash()
        header = node0.getblockheader(best)
        assert_equal(header["bits"], "207fffff")
        assert_equal(int(header["target"], 16), uint256_from_compact(0x207fffff))
        node0.getblock(best, 2)
        node0.getmininginfo()
        node0.getblockchaininfo()

        self.log.info("Restart and -reindex reload the yespower chain")
        tip = node0.getbestblockhash()
        self.restart_node(0)
        assert_equal(node0.getbestblockhash(), tip)
        self.restart_node(1, extra_args=self.extra_args[1] + ["-reindex"])
        assert_equal(node1.getbestblockhash(), tip)
        node0.verifychain(4, 0)
        node1.verifychain(4, 0)

        self.log.info("Mining continues after restart")
        self.connect_nodes(0, 1)
        height = node0.getblockcount()
        self.generatetoaddress(node1, 3, addr)
        assert_equal(node0.getblockcount(), height + 3)


if __name__ == '__main__':
    YespowerTest(__file__).main()
