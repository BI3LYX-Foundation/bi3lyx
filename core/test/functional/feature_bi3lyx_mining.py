#!/usr/bin/env python3
# Copyright (c) 2026-present The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or https://opensource.org/license/mit/.
"""Test BI3LYX block rewards, transaction mining, and Regtest persistence."""

import copy
from decimal import Decimal

from test_framework.address import address_to_scriptpubkey
from test_framework.blocktools import (
    add_witness_commitment,
    COINBASE_MATURITY,
    create_block,
    create_coinbase,
    NORMAL_GBT_REQUEST_PARAMS,
    REGTEST_N_BITS,
    REGTEST_TARGET,
)
from test_framework.messages import COIN, uint256_from_compact
from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import assert_equal


class Bi3lyxMiningTest(BitcoinTestFramework):
    def set_test_params(self):
        self.chain = "regtest"
        self.setup_clean_chain = True
        self.num_nodes = 2

    def skip_test_if_missing_module(self):
        self.skip_if_no_wallet()

    def run_test(self):
        node = self.nodes[0]
        node.createwallet("miner")
        node.createwallet("receiver")
        miner = node.get_wallet_rpc("miner")
        receiver = node.get_wallet_rpc("receiver")
        mining_address = miner.getnewaddress("mining")

        template = node.getblocktemplate(NORMAL_GBT_REQUEST_PARAMS)
        assert_equal(template["height"], 1)
        assert_equal(template["coinbasevalue"], 50 * COIN)
        assert_equal(int(template["bits"], 16), REGTEST_N_BITS)
        assert_equal(int(template["target"], 16), REGTEST_TARGET)

        block = create_block(
            tmpl=template,
            coinbase=create_coinbase(
                height=template["height"],
                script_pubkey=address_to_scriptpubkey(mining_address),
            ),
        )
        add_witness_commitment(block)
        assert_equal(block.vtx[0].vout[0].nValue, template["coinbasevalue"])
        assert_equal(block.vtx[0].vout[-1].scriptPubKey.hex(), template["default_witness_commitment"])

        proposal = node.getblocktemplate(template_request={
            "data": block.serialize().hex(),
            "mode": "proposal",
            **NORMAL_GBT_REQUEST_PARAMS,
        })
        assert_equal(proposal, None)

        target = uint256_from_compact(block.nBits)
        invalid_pow_block = copy.deepcopy(block)
        while invalid_pow_block.hash_int <= target:
            invalid_pow_block.nNonce += 1
        assert_equal(invalid_pow_block.is_valid(), False)
        assert_equal(node.submitblock(invalid_pow_block.serialize().hex()), "high-hash")

        block.solve()
        assert_equal(block.is_valid(), True)
        assert block.hash_int <= target
        assert_equal(node.submitblock(block.serialize().hex()), None)
        assert_equal(node.getblockcount(), 1)
        assert_equal(node.getblockhash(1), block.hash_hex)
        self.sync_blocks()
        assert_equal(self.nodes[1].getblockcount(), 1)
        assert_equal(self.nodes[1].getblockhash(1), block.hash_hex)
        block_info = node.getblock(block.hash_hex, 2)
        assert_equal(block_info["height"], 1)
        assert_equal(block_info["bits"], template["bits"])
        assert_equal(block_info["tx"][0]["vout"][0]["value"], Decimal("50"))

        self.generatetoaddress(node, COINBASE_MATURITY - 1, mining_address)
        assert_equal(miner.getbalance(), Decimal("0"))
        self.generatetoaddress(node, 1, mining_address)
        assert_equal(miner.getbalance(), Decimal("50"))

        receive_address = receiver.getnewaddress("payment")
        txid = miner.sendtoaddress(receive_address, Decimal("1"))
        template = node.getblocktemplate(NORMAL_GBT_REQUEST_PARAMS)
        tx_template = next(tx for tx in template["transactions"] if tx["txid"] == txid)
        assert_equal(template["coinbasevalue"], 50 * COIN + tx_template["fee"])

        self.generatetoaddress(node, 1, mining_address)
        block_hash = node.getbestblockhash()
        block = node.getblock(block_hash, 2)
        assert_equal(block["height"], COINBASE_MATURITY + 2)
        assert_equal(block["bits"], template["bits"])
        assert_equal(block["tx"][1]["txid"], txid)
        assert_equal(block["tx"][0]["vout"][0]["scriptPubKey"]["address"], mining_address)
        coinbase_value = sum(int(output["value"] * COIN) for output in block["tx"][0]["vout"])
        assert_equal(coinbase_value, 50 * COIN + tx_template["fee"])
        assert int(block_hash, 16) <= REGTEST_TARGET
        assert_equal(receiver.getbalance(), Decimal("1"))

        self.stop_node(0)
        self.start_node(0)
        node = self.nodes[0]
        node.loadwallet("miner")
        node.loadwallet("receiver")
        miner = node.get_wallet_rpc("miner")
        receiver = node.get_wallet_rpc("receiver")
        assert_equal(node.getblockcount(), COINBASE_MATURITY + 2)
        assert_equal(node.getbestblockhash(), block_hash)
        assert_equal(receiver.getbalance(), Decimal("1"))
        assert_equal(miner.getbalance(), Decimal("99") - Decimal(tx_template["fee"]) / COIN)


if __name__ == "__main__":
    Bi3lyxMiningTest(__file__).main()
