package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestRunHelpReturnsSuccess(t *testing.T) {
	var output strings.Builder
	if err := run([]string{"--help"}, &output, &output); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(output.String(), "BI3LYX Core data directory") {
		t.Fatalf("help output missing options: %s", output.String())
	}
}

func TestNewRPCClientRejectsRemoteEndpoint(t *testing.T) {
	if _, err := newRPCClient("http://example.com:19332", "/unused"); err == nil {
		t.Fatal("accepted a non-loopback RPC endpoint")
	}
}

func TestDecodeSegwitAddress(t *testing.T) {
	program := make([]byte, 20)
	address := encodeTestAddress("bi3", 0, program)
	script, err := decodeSegwitAddress(address, "bi3")
	if err != nil {
		t.Fatal(err)
	}
	expected := append([]byte{0, 20}, program...)
	if string(script) != string(expected) {
		t.Fatalf("script = %x, want %x", script, expected)
	}
	if _, err := decodeSegwitAddress(encodeTestAddress("tbi3", 0, program), "bi3"); err == nil {
		t.Fatal("accepted a non-Mainnet address")
	}
}

func TestPrepareWorkBuildsCoinbaseMerkleRoot(t *testing.T) {
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	payoutScript, err := decodeSegwitAddress(address, "bi3")
	if err != nil {
		t.Fatal(err)
	}
	template := blockTemplate{
		CoinbaseAux: struct {
			Flags string `json:"flags"`
		}{Flags: "01"},
		Bits:                     "1d04d37a",
		BootstrapPayoutAddress:   address,
		CoinbaseValue:            5_000_000_000,
		CurTime:                  1_800_000_000,
		DefaultWitnessCommitment: "6a00",
		Height:                   1,
		PreviousBlockHash:        strings.Repeat("00", 32),
		Target:                   strings.Repeat("ff", 32),
		Version:                  4,
	}
	header, transactions, target, err := prepareWork(template, payoutScript)
	if err != nil {
		t.Fatal(err)
	}
	if len(transactions) != 1 || target.Cmp(new(big.Int).SetBytes(bytesRepeat(0xff, 32))) != 0 {
		t.Fatalf("transactions=%d target=%x", len(transactions), target)
	}
	_, coinbaseID, err := buildCoinbase(template, payoutScript)
	if err != nil {
		t.Fatal(err)
	}
	if string(header[36:68]) != string(coinbaseID) {
		t.Fatalf("merkle root = %x, want %x", header[36:68], coinbaseID)
	}
	if len(transactions[0]) <= 4+2+4 {
		t.Fatalf("coinbase serialization is too short: %d bytes", len(transactions[0]))
	}
}

func TestRunMinerWaitsAtGenesisWithoutRequestingWork(t *testing.T) {
	cookieFile := filepath.Join(t.TempDir(), ".cookie")
	if err := os.WriteFile(cookieFile, []byte("__cookie__:test"), 0600); err != nil {
		t.Fatal(err)
	}
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	var templateRequested atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		var rpc rpcRequest
		if err := json.NewDecoder(request.Body).Decode(&rpc); err != nil {
			t.Errorf("decode RPC request: %v", err)
			return
		}
		if rpc.Method == "getblocktemplate" {
			templateRequested.Store(true)
		}
		writer.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(writer).Encode(map[string]any{
			"result": map[string]any{
				"chain":                "main",
				"blocks":               0,
				"initialblockdownload": true,
				"bestblockhash":        strings.Repeat("0", 64),
			},
			"error": nil,
			"id":    rpc.ID,
		})
	}))
	defer server.Close()
	rpc, err := newRPCClient(server.URL, cookieFile)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	var output strings.Builder
	err = runMiner(ctx, rpc, address, 1, false, &output)
	if !errors.Is(err, context.DeadlineExceeded) || !strings.Contains(output.String(), "Mainnet bootstrap is not ready") {
		t.Fatalf("runMiner error = %v, output: %s", err, output.String())
	}
	if templateRequested.Load() {
		t.Fatal("requested mining work at Genesis")
	}
}

