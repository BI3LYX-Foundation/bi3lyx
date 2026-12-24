#!/usr/bin/env python3
# Copyright (c) 2026 The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or http://www.opensource.org/licenses/mit-license.php.
"""Checkpoints covering a whole range of blocks (doc/yespower.md), with -testcheckpoint on regtest.

node0 has the reference chain. node1 has another chain with more work.
- With only the last block of the range listed, a new node follows the other chain when that chain
  ends below it (this is why every block of the range is listed on mainnet).
- With every block listed, a new node refuses the other chain and follows the reference chain.
- A node that already stored the other chain drops it at start-up and syncs the reference chain,
  also with -reindex and -reindex-chainstate.
"""
from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import assert_equal, p2p_port

COMMON = 5
REFERENCE = 20
OTHER = 28
LAST = 30


class CheckpointsTest(BitcoinTestFramework):
    def set_test_params(self):
        self.num_nodes = 5
        self.setup_clean_chain = True

    def setup_network(self):
        self.setup_nodes()

    def run_test(self):
        reference, other, sparse, full, late = self.nodes
        addr = reference.get_deterministic_priv_key().address

        self.log.info("Build the reference chain and a longer chain that forks early")
        blocks = self.generatetoaddress(reference, COMMON, addr, sync_fun=self.no_op)
        for block in blocks:
            assert_equal(other.submitblock(reference.getblock(block, 0)), None)
        self.generatetoaddress(reference, REFERENCE - COMMON, addr, sync_fun=self.no_op)
        self.generatetoaddress(other, OTHER - COMMON, other.get_deterministic_priv_key().address, sync_fun=self.no_op)
        tip = reference.getbestblockhash()
        other_tip = other.getbestblockhash()
        first_other = other.getblockhash(COMMON + 1)
        assert int(other.getblockheader(other_tip)["chainwork"], 16) > int(reference.getblockheader(tip)["chainwork"], 16)
        every = [f"-testcheckpoint={h}@{reference.getblockhash(h)}" for h in range(1, REFERENCE + 1)]

        self.log.info("One checkpoint above the end of the other chain does not stop it")
        self.restart_node(2, extra_args=[f"-testcheckpoint={LAST}@{'11' * 32}"])
        self.connect_nodes(2, 0)
        self.sync_blocks([reference, sparse])
        self.disconnect_nodes(2, 0)  # the reference node has no checkpoint: keep it on its chain
        self.connect_nodes(2, 1)
        self.wait_until(lambda: sparse.getbestblockhash() == other_tip)

        self.log.info("With every block listed, a new node refuses the other chain, even seen first")
        self.restart_node(3, extra_args=every)
        with full.assert_debug_log(["checkpoint-mismatch"], timeout=30):
            # The connection is dropped as soon as the headers are refused.
            full.addnode(f"127.0.0.1:{p2p_port(1)}", "onetry")
        assert full.getblockcount() <= COMMON
        for height in range(1, OTHER + 1):
            full.submitblock(other.getblock(other.getblockhash(height), 0))
        assert_equal(full.getblockcount(), COMMON)
        assert_equal(full.submitblock(other.getblock(first_other, 0)), "checkpoint-mismatch")
        self.connect_nodes(3, 0)
        self.wait_until(lambda: full.getbestblockhash() == tip)

        self.log.info("A node that stored the other chain drops it at start-up")
        for height in range(1, OTHER + 1):
            late.submitblock(other.getblock(other.getblockhash(height), 0))
        assert_equal(late.getbestblockhash(), other_tip)
        assert_equal(reference.getbestblockhash(), tip)
        for extra in (["-reindex-chainstate"], []):
            self.restart_node(4, extra_args=["-connect=0"])
            assert_equal(late.getbestblockhash(), other_tip)
            self.stop_node(4)
            with late.assert_debug_log(["does not match the checkpoint: dropping it"], timeout=30):
                self.start_node(4, extra_args=every + extra)
                self.wait_until(lambda: late.getblockcount() == COMMON)
            assert_equal(late.getblockchaininfo()["headers"], COMMON)
            if extra:
                # Store the other chain again for the next round.
                self.restart_node(4)
                late.reconsiderblock(first_other)
                assert_equal(late.getbestblockhash(), other_tip)
        self.log.info("The decision is kept, and the node syncs the reference chain")
        self.restart_node(4, extra_args=every)
        assert_equal(late.getblockcount(), COMMON)
        self.connect_nodes(4, 0)
        self.wait_until(lambda: late.getbestblockhash() == tip)

        self.log.info("-reindex does not load the other chain back")
        self.restart_node(4, extra_args=every + ["-reindex"])
        self.wait_until(lambda: late.getbestblockhash() == tip)
        self.connect_nodes(4, 0)
        self.generatetoaddress(reference, 2, addr, sync_fun=lambda: self.sync_blocks([reference, late]))

        self.log.info("Start-up leaves a matching chain untouched")
        with late.assert_debug_log([], unexpected_msgs=["does not match the checkpoint"]):
            self.restart_node(4, extra_args=every)
        assert_equal(late.getbestblockhash(), reference.getbestblockhash())


if __name__ == '__main__':
    CheckpointsTest(__file__).main()
