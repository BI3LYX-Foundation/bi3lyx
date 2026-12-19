#!/usr/bin/env python3
"""BI3LYX Public API client for Python 3.8+. Standard library only.

Specification: ../openapi.yaml. License: MIT.

Library use:
    from bi3lyx_api import BI3LYXClient
    api = BI3LYXClient()
    print(api.overview()["height"])

Command line:
    python3 bi3lyx_api.py overview
    python3 bi3lyx_api.py block 1500
    python3 bi3lyx_api.py address bi31... [limit] [offset]
    python3 bi3lyx_api.py wallet bi31...,bi31...
    python3 bi3lyx_api.py broadcast <signed-raw-tx-hex>
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from decimal import Decimal

DEFAULT_BASE_URL = "https://bi3lyx.com/api"
SATS_PER_BI3 = 100_000_000
_HASH = re.compile(r"^[0-9a-fA-F]{64}$")
_HEX = re.compile(r"^[0-9a-fA-F]+$")


class BI3LYXApiError(Exception):
    def __init__(self, status, error):
        super().__init__(f"BI3LYX API {status}: {error}")
        self.status = status
        self.error = error


def format_bi3(sats):
    """Formats an integer amount of satoshis as BI3, e.g. 150000000 -> '1.5'."""
    value = Decimal(int(sats)) / SATS_PER_BI3
    text = format(value, "f")
    return text.rstrip("0").rstrip(".") if "." in text else text


def _check_hash(value, name):
    if not isinstance(value, str) or not _HASH.match(value):
        raise ValueError(f"{name} must be 64 hexadecimal characters")
    return value


class BI3LYXClient:
    def __init__(self, base_url=DEFAULT_BASE_URL, retries=3, timeout=15):
        self.base_url = base_url.rstrip("/")
        self.retries = retries
        self.timeout = timeout

    def request(self, path, params=None, body=None):
        query = urllib.parse.urlencode({k: v for k, v in (params or {}).items() if v is not None})
        url = f"{self.base_url}/{path}" + (f"?{query}" if query else "")
        data = json.dumps(body).encode() if body is not None else None
        headers = {"Accept": "application/json", "User-Agent": "bi3lyx-api-tools/1.0"}
        if data is not None:
            headers["Content-Type"] = "application/json"
        for attempt in range(self.retries + 1):
            request = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
            try:
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    return json.load(response)
            except urllib.error.HTTPError as error:
                try:
                    message = json.load(error).get("error", f"HTTP {error.code}")
                except ValueError:
                    message = f"HTTP {error.code}"
                if error.code in (429, 503) and attempt < self.retries:
                    time.sleep(2 * 2 ** attempt)
                    continue
                raise BI3LYXApiError(error.code, message) from None

    def explorer(self, type_, **params):
        return self.request("explorer", {"type": type_, **params})

    # Explorer
    def overview(self):
        return self.explorer("overview")

    def index_status(self):
        return self.explorer("index-status")

    def mempool(self):
        return self.explorer("mempool")

    def block(self, height_or_hash):
        if isinstance(height_or_hash, int):
            return self.explorer("indexed-block", height=height_or_hash)
        return self.explorer("indexed-block", hash=_check_hash(height_or_hash, "hash"))

    def blocks(self, limit=20, before=None):
        return self.explorer("blocks", limit=limit, before=before)

    def iterate_blocks(self, stop_height=0, page_size=100):
        """Yields blocks from the tip down to stop_height (inclusive)."""
        before = None
        while True:
            page = self.blocks(limit=page_size, before=before)
            if not page:
                return
            for block in page:
                if block["height"] < stop_height:
                    return
                yield block
            before = page[-1]["height"]
            if before <= stop_height:
                return

    def transaction(self, txid):
        return self.explorer("indexed-transaction", txid=_check_hash(txid, "txid"))

    def address(self, address, limit=50, offset=0):
        return self.explorer("address", address=address, limit=limit, offset=offset)

    def stats(self, days=30):
        return self.explorer("stats", days=days)

    def mining_rewards(self, days=30):
        return self.explorer("mining-rewards", days=days)

    # Wallet
    def wallet_status(self):
        return self.request("wallet", {"type": "status"})

    def fee(self, target_blocks=2):
        return self.request("wallet", {"type": "fee", "target": target_blocks})

    def wallet(self, addresses, limit=50, offset=0):
        addresses = [addresses] if isinstance(addresses, str) else list(addresses)
        if not 1 <= len(addresses) <= 50:
            raise ValueError("give between 1 and 50 addresses")
        return self.request("wallet", {"type": "wallet", "addresses": ",".join(addresses),
                                       "limit": limit, "offset": offset})

    def wallet_transaction(self, txid):
        return self.request("wallet", {"type": "tx", "txid": _check_hash(txid, "txid")})

    def broadcast(self, raw_tx_hex):
        """Broadcasts a transaction that is already fully signed. Never send keys or seeds."""
        if not _HEX.match(raw_tx_hex or "") or len(raw_tx_hex) % 2:
            raise ValueError("raw_tx_hex must be an even-length hexadecimal string")
        return self.request("wallet", body={"action": "broadcast", "rawTx": raw_tx_hex})

    # Status
    def status(self, locale="en"):
        return self.request("status", {"locale": locale})


def main(argv):
    api = BI3LYXClient(os.environ.get("BI3LYX_API_URL", DEFAULT_BASE_URL))
    commands = {
        "overview": lambda a: api.overview(),
        "status": lambda a: api.status(),
        "index-status": lambda a: api.index_status(),
        "mempool": lambda a: api.mempool(),
        "block": lambda a: api.block(int(a[0]) if a[0].isdigit() else a[0]),
        "blocks": lambda a: api.blocks(int(a[0]) if a else 20, int(a[1]) if len(a) > 1 else None),
        "tx": lambda a: api.transaction(a[0]),
        "address": lambda a: api.address(a[0], *(int(x) for x in a[1:3])),
        "wallet": lambda a: api.wallet([x for x in a[0].split(",") if x]),
        "fee": lambda a: api.fee(int(a[0]) if a else 2),
        "stats": lambda a: api.stats(int(a[0]) if a else 30),
        "mining-rewards": lambda a: api.mining_rewards(int(a[0]) if a else 30),
        "broadcast": lambda a: api.broadcast(a[0]),
    }
    if not argv or argv[0] not in commands:
        print(f"usage: bi3lyx_api.py <{'|'.join(commands)}> [arguments]", file=sys.stderr)
        return 2
    try:
        print(json.dumps(commands[argv[0]](argv[1:]), indent=2))
    except (BI3LYXApiError, ValueError, IndexError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