func TestRunMinerExplainsCoreWithNoP2PPeers(t *testing.T) {
	cookieFile := filepath.Join(t.TempDir(), ".cookie")
	if err := os.WriteFile(cookieFile, []byte("__cookie__:test"), 0600); err != nil {
		t.Fatal(err)
	}
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	var segwitRuleSent atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		var rpc rpcRequest
		if err := json.NewDecoder(request.Body).Decode(&rpc); err != nil {
			t.Errorf("decode RPC request: %v", err)
			return
		}
		writer.Header().Set("Content-Type", "application/json")
		response := map[string]any{"result": any(nil), "error": nil, "id": rpc.ID}
		switch rpc.Method {
		case "getblockchaininfo":
			response["result"] = map[string]any{
				"chain":                "main",
				"blocks":               1,
				"initialblockdownload": false,
				"bestblockhash":        strings.Repeat("1", 64),
			}
		case "getblocktemplate":
			params, ok := rpc.Params.([]any)
			if ok && len(params) == 1 {
				templateRequest, ok := params[0].(map[string]any)
				if ok {
					rules, ok := templateRequest["rules"].([]any)
					segwitRuleSent.Store(ok && len(rules) == 1 && rules[0] == "segwit")
				}
			}
			response["error"] = map[string]any{
				"code":    rpcClientNotConnected,
				"message": "BI3LYX is not connected!",
			}
		default:
			t.Errorf("unexpected RPC method %q", rpc.Method)
			return
		}
		if err := json.NewEncoder(writer).Encode(response); err != nil {
			t.Errorf("encode RPC response: %v", err)
		}
	}))
	defer server.Close()

	rpc, err := newRPCClient(server.URL, cookieFile)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	var output strings.Builder
	err = runMiner(ctx, rpc, address, 1, false, &output)
	if !errors.Is(err, context.DeadlineExceeded) ||
		!strings.Contains(output.String(), "no active P2P peers") ||
		!strings.Contains(output.String(), "already requests the segwit rule") {
		t.Fatalf("runMiner error = %v, want peer diagnostic and segwit confirmation, output: %s", err, output.String())
	}
	if !segwitRuleSent.Load() {
		t.Fatal("getblocktemplate request did not include the segwit rule")
	}
}

func TestRunMinerBootstrapOnceMinesAndStopsAtBlockOne(t *testing.T) {
	cookieFile := filepath.Join(t.TempDir(), ".cookie")
	if err := os.WriteFile(cookieFile, []byte("__cookie__:test"), 0600); err != nil {
		t.Fatal(err)
	}
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	template := blockTemplate{
		Bits:                     "1d04d37a",
		BootstrapPayoutAddress:   address,
		CoinbaseValue:            5_000_000_000,
		CurTime:                  uint32(time.Now().Unix()),
		DefaultWitnessCommitment: "6a00",
		Height:                   1,
		PreviousBlockHash:        mainnetGenesisHash,
		Target:                   strings.Repeat("f", 64),
		Version:                  4,
	}
	template.CoinbaseAux.Flags = "01"

	var templateRequests atomic.Int32
	var submissions atomic.Int32
	var submittedHash atomic.Value
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		var rpc rpcRequest
		if err := json.NewDecoder(request.Body).Decode(&rpc); err != nil {
			t.Errorf("decode RPC request: %v", err)
			return
		}
		var result any
		switch rpc.Method {
		case "getblockchaininfo":
			info := map[string]any{
				"chain": "main",
			}
			if hash := submittedHash.Load(); hash != nil {
				info["blocks"] = 1
				info["initialblockdownload"] = false
				info["bestblockhash"] = hash.(string)
			} else {
				info["blocks"] = 0
				info["initialblockdownload"] = true
				info["bestblockhash"] = mainnetGenesisHash
			}
			result = info
		case "getblocktemplate":
			templateRequests.Add(1)
			result = template
		case "submitblock":
			submissions.Add(1)
			params, ok := rpc.Params.([]any)
			if !ok || len(params) != 1 {
				t.Errorf("unexpected submitblock params: %#v", rpc.Params)
				return
			}
			blockHex, ok := params[0].(string)
			if !ok {
				t.Errorf("unexpected submitblock parameter: %#v", params[0])
				return
			}
			block, err := hex.DecodeString(blockHex)
			if err != nil || len(block) < 80 {
				t.Errorf("decode submitted block: %v", err)
				return
			}
			submittedHash.Store(hex.EncodeToString(reverseCopy(doubleSHA256(block[:80]))))
			result = nil
		default:
			t.Errorf("unexpected RPC method %q", rpc.Method)
			return
		}
		writer.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(writer).Encode(map[string]any{
			"result": result,
			"error":  nil,
			"id":     rpc.ID,
		})
	}))
	defer server.Close()
	rpc, err := newRPCClient(server.URL, cookieFile)
	if err != nil {
		t.Fatal(err)
	}

	var output strings.Builder
	if err := runMiner(context.Background(), rpc, address, 1, true, &output); err != nil {
		t.Fatal(err)
	}
	if templateRequests.Load() != 1 || submissions.Load() != 1 {
		t.Fatalf("template requests=%d, submissions=%d; want one each", templateRequests.Load(), submissions.Load())
	}
	if !strings.Contains(output.String(), "Block 1 accepted:") {
		t.Fatalf("output does not confirm block 1 activation: %s", output.String())
	}
}

