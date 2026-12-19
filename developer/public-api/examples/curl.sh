#!/bin/sh
# BI3LYX Public API: curl examples. Read-only calls are safe to run as is.
# Specification: ../openapi.yaml. Rate limit: 30 explorer/status calls per minute per IP.
set -eu
API="${BI3LYX_API_URL:-https://bi3lyx.com/api}"
ADDRESS="${1:-bi31z0z4nh5lnevu9pu7pck7p6swae7n7w8y32zvsagcaks6rpeqqwtmssgydkn}"

echo "# Chain overview (height, best block, difficulty, latest blocks)"
curl -fsS "$API/explorer?type=overview"; echo

echo "# Block 1500 from the index"
curl -fsS "$API/explorer?type=indexed-block&height=1500" || echo "(not mined yet)"; echo

echo "# The 5 latest blocks; pass the lowest height as before= for older ones"
curl -fsS "$API/explorer?type=blocks&limit=5"; echo

echo "# Address history, 10 entries"
curl -fsS "$API/explorer?type=address&address=$ADDRESS&limit=10"; echo

echo "# Balance and UTXOs for up to 50 comma-separated addresses"
curl -fsS "$API/wallet?type=wallet&addresses=$ADDRESS&limit=5"; echo

echo "# Fee estimate for confirmation within 2 blocks (sat/vB)"
curl -fsS "$API/wallet?type=fee&target=2"; echo

echo "# Site and explorer status"
curl -fsS "$API/status"; echo

# Broadcast a transaction you signed yourself (never send keys or seeds):
# curl -fsS -X POST "$API/wallet" -H 'Content-Type: application/json' \
#      -d '{"action":"broadcast","rawTx":"<signed transaction hex>"}'
