# BI3LYX Public API — developer tools

Version 1.0.0 · API root `https://bi3lyx.com/api` · License MIT

The BI3LYX website serves a public HTTP API with BI3LYX Mainnet data read from the
official nodes. It is read-only, with one exception: it can relay a transaction
that you have already signed. It never receives private keys, seeds or passwords.

| File | Content |
|---|---|
| `openapi.yaml` | OpenAPI 3.1 specification: every endpoint, parameter, response field and error |
| `clients/bi3lyx-api.mjs` | JavaScript client for Node.js 18+ and browsers, no dependencies, with a command line |
| `clients/bi3lyx_api.py` | Python 3.8+ client, standard library only, with a command line |
| `examples/curl.sh` | Ready-to-run `curl` calls |

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /api/explorer?type=…` | Blocks, transactions, address history, mempool, daily statistics, mining rewards |
| `GET /api/wallet?type=…` | Balance, UTXOs and history for up to 50 addresses; fee estimate; transaction status |
| `POST /api/wallet` | Broadcast a signed transaction: `{"action":"broadcast","rawTx":"<hex>"}` |
| `GET /api/status` | Website and explorer health |

Explorer types: `overview`, `block`, `transaction`, `index-status`, `blocks`,
`indexed-block`, `indexed-transaction`, `address`, `mempool`, `stats`, `mining-rewards`.
Wallet types: `status`, `fee`, `wallet`, `tx`. See `openapi.yaml` for the parameters of each.

## Quick start

```sh
curl "https://bi3lyx.com/api/explorer?type=overview"
node clients/bi3lyx-api.mjs block 1500
python3 clients/bi3lyx_api.py address bi31z0z4nh5lnevu9pu7pck7p6swae7n7w8y32zvsagcaks6rpeqqwtmssgydkn 10
```

```js
import { BI3LYXClient, formatBI3 } from "./clients/bi3lyx-api.mjs";
const api = new BI3LYXClient();
const view = await api.wallet(["bi31..."]);
console.log(formatBI3(view.balanceSats), "BI3");
```

```python
from bi3lyx_api import BI3LYXClient, format_bi3
api = BI3LYXClient()
for block in api.iterate_blocks(stop_height=1400):
    print(block["height"], block["hash"])
```

Set `BI3LYX_API_URL` to point the command lines at another server.

## Rules

- **Amounts.** Fields ending in `Sats` / `_sats` are integers in satoshis
  (1 BI3 = 100,000,000 sats). Explorer fields `coinbaseReward` and decoded output
  `value` are in BI3.
- **Strict parameters.** An unknown query parameter for a `type` returns 400.
- **Pagination.** `blocks`: pass the lowest height received as `before`.
  `address` and `wallet`: `limit` (1–100) and `offset`; continue while `hasMore` is true.
- **Rate limits** (per IP, 60-second window): explorer and status together 30 requests,
  wallet 60 requests. On 429 or 503 wait and retry; both clients retry with backoff.
  Explorer and status answers are cached for 5 seconds.
- **Errors.** JSON `{"error": "…"}`. Wallet errors are machine codes such as
  `invalid_address`, `too_many_addresses`, `tx_not_found`, `fee_too_low`, `rate_limited`.
- **Trust.** The API reports what the official nodes see. For full independent
  verification, run your own BI3LYX Core node.

## Address types

`scriptType` in wallet UTXOs: `p2wpkh` and `p2wsh` (bech32 v0, `bi31q…`), `p2tr`
(`bi31p…`), `bi3qs` (witness v2 post-quantum BI3-QS, `bi31z…`), `p2pkh` and `p2sh`
(Base58), or `unknown`.

## Versioning

Changes that remove or rename fields or parameters will get a new major version of
this specification and an announcement on https://bi3lyx.com before they go live.
