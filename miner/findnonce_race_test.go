package main

import (
	"context"
	"io"
	"math/big"
	"testing"
)

// A worker that finds a nonce sends it, then returns; the "all workers done" signal can
// then be ready at the same time as the found nonce. The found block must never be
// reported as an exhausted nonce space (and thrown away).
func TestFindNonceNeverDropsAFoundBlock(t *testing.T) {
	easiest := new(big.Int).Lsh(big.NewInt(1), 256) // every hash meets it
	var header [80]byte
	for _, algorithm := range []string{powSHA256d, powYespower} {
		for threads := 1; threads <= 2; threads++ {
			for i := 0; i < 300; i++ {
				header[0] = byte(i)
				if _, err := findNonce(context.Background(), algorithm, header, easiest, threads, io.Discard); err != nil {
					t.Fatalf("%s, %d thread(s), run %d: %v", algorithm, threads, i, err)
				}
			}
		}
	}
}