func TestRunMinerBootstrapOnceRejectsWrongGenesisBeforeRequestingWork(t *testing.T) {
	cookieFile := filepath.Join(t.TempDir(), ".cookie")
	if err := os.WriteFile(cookieFile, []byte("__cookie__:test"), 0600); err != nil {
		t.Fatal(err)
	}
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	var templateRequested atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		var rpc rpcRequest
		if err := json.NewDecoder(request.Body).Decode(&rpc); err != nil {
			t.Errorf("decode RPC request: %v", err)
			return
		}
		if rpc.Method == "getblocktemplate" {
			templateRequested.Store(true)
		}
		writer.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(writer).Encode(map[string]any{
			"result": map[string]any{
				"chain":                "main",
				"blocks":               0,
				"initialblockdownload": true,
				"bestblockhash":        strings.Repeat("0", 64),
			},
			"error": nil,
			"id":    rpc.ID,
		})
	}))
	defer server.Close()
	rpc, err := newRPCClient(server.URL, cookieFile)
	if err != nil {
		t.Fatal(err)
	}
	if err := runMiner(context.Background(), rpc, address, 1, true, &strings.Builder{}); err == nil {
		t.Fatal("accepted a non-Genesis Mainnet tip for bootstrap")
	}
	if templateRequested.Load() {
		t.Fatal("requested work from a non-Genesis tip")
	}
}

func TestRunMinerBootstrapOnceRejectsKnownHeadersBeforeRequestingWork(t *testing.T) {
	cookieFile := filepath.Join(t.TempDir(), ".cookie")
	if err := os.WriteFile(cookieFile, []byte("__cookie__:test"), 0600); err != nil {
		t.Fatal(err)
	}
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	var templateRequested atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		var rpc rpcRequest
		if err := json.NewDecoder(request.Body).Decode(&rpc); err != nil {
			t.Errorf("decode RPC request: %v", err)
			return
		}
		if rpc.Method == "getblocktemplate" {
			templateRequested.Store(true)
		}
		writer.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(writer).Encode(map[string]any{
			"result": map[string]any{
				"chain":                "main",
				"blocks":               0,
				"headers":              1,
				"initialblockdownload": true,
				"bestblockhash":        mainnetGenesisHash,
			},
			"error": nil,
			"id":    rpc.ID,
		})
	}))
	defer server.Close()
	rpc, err := newRPCClient(server.URL, cookieFile)
	if err != nil {
		t.Fatal(err)
	}
	if err := runMiner(context.Background(), rpc, address, 1, true, &strings.Builder{}); err == nil {
		t.Fatal("accepted a node with a known post-Genesis header")
	}
	if templateRequested.Load() {
		t.Fatal("requested work while a post-Genesis header was known")
	}
}

