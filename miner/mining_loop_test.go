package main

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"
)

// scriptedCore is a fake Core whose answers a test can change while the miner runs.
type scriptedCore struct {
	mu        sync.Mutex
	blocks    int64
	tip       string
	target    string
	algorithm string
	ibd       bool
	offset    int64
	stale     int // number of templates that do not extend the reported tip
	templates int
	blocksHex []string
	submit    func(n int) (any, bool) // result, drop the connection
}

func (c *scriptedCore) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	var rpc rpcRequest
	if json.NewDecoder(request.Body).Decode(&rpc) != nil {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	var result any
	switch rpc.Method {
	case "getblockchaininfo":
		result = map[string]any{"chain": "main", "blocks": c.blocks, "headers": c.blocks, "bestblockhash": c.tip, "initialblockdownload": c.ibd}
	case "getnetworkinfo":
		result = map[string]any{"timeoffset": c.offset}
	case "getbestblockhash":
		result = c.tip
	case "getblocktemplate":
		c.templates++
		previous := c.tip
		if c.stale > 0 {
			c.stale--
			previous = strings.Repeat("ee", 32)
		}
		result = map[string]any{"bits": "207fffff", "target": c.target, "height": c.blocks + 1, "version": 4,
			"curtime": 1_800_000_000, "coinbasevalue": 5_000_000_000, "previousblockhash": previous, "powalgorithm": c.algorithm}
	case "submitblock":
		c.blocksHex = append(c.blocksHex, rpc.Params.([]any)[0].(string))
		var drop bool
		if result, drop = c.submit(len(c.blocksHex)); drop {
			panic(http.ErrAbortHandler)
		}
	}
	_ = json.NewEncoder(w).Encode(map[string]any{"result": result, "error": nil, "id": rpc.ID})
}

func (c *scriptedCore) set(change func()) {
	c.mu.Lock()
	defer c.mu.Unlock()
	change()
}

var (
	easyTarget = strings.Repeat("ff", 32)
	hardTarget = strings.Repeat("00", 31) + "01"
)

type lockedBuffer struct {
	mu   sync.Mutex
	text strings.Builder
}

func (b *lockedBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.text.Write(p)
}

func (b *lockedBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.text.String()
}

// startMiner runs the miner in the background and returns its output, a stop function and
// the channel that receives its final error.
func startMiner(t *testing.T, core *scriptedCore) (*lockedBuffer, context.CancelFunc, chan error, *httptest.Server) {
	t.Helper()
	server := httptest.NewServer(core)
	t.Cleanup(server.Close)
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	out := &lockedBuffer{}
	done := make(chan error, 1)
	rpc := testClient(t, server.URL)
	rpc.tipPoll = 10 * time.Millisecond
	go func() {
		done <- runMiner(ctx, rpc, encodeTestAddress("bi3", 0, make([]byte, 20)), 1, false, out)
	}()
	return out, cancel, done, server
}

func waitFor(t *testing.T, what string, out *lockedBuffer, condition func() bool) {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); !condition(); time.Sleep(5 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("timeout: %s; output:\n%s", what, out.String())
		}
	}
}

func TestNewTipReplacesWorkAtOnce(t *testing.T) {
	core := &scriptedCore{blocks: 5, tip: strings.Repeat("11", 32), target: hardTarget}
	out, stop, done, _ := startMiner(t, core)
	waitFor(t, "first work", out, func() bool { return strings.Contains(out.String(), "Mining height 6 ") })
	changed := time.Now()
	core.set(func() { core.blocks, core.tip = 6, strings.Repeat("22", 32) })
	waitFor(t, "work on the new tip", out, func() bool { return strings.Contains(out.String(), "Mining height 7 ") })
	if waited := time.Since(changed); waited > 5*time.Second {
		t.Fatalf("new tip noticed after %v", waited)
	}
	stop()
	if err := <-done; !errors.Is(err, context.Canceled) {
		t.Fatalf("stop returned %v", err)
	}
	if strings.Contains(out.String(), "exhausted") {
		t.Fatalf("replaced work reported as exhausted:\n%s", out.String())
	}
}

func TestStaleTemplateDoesNotStopMiner(t *testing.T) {
	core := &scriptedCore{blocks: 5, tip: strings.Repeat("11", 32), target: hardTarget, stale: 2}
	out, _, _, _ := startMiner(t, core)
	waitFor(t, "work after stale templates", out, func() bool { return strings.Contains(out.String(), "Mining height 6 ") })
	if strings.Contains(out.String(), "Waiting") {
		t.Fatalf("a short race needs no message:\n%s", out.String())
	}
}

