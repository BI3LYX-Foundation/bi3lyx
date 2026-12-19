package main

/*
#cgo CFLAGS: -O2 -Wno-cpp -I${SRCDIR}/yespower
#include <stdint.h>
#include "yespower.h"

// BI3LYX proof of work from block 1800: yespower 1.0, N=2048, r=32, personalization "BI3LYX",
// over the 80-byte block header (see core/doc/yespower.md).
static int bi3lyx_yespower(const uint8_t *header, uint8_t *out) {
	static const uint8_t pers[] = {'B', 'I', '3', 'L', 'Y', 'X'};
	const yespower_params_t params = {YESPOWER_1_0, 2048, 32, pers, sizeof(pers)};
	return yespower_tls(header, 80, &params, (yespower_binary_t *)out);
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

// yespowerHash returns the BI3LYX yespower hash of an 80-byte header, in the byte order
// Core compares with the target (read as a little-endian number, like doubleSHA256).
func yespowerHash(header []byte) ([]byte, error) {
	if len(header) != 80 {
		return nil, errors.New("yespower input must be an 80-byte header")
	}
	out := make([]byte, 32)
	if C.bi3lyx_yespower((*C.uint8_t)(unsafe.Pointer(&header[0])), (*C.uint8_t)(unsafe.Pointer(&out[0]))) != 0 {
		return nil, errors.New("yespower computation failed (out of memory?)")
	}
	return out, nil
}

// powHash returns the proof-of-work hash of a header for the algorithm Core announced.
func powHash(algorithm string, header []byte) ([]byte, error) {
	switch algorithm {
	case "", powSHA256d:
		return doubleSHA256(header), nil
	case powYespower:
		return yespowerHash(header)
	default:
		return nil, errors.New("Core asked for an unknown proof-of-work algorithm: " + algorithm)
	}
}