func TestRunMinerBootstrapOnceRequiresSingleThread(t *testing.T) {
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	rpc := &rpcClient{}
	if err := runMiner(context.Background(), rpc, address, 2, true, &strings.Builder{}); err == nil ||
		!strings.Contains(err.Error(), "exactly one CPU thread") {
		t.Fatalf("runMiner error = %v, want single-thread rejection", err)
	}
}

func TestFindNonceUsesTargetWithoutSubmitting(t *testing.T) {
	header := [80]byte{}
	target := new(big.Int).Sub(new(big.Int).Lsh(big.NewInt(1), 256), big.NewInt(1))
	nonce, err := findNonce(context.Background(), powSHA256d, header, target, 1, &strings.Builder{})
	if err != nil {
		t.Fatal(err)
	}
	if nonce != 0 {
		t.Fatalf("nonce = %d, want 0 for maximal synthetic target", nonce)
	}
}

func TestRunMinerRefreshesExhaustedNonceSpaceWithExtranonce(t *testing.T) {
	cookieFile := filepath.Join(t.TempDir(), ".cookie")
	if err := os.WriteFile(cookieFile, []byte("__cookie__:test"), 0600); err != nil {
		t.Fatal(err)
	}
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	template := blockTemplate{
		Bits:                     "1d04d37a",
		CoinbaseValue:            5_000_000_000,
		CurTime:                  uint32(time.Now().Unix()),
		DefaultWitnessCommitment: "6a00",
		Height:                   3,
		PreviousBlockHash:        strings.Repeat("12", 32),
		Target:                   strings.Repeat("0", 63) + "1",
		Version:                  4,
	}
	template.CoinbaseAux.Flags = "01"
	payoutScript, err := decodeSegwitAddress(address, "bi3")
	if err != nil {
		t.Fatal(err)
	}
	exhaustedHeader, _, exhaustedTarget, err := prepareWork(template, payoutScript)
	if err != nil {
		t.Fatal(err)
	}
	for nonce := uint32(0); nonce <= 2; nonce++ {
		candidate := exhaustedHeader
		binary.LittleEndian.PutUint32(candidate[76:80], nonce)
		if hashMeetsTarget(doubleSHA256(candidate[:]), exhaustedTarget) {
			t.Fatalf("synthetic exhausted nonce %d unexpectedly meets its target", nonce)
		}
	}

	var templateRequests atomic.Int32
	var submissions atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		var rpc rpcRequest
		if err := json.NewDecoder(request.Body).Decode(&rpc); err != nil {
			t.Errorf("decode RPC request: %v", err)
			return
		}
		var result any
		switch rpc.Method {
		case "getblockchaininfo":
			chain := "main"
			if submissions.Load() > 0 {
				chain = "test"
			}
			result = map[string]any{
				"chain":                chain,
				"blocks":               2,
				"headers":              2,
				"initialblockdownload": false,
				"bestblockhash":        template.PreviousBlockHash,
			}
		case "getnetworkinfo":
		case "getblocktemplate":
			if templateRequests.Add(1) > 1 {
				template.Target = strings.Repeat("f", 64)
			}
			result = template
		case "submitblock":
			submissions.Add(1)
			params, ok := rpc.Params.([]any)
			if !ok || len(params) != 1 {
				t.Errorf("unexpected submitblock params: %#v", rpc.Params)
				return
			}
			blockHex, ok := params[0].(string)
			if !ok {
				t.Errorf("unexpected submitblock parameter: %#v", params[0])
				return
			}
			block, err := hex.DecodeString(blockHex)
			if err != nil || len(block) < 80 {
				t.Errorf("decode submitted block: %v", err)
				return
			}
			if !bytes.Contains(block, []byte{8, 1, 0, 0, 0, 0, 0, 0, 0}) {
				t.Error("refreshed block is missing the extranonce in its coinbase")
			}
			target, ok := new(big.Int).SetString(template.Target, 16)
			if !ok || !hashMeetsTarget(doubleSHA256(block[:80]), target) {
				t.Error("miner submitted a block that does not meet the refreshed target")
			}
			result = nil
		default:
			t.Errorf("unexpected RPC method %q", rpc.Method)
			return
		}
		writer.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(writer).Encode(map[string]any{
			"result": result,
			"error":  nil,
			"id":     rpc.ID,
		})
	}))
	defer server.Close()
	rpc, err := newRPCClient(server.URL, cookieFile)
	if err != nil {
		t.Fatal(err)
	}

	var output strings.Builder
	err = runMinerWithNonceLimit(context.Background(), rpc, address, 1, false, &output, 2)
	if err == nil || !strings.Contains(err.Error(), "only supports Mainnet") {
		t.Fatalf("runMinerWithNonceLimit error = %v, want mocked post-submit stop", err)
	}
	if got := templateRequests.Load(); got != 2 {
		t.Fatalf("template requests = %d, want initial and refreshed work", got)
	}
	if got := submissions.Load(); got != 1 {
		t.Fatalf("submissions = %d, want one valid block", got)
	}
	if !strings.Contains(output.String(), "Nonce space exhausted; refreshing Core work with extranonce 1") {
		t.Fatalf("output did not report the work refresh: %s", output.String())
	}
}

