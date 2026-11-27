#!/usr/bin/env python3
# Copyright (c) 2026-present The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or http://www.opensource.org/licenses/mit-license.php.
"""Check that BI3LYX mainnet and testnet addresses and wallets stay isolated."""

from test_framework.test_framework import BitcoinTestFramework
from test_framework.test_node import ErrorMatch
from test_framework.util import assert_equal, assert_raises_rpc_error, initialize_datadir, p2p_port


class NetworkIsolationTest(BitcoinTestFramework):
    def set_test_params(self):
        self.setup_clean_chain = True
        self.num_nodes = 2
        self.chain = ""
        self.extra_args = [[], []]
        self.extra_init = [{"chain": ""}, {"chain": "testnet"}]
        self.wallet_names = [False, False]

    def _initialize_chain_clean(self):
        for i, init_args in enumerate(self.extra_init):
            initialize_datadir(
                self.options.tmpdir,
                i,
                init_args["chain"],
                self.disable_autoconnect,
            )

    def setup_network(self):
        self.setup_nodes()

    def skip_test_if_missing_module(self):
        self.skip_if_no_wallet()

    def run_test(self):
        main_node, test_node = self.nodes
        assert_equal(main_node.getblockchaininfo()["chain"], "main")
        assert_equal(test_node.getblockchaininfo()["chain"], "test")
        assert_equal(main_node.chain_path, main_node.datadir_path)
        assert_equal(test_node.chain_path, test_node.datadir_path / "testnet")

        for node in self.nodes:
            with open(node.config_file, "a", encoding="utf-8") as config:
                config.write("\n[main]\nuacomment=main-config\n[test]\nuacomment=test-config\n")
        self.stop_nodes()
        self.start_nodes()
        main_subversion = main_node.getnetworkinfo()["subversion"]
        test_subversion = test_node.getnetworkinfo()["subversion"]
        assert "main-config" in main_subversion
        assert "test-config" not in main_subversion
        assert "test-config" in test_subversion
        assert "main-config" not in test_subversion

        self.log.info("Reject a Testnet3 peer using its distinct P2P message magic")
        with test_node.assert_debug_log(["Wrong MessageStart"], timeout=10):
            main_node.addnode(f"127.0.0.1:{p2p_port(test_node.index)}", "onetry")
        assert_equal(main_node.getnetworkinfo()["connections"], 0)
        assert_equal(test_node.getnetworkinfo()["connections"], 0)
        assert_equal(main_node.getblockchaininfo()["blocks"], 0)
        assert_equal(test_node.getblockchaininfo()["blocks"], 0)

        main_node.createwallet("main-wallet")
        test_node.createwallet("test-wallet")
        main_wallet = main_node.get_wallet_rpc("main-wallet")
        test_wallet = test_node.get_wallet_rpc("test-wallet")

        main_address = main_wallet.getnewaddress()
        test_address = test_wallet.getnewaddress()
        assert main_address.startswith("bi3")
        assert test_address.startswith("tbi3")
        assert_raises_rpc_error(-5, "Invalid", test_wallet.getaddressinfo, main_address)
        assert_raises_rpc_error(-5, "Invalid", main_wallet.getaddressinfo, test_address)

        main_node.unloadwallet("main-wallet")
        test_node.unloadwallet("test-wallet")
        self.stop_node(1)
        shared_wallet_dir = main_node.datadir_path
        test_node.assert_start_raises_init_error(
            extra_args=["-nosettings", f"-walletdir={shared_wallet_dir}", "-wallet=main-wallet"],
            expected_msg="Data is not in recognized format",
            match=ErrorMatch.PARTIAL_REGEX,
        )


if __name__ == "__main__":
    NetworkIsolationTest(__file__).main()
