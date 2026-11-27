#!/usr/bin/env python3
# Copyright (c) 2026-present The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or https://opensource.org/license/mit/.
"""Smoke-test BI3LYX network startup and wrong-Genesis datadir rejection."""

import shutil
import signal
import subprocess
import tempfile
import time
from pathlib import Path

from test_framework.test_framework import BitcoinTestFramework


GENESIS_HASHES = {
    "main": "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8",
    "test": "000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943",
    "testnet4": "00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043",
    "signet": "00000008819873e925422c1ff0f99f7cc9bbb232af63a077a480a3633bee1ef6",
    "regtest": "0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206",
}


class Bi3lyxNetworkCompatibilityTest(BitcoinTestFramework):
    def set_test_params(self):
        self.chain = "regtest"
        self.setup_clean_chain = True
        self.num_nodes = 1

    def start_and_stop_isolated_node(self, chain, datadir):
        datadir.mkdir()
        log_path = datadir / "node.log"
        args = self.nodes[0].binaries.node_argv() + [
            f"-datadir={datadir}",
            "-conf=/dev/null",
            "-allowignoredconf=1",
            f"-chain={chain}",
            "-daemon=0",
            "-server=0",
            "-disablewallet",
            "-listen=0",
            "-discover=0",
            "-dnsseed=0",
            "-connect=0",
            "-maxconnections=0",
            "-printtoconsole",
        ]
        with log_path.open("w") as log_file:
            process = subprocess.Popen(args, stdout=log_file, stderr=subprocess.STDOUT)
            deadline = time.monotonic() + 60
            try:
                while time.monotonic() < deadline:
                    if process.poll() is not None:
                        break
                    if log_path.exists() and "init message: Done loading" in log_path.read_text():
                        process.send_signal(signal.SIGTERM)
                        process.wait(timeout=30)
                        break
                    time.sleep(0.1)
                else:
                    raise AssertionError(f"{chain} node did not finish loading")
            finally:
                if process.poll() is None:
                    process.send_signal(signal.SIGTERM)
                    process.wait(timeout=30)
        output = log_path.read_text()
        assert process.returncode == 0, f"{chain} node exited with {process.returncode}:\n{output}"
        assert f"new best={GENESIS_HASHES[chain]} height=0" in output, output
        return output

    def run_test(self):
        with tempfile.TemporaryDirectory(prefix="bi3lyx-network-startup-") as temp_dir:
            root = Path(temp_dir)
            for chain in GENESIS_HASHES:
                self.log.info(f"Start isolated {chain} node and verify its genesis")
                output = self.start_and_stop_isolated_node(chain, root / chain)
                assert "init message: Done loading" in output

        self.log.info("Copy a Testnet3 block index into a Mainnet datadir and verify safe rejection")
        with tempfile.TemporaryDirectory(prefix="bi3lyx-wrong-genesis-") as temp_dir:
            datadir = Path(temp_dir)
            self.start_and_stop_isolated_node("test", datadir / "test")
            testnet_blocks = datadir / "test" / "testnet" / "blocks"
            mainnet_blocks = datadir / "blocks"
            shutil.copytree(testnet_blocks, mainnet_blocks)
            block_files = sorted(path.name for path in mainnet_blocks.glob("blk*.dat"))
            args = self.nodes[0].binaries.node_argv() + [
                f"-datadir={datadir}",
                "-conf=/dev/null",
                "-daemon=0",
                "-server=0",
                "-disablewallet",
                "-listen=0",
                "-discover=0",
                "-dnsseed=0",
                "-connect=0",
                "-maxconnections=0",
                "-printtoconsole",
            ]
            result = subprocess.run(args, capture_output=True, text=True, timeout=60, check=False)
            output = result.stdout + result.stderr
            assert result.returncode != 0, f"Mainnet unexpectedly opened a Testnet3 datadir:\n{output}"
            assert "Incorrect or no genesis block found. Wrong datadir for network?" in output, output
            assert sorted(path.name for path in mainnet_blocks.glob("blk*.dat")) == block_files
            assert (mainnet_blocks / "index" / "CURRENT").is_file()


if __name__ == "__main__":
    Bi3lyxNetworkCompatibilityTest(__file__).main()