func TestDecodeSegwitAddressRejectsNonCanonicalValues(t *testing.T) {
	address := encodeTestAddress("bi3", 0, []byte{1, 2, 3})
	if _, err := decodeSegwitAddress(address, "bi3"); err == nil {
		t.Fatal("accepted an invalid v0 program length")
	}
	if _, err := decodeSegwitAddress("BI31QWERTY", "bi3"); err == nil {
		t.Fatal("accepted an invalid checksum")
	}
}

func encodeTestAddress(hrp string, version byte, program []byte) string {
	converted, err := convertBits(program, 8, 5, true)
	if err != nil {
		panic(err)
	}
	data := append([]byte{version}, converted...)
	values := append(bech32HRPExpand(hrp), data...)
	values = append(values, 0, 0, 0, 0, 0, 0)
	constant := uint32(1)
	if version != 0 {
		constant = 0x2bc830a3
	}
	checksum := bech32Polymod(values) ^ constant
	alphabet := "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
	var encoded strings.Builder
	encoded.WriteString(hrp)
	encoded.WriteByte('1')
	for _, value := range data {
		encoded.WriteByte(alphabet[value])
	}
	for shift := 25; shift >= 0; shift -= 5 {
		encoded.WriteByte(alphabet[(checksum>>shift)&31])
	}
	return encoded.String()
}

func bytesRepeat(value byte, count int) []byte {
	result := make([]byte, count)
	for index := range result {
		result[index] = value
	}
	return result
}

func TestBuildCoinbaseRejectsInvalidWitnessFlags(t *testing.T) {
	_, _, err := buildCoinbase(blockTemplate{
		CoinbaseValue: 1,
		CoinbaseAux: struct {
			Flags string `json:"flags"`
		}{Flags: "zz"},
		Height: 1,
	}, []byte{0, 20})
	if err == nil {
		t.Fatal("accepted invalid coinbase flags")
	}
	if !strings.Contains(err.Error(), "invalid coinbase flags") {
		t.Fatalf("error = %v, want invalid coinbase flags", err)
	}
}

func TestBuildCoinbaseMeetsMinimumScriptLengthWithNoFlags(t *testing.T) {
	transaction, _, err := buildCoinbase(blockTemplate{
		CoinbaseValue: 0,
		Height:        1,
	}, []byte{0, 20})
	if err != nil {
		t.Fatal(err)
	}
	if len(transaction) == 0 {
		t.Fatal("built an empty coinbase transaction")
	}
}

func TestDoubleSHA256(t *testing.T) {
	got := hex.EncodeToString(doubleSHA256([]byte("abc")))
	const expected = "4f8b42c22dd3729b519ba6f68d2da7cc5b2d606d05daed5ad5128cc03e6c6358"
	if got != expected {
		t.Fatalf("doubleSHA256(abc) = %s, want %s", got, expected)
	}
}
