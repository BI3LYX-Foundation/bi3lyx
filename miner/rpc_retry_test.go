package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// fakeCore answers the miner at height 5. submit handles the n-th submitblock (from 1): it
// returns the result, or drop=true to cut the connection without an answer. Once a
// submission was answered, the next getblockchaininfo stops the test with a wrong chain.
func fakeCore(t *testing.T, submit func(n int32) (result any, drop bool)) (string, *atomic.Int32) {
	t.Helper()
	var submits atomic.Int32
	var answered atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		var rpc rpcRequest
		if err := json.NewDecoder(request.Body).Decode(&rpc); err != nil {
			t.Errorf("decode RPC request: %v", err)
			return
		}
		var result any
		switch rpc.Method {
		case "getblockchaininfo":
			chain := "main"
			if answered.Load() {
				chain = "test-finished"
			}
			result = map[string]any{"chain": chain, "blocks": 5, "headers": 5, "bestblockhash": strings.Repeat("11", 32)}
		case "getblocktemplate":
			result = map[string]any{
				"bits": "207fffff", "target": strings.Repeat("ff", 32), "height": 6, "version": 4,
				"curtime": 1_800_000_000, "coinbasevalue": 5_000_000_000,
				"previousblockhash": strings.Repeat("11", 32),
			}
		case "submitblock":
			var drop bool
			result, drop = submit(submits.Add(1))
			if drop {
				panic(http.ErrAbortHandler)
			}
			answered.Store(true)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"result": result, "error": nil, "id": rpc.ID})
	}))
	t.Cleanup(server.Close)
	return server.URL, &submits
}

func testClient(t *testing.T, url string) *rpcClient {
	t.Helper()
	cookie := filepath.Join(t.TempDir(), ".cookie")
	if err := os.WriteFile(cookie, []byte("__cookie__:test"), 0600); err != nil {
		t.Fatal(err)
	}
	rpc, err := newRPCClient(url, cookie)
	if err != nil {
		t.Fatal(err)
	}
	rpc.retryDelay = time.Millisecond
	return rpc
}

func mineOnce(t *testing.T, url string) (string, error) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	var out strings.Builder
	err := runMiner(ctx, testClient(t, url), encodeTestAddress("bi3", 0, make([]byte, 20)), 1, false, &out)
	return out.String(), err
}

func TestSolvedBlockIsResubmittedAfterLostConnection(t *testing.T) {
	for name, last := range map[string]any{"not received": nil, "received, answer lost": "duplicate"} {
		t.Run(name, func(t *testing.T) {
			url, submits := fakeCore(t, func(n int32) (any, bool) { return last, n < 3 })
			out, err := mineOnce(t, url)
			if err == nil || !strings.Contains(err.Error(), "test-finished") {
				t.Fatalf("miner did not continue after the block: %v", err)
			}
			if submits.Load() != 3 || !strings.Contains(out, "Block 6 accepted") {
				t.Fatalf("submits = %d, output:\n%s", submits.Load(), out)
			}
		})
	}
}

func TestLateBlockDoesNotStopMiner(t *testing.T) {
	url, submits := fakeCore(t, func(int32) (any, bool) { return "inconclusive", false })
	out, err := mineOnce(t, url)
	if err == nil || !strings.Contains(err.Error(), "test-finished") {
		t.Fatalf("miner did not continue: %v", err)
	}
	if submits.Load() != 1 || !strings.Contains(out, "arrived too late") || strings.Contains(out, "accepted") {
		t.Fatalf("submits = %d, output:\n%s", submits.Load(), out)
	}
}

func TestRetryStopsOnCoreErrorAndOnCancel(t *testing.T) {
	var calls atomic.Int32
	code := rpcClientNotConnected
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		fmt.Fprintf(w, `{"result":null,"error":{"code":%d,"message":"x"}}`, code)
	}))
	defer server.Close()
	rpc := testClient(t, server.URL)
	if _, err := rpc.callWithRetry(context.Background(), 5, "m", nil, nil); err == nil || calls.Load() != 1 {
		t.Fatalf("Core error was retried: calls = %d, err = %v", calls.Load(), err)
	}
	code = rpcInWarmup
	calls.Store(0)
	if _, err := rpc.callWithRetry(context.Background(), 5, "m", nil, nil); err == nil || calls.Load() != 5 {
		t.Fatalf("warmup: calls = %d, err = %v", calls.Load(), err)
	}
	rpc.retryDelay = time.Hour
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if _, err := rpc.callWithRetry(ctx, 5, "m", nil, nil); err != context.DeadlineExceeded {
		t.Fatalf("Ctrl+C must interrupt the wait, got %v", err)
	}
}

// A server that answers one request per connection and drops the connection when a second
// one arrives, as Core does when its idle timeout ends just as the miner sends a request.
func TestConnectionsAreNotReused(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			go func() {
				defer conn.Close()
				reader := bufio.NewReader(conn)
				request, err := http.ReadRequest(reader)
				if err != nil {
					return
				}
				_, _ = io.Copy(io.Discard, request.Body)
				body := `{"result":null,"error":null}`
				fmt.Fprintf(conn, "HTTP/1.1 200 OK\r\nContent-Length: %d\r\n\r\n%s", len(body), body)
				_, _ = reader.ReadByte()
			}()
		}
	}()
	rpc := testClient(t, "http://"+listener.Addr().String())
	for i := 0; i < 20; i++ {
		if err := rpc.call(context.Background(), "m", nil, nil); err != nil {
			t.Fatalf("call %d: %v", i, err)
		}
	}
}
