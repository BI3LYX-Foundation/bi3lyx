package main

import (
	"bytes"
	"context"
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
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	defaultRPCURL         = "http://127.0.0.1:19332"
	maxThreads            = 2
	templatePollInterval  = 30 * time.Second
	mainnetGenesisHash    = "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8"
	rpcClientNotConnected = -9
)

var errNonceSpaceExhausted = errors.New("nonce space exhausted before finding a valid block")

type rpcClient struct {
	endpoint   string
	cookieFile string
	httpClient *http.Client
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
	return &rpcClient{
		endpoint:   endpoint,
		cookieFile: cookieFile,
		httpClient: &http.Client{Timeout: 70 * time.Second},
	}, nil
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
	err := rpc.call(ctx, "getblocktemplate", []any{map[string]any{"rules": []string{"segwit"}}}, &template)
	if err != nil {
		return blockTemplate{}, err
	}
	return template, nil
}

func runMiner(ctx context.Context, rpc *rpcClient, payoutAddress string, threads int, bootstrapOnce bool, out io.Writer) error {
	return runMinerWithNonceLimit(ctx, rpc, payoutAddress, threads, bootstrapOnce, out, math.MaxUint32)
}

func runMinerWithNonceLimit(ctx context.Context, rpc *rpcClient, payoutAddress string, threads int, bootstrapOnce bool, out io.Writer, nonceLimit uint64) error {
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
	var extraNonce uint64
	for {
		var info chainInfo
		if err := rpc.call(ctx, "getblockchaininfo", []any{}, &info); err != nil {
			return err
		}
		if info.Chain != "main" {
			return fmt.Errorf("BI3LYX Miner only supports Mainnet; Core reports chain %q", info.Chain)
		}
		if info.Blocks == 0 {
			if !bootstrapOnce {
				return errors.New("Mainnet bootstrap is not ready: Core is waiting for post-Genesis blocks; no mining work was requested")
			}
			if info.BestBlockHash != mainnetGenesisHash || info.Headers != 0 || !info.InitialBlockDownload {
				return errors.New("bootstrap-once requires the expected Mainnet Genesis tip, no later headers, and initial block download")
			}
		} else if bootstrapOnce {
			return errors.New("bootstrap-once is only allowed while Core is at the Mainnet Genesis block")
		}
		if !bootstrapOnce && info.InitialBlockDownload {
			return errors.New("BI3LYX Core is still syncing Mainnet; no mining work was requested")
		}

		template, err := getTemplate(ctx, rpc)
		if err != nil {
			var rpcErr *rpcCallError
			if errors.As(err, &rpcErr) && rpcErr.method == "getblocktemplate" && rpcErr.code == rpcClientNotConnected {
				return errors.New("BI3LYX Core RPC is reachable, but Core has no active P2P peers. getblocktemplate requires at least one peer; check getpeerinfo, peer discovery, and network/firewall settings. The miner already requests the segwit rule, and Core returned no mining work")
			}
			return err
		}
		if bootstrapOnce {
			if template.Height != 1 || template.PreviousBlockHash != mainnetGenesisHash {
				return errors.New("Core returned a template that is not the expected block 1 over the Mainnet Genesis")
			}
			authorizedPayout, err := decodeSegwitAddress(template.BootstrapPayoutAddress, "bi3")
			if err != nil || !bytes.Equal(authorizedPayout, payoutScript) {
				return errors.New("bootstrap payout address does not match the signed Core authorization")
			}
		} else if template.Height != info.Blocks+1 || template.PreviousBlockHash != info.BestBlockHash {
			return errors.New("Core returned a stale or inconsistent block template")
		}
		header, transactions, target, err := prepareWorkWithExtraNonce(template, payoutScript, extraNonce)
		if err != nil {
			return err
		}
		algorithm := template.PowAlgorithm
		if algorithm == "" {
			algorithm = powSHA256d
		}
		if _, err := powHash(algorithm, header[:]); err != nil {
			return err
		}
		fmt.Fprintf(out, "Mining height %d (%s) with %d CPU thread(s)\n", template.Height, algorithm, threads)
		var nonce uint32
		if bootstrapOnce {
			nonce, err = findNonceWithLimit(ctx, algorithm, header, target, threads, out, nonceLimit)
		} else {
			workCtx, cancel := context.WithTimeout(ctx, templatePollInterval)
			nonce, err = findNonceWithLimit(workCtx, algorithm, header, target, threads, out, nonceLimit)
			cancel()
			if errors.Is(err, context.DeadlineExceeded) {
				continue
			}
		}
		if errors.Is(err, errNonceSpaceExhausted) {
			if bootstrapOnce {
				return err
			}
			if extraNonce == math.MaxUint64 {
				return errors.New("coinbase extranonce space exhausted")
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
		var submitResult *string
		if err := rpc.call(ctx, "submitblock", []any{hex.EncodeToString(block)}, &submitResult); err != nil {
			return err
		}
		if submitResult != nil && *submitResult != "" {
			return fmt.Errorf("Core rejected the solved block: %s", *submitResult)
		}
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

func findNonce(ctx context.Context, algorithm string, header [80]byte, target *big.Int, threads int, out io.Writer) (uint32, error) {
	return findNonceWithLimit(ctx, algorithm, header, target, threads, out, math.MaxUint32)
}

func findNonceWithLimit(ctx context.Context, algorithm string, header [80]byte, target *big.Int, threads int, out io.Writer, nonceLimit uint64) (uint32, error) {
	if nonceLimit > math.MaxUint32 {
		return 0, errors.New("nonce limit exceeds the 32-bit block header nonce space")
	}
	workCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	found := make(chan uint32, 1)
	hashErr := make(chan error, threads)
	var hashes atomic.Uint64
	var workers sync.WaitGroup
	for worker := 0; worker < threads; worker++ {
		workers.Add(1)
		go func(start int) {
			defer workers.Done()
			// yespower keeps an 8 MiB work area per OS thread: keep each worker on one thread.
			runtime.LockOSThread()
			defer runtime.UnlockOSThread()
			workerHeader := header
			for nonce := uint64(start); nonce <= nonceLimit; nonce += uint64(threads) {
				if workCtx.Err() != nil {
					return
				}
				binary.LittleEndian.PutUint32(workerHeader[76:80], uint32(nonce))
				hash, err := powHash(algorithm, workerHeader[:])
				if err != nil {
					hashErr <- err
					cancel()
					return
				}
				if hashMeetsTarget(hash, target) {
					select {
					case found <- uint32(nonce):
						cancel()
					default:
					}
					return
				}
				hashes.Add(1)
			}
		}(worker)
	}
	finished := make(chan struct{})
	go func() {
		workers.Wait()
		close(finished)
	}()
	start := time.Now()
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case nonce := <-found:
			return nonce, nil
		case <-ctx.Done():
			// A worker may have solved the block just as the context ended.
			select {
			case nonce := <-found:
				return nonce, nil
			default:
			}
			return 0, ctx.Err()
		case <-finished:
			// A worker sends its nonce before it returns, so "all workers finished" can
			// be ready together with a solved block: never report that as exhausted.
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
			return 0, errNonceSpaceExhausted
		case <-ticker.C:
			elapsed := time.Since(start).Seconds()
			if elapsed > 0 {
				fmt.Fprintf(out, "Hash rate: %.0f H/s\n", float64(hashes.Load())/elapsed)
			}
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
	if len(program) < 2 || len(program) > 40 || version == 0 && len(program) != 20 && len(program) != 32 || version == 1 && len(program) != 32 {
		return nil, errors.New("invalid SegWit witness program length")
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
