package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"math/big"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	defaultRPCURL         = "http://127.0.0.1:19332"
	maxThreads            = 256
	yespowerHeight        = 1800 // Mainnet blocks use yespower from this height
	templatePollInterval  = 30 * time.Second
	mainnetGenesisHash    = "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8"
	rpcClientNotConnected = -9
	rpcInWarmup           = -28

	rpcRetryDelay  = 2 * time.Second
	tipPollDelay   = time.Second // how often to check that the work still extends the best block
	readAttempts   = 3           // asking for work: about 4 seconds, then report the problem
	submitAttempts = 31          // a solved block is worth waiting a minute for a Core restart

	maxRejections   = 3                // solved blocks refused in a row before giving up
	noticeInterval  = 5 * time.Minute  // repeat an unchanged "waiting" message this often
	shutdownGrace   = 10 * time.Second // time left to submit a solved block after Ctrl+C
	firstRateReport = 5 * time.Second
	nextRateReports = 30 * time.Second

	clockCheckInterval = 10 * time.Minute
	maxClockOffset     = 60   // seconds; honest clocks differ by a few seconds
	futureBlockLimit   = 7200 // the network refuses blocks dated further ahead than this
)

var (
	errNonceSpaceExhausted = errors.New("nonce space exhausted before finding a valid block")
	errNewTip              = errors.New("another block became the tip")
	errStaleTemplate       = errors.New("Core returned a stale or inconsistent block template")
)

// permanentError is a problem that waiting cannot solve: the miner stops. Anything else that
// goes wrong while asking for work (Core stopped, syncing, without peers) is waited out.
type permanentError struct{ error }

func (e permanentError) Unwrap() error { return e.error }

func permanent(message string) error { return permanentError{errors.New(message)} }

type rpcClient struct {
	endpoint   string
	cookieFile string
	httpClient *http.Client
	retryDelay time.Duration
	tipPoll    time.Duration
	nextID     atomic.Uint64
}

type rpcRequest struct {
	JSONRPC string `json:"jsonrpc"`
	ID      uint64 `json:"id"`
	Method  string `json:"method"`
	Params  any    `json:"params"`
}

