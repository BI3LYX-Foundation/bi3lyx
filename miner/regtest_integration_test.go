package main

import (
	"context"
	"encoding/binary"
	"encoding/hex"
	"os"
	"strings"
	"testing"
)

// Integration test against a real BI3LYX Core regtest node with yespower active, run by
// core/test or by hand:
//
//	BI3LYX_REGTEST_RPC=http://127.0.0.1:PORT BI3LYX_REGTEST_COOKIE=/path/.cookie \
//	BI3LYX_REGTEST_SCRIPT=<payout scriptPubKey hex> BI3LYX_REGTEST_BLOCKS=N go test -run Regtest
//
// It uses the miner's own template parsing, header building, nonce search and block
// serialization (runMiner itself only accepts Mainnet), then checks that Core accepts each block.
func TestRegtestMinerBlocksAcceptedByCore(t *testing.T) {
	url := os.Getenv("BI3LYX_REGTEST_RPC")
	if url == "" {
		t.Skip("BI3LYX_REGTEST_RPC not set")
	}
	script, err := hex.DecodeString(os.Getenv("BI3LYX_REGTEST_SCRIPT"))
	if err != nil || len(script) == 0 {
		t.Fatal("BI3LYX_REGTEST_SCRIPT must be a scriptPubKey in hex")
	}
	blocks := 3
	if n := os.Getenv("BI3LYX_REGTEST_BLOCKS"); n != "" {
		blocks = 0
		for _, c := range n {
			blocks = blocks*10 + int(c-'0')
		}
	}
	rpc, err := newRPCClient(url, os.Getenv("BI3LYX_REGTEST_COOKIE"))
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	for i := 0; i < blocks; i++ {
		template, err := getTemplate(ctx, rpc)
		if err != nil {
			t.Fatal(err)
		}
		header, transactions, target, err := prepareWork(template, script)
		if err != nil {
			t.Fatal(err)
		}
		nonce, err := findNonce(ctx, template.PowAlgorithm, header, target, 2, &strings.Builder{})
		if err != nil {
			t.Fatal(err)
		}
		binary.LittleEndian.PutUint32(header[76:80], nonce)
		var result *string
		if err := rpc.call(ctx, "submitblock", []any{hex.EncodeToString(serializeBlock(header, transactions))}, &result); err != nil {
			t.Fatal(err)
		}
		if result != nil && *result != "" {
			t.Fatalf("Core rejected the block at height %d (%s): %s", template.Height, template.PowAlgorithm, *result)
		}
		t.Logf("height %d (%s) accepted", template.Height, template.PowAlgorithm)
	}
}
