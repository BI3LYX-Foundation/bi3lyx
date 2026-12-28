package main

import (
	"context"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// Same vectors as core/src/test/yespower_tests.cpp (computed with the yespower reference and
// optimized implementations).
func TestYespowerVectors(t *testing.T) {
	counting := make([]byte, 80)
	for i := range counting {
		counting[i] = byte(i)
	}
	cases := []struct {
		input []byte
		want  string
	}{
		{counting, "0a4d406fce572a075a0425fab49e993b3bcdcf2bf68af6a7c93986ab192b4a31"},
		{make([]byte, 80), "54fbd7b8e209677a975f416a365e687686f6e534b436661f38a0f7f12a85a1b4"},
	}
	for _, c := range cases {
		got, err := yespowerHash(c.input)
		if err != nil {
			t.Fatal(err)
		}
		if hex.EncodeToString(got) != c.want {
			t.Fatalf("yespowerHash = %x, want %s", got, c.want)
		}
	}
	if _, err := yespowerHash(make([]byte, 79)); err == nil {
		t.Fatal("yespowerHash accepted a 79-byte input")
	}
}

func TestYespowerConcurrent(t *testing.T) {
	counting := make([]byte, 80)
	for i := range counting {
		counting[i] = byte(i)
	}
	var wg sync.WaitGroup
	errs := make(chan string, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 3; j++ {
				got, err := yespowerHash(counting)
				if err != nil || hex.EncodeToString(got) != "0a4d406fce572a075a0425fab49e993b3bcdcf2bf68af6a7c93986ab192b4a31" {
					errs <- "concurrent yespower result differs"
					return
				}
			}
		}()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		t.Fatal(e)
	}
}

func TestPowHashAlgorithms(t *testing.T) {
	header := make([]byte, 80)
	sha, err := powHash("", header)
	if err != nil || hex.EncodeToString(sha) != hex.EncodeToString(doubleSHA256(header)) {
		t.Fatal("empty algorithm must mean sha256d (Core without yespower)")
	}
	if _, err := powHash("scrypt", header); err == nil {
		t.Fatal("unknown algorithm accepted")
	}
}

func TestFindNonceYespower(t *testing.T) {
	var header [80]byte
	header[0] = 4
	// Target 2^248: about 1 in 256 hashes succeed.
	target := new(big.Int).Lsh(big.NewInt(1), 248)
	for _, threads := range []int{1, 2} {
		nonce, err := findNonce(context.Background(), powYespower, header, target, threads, &strings.Builder{})
		if err != nil {
			t.Fatal(err)
		}
		solved := header
		binary.LittleEndian.PutUint32(solved[76:80], nonce)
		hash, err := yespowerHash(solved[:])
		if err != nil || !hashMeetsTarget(hash, target) {
			t.Fatalf("nonce %d does not meet the yespower target", nonce)
		}
		if hashMeetsTarget(doubleSHA256(solved[:]), target) && !hashMeetsTarget(hash, target) {
			t.Fatal("unexpected")
		}
	}
}

// Fake Core announcing yespower: the miner must hash with yespower and submit a block whose
// yespower hash (not its SHA-256d) meets the target.
func TestRunMinerYespowerTemplate(t *testing.T) {
	cookieFile := filepath.Join(t.TempDir(), ".cookie")
	if err := os.WriteFile(cookieFile, []byte("__cookie__:test"), 0600); err != nil {
		t.Fatal(err)
	}
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	template := blockTemplate{
		Bits:                     "2001ffff",
		CoinbaseValue:            5_000_000_000,
		CurTime:                  uint32(time.Now().Unix()),
		DefaultWitnessCommitment: "6a00",
		Height:                   1800,
		PowAlgorithm:             "yespower",
		PreviousBlockHash:        strings.Repeat("12", 32),
		Target:                   "01" + strings.Repeat("0", 62), // 2^248: about 1 hash in 256
		Version:                  4,
	}
	template.CoinbaseAux.Flags = "01"
	target, _ := new(big.Int).SetString(template.Target, 16)

	var submissions atomic.Int32
	var yespowerOK atomic.Bool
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
				chain = "test" // stop the miner after one block
			}
			result = map[string]any{
				"chain": chain, "blocks": 1799, "headers": 1799,
				"initialblockdownload": false, "bestblockhash": template.PreviousBlockHash,
			}
		case "getnetworkinfo":
		case "getbestblockhash":
			result = template.PreviousBlockHash
		case "getblocktemplate":
			result = template
		case "submitblock":
			submissions.Add(1)
			params, _ := rpc.Params.([]any)
			blockHex, _ := params[0].(string)
			block, err := hex.DecodeString(blockHex)
			if err != nil || len(block) < 80 {
				t.Errorf("decode submitted block: %v", err)
				return
			}
			hash, err := yespowerHash(block[:80])
			yespowerOK.Store(err == nil && hashMeetsTarget(hash, target))
			result = nil
		default:
			t.Errorf("unexpected RPC method %q", rpc.Method)
			return
		}
		writer.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(writer).Encode(map[string]any{"result": result, "error": nil, "id": rpc.ID})
	}))
	defer server.Close()
	rpc, err := newRPCClient(server.URL, cookieFile)
	if err != nil {
		t.Fatal(err)
	}
	var output strings.Builder
	err = runMiner(context.Background(), rpc, address, 2, false, &output)
	if err == nil || !strings.Contains(err.Error(), "only supports Mainnet") {
		t.Fatalf("runMiner error = %v, want the mocked stop after one block", err)
	}
	if submissions.Load() != 1 || !yespowerOK.Load() {
		t.Fatalf("submissions = %d, yespower valid = %v", submissions.Load(), yespowerOK.Load())
	}
	if !strings.Contains(output.String(), "Mining height 1800 (yespower)") {
		t.Fatalf("output does not show yespower: %s", output.String())
	}
}
