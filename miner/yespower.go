package main

/*
#cgo CFLAGS: -O2 -Wno-cpp -I${SRCDIR}/yespower
#include <stdint.h>
#include <stdlib.h>
#include "yespower.h"

// BI3LYX proof of work from block 1800: yespower 1.0, N=2048, r=32, personalization "BI3LYX",
// over the 80-byte block header (see core/doc/yespower.md).
static int bi3lyx_yespower(yespower_local_t *local, const uint8_t *header, uint8_t *out) {
	static const uint8_t pers[] = {'B', 'I', '3', 'L', 'Y', 'X'};
	const yespower_params_t params = {YESPOWER_1_0, 2048, 32, pers, sizeof(pers)};
	return yespower(local, header, 80, &params, (yespower_binary_t *)out);
}
*/
import "C"

import (
	"errors"
	"unsafe"
)

const (
	powSHA256d  = "sha256d"
	powYespower = "yespower"
)

// powHasher computes proof-of-work hashes for one worker. For yespower it keeps the 8 MiB
// work area between hashes; close gives it back. Do not share one between goroutines.
type powHasher struct {
	algorithm string
	local     *C.yespower_local_t
}

func newPowHasher(algorithm string) (*powHasher, error) {
	switch algorithm {
	case "", powSHA256d:
		return &powHasher{algorithm: powSHA256d}, nil
	case powYespower:
		local := (*C.yespower_local_t)(C.calloc(1, C.sizeof_yespower_local_t))
		if local == nil {
			return nil, errors.New("not enough memory for yespower")
		}
		C.yespower_init_local(local)
		return &powHasher{algorithm: powYespower, local: local}, nil
	default:
		return nil, errors.New("Core asked for an unknown proof-of-work algorithm: " + algorithm)
	}
}

func (h *powHasher) close() {
	if h.local != nil {
		C.yespower_free_local(h.local)
		C.free(unsafe.Pointer(h.local))
		h.local = nil
	}
}

// hash returns the hash of an 80-byte header, in the byte order Core compares with the
// target (read as a little-endian number, like doubleSHA256).
func (h *powHasher) hash(header []byte) ([]byte, error) {
	if h.algorithm == powSHA256d {
		return doubleSHA256(header), nil
	}
	if len(header) != 80 {
		return nil, errors.New("yespower input must be an 80-byte header")
	}
	if h.local == nil {
		return nil, errors.New("yespower hasher is closed")
	}
	out := make([]byte, 32)
	if C.bi3lyx_yespower(h.local, (*C.uint8_t)(unsafe.Pointer(&header[0])), (*C.uint8_t)(unsafe.Pointer(&out[0]))) != 0 {
		return nil, errors.New("yespower computation failed (out of memory?)")
	}
	return out, nil
}

// yespowerHash returns the BI3LYX yespower hash of one header.
func yespowerHash(header []byte) ([]byte, error) {
	return powHash(powYespower, header)
}

// powHash returns one proof-of-work hash of a header for the algorithm Core announced.
func powHash(algorithm string, header []byte) ([]byte, error) {
	hasher, err := newPowHasher(algorithm)
	if err != nil {
		return nil, err
	}
	defer hasher.close()
	return hasher.hash(header)
}
