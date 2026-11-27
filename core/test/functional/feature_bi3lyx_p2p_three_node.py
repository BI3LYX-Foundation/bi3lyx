#!/usr/bin/env python3
# Copyright (c) 2026-present The BI3LYX developers
# Distributed under the MIT software license, see the accompanying
# file COPYING or https://opensource.org/license/mit/.
"""Exercise BI3LYX P2P propagation and automatic reconnection across three nodes."""

import select
import socket
import threading
import time
from decimal import Decimal

from test_framework.test_framework import BitcoinTestFramework
from test_framework.util import assert_equal, p2p_port
from test_framework.wallet import MiniWallet


class LocalP2PProxy:
    """TCP bridge used to interrupt one local peer link without RPC disconnects."""

    def __init__(self, target_port):
        self.target = ("127.0.0.1", target_port)
        self.listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.listener.bind(("127.0.0.1", 0))
        self.listener.listen()
        self.listener.settimeout(0.2)
        self.port = self.listener.getsockname()[1]
        self.running = threading.Event()
        self.enabled = True
        self.lock = threading.Lock()
        self.sockets = set()
        self.threads = set()
        self.accepted = 0
        self.forwarded = 0
        self.accepted_at = []
        self.forwarded_at = []
        self.enabled_at = None
        self.accept_thread = None

    def start(self):
        self.running.set()
        self.accept_thread = threading.Thread(target=self._accept_loop, daemon=True)
        self.accept_thread.start()

    def _accept_loop(self):
        while self.running.is_set():
            try:
                client, _ = self.listener.accept()
            except socket.timeout:
                continue
            except OSError:
                return
            with self.lock:
                self.accepted += 1
                self.accepted_at.append(time.monotonic())
                enabled = self.enabled
            if not enabled:
                client.close()
                continue
            thread = threading.Thread(target=self._relay, args=(client,), daemon=True)
            with self.lock:
                self.threads.add(thread)
            thread.start()

    def _relay(self, client):
        upstream = None
        try:
            upstream = socket.create_connection(self.target, timeout=5)
            with self.lock:
                if not self.enabled or not self.running.is_set():
                    return
                self.sockets.update((client, upstream))
                self.forwarded += 1
                self.forwarded_at.append(time.monotonic())
            client.setblocking(False)
            upstream.setblocking(False)
            while self.running.is_set():
                with self.lock:
                    if not self.enabled:
                        break
                readable, _, exceptional = select.select(
                    (client, upstream), (), (client, upstream), 0.2
                )
                if exceptional:
                    break
                for source in readable:
                    data = source.recv(65536)
                    if not data:
                        return
                    destination = upstream if source is client else client
                    destination.setblocking(True)
                    destination.sendall(data)
                    destination.setblocking(False)
        except (OSError, TimeoutError, ValueError):
            pass
        finally:
            with self.lock:
                self.sockets.discard(client)
                if upstream is not None:
                    self.sockets.discard(upstream)
                self.threads.discard(threading.current_thread())
            for connection in (client, upstream):
                if connection is not None:
                    try:
                        connection.shutdown(socket.SHUT_RDWR)
                    except OSError:
                        pass
                    connection.close()

    def set_enabled(self, enabled):
        with self.lock:
            self.enabled = enabled
            if enabled:
                self.enabled_at = time.monotonic()
            sockets = list(self.sockets) if not enabled else []
        for connection in sockets:
            try:
                connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            connection.close()

    def stop(self):
        self.running.clear()
        self.listener.close()
        with self.lock:
            sockets = list(self.sockets)
            threads = list(self.threads)
        for connection in sockets:
            try:
                connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            connection.close()
        if self.accept_thread is not None:
            self.accept_thread.join(timeout=2)
        for thread in threads:
            thread.join(timeout=2)


