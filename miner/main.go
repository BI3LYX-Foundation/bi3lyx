package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
)

func main() {
	if err := run(os.Args[1:], os.Stdout, os.Stderr); err != nil {
		if errors.Is(err, context.Canceled) {
			return
		}
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string, out, errOut io.Writer) error {
	flags := flag.NewFlagSet("bi3lyx-miner", flag.ContinueOnError)
	flags.SetOutput(errOut)
	dataDir := flags.String("datadir", "", "BI3LYX Core data directory (defaults to Core's own: ~/.bi3lyx, or %LOCALAPPDATA%\\BI3LYX on Windows)")
	cookieFile := flags.String("cookie-file", "", "Core RPC cookie path (defaults to <datadir>/.cookie)")
	rpcURL := flags.String("rpc-url", defaultRPCURL, "local BI3LYX Core RPC URL")
	address := flags.String("address", "", "BI3LYX Mainnet SegWit payout address")
	threads := flags.Int("threads", 1, "CPU threads (1-2)")
	bootstrapOnce := flags.Bool("bootstrap-once", false, "mine only block 1 from the approved Mainnet bootstrap template")
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if flags.NArg() != 0 {
		return errors.New("unexpected positional arguments")
	}
	if *dataDir == "" {
		dir, err := defaultDataDir()
		if err != nil {
			return fmt.Errorf("resolve BI3LYX Core data directory: %w", err)
		}
		*dataDir = dir
	}
	*address = normalizeAddress(*address)
	if *address == "" {
		return errors.New("set --address to a BI3LYX Mainnet receive address")
	}
	if *threads < 1 || *threads > maxThreads || *threads > runtime.NumCPU() {
		return fmt.Errorf("--threads must be between 1 and %d and cannot exceed available CPUs", maxThreads)
	}
	if *bootstrapOnce && *threads != 1 {
		return errors.New("--bootstrap-once requires exactly one CPU thread")
	}
	if *cookieFile == "" {
		*cookieFile = filepath.Join(*dataDir, ".cookie")
	}
	rpc, err := newRPCClient(*rpcURL, *cookieFile)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	fmt.Fprintf(out, "BI3LYX Mainnet CPU miner; press Ctrl+C to stop.\n")
	fmt.Fprintf(out, "RPC: %s\n", *rpcURL)
	return runMiner(ctx, rpc, *address, *threads, *bootstrapOnce, out)
}

func normalizeAddress(value string) string {
	return strings.TrimSpace(value)
}