func TestMinerWaitsForSyncAndSaysSoOnce(t *testing.T) {
	core := &scriptedCore{blocks: 5, tip: strings.Repeat("11", 32), target: hardTarget, ibd: true}
	out, _, _, _ := startMiner(t, core)
	waitFor(t, "sync message", out, func() bool { return strings.Contains(out.String(), "still syncing") })
	time.Sleep(50 * time.Millisecond)
	core.set(func() {
		if core.templates != 0 {
			t.Errorf("work requested while syncing")
		}
		core.ibd = false
	})
	waitFor(t, "work after sync", out, func() bool { return strings.Contains(out.String(), "Mining height 6 ") })
	if n := strings.Count(out.String(), "still syncing"); n != 1 {
		t.Fatalf("message printed %d times", n)
	}
	if !strings.Contains(out.String(), "ready again") {
		t.Fatalf("no recovery message:\n%s", out.String())
	}
}

func TestMinerWaitsForStoppedCore(t *testing.T) {
	core := &scriptedCore{blocks: 5, tip: strings.Repeat("11", 32), target: hardTarget}
	server := httptest.NewServer(core)
	defer server.Close()
	rpc := testClient(t, server.URL)
	moved := rpc.cookieFile + ".gone"
	if err := os.Rename(rpc.cookieFile, moved); err != nil { // Core deletes .cookie when it stops
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	out := &lockedBuffer{}
	go func() { _ = runMiner(ctx, rpc, encodeTestAddress("bi3", 0, make([]byte, 20)), 1, false, out) }()
	waitFor(t, "waiting message", out, func() bool { return strings.Contains(out.String(), "Waiting for BI3LYX Core") })
	if err := os.Rename(moved, rpc.cookieFile); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "work after restart", out, func() bool { return strings.Contains(out.String(), "Mining height 6 ") })
}

func TestRejectedBlocks(t *testing.T) {
	for _, reason := range []string{"high-hash", "duplicate", "duplicate-invalid"} {
		core := &scriptedCore{blocks: 5, tip: strings.Repeat("11", 32), target: easyTarget}
		core.submit = func(int) (any, bool) { return reason, false }
		out, _, done, _ := startMiner(t, core)
		err := <-done
		if err == nil || !strings.HasSuffix(err.Error(), "rejected the solved block: "+reason) {
			t.Fatalf("%s: err = %v", reason, err)
		}
		if n := len(core.blocksHex); n != maxRejections {
			t.Fatalf("%s: %d submissions, output:\n%s", reason, n, out.String())
		}
	}
	// One refusal, then an accepted block: the miner goes on.
	core := &scriptedCore{blocks: 5, tip: strings.Repeat("11", 32), target: easyTarget}
	core.submit = func(n int) (any, bool) {
		if n == 1 {
			return "time-too-old", false
		}
		core.target = hardTarget
		return nil, false
	}
	out, _, _, _ := startMiner(t, core)
	waitFor(t, "block after a refusal", out, func() bool { return strings.Contains(out.String(), "Block 6 accepted") })
}

func TestSolvedBlockSurvivesCtrlC(t *testing.T) {
	core := &scriptedCore{blocks: 5, tip: strings.Repeat("11", 32), target: easyTarget}
	var stop context.CancelFunc
	ready := make(chan struct{})
	core.submit = func(n int) (any, bool) {
		<-ready
		if n == 1 {
			stop() // Ctrl+C during the submission, and the connection fails
			return nil, true
		}
		return nil, false
	}
	var out *lockedBuffer
	var done chan error
	out, stop, done, _ = startMiner(t, core)
	close(ready)
	if err := <-done; !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v", err)
	}
	if !strings.Contains(out.String(), "Block 6 accepted") {
		t.Fatalf("solved block lost on Ctrl+C:\n%s", out.String())
	}
}

func TestClockWarning(t *testing.T) {
	for offset, want := range map[int64]string{0: "", 60: "", -60: "", 61: "61 seconds behind", -61: "61 seconds ahead", -7300: "will refuse your blocks", 7300: "7300 seconds behind"} {
		core := &scriptedCore{blocks: 5, tip: strings.Repeat("11", 32), target: hardTarget, offset: offset}
		out, stop, done, _ := startMiner(t, core)
		waitFor(t, "work", out, func() bool { return strings.Contains(out.String(), "Mining height 6 ") })
		stop()
		<-done
		if text := out.String(); want == "" && strings.Contains(text, "WARNING") || !strings.Contains(text, want) {
			t.Errorf("offset %d: output:\n%s", offset, text)
		}
	}
}