class Bi3lyxP2PThreeNodeTest(BitcoinTestFramework):
    def set_test_params(self):
        self.chain = "regtest"
        self.setup_clean_chain = True
        self.num_nodes = 3
        self.disable_autoconnect = True
        self.proxy = LocalP2PProxy(p2p_port(2))
        self.extra_args = [
            [],
            [f"-addnode=127.0.0.1:{self.proxy.port}"],
            [],
        ]
        self.wallet = None
        self.txs = []
        self.scenario_times = []

    def setup_network(self):
        self.proxy.start()
        try:
            self.setup_nodes()
            self.connect_nodes(0, 1)
            self.wait_until(lambda: [len(node.getpeerinfo()) for node in self.nodes] == [1, 2, 1])
        except BaseException:
            self.proxy.stop()
            raise

    def run_scenario(self, number, description, action):
        started = time.monotonic()
        self.log.info("SCENARIO %02d START: %s", number, description)
        try:
            action()
        except Exception as error:
            elapsed = time.monotonic() - started
            self.scenario_times.append((number, description, "FAIL", elapsed, str(error)))
            self.log.error(
                "SCENARIO %02d FAIL after %.3f seconds: %s", number, elapsed, error
            )
            raise
        elapsed = time.monotonic() - started
        self.scenario_times.append((number, description, "PASS", elapsed, ""))
        self.log.info("SCENARIO %02d PASS in %.3f seconds", number, elapsed)

    def wait_for_peer_verack(self, node, log_offset, peer_id):
        marker = f"received: verack (0 bytes) peer={peer_id}"

        def verack_received():
            with open(node.debug_log_path, encoding="utf-8", errors="replace") as log_file:
                log_file.seek(log_offset)
                return marker in log_file.read()

        self.wait_until(verack_received, timeout=30)

    def run_test(self):
        try:
            self.run_scenario(1, "three-node line topology", self.test_topology)
            self.prepare_wallet()
            self.run_scenario(2, "propagate 20 independent transactions", self.test_tx_propagation)
            self.run_scenario(3, "detect duplicate transaction submission", self.test_duplicate)
            self.run_scenario(4, "replace a conflicting transaction with RBF", self.test_rbf)
            self.run_scenario(5, "propagate 10 successive blocks", self.test_block_propagation)
            self.run_scenario(6, "detect an interrupted peer link", self.test_link_interruption)
            self.run_scenario(
                7, "reconnect automatically without peer RPCs", self.test_automatic_reconnect
            )
            self.run_scenario(
                8, "synchronize the isolated node after reconnection", self.test_resync
            )
            self.run_scenario(
                9, "restart a temporary node and resynchronize", self.test_restart_resync
            )
            self.run_scenario(
                10, "verify final chain and height consistency", self.test_final_consistency
            )
            self.run_scenario(
                11, "remove addnode while a retry is scheduled", self.test_remove_addnode_retry
            )
            self.run_scenario(
                12, "stop a node while its addnode retry is pending", self.test_stop_during_retry
            )
        finally:
            self.proxy.stop()

    def test_topology(self):
        assert_equal([len(node.getpeerinfo()) for node in self.nodes], [1, 2, 1])
        assert all(node.getblockchaininfo()["chain"] == "regtest" for node in self.nodes)

    def prepare_wallet(self):
        self.wallet = MiniWallet(self.nodes[0])
        self.log.info("Preparation: mine and synchronize 121 blocks for mature independent inputs")
        started = time.monotonic()
        self.generatetoaddress(
            self.nodes[0], 121, self.wallet.get_address(), sync_fun=self.no_op
        )
        self.sync_blocks()
        self.wallet.rescan_utxos()
        assert_equal([node.getblockchaininfo()["blocks"] for node in self.nodes], [121, 121, 121])
        self.log.info("Preparation completed in %.3f seconds", time.monotonic() - started)

    def test_tx_propagation(self):
        for _ in range(20):
            self.txs.append(
                self.wallet.send_self_transfer(
                    from_node=self.nodes[0],
                    confirmed_only=True,
                )
            )
        txids = {tx["txid"] for tx in self.txs}
        self.wait_until(lambda: all(txids <= set(node.getrawmempool()) for node in self.nodes))
        self.sync_mempools()
        self.log.info("Propagated %d distinct transactions; mempool sizes=%s",
                      len(txids), [len(node.getrawmempool()) for node in self.nodes])
        assert_equal(len(txids), 20)

    def test_duplicate(self):
        tx = self.txs[0]
        returned_txid = self.nodes[0].sendrawtransaction(hexstring=tx["hex"])
        assert_equal(returned_txid, tx["txid"])
        self.sync_mempools()
        assert all(tx["txid"] in node.getrawmempool() for node in self.nodes)
        assert_equal([len(node.getrawmempool()) for node in self.nodes], [20, 20, 20])

    def test_rbf(self):
        utxo = self.wallet.get_utxo(confirmed_only=True, mark_as_spent=False)
        original = self.wallet.create_self_transfer(
            utxo_to_spend=utxo,
            sequence=0,
            fee=Decimal("0.00001000"),
        )
        replacement = self.wallet.create_self_transfer(
            utxo_to_spend=utxo,
            sequence=0,
            fee=Decimal("0.00010000"),
        )
        self.nodes[0].sendrawtransaction(original["hex"], 0)
        self.wait_until(
            lambda: all(original["txid"] in node.getrawmempool() for node in self.nodes)
        )
        self.nodes[0].sendrawtransaction(replacement["hex"], 0)
        self.wait_until(
            lambda: all(
                replacement["txid"] in node.getrawmempool()
                and original["txid"] not in node.getrawmempool()
                for node in self.nodes
            )
        )
        self.sync_mempools()

    def test_block_propagation(self):
        self.generatetoaddress(
            self.nodes[0], 10, self.wallet.get_address(), sync_fun=self.no_op
        )
        self.sync_blocks()
        assert_equal([node.getblockchaininfo()["blocks"] for node in self.nodes], [131, 131, 131])

    def test_link_interruption(self):
        self.proxy.set_enabled(False)
        self.wait_until(
            lambda: len(self.nodes[1].getpeerinfo()) == 1
            and len(self.nodes[2].getpeerinfo()) == 0
        )
        self.log.info(
            "Proxy disabled; peer counts=%s, accepted sessions=%d, forwarded sessions=%d",
            [len(node.getpeerinfo()) for node in self.nodes],
            self.proxy.accepted,
            self.proxy.forwarded,
        )

    def test_automatic_reconnect(self):
        isolated_height = self.nodes[2].getblockchaininfo()["blocks"]
        self.generatetoaddress(
            self.nodes[0], 2, self.wallet.get_address(), sync_fun=self.no_op
        )
        self.sync_blocks(self.nodes[:2])
        assert_equal(self.nodes[2].getblockchaininfo()["blocks"], isolated_height)
        assert_equal(len(self.nodes[2].getpeerinfo()), 0)
        with self.proxy.lock:
            accepted_before = len(self.proxy.accepted_at)
            forwarded_before = len(self.proxy.forwarded_at)
        node_log_offset = self.nodes[1].debug_log_size(encoding="utf-8")
        self.proxy.set_enabled(True)
        self.wait_until(
            lambda: [len(node.getpeerinfo()) for node in self.nodes] == [1, 2, 1],
            timeout=90,
        )
        with self.proxy.lock:
            enabled_at = self.proxy.enabled_at
            tcp_accepted_at = self.proxy.accepted_at[accepted_before]
            forwarded_at = self.proxy.forwarded_at[forwarded_before]
        assert enabled_at is not None
        peer_matches = [
            peer
            for peer in self.nodes[1].getpeerinfo()
            if peer["addr"] == f"127.0.0.1:{self.proxy.port}"
        ]
        assert_equal(len(peer_matches), 1)
        peer_id = peer_matches[0]["id"]
        self.wait_for_peer_verack(self.nodes[1], node_log_offset, peer_id)
        stable_peer_id = peer_id
        handshake_at = time.monotonic()
        self.wait_until(
            lambda: self.nodes[2].getblockchaininfo()["blocks"] == isolated_height + 2
            and self.nodes[2].getbestblockhash() == self.nodes[0].getbestblockhash(),
            timeout=30,
        )
        sync_at = time.monotonic()
        self.log.info(
            "Reconnect timings (one sample): available-to-TCP-accept=%.3f ms, "
            "TCP-accept-to-forward=%.3f ms, forwarded-to-verack=%.3f ms, "
            "verack-to-sync=%.3f ms, available-to-sync=%.3f ms; "
            "new forwarded sessions=%d",
            (tcp_accepted_at - enabled_at) * 1000,
            (forwarded_at - tcp_accepted_at) * 1000,
            (handshake_at - forwarded_at) * 1000,
            (sync_at - handshake_at) * 1000,
            (sync_at - enabled_at) * 1000,
            len(self.proxy.forwarded_at) - forwarded_before,
        )
        self.log.info("Holding the peer stable for 301 seconds to verify backoff reset")
        time.sleep(301)
        stable_peers = [
            peer
            for peer in self.nodes[1].getpeerinfo()
            if peer["addr"] == f"127.0.0.1:{self.proxy.port}"
        ]
        assert_equal([peer["id"] for peer in stable_peers], [stable_peer_id])
        self.proxy.set_enabled(False)
        self.wait_until(
            lambda: [len(node.getpeerinfo()) for node in self.nodes] == [1, 1, 0],
            timeout=30,
        )
        time.sleep(0.5)
        with self.proxy.lock:
            accepted_before = len(self.proxy.accepted_at)
            forwarded_before = len(self.proxy.forwarded_at)
        node_log_offset = self.nodes[1].debug_log_size(encoding="utf-8")
        self.proxy.set_enabled(True)
        self.wait_until(
            lambda: [len(node.getpeerinfo()) for node in self.nodes] == [1, 2, 1],
            timeout=10,
        )
        with self.proxy.lock:
            enabled_at = self.proxy.enabled_at
            tcp_accepted_at = self.proxy.accepted_at[accepted_before]
            forwarded_at = self.proxy.forwarded_at[forwarded_before]
        assert enabled_at is not None
        reconnect_delay_ms = (tcp_accepted_at - enabled_at) * 1000
        assert reconnect_delay_ms <= 5_500, (
            f"Stable-peer backoff was not reset: reconnect took {reconnect_delay_ms:.3f} ms"
        )
        peer_matches = [
            peer
            for peer in self.nodes[1].getpeerinfo()
            if peer["addr"] == f"127.0.0.1:{self.proxy.port}"
        ]
        assert_equal(len(peer_matches), 1)
        self.wait_for_peer_verack(self.nodes[1], node_log_offset, peer_matches[0]["id"])
        handshake_at = time.monotonic()
        self.wait_until(
            lambda: self.nodes[2].getblockchaininfo()["blocks"] == isolated_height + 2
            and self.nodes[2].getbestblockhash() == self.nodes[0].getbestblockhash(),
            timeout=30,
        )
        sync_at = time.monotonic()
        self.log.info(
            "Stable-reset timings (one sample): available-to-TCP-accept=%.3f ms, "
            "TCP-accept-to-forward=%.3f ms, forwarded-to-verack=%.3f ms, "
            "verack-to-sync=%.3f ms",
            reconnect_delay_ms,
            (forwarded_at - tcp_accepted_at) * 1000,
            (handshake_at - forwarded_at) * 1000,
            (sync_at - handshake_at) * 1000,
        )

    def test_resync(self):
        self.sync_blocks()
        heights = [node.getblockchaininfo()["blocks"] for node in self.nodes]
        assert_equal(heights, [133, 133, 133])
        assert_equal(len({node.getbestblockhash() for node in self.nodes}), 1)

    def test_restart_resync(self):
        self.stop_node(2)
        self.generatetoaddress(
            self.nodes[0], 1, self.wallet.get_address(), sync_fun=self.no_op
        )
        self.sync_blocks(self.nodes[:2])
        with self.proxy.lock:
            accepted_before = len(self.proxy.accepted_at)
            forwarded_before = len(self.proxy.forwarded_at)
        node_log_offset = self.nodes[1].debug_log_size(encoding="utf-8")
        availability_started = time.monotonic()
        self.start_node(2)
        availability_at = time.monotonic()
        self.wait_until(
            lambda: len(self.nodes[1].getpeerinfo()) == 2
            and len(self.nodes[2].getpeerinfo()) == 1,
            timeout=90,
        )
        with self.proxy.lock:
            tcp_accepted_at = self.proxy.accepted_at[accepted_before]
            forwarded_at = self.proxy.forwarded_at[forwarded_before]
        peer_matches = [
            peer
            for peer in self.nodes[1].getpeerinfo()
            if peer["addr"] == f"127.0.0.1:{self.proxy.port}"
        ]
        assert_equal(len(peer_matches), 1)
        self.wait_for_peer_verack(self.nodes[1], node_log_offset, peer_matches[0]["id"])
        handshake_at = time.monotonic()
        self.sync_blocks()
        sync_at = time.monotonic()
        assert_equal([node.getblockchaininfo()["blocks"] for node in self.nodes], [134, 134, 134])
        self.log.info(
            "Restart timings (one sample): process-start-to-RPC-ready=%.3f ms, "
            "RPC-ready-to-peer-TCP=%.3f ms, proxy-accept-to-forward=%.3f ms, "
            "forwarded-to-verack=%.3f ms, verack-to-sync=%.3f ms",
            (availability_at - availability_started) * 1000,
            (forwarded_at - availability_at) * 1000,
            (forwarded_at - tcp_accepted_at) * 1000,
            (handshake_at - forwarded_at) * 1000,
            (sync_at - handshake_at) * 1000,
        )

    def test_final_consistency(self):
        chain_info = [node.getblockchaininfo() for node in self.nodes]
        assert_equal([info["chain"] for info in chain_info], ["regtest"] * 3)
        assert_equal([info["blocks"] for info in chain_info], [134, 134, 134])
        assert_equal(len({info["bestblockhash"] for info in chain_info}), 1)
        for height in (0, 1, 121, 133, 134):
            assert_equal(
                {node.getblockhash(height) for node in self.nodes},
                {self.nodes[0].getblockhash(height)},
            )
        self.log.info(
            "Final best block=%s, heights=%s, mempool sizes=%s",
            chain_info[0]["bestblockhash"],
            [info["blocks"] for info in chain_info],
            [len(node.getrawmempool()) for node in self.nodes],
        )

    def test_remove_addnode_retry(self):
        self.proxy.set_enabled(False)
        self.wait_until(
            lambda: len(self.nodes[1].getpeerinfo()) == 1
            and len(self.nodes[2].getpeerinfo()) == 0,
            timeout=30,
        )
        self.nodes[1].addnode(
            node=f"127.0.0.1:{self.proxy.port}",
            command="remove",
        )
        with self.proxy.lock:
            accepted_after_removal = len(self.proxy.accepted_at)
        time.sleep(6)
        with self.proxy.lock:
            accepted_after_wait = len(self.proxy.accepted_at)
        assert_equal(accepted_after_wait, accepted_after_removal)

    def test_stop_during_retry(self):
        with self.proxy.lock:
            accepted_before_add = len(self.proxy.accepted_at)
        self.nodes[1].addnode(
            node=f"127.0.0.1:{self.proxy.port}",
            command="add",
        )
        self.wait_until(
            lambda: len(self.proxy.accepted_at) > accepted_before_add,
            timeout=10,
        )
        time.sleep(0.25)
        self.stop_node(1)


if __name__ == "__main__":
    Bi3lyxP2PThreeNodeTest(__file__).main()
