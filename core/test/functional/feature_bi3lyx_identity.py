#!/usr/bin/env python3
# Copyright (c) 2026-present The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or https://opensource.org/license/mit/.
"""Test BI3LYX version, wallet address formats, and default data isolation."""

import os
import signal
import subprocess
import tempfile
import time
from pathlib import Path

from test_framework.descriptors import descsum_create
from test_framework.segwit_addr import decode_segwit_address, encode_segwit_address
from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import assert_equal
from test_framework.wallet_util import generate_keypair


class Bi3lyxIdentityTest(BitcoinTestFramework):
    def set_test_params(self):
        self.chain = "regtest"
        self.setup_clean_chain = True
        self.num_nodes = 1

    def skip_test_if_missing_module(self):
        self.skip_if_no_wallet()

    def test_default_data_directory(self):
        with tempfile.TemporaryDirectory(prefix="bi3lyx-default-datadir-") as home:
            home_path = Path(home)
            bitcoin_dir = home_path / ".bitcoin"
            bitcoin_dir.mkdir()
            sentinel = bitcoin_dir / "preserve.txt"
            sentinel.write_text("unchanged")

            bi3lyx_dir = home_path / ".bi3lyx"
            bi3lyx_dir.mkdir()
            config = bi3lyx_dir / "bi3lyx.conf"
            config.write_text("debuglogfile=identity-test.log\n")

            env = os.environ.copy()
            env["HOME"] = home
            log_path = bi3lyx_dir / "identity-test.log"
            args = self.nodes[0].binaries.node_argv() + [
                "-daemon=0",
                "-server=0",
                "-disablewallet",
                "-listen=0",
                "-discover=0",
                "-dnsseed=0",
                "-connect=0",
                "-maxconnections=0",
                "-printtoconsole=0",
            ]
            process = subprocess.Popen(args, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            try:
                deadline = time.monotonic() + 60
                while time.monotonic() < deadline:
                    if process.poll() is not None:
                        break
                    if log_path.is_file() and "init message: Done loading" in log_path.read_text(errors="replace"):
                        process.send_signal(signal.SIGTERM)
                        process.wait(timeout=30)
                        break
                    time.sleep(0.1)
                else:
                    raise AssertionError("BI3LYX node did not finish loading with the default datadir")
            finally:
                if process.poll() is None:
                    process.send_signal(signal.SIGTERM)
                    process.wait(timeout=30)
            output = process.stdout.read().decode(errors="replace") if process.stdout else ""
            assert process.returncode == 0, output
            assert log_path.is_file(), "bi3lyx.conf was not read from the default BI3LYX datadir"
            assert f"Default data directory {bi3lyx_dir}" in log_path.read_text(errors="replace")
            assert sentinel.read_text() == "unchanged"
            assert list(bitcoin_dir.iterdir()) == [sentinel]

    def run_test(self):
        node = self.nodes[0]
        self.log.info("Check the public BI3LYX user-agent and wallet address encodings")
        info = node.getnetworkinfo()
        assert info["subversion"].startswith("/BI3LYX:1.2.1")

        node.createwallet("source")
        source = node.get_wallet_rpc("source")
        legacy_address = source.getnewaddress("", "legacy")
        segwit_address = source.getnewaddress("", "bech32")
        taproot_address = source.getnewaddress("", "bech32m")

        assert_equal(legacy_address, source.validateaddress(legacy_address)["address"])
        assert source.validateaddress(legacy_address)["isvalid"]
        assert segwit_address.startswith("bi3t1")
        assert source.validateaddress(segwit_address)["isvalid"]
        assert taproot_address.startswith("bi3t1p")
        assert source.validateaddress(taproot_address)["isvalid"]
        witness_version, witness_program = decode_segwit_address("bi3t", segwit_address)
        testnet_address = encode_segwit_address("tbi3", witness_version, witness_program)
        assert not source.validateaddress(testnet_address)["isvalid"]

        self.log.info("Verify WIF export/import and wallet backup restoration")
        private_key, _ = generate_keypair(wif=True)
        private_descriptor = descsum_create(f"pkh({private_key})")
        node.createwallet("imported", blank=True)
        imported = node.get_wallet_rpc("imported")
        import_result = imported.importdescriptors([{"desc": private_descriptor, "timestamp": "now"}])
        assert import_result[0]["success"]
        imported_address = node.deriveaddresses(private_descriptor)[0]
        assert imported.getaddressinfo(imported_address)["ismine"]
        assert any(private_key in entry["desc"] for entry in imported.listdescriptors(private=True)["descriptors"])

        backup = node.datadir_path / "source-wallet.backup"
        source.backupwallet(str(backup))
        node.unloadwallet("source")
        node.restorewallet("restored", str(backup))
        restored = node.get_wallet_rpc("restored")
        assert restored.getaddressinfo(legacy_address)["ismine"]

        self.test_default_data_directory()


if __name__ == "__main__":
    Bi3lyxIdentityTest(__file__).main()
