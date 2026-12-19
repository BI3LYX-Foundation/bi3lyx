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
- RPCs that show the target work for yespower blocks;
- finality: once the chain is YESPOWER_FINALITY_DEPTH blocks past the fork, a block replacing a
  SHA-256d block (below the fork) is refused ("bad-fork-prior-to-yespower"); before that it is
  accepted as a side branch;
- checkpoints (-testcheckpoint, regtest only): a block contradicting a checkpoint is refused
  ("checkpoint-mismatch"), and so is any fork below a known checkpoint
  ("bad-fork-prior-to-checkpoint").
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
FINALITY_DEPTH = 10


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

    def fork_block(self, node, height):
        """A SHA-256d block replacing the block at `height` (built on the active block at height - 1)."""
        parent = node.getblockheader(node.getblockhash(height - 1))
        self.fork_counter = getattr(self, "fork_counter", 0) + 1  # each test block is distinct
        block = create_block(int(parent["hash"], 16), create_coinbase(height, extra_output_script=b"\x51"),
                             ntime=parent["time"] + self.fork_counter)
        block.solve()
        return block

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

        self.log.info("Before the finality depth, a fork below the fork height is still a valid side branch")
        assert node0.getblockcount() < FORK + FINALITY_DEPTH
        side = self.fork_block(node0, FORK - 5)
        assert_equal(node0.submitblock(side.serialize().hex()), "inconclusive")
        side_tip = next(t for t in node0.getchaintips() if t["hash"] == side.hash_hex)
        assert side_tip["status"] in ("valid-headers", "valid-fork"), side_tip

        self.log.info("The node mines yespower blocks")
        self.generatetoaddress(node0, 15, addr)
        assert node0.getblockcount() >= FORK + 14

        self.log.info("Past the finality depth, a block replacing a SHA-256d block is refused")
        assert node0.getblockcount() >= FORK + FINALITY_DEPTH
        for height in (FORK - 1, FORK - 5, 50):
            late = self.fork_block(node0, height)
            assert_equal(node0.submitblock(late.serialize().hex()), "bad-fork-prior-to-yespower")
        # The side branch accepted earlier can no longer be extended either.
        ext = create_block(side.hash_int, create_coinbase(FORK - 4), ntime=side.nTime + 1)
        ext.solve()
        assert_equal(node0.submitblock(ext.serialize().hex()), "bad-fork-prior-to-yespower")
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

        self.log.info("Checkpoints: a contradicting block and forks below a known checkpoint are refused")
        # Checkpoint above the fork height, so that the finality rule (heights below the fork) does not
        # apply and the checkpoint rules are checked on their own. The checkpoint rules run before the
        # yespower check, so SHA-256d-solved test blocks reach them.
        cp_height = FORK + 5
        cp_hash = node1.getblockhash(cp_height)
        self.restart_node(1, extra_args=self.extra_args[1] + [f"-testcheckpoint={cp_height}@{cp_hash}"])
        assert_equal(node1.getbestblockhash(), tip)
        bad_cp = self.fork_block(node1, cp_height)
        assert_equal(node1.submitblock(bad_cp.serialize().hex()), "checkpoint-mismatch")
        below = self.fork_block(node1, FORK + 2)
        assert_equal(node1.submitblock(below.serialize().hex()), "bad-fork-prior-to-checkpoint")
        above = self.fork_block(node1, cp_height + 5)
        # Above the checkpoint the block is only judged on its proof of work: yespower may or may not
        # accept a SHA-256d-solved block, but the checkpoint rules do not refuse it.
        assert node1.submitblock(above.serialize().hex()) in ("inconclusive", "high-hash")
        self.restart_node(1, extra_args=self.extra_args[1])
        assert_equal(node1.getbestblockhash(), tip)

        self.log.info("Mining continues after restart")
        self.connect_nodes(0, 1)
        height = node0.getblockcount()
        self.generatetoaddress(node1, 3, addr)
        assert_equal(node0.getblockcount(), height + 3)


if __name__ == '__main__':
    YespowerTest(__file__).main()
