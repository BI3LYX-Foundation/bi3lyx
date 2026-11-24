# BI3LYX Mainnet filter-checkpoint trust

The wallet currently trusts only the compiled BI3LYX Mainnet Genesis filter
checkpoint. It deliberately refuses any runtime-supplied checkpoint beyond
Genesis. BIP157 filter headers are not committed by consensus block headers;
a quorum of peers, a single node RPC response, or matching files from
unverified operators is not an authenticated trust anchor.

## Candidate generation

Run this tool against a fully synchronized local BI3LYX Core node with
`-blockfilterindex=1` enabled. Keep RPC bound to loopback and use the node's
cookie file:

```sh
BI3LYX_COOKIE_PATH=/path/to/BI3LYX/.cookie \
BI3LYX_RPC_URL=http://127.0.0.1:19332/ \
node wallet-light-core/tools/generate-mainnet-filter-checkpoints.js 100000
```

The utility rejects non-Mainnet nodes, non-BI3LYX subversions, incomplete
header synchronization, a Genesis mismatch, a stale chain tip during the run,
or any per-block filter header that differs from a BIP157 header recomputed
from the Genesis anchor. It emits checkpoints at 1000-block intervals and the
requested height. The output is explicitly unsigned and is not accepted by
the wallet.

Generate and preserve outputs independently on at least two fully validating
nodes operated by different organizations. Compare the network, height,
observed tip, every block hash, and every filter header; operators must verify
their node binaries, chain state, and independence out-of-band. Matching
outputs are evidence of consistency, not proof of operator independence or
authority.

## Authentication and activation

An authenticated checkpoint release requires all of the following:

1. A reviewed candidate and reproducible generation instructions.
2. Independent full-node results and a documented comparison.
3. An authenticated BI3LYX release-signing key and a signed manifest binding
   the network, Genesis, height, block hash, filter header, and source revision.
4. Independent review of the signature and checkpoint values before a wallet
   release compiles them in as trust anchors.

No officially authenticated BI3LYX Mainnet checkpoint beyond Genesis, seed
operator list, or release-signing public key was available during this work.
Consequently, no candidate is promoted, no arbitrary checkpoint is accepted,
and Mainnet wallet balances remain fail-closed past Genesis. A local candidate
must never be treated as a release signature or imported directly into the
application.