func TestOldCoreIsRefusedAfterYespowerHeight(t *testing.T) {
	core := &scriptedCore{blocks: 1799, tip: strings.Repeat("11", 32), target: easyTarget}
	_, _, done, _ := startMiner(t, core)
	if err := <-done; err == nil || !strings.Contains(err.Error(), "too old") {
		t.Fatalf("err = %v", err)
	}
}

func TestMinersWithSameAddressHashDifferentHeaders(t *testing.T) {
	roots := map[string]bool{}
	for i := 0; i < 5; i++ {
		core := &scriptedCore{blocks: 5, tip: strings.Repeat("11", 32), target: easyTarget}
		core.submit = func(int) (any, bool) { core.target = hardTarget; return nil, false }
		out, stop, done, _ := startMiner(t, core)
		waitFor(t, "a block", out, func() bool { return strings.Contains(out.String(), "accepted") })
		stop()
		<-done
		block, err := hex.DecodeString(core.blocksHex[0])
		if err != nil {
			t.Fatal(err)
		}
		roots[string(block[36:68])] = true
	}
	if len(roots) != 5 {
		t.Fatalf("only %d different merkle roots for 5 miners", len(roots))
	}
}

func TestExpiredWorkIsNotExhaustedNonceSpace(t *testing.T) {
	hard := big.NewInt(1)
	for i := 0; i < 200; i++ {
		ctx, cancel := context.WithTimeout(context.Background(), time.Millisecond)
		_, err := findNonce(ctx, powYespower, [80]byte{}, hard, 2, io.Discard)
		cancel()
		if !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("run %d: %v", i, err)
		}
	}
	if _, err := findNonceWithLimit(context.Background(), powSHA256d, [80]byte{}, hard, 2, io.Discard, 100, &rateMeter{}); !errors.Is(err, errNonceSpaceExhausted) {
		t.Fatalf("real exhaustion: %v", err)
	}
}

func TestManyThreadsFindValidNonce(t *testing.T) {
	target := new(big.Int).Lsh(big.NewInt(1), 250)
	nonce, err := findNonce(context.Background(), powYespower, [80]byte{4}, target, 8, io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	header := [80]byte{4, 76: byte(nonce), 77: byte(nonce >> 8), 78: byte(nonce >> 16), 79: byte(nonce >> 24)}
	if hash, err := yespowerHash(header[:]); err != nil || !hashMeetsTarget(hash, target) {
		t.Fatalf("nonce %d is not valid: %v", nonce, err)
	}
}

func TestPayoutWitnessPrograms(t *testing.T) {
	for _, c := range []struct {
		version byte
		length  int
		ok      bool
	}{{0, 20, true}, {0, 32, true}, {1, 32, true}, {2, 32, true}, {2, 20, false}, {2, 31, false}, {2, 40, false}, {1, 20, false}, {3, 32, false}, {16, 32, false}} {
		_, err := decodeSegwitAddress(encodeTestAddress("bi3", c.version, make([]byte, c.length)), "bi3")
		if (err == nil) != c.ok {
			t.Errorf("version %d, %d bytes: err = %v", c.version, c.length, err)
		}
	}
}

func TestVersionAndThreadOptions(t *testing.T) {
	var out strings.Builder
	if err := run([]string{"--version"}, &out, io.Discard); err != nil || out.String() != "BI3LYX Miner "+version+"\n" {
		t.Fatalf("--version: %q, %v", out.String(), err)
	}
	address := encodeTestAddress("bi3", 0, make([]byte, 20))
	for _, threads := range []int{0, -1, runtime.NumCPU() + 1, math.MaxInt32} {
		err := run([]string{"--address", address, "--threads", big.NewInt(int64(threads)).String()}, io.Discard, io.Discard)
		if err == nil || !strings.Contains(err.Error(), "--threads must be") {
			t.Fatalf("threads %d: %v", threads, err)
		}
	}
}

func TestBlockEstimateAndRateReport(t *testing.T) {
	// 2^20 hashes per block at 1024 H/s: 1024 seconds.
	target := new(big.Int).Lsh(big.NewInt(1), 236)
	if got := blockEstimate(1024, target); !strings.Contains(got, "every 17.1 minutes") {
		t.Fatalf("estimate = %q", got)
	}
	if blockEstimate(0, target) != "" {
		t.Fatal("estimate without a rate")
	}
	var meter rateMeter
	var out strings.Builder
	meter.active = 4 * time.Second // spent on earlier templates
	meter.hashes.Store(1000)
	if meter.report(&out, 500*time.Millisecond, target) || !meter.report(&out, time.Second, target) {
		t.Fatal("first report must come after 5 seconds of hashing")
	}
	if !strings.HasPrefix(out.String(), "Hash rate: 200 H/s") || meter.report(&out, 29*time.Second, target) {
		t.Fatalf("output = %q", out.String())
	}
}