type rpcResponse struct {
	Result json.RawMessage `json:"result"`
	Error  *rpcError       `json:"error"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcCallError struct {
	method  string
	code    int
	message string
}

func (e *rpcCallError) Error() string {
	return fmt.Sprintf("RPC %s (%d): %s", e.method, e.code, e.message)
}

func newRPCClient(endpoint, cookieFile string) (*rpcClient, error) {
	parsed, err := url.Parse(endpoint)
	if err != nil {
		return nil, fmt.Errorf("RPC URL: %w", err)
	}
	if parsed.Scheme != "http" || parsed.User != nil || parsed.Path != "" && parsed.Path != "/" {
		return nil, errors.New("RPC must use HTTP on loopback without URL credentials")
	}
	host := parsed.Hostname()
	if host != "localhost" {
		ip := net.ParseIP(host)
		if ip == nil || !ip.IsLoopback() {
			return nil, errors.New("RPC must be bound to localhost or a loopback IP")
		}
	}
	if cookieFile == "" {
		return nil, errors.New("RPC cookie file path is required")
	}
	// Core closes a connection after 30 idle seconds (-rpcservertimeout), which is also the
	// template poll interval: a kept connection can be closed just as it is used again. A
	// request every 30 seconds gains nothing from keep-alive, so open one per call.
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.DisableKeepAlives = true
	transport.Proxy = nil // Core is local: never send the RPC cookie to a proxy
	return &rpcClient{
		endpoint:   endpoint,
		cookieFile: cookieFile,
		httpClient: &http.Client{Timeout: 70 * time.Second, Transport: transport},
		retryDelay: rpcRetryDelay,
		tipPoll:    tipPollDelay,
	}, nil
}

// callWithRetry repeats a call that got no answer from Core (connection lost, HTTP error,
// cookie missing during a restart, Core warming up). An error that Core itself returned is
// final. It reports how many attempts were made.
func (c *rpcClient) callWithRetry(ctx context.Context, attempts int, method string, params any, result any) (int, error) {
	for attempt := 1; ; attempt++ {
		err := c.call(ctx, method, params, result)
		var rpcErr *rpcCallError
		if err == nil || attempt >= attempts || errors.As(err, &rpcErr) && rpcErr.code != rpcInWarmup {
			return attempt, err
		}
		select {
		case <-ctx.Done():
			return attempt, ctx.Err()
		case <-time.After(c.retryDelay):
		}
	}
}

func (c *rpcClient) call(ctx context.Context, method string, params any, result any) error {
	cookie, err := os.ReadFile(c.cookieFile)
	if err != nil {
		return fmt.Errorf("read Core RPC cookie: %w", err)
	}
	username, password, ok := strings.Cut(strings.TrimSpace(string(cookie)), ":")
	if !ok || username == "" || password == "" {
		return errors.New("Core RPC cookie has an invalid format")
	}
	body, err := json.Marshal(rpcRequest{
		JSONRPC: "2.0",
		ID:      c.nextID.Add(1),
		Method:  method,
		Params:  params,
	})
	if err != nil {
		return fmt.Errorf("encode RPC request: %w", err)
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("create RPC request: %w", err)
	}
	request.SetBasicAuth(username, password)
	request.Header.Set("Content-Type", "application/json")
	response, err := c.httpClient.Do(request)
	if err != nil {
		return fmt.Errorf("RPC %s: %w", method, err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		message, _ := io.ReadAll(io.LimitReader(response.Body, 4096))
		return fmt.Errorf("RPC %s returned HTTP %d: %s", method, response.StatusCode, strings.TrimSpace(string(message)))
	}
	var envelope rpcResponse
	if err := json.NewDecoder(io.LimitReader(response.Body, 32<<20)).Decode(&envelope); err != nil {
		return fmt.Errorf("decode RPC %s response: %w", method, err)
	}
	if envelope.Error != nil {
		return &rpcCallError{method: method, code: envelope.Error.Code, message: envelope.Error.Message}
	}
	if result == nil {
		return nil
	}
	if err := json.Unmarshal(envelope.Result, result); err != nil {
		return fmt.Errorf("decode RPC %s result: %w", method, err)
	}
	return nil
}

type chainInfo struct {
	Chain                string `json:"chain"`
	Blocks               int64  `json:"blocks"`
	Headers              int64  `json:"headers"`
	InitialBlockDownload bool   `json:"initialblockdownload"`
	BestBlockHash        string `json:"bestblockhash"`
}

type templateTransaction struct {
	Data string `json:"data"`
	TxID string `json:"txid"`
}

type blockTemplate struct {
	Bits                   string `json:"bits"`
	BootstrapPayoutAddress string `json:"bi3lyxbootstrap_payout"`
	CoinbaseAux            struct {
		Flags string `json:"flags"`
	} `json:"coinbaseaux"`
	CoinbaseValue            uint64                `json:"coinbasevalue"`
	CurTime                  uint32                `json:"curtime"`
	DefaultWitnessCommitment string                `json:"default_witness_commitment"`
	Height                   int64                 `json:"height"`
	PowAlgorithm             string                `json:"powalgorithm"`
	PreviousBlockHash        string                `json:"previousblockhash"`
	Target                   string                `json:"target"`
	Transactions             []templateTransaction `json:"transactions"`
	Version                  int32                 `json:"version"`
}

func getTemplate(ctx context.Context, rpc *rpcClient) (blockTemplate, error) {
	var template blockTemplate
	_, err := rpc.callWithRetry(ctx, readAttempts, "getblocktemplate", []any{map[string]any{"rules": []string{"segwit"}}}, &template)
	if err != nil {
		return blockTemplate{}, err
	}
	return template, nil
}

func runMiner(ctx context.Context, rpc *rpcClient, payoutAddress string, threads int, bootstrapOnce bool, out io.Writer) error {
	// Start from a random extranonce: two miners paying the same address from the same
	// template would otherwise hash exactly the same headers.
	var extraNonce uint64
	if !bootstrapOnce {
		var seed [8]byte
		if _, err := rand.Read(seed[:]); err != nil {
			return fmt.Errorf("random extranonce: %w", err)
		}
		extraNonce = binary.LittleEndian.Uint64(seed[:])
	}
	return mine(ctx, rpc, payoutAddress, threads, bootstrapOnce, out, math.MaxUint32, extraNonce)
}

func runMinerWithNonceLimit(ctx context.Context, rpc *rpcClient, payoutAddress string, threads int, bootstrapOnce bool, out io.Writer, nonceLimit uint64) error {
	return mine(ctx, rpc, payoutAddress, threads, bootstrapOnce, out, nonceLimit, 0)
}

// nextTemplate checks that Core is ready and returns a template that extends its tip.
func nextTemplate(ctx context.Context, rpc *rpcClient, payoutScript []byte, bootstrapOnce bool) (blockTemplate, error) {
	var none blockTemplate
	var info chainInfo
	if _, err := rpc.callWithRetry(ctx, readAttempts, "getblockchaininfo", []any{}, &info); err != nil {
		return none, err
	}
	if info.Chain != "main" {
		return none, permanentError{fmt.Errorf("BI3LYX Miner only supports Mainnet; Core reports chain %q", info.Chain)}
	}
	if info.Blocks == 0 {
		if !bootstrapOnce {
			if info.Headers > 0 {
				return none, errors.New("BI3LYX Core is still syncing Mainnet; no mining work was requested")
			}
			return none, errors.New("Mainnet bootstrap is not ready: Core is waiting for post-Genesis blocks; no mining work was requested")
		}
		if info.BestBlockHash != mainnetGenesisHash || info.Headers != 0 || !info.InitialBlockDownload {
			return none, permanent("bootstrap-once requires the expected Mainnet Genesis tip, no later headers, and initial block download")
		}
	} else if bootstrapOnce {
		return none, permanent("bootstrap-once is only allowed while Core is at the Mainnet Genesis block")
	}
	if !bootstrapOnce && info.InitialBlockDownload {
		return none, fmt.Errorf("BI3LYX Core is still syncing Mainnet (block %d of %d); no mining work was requested", info.Blocks, info.Headers)
	}

	template, err := getTemplate(ctx, rpc)
	if err != nil {
		var rpcErr *rpcCallError
		if errors.As(err, &rpcErr) && rpcErr.method == "getblocktemplate" && rpcErr.code == rpcClientNotConnected {
			return none, errors.New("BI3LYX Core RPC is reachable, but Core has no active P2P peers. getblocktemplate requires at least one peer; check getpeerinfo, peer discovery, and network/firewall settings. The miner already requests the segwit rule, and Core returned no mining work")
		}
		return none, err
	}
	if bootstrapOnce {
		if template.Height != 1 || template.PreviousBlockHash != mainnetGenesisHash {
			return none, permanent("Core returned a template that is not the expected block 1 over the Mainnet Genesis")
		}
		authorizedPayout, err := decodeSegwitAddress(template.BootstrapPayoutAddress, "bi3")
		if err != nil || !bytes.Equal(authorizedPayout, payoutScript) {
			return none, permanent("bootstrap payout address does not match the signed Core authorization")
		}
	} else if template.Height != info.Blocks+1 || template.PreviousBlockHash != info.BestBlockHash {
		return none, errStaleTemplate // a block arrived between the two calls
	}
	if template.PowAlgorithm == "" {
		template.PowAlgorithm = powSHA256d
	}
	if template.Height >= yespowerHeight && template.PowAlgorithm != powYespower {
		return none, permanentError{fmt.Errorf("this BI3LYX Core is too old: it asks for %s at block %d, but the network uses yespower since block %d; install BI3LYX Core 1.3.0 or newer", template.PowAlgorithm, template.Height, yespowerHeight)}
	}
	if template.PowAlgorithm != powSHA256d && template.PowAlgorithm != powYespower {
		return none, permanent("Core asked for an unknown proof-of-work algorithm: " + template.PowAlgorithm)
	}
	return template, nil
}

// waitNotice prints why the miner is waiting: once per problem, then every few minutes.
type waitNotice struct {
	last string
	at   time.Time
}

func (n *waitNotice) report(out io.Writer, err error) {
	message := err.Error()
	if message == n.last && time.Since(n.at) < noticeInterval {
		return
	}
	n.last, n.at = message, time.Now()
	fmt.Fprintf(out, "Waiting for BI3LYX Core: %s\n", message)
}

func (n *waitNotice) clear(out io.Writer) {
	if n.last != "" {
		fmt.Fprintln(out, "BI3LYX Core is ready again")
		n.last = ""
	}
}

func sleepContext(ctx context.Context, delay time.Duration) error {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

// watchTip cancels the work as soon as Core has another best block than the one it extends.
func watchTip(ctx context.Context, rpc *rpcClient, previousBlock string, cancel context.CancelCauseFunc) {
	for sleepContext(ctx, rpc.tipPoll) == nil {
		var best string
		if err := rpc.call(ctx, "getbestblockhash", []any{}, &best); err == nil && best != "" && best != previousBlock {
			cancel(errNewTip)
			return
		}
	}
}

// checkClock warns when this computer's clock disagrees with Core's peers. Core dates the
// blocks with it: too far ahead, the local Core accepts a block that the network refuses.
func checkClock(ctx context.Context, rpc *rpcClient, out io.Writer) {
	var network struct {
		TimeOffset int64 `json:"timeoffset"` // peers' median time minus ours
	}
	if err := rpc.call(ctx, "getnetworkinfo", []any{}, &network); err != nil {
		return // mining itself reports connection problems
	}
	offset := network.TimeOffset
	switch {
	case offset <= -futureBlockLimit:
		fmt.Fprintf(out, "WARNING: this computer's clock is %d minutes ahead of the network: the network will refuse your blocks. Set the clock automatically (NTP)\n", -offset/60)
	case offset < -maxClockOffset:
		fmt.Fprintf(out, "WARNING: this computer's clock is %d seconds ahead of the network. Set the clock automatically (NTP): blocks dated too far ahead are refused\n", -offset)
	case offset > maxClockOffset:
		fmt.Fprintf(out, "WARNING: this computer's clock is %d seconds behind the network. Set the clock automatically (NTP): blocks with a wrong time can be refused\n", offset)
	}
}

func mine(ctx context.Context, rpc *rpcClient, payoutAddress string, threads int, bootstrapOnce bool, out io.Writer, nonceLimit, extraNonce uint64) error {
	payoutScript, err := decodeSegwitAddress(payoutAddress, "bi3")
	if err != nil {
		return fmt.Errorf("payout address: %w", err)
	}
	if threads < 1 || threads > maxThreads {
		return fmt.Errorf("thread count must be between 1 and %d", maxThreads)
	}
	if nonceLimit > math.MaxUint32 {
		return errors.New("nonce limit exceeds the 32-bit block header nonce space")
	}
	if bootstrapOnce && threads != 1 {
		return errors.New("bootstrap-once requires exactly one CPU thread")
	}
	var notice waitNotice
	var meter rateMeter
	var shownHeight int64
	var rejections, staleTemplates int
	var clockChecked time.Time
	for {
		template, err := nextTemplate(ctx, rpc, payoutScript, bootstrapOnce)
		if err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			var stop permanentError
			if bootstrapOnce || errors.As(err, &stop) {
				return err
			}
			if errors.Is(err, errStaleTemplate) {
				staleTemplates++
			}
			if !errors.Is(err, errStaleTemplate) || staleTemplates > 5 {
				notice.report(out, err)
			}
			if err := sleepContext(ctx, rpc.retryDelay); err != nil {
				return err
			}
			continue
		}
		staleTemplates = 0
		notice.clear(out)
		if !bootstrapOnce && time.Since(clockChecked) >= clockCheckInterval {
			checkClock(ctx, rpc, out)
			clockChecked = time.Now()
		}
		header, transactions, target, err := prepareWorkWithExtraNonce(template, payoutScript, extraNonce)
		if err != nil {
			return err
		}
		algorithm := template.PowAlgorithm
		if template.Height != shownHeight {
			fmt.Fprintf(out, "Mining height %d (%s) with %d CPU thread(s)\n", template.Height, algorithm, threads)
			shownHeight = template.Height
		}
		var nonce uint32
		if bootstrapOnce {
			nonce, err = findNonceWithLimit(ctx, algorithm, header, target, threads, out, nonceLimit, &meter)
		} else {
			tipCtx, newTip := context.WithCancelCause(ctx)
			workCtx, cancel := context.WithTimeout(tipCtx, templatePollInterval)
			go watchTip(workCtx, rpc, template.PreviousBlockHash, newTip)
			nonce, err = findNonceWithLimit(workCtx, algorithm, header, target, threads, out, nonceLimit, &meter)
			cancel()
			newTip(nil)
			if err != nil && ctx.Err() != nil {
				return ctx.Err()
			}
			if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
				continue // new block, or time to pick up new transactions
			}
		}
		if errors.Is(err, errNonceSpaceExhausted) {
			if bootstrapOnce {
				return err
			}
			extraNonce++
			fmt.Fprintf(out, "Nonce space exhausted; refreshing Core work with extranonce %d\n", extraNonce)
			continue
		}
		if err != nil {
			return err
		}
		binary.LittleEndian.PutUint32(header[76:80], nonce)
		finalHash, err := powHash(algorithm, header[:])
		if err != nil {
			return err
		}
		if !hashMeetsTarget(finalHash, target) {
			return errors.New("internal error: refusing to submit a block whose proof of work misses the template target")
		}
		block := serializeBlock(header, transactions)
		blockHash := hex.EncodeToString(reverseCopy(doubleSHA256(header[:])))
		submitResult, attempts, err := submitBlock(ctx, rpc, block)
		if err != nil {
			err = fmt.Errorf("solved block %d (%s) could not be submitted: %w", template.Height, blockHash, err)
			if bootstrapOnce || ctx.Err() != nil {
				return err
			}
			fmt.Fprintln(out, err)
			continue // nextTemplate waits until Core answers again
		}
		switch {
		case submitResult == "", submitResult == "duplicate" && attempts > 1:
			// "duplicate": an earlier attempt reached Core and only its answer was lost.
		case submitResult == "inconclusive" && !bootstrapOnce:
			// Core stored the block without making it the tip: another block came first.
			fmt.Fprintf(out, "Block %d arrived too late, another block came first: %s\n", template.Height, blockHash)
			continue
		default:
			err := fmt.Errorf("Core rejected the solved block: %s", submitResult)
			rejections++
			if bootstrapOnce || rejections >= maxRejections {
				return err
			}
			fmt.Fprintf(out, "%v (block %d, %s); asking for new work\n", err, template.Height, blockHash)
			if err := sleepContext(ctx, rpc.retryDelay); err != nil {
				return err
			}
			continue
		}
		rejections = 0
		if bootstrapOnce {
			var after chainInfo
			if err := rpc.call(ctx, "getblockchaininfo", []any{}, &after); err != nil {
				return err
			}
			if after.Blocks != 1 || after.BestBlockHash != blockHash {
				return errors.New("Core did not activate the submitted block 1 as the Mainnet tip")
			}
			fmt.Fprintf(out, "Block 1 accepted: %s\n", blockHash)
			return nil
		}
		fmt.Fprintf(out, "Block %d accepted: %s\n", template.Height, blockHash)
	}
}

// submitBlock gives a solved block to Core. Ctrl+C does not throw the block away: the
// submission may go on for a few more seconds.
func submitBlock(ctx context.Context, rpc *rpcClient, block []byte) (string, int, error) {
	submitCtx, cancel := context.WithCancel(context.WithoutCancel(ctx))
	defer cancel()
	stop := context.AfterFunc(ctx, func() {
		if sleepContext(submitCtx, shutdownGrace) == nil {
			cancel()
		}
	})
	defer stop()
	var result *string
	attempts, err := rpc.callWithRetry(submitCtx, submitAttempts, "submitblock", []any{hex.EncodeToString(block)}, &result)
	if err != nil || result == nil {
		return "", attempts, err
	}
	return *result, attempts, nil
}

// rateMeter measures the hash rate over the time really spent hashing, across templates.
type rateMeter struct {
	hashes   atomic.Uint64
	active   time.Duration // hashing time since the last report, before the current template
	reported bool
}

func (m *rateMeter) report(out io.Writer, running time.Duration, target *big.Int) bool {
	interval := firstRateReport
	if m.reported {
		interval = nextRateReports
	}
	active := m.active + running
	if active < interval {
		return false
	}
	rate := float64(m.hashes.Swap(0)) / active.Seconds()
	m.active, m.reported = 0, true
	fmt.Fprintf(out, "Hash rate: %.0f H/s%s\n", rate, blockEstimate(rate, target))
	return true
}

// blockEstimate says how long a block takes on average at this rate and difficulty.
func blockEstimate(rate float64, target *big.Int) string {
	if rate <= 0 || target == nil || target.Sign() <= 0 {
		return ""
	}
	expected := new(big.Float).Quo(new(big.Float).SetInt(new(big.Int).Lsh(big.NewInt(1), 256)), new(big.Float).SetInt(target))
	hashes, _ := expected.Float64()
	seconds := hashes / rate
	value, unit := seconds/86400, "days"
	switch {
	case seconds < 5400:
		value, unit = seconds/60, "minutes"
	case seconds < 172800:
		value, unit = seconds/3600, "hours"
	}
	return fmt.Sprintf(" (on average one block every %.1f %s at this difficulty)", value, unit)
}

func findNonce(ctx context.Context, algorithm string, header [80]byte, target *big.Int, threads int, out io.Writer) (uint32, error) {
	return findNonceWithLimit(ctx, algorithm, header, target, threads, out, math.MaxUint32, &rateMeter{})
}

func findNonceWithLimit(ctx context.Context, algorithm string, header [80]byte, target *big.Int, threads int, out io.Writer, nonceLimit uint64, meter *rateMeter) (uint32, error) {
	if nonceLimit > math.MaxUint32 {
		return 0, errors.New("nonce limit exceeds the 32-bit block header nonce space")
	}
	workCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	found := make(chan uint32, 1)
	hashErr := make(chan error, threads)
	var workers sync.WaitGroup
	for worker := 0; worker < threads; worker++ {
		workers.Add(1)
		go func(start int) {
			defer workers.Done()
			hasher, err := newPowHasher(algorithm)
			if err != nil {
				hashErr <- err
				cancel()
				return
			}
			defer hasher.close()
			workerHeader := header
			for nonce := uint64(start); nonce <= nonceLimit; nonce += uint64(threads) {
				if workCtx.Err() != nil {
					return
				}
				binary.LittleEndian.PutUint32(workerHeader[76:80], uint32(nonce))
				hash, err := hasher.hash(workerHeader[:])
				if err != nil {
					hashErr <- err
					cancel()
					return
				}
				meter.hashes.Add(1)
				if hashMeetsTarget(hash, target) {
					select {
					case found <- uint32(nonce):
						cancel()
					default:
					}
					return
				}
			}
		}(worker)
	}
	finished := make(chan struct{})
	go func() {
		workers.Wait()
		close(finished)
	}()
	start := time.Now()
	defer func() { meter.active += time.Since(start) }()
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			if meter.report(out, time.Since(start), target) {
				start = time.Now()
			}
		case <-finished:
			// All workers stop within one hash of a found nonce, an error or the end of the
			// context. Decide only now, in this order: a solved block always wins, and a
			// template that ran out of time is not an exhausted nonce space.
			select {
			case nonce := <-found:
				return nonce, nil
			default:
			}
			select {
			case err := <-hashErr:
				return 0, err
			default:
			}
			if err := ctx.Err(); err != nil {
				return 0, err
			}
			return 0, errNonceSpaceExhausted
		}
	}
}

func prepareWork(template blockTemplate, payoutScript []byte) ([80]byte, [][]byte, *big.Int, error) {
	return prepareWorkWithExtraNonce(template, payoutScript, 0)
}

func prepareWorkWithExtraNonce(template blockTemplate, payoutScript []byte, extraNonce uint64) ([80]byte, [][]byte, *big.Int, error) {
	var header [80]byte
	if template.Height < 1 {
		return header, nil, nil, errors.New("Core returned an invalid block height")
	}
	previous, err := hex.DecodeString(template.PreviousBlockHash)
	if err != nil || len(previous) != 32 {
		return header, nil, nil, errors.New("Core returned an invalid previous block hash")
	}
	bits, err := hex.DecodeString(template.Bits)
	if err != nil || len(bits) != 4 {
		return header, nil, nil, errors.New("Core returned invalid compact difficulty bits")
	}
	targetBytes, err := hex.DecodeString(template.Target)
	if err != nil || len(targetBytes) != 32 {
		return header, nil, nil, errors.New("Core returned an invalid proof-of-work target")
	}
	target := new(big.Int).SetBytes(targetBytes)
	if target.Sign() <= 0 {
		return header, nil, nil, errors.New("Core returned a non-positive proof-of-work target")
	}

	coinbase, coinbaseID, err := buildCoinbaseWithExtraNonce(template, payoutScript, extraNonce)
	if err != nil {
		return header, nil, nil, err
	}
	transactionIDs := [][]byte{coinbaseID}
	transactions := [][]byte{coinbase}
	for _, transaction := range template.Transactions {
		data, err := hex.DecodeString(transaction.Data)
		if err != nil || len(data) == 0 {
			return header, nil, nil, errors.New("Core returned an invalid transaction")
		}
		txid, err := hex.DecodeString(transaction.TxID)
		if err != nil || len(txid) != 32 {
			return header, nil, nil, errors.New("Core returned an invalid transaction ID")
		}
		transactionIDs = append(transactionIDs, reverseCopy(txid))
		transactions = append(transactions, data)
	}
	merkleRoot := merkleRoot(transactionIDs)
	binary.LittleEndian.PutUint32(header[0:4], uint32(template.Version))
	copy(header[4:36], reverseCopy(previous))
	copy(header[36:68], merkleRoot)
	binary.LittleEndian.PutUint32(header[68:72], template.CurTime)
	copy(header[72:76], reverseCopy(bits))
	return header, transactions, target, nil
}

func buildCoinbase(template blockTemplate, payoutScript []byte) ([]byte, []byte, error) {
	return buildCoinbaseWithExtraNonce(template, payoutScript, 0)
}

func buildCoinbaseWithExtraNonce(template blockTemplate, payoutScript []byte, extraNonce uint64) ([]byte, []byte, error) {
	flags, err := hex.DecodeString(template.CoinbaseAux.Flags)
	if err != nil {
		return nil, nil, errors.New("Core returned invalid coinbase flags")
	}
	commitment, err := hex.DecodeString(template.DefaultWitnessCommitment)
	if err != nil {
		return nil, nil, errors.New("Core returned an invalid witness commitment")
	}
	scriptSig := append(encodeScriptNumber(template.Height), flags...)
	if extraNonce != 0 {
		var encoded [8]byte
		binary.LittleEndian.PutUint64(encoded[:], extraNonce)
		scriptSig = append(scriptSig, appendCompactPush(encoded[:])...)
	}
	if len(scriptSig) < 2 {
		scriptSig = append(scriptSig, 0)
	}
	if len(scriptSig) < 2 || len(scriptSig) > 100 {
		return nil, nil, errors.New("coinbase script length is outside consensus limits")
	}
	base := make([]byte, 0, 160)
	base = appendUint32(base, 2)
	base = appendCompactSize(base, 1)
	base = append(base, make([]byte, 32)...)
	base = appendUint32(base, math.MaxUint32)
	base = appendCompactSize(base, uint64(len(scriptSig)))
	base = append(base, scriptSig...)
	base = appendUint32(base, math.MaxUint32)
	outputCount := uint64(1)
	if len(commitment) > 0 {
		outputCount++
	}
	base = appendCompactSize(base, outputCount)
	base = appendUint64(base, template.CoinbaseValue)
	base = appendCompactSize(base, uint64(len(payoutScript)))
	base = append(base, payoutScript...)
	if len(commitment) > 0 {
		base = appendUint64(base, 0)
		base = appendCompactSize(base, uint64(len(commitment)))
		base = append(base, commitment...)
	}
	base = appendUint32(base, 0)
	txid := doubleSHA256(base)
	if len(commitment) == 0 {
		return base, txid, nil
	}
	witness := make([]byte, 0, len(base)+36)
	witness = append(witness, base[:4]...)
	witness = append(witness, 0, 1)
	witness = append(witness, base[4:len(base)-4]...)
	witness = append(witness, 1, 32)
	witness = append(witness, make([]byte, 32)...)
	witness = append(witness, base[len(base)-4:]...)
	return witness, txid, nil
}

func encodeScriptNumber(value int64) []byte {
	if value == 0 {
		return []byte{0}
	}
	if value >= 1 && value <= 16 {
		return []byte{byte(0x50 + value)}
	}
	negative := value < 0
	if negative {
		value = -value
	}
	var encoded []byte
	for value > 0 {
		encoded = append(encoded, byte(value&0xff))
		value >>= 8
	}
	if encoded[len(encoded)-1]&0x80 != 0 {
		if negative {
			encoded = append(encoded, 0x80)
		} else {
			encoded = append(encoded, 0)
		}
	} else if negative {
		encoded[len(encoded)-1] |= 0x80
	}
	return appendCompactPush(encoded)
}

func appendCompactPush(data []byte) []byte {
	switch {
	case len(data) <= 75:
		return append([]byte{byte(len(data))}, data...)
	case len(data) <= math.MaxUint8:
		return append([]byte{0x4c, byte(len(data))}, data...)
	default:
		result := []byte{0x4d, byte(len(data)), byte(len(data) >> 8)}
		return append(result, data...)
	}
}

func appendCompactSize(dst []byte, value uint64) []byte {
	switch {
	case value < 253:
		return append(dst, byte(value))
	case value <= math.MaxUint16:
		dst = append(dst, 253, 0, 0)
		binary.LittleEndian.PutUint16(dst[len(dst)-2:], uint16(value))
	case value <= math.MaxUint32:
		dst = append(dst, 254, 0, 0, 0, 0)
		binary.LittleEndian.PutUint32(dst[len(dst)-4:], uint32(value))
	default:
		dst = append(dst, 255, 0, 0, 0, 0, 0, 0, 0, 0)
		binary.LittleEndian.PutUint64(dst[len(dst)-8:], value)
	}
	return dst
}

func appendUint32(dst []byte, value uint32) []byte {
	var encoded [4]byte
	binary.LittleEndian.PutUint32(encoded[:], value)
	return append(dst, encoded[:]...)
}

func appendUint64(dst []byte, value uint64) []byte {
	var encoded [8]byte
	binary.LittleEndian.PutUint64(encoded[:], value)
	return append(dst, encoded[:]...)
}

func merkleRoot(transactionIDs [][]byte) []byte {
	level := make([][]byte, len(transactionIDs))
	for i, txid := range transactionIDs {
		level[i] = append([]byte(nil), txid...)
	}
	for len(level) > 1 {
		if len(level)%2 != 0 {
			level = append(level, append([]byte(nil), level[len(level)-1]...))
		}
		next := make([][]byte, 0, len(level)/2)
		for i := 0; i < len(level); i += 2 {
			pair := append(append([]byte(nil), level[i]...), level[i+1]...)
			next = append(next, doubleSHA256(pair))
		}
		level = next
	}
	if len(level) == 0 {
		return make([]byte, 32)
	}
	return level[0]
}

func serializeBlock(header [80]byte, transactions [][]byte) []byte {
	block := append([]byte(nil), header[:]...)
	block = appendCompactSize(block, uint64(len(transactions)))
	for _, transaction := range transactions {
		block = append(block, transaction...)
	}
	return block
}

func doubleSHA256(data []byte) []byte {
	first := sha256.Sum256(data)
	second := sha256.Sum256(first[:])
	return append([]byte(nil), second[:]...)
}

func hashMeetsTarget(hash []byte, target *big.Int) bool {
	if len(hash) != 32 || target == nil {
		return false
	}
	return new(big.Int).SetBytes(reverseCopy(hash)).Cmp(target) <= 0
}

func reverseCopy(value []byte) []byte {
	reversed := append([]byte(nil), value...)
	for left, right := 0, len(reversed)-1; left < right; left, right = left+1, right-1 {
		reversed[left], reversed[right] = reversed[right], reversed[left]
	}
	return reversed
}

func decodeSegwitAddress(address, expectedHRP string) ([]byte, error) {
	if len(address) < 8 || len(address) > 90 || strings.ToLower(address) != address && strings.ToUpper(address) != address {
		return nil, errors.New("invalid Bech32 address encoding")
	}
	address = strings.ToLower(address)
	separator := strings.LastIndexByte(address, '1')
	if separator < 1 || separator+7 > len(address) {
		return nil, errors.New("invalid Bech32 separator")
	}
	hrp := address[:separator]
	if hrp != expectedHRP {
		return nil, fmt.Errorf("expected a %s Mainnet address", expectedHRP)
	}
	alphabet := "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
	values := make([]byte, 0, len(address)-separator-1)
	for _, character := range address[separator+1:] {
		index := strings.IndexRune(alphabet, character)
		if index < 0 {
			return nil, errors.New("invalid Bech32 character")
		}
		values = append(values, byte(index))
	}
	checksum := bech32Polymod(append(bech32HRPExpand(hrp), values...))
	data := values[:len(values)-6]
	if len(data) == 0 || data[0] > 16 {
		return nil, errors.New("invalid SegWit witness version")
	}
	version := data[0]
	program, err := convertBits(data[1:], 5, 8, false)
	if err != nil {
		return nil, err
	}
	if len(program) < 2 || len(program) > 40 || version == 0 && len(program) != 20 && len(program) != 32 || (version == 1 || version == 2) && len(program) != 32 {
		return nil, errors.New("invalid SegWit witness program length")
	}
	if version > 2 {
		// No rule protects these outputs yet: anyone could spend the reward.
		return nil, fmt.Errorf("witness version %d addresses are not used by BI3LYX", version)
	}
	if version == 0 && checksum != 1 || version != 0 && checksum != 0x2bc830a3 {
		return nil, errors.New("invalid Bech32 checksum variant")
	}
	opcode := byte(0)
	if version > 0 {
		opcode = 0x50 + version
	}
	script := []byte{opcode, byte(len(program))}
	return append(script, program...), nil
}

func bech32HRPExpand(hrp string) []byte {
	result := make([]byte, 0, len(hrp)*2+1)
	for _, character := range hrp {
		result = append(result, byte(character>>5))
	}
	result = append(result, 0)
	for _, character := range hrp {
		result = append(result, byte(character&31))
	}
	return result
}

func bech32Polymod(values []byte) uint32 {
	generators := [5]uint32{0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3}
	checksum := uint32(1)
	for _, value := range values {
		top := checksum >> 25
		checksum = (checksum&0x1ffffff)<<5 ^ uint32(value)
		for bit, generator := range generators {
			if (top>>bit)&1 != 0 {
				checksum ^= generator
			}
		}
	}
	return checksum
}

func convertBits(values []byte, fromBits, toBits uint, pad bool) ([]byte, error) {
	var accumulator uint32
	var bits uint
	maxValue := uint32(1<<toBits) - 1
	maxAccumulator := uint32(1<<(fromBits+toBits-1)) - 1
	result := make([]byte, 0, len(values)*int(fromBits)/int(toBits))
	for _, value := range values {
		if uint(value)>>fromBits != 0 {
			return nil, errors.New("invalid SegWit data value")
		}
		accumulator = (accumulator<<fromBits | uint32(value)) & maxAccumulator
		bits += fromBits
		for bits >= toBits {
			bits -= toBits
			result = append(result, byte(accumulator>>bits&maxValue))
		}
	}
	if pad {
		if bits > 0 {
			result = append(result, byte(accumulator<<(toBits-bits)&maxValue))
		}
	} else if bits >= fromBits || accumulator<<(toBits-bits)&maxValue != 0 {
		return nil, errors.New("non-canonical SegWit data padding")
	}
	return result, nil
}
