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

// version is also read by build-deb.sh and build-win64.sh.
const version = "0.2.2"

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
	threads := flags.Int("threads", 1, "CPU threads to use, up to the number of logical CPUs")
	bootstrapOnce := flags.Bool("bootstrap-once", false, "mine only block 1 from the approved Mainnet bootstrap template")
	showVersion := flags.Bool("version", false, "print the version and exit")
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if *showVersion {
		fmt.Fprintf(out, "BI3LYX Miner %s\n", version)
		return nil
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
	if limit := min(maxThreads, runtime.NumCPU()); *threads < 1 || *threads > limit {
		return fmt.Errorf("--threads must be between 1 and %d on this computer", limit)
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
	fmt.Fprintf(out, "BI3LYX Mainnet CPU miner %s; press Ctrl+C to stop.\n", version)
	fmt.Fprintf(out, "RPC: %s\n", *rpcURL)
	return runMiner(ctx, rpc, *address, *threads, *bootstrapOnce, out)
}

func normalizeAddress(value string) string {
	return strings.TrimSpace(value)
}
