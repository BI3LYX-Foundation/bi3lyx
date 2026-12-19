// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#ifndef BITCOIN_CRYPTO_YESPOWER_BI3LYX_H
#define BITCOIN_CRYPTO_YESPOWER_BI3LYX_H

#include <uint256.h>

#include <cstddef>
#include <span>

/** yespower 1.0 with the BI3LYX parameters (N = 2048, r = 32, personalization "BI3LYX").
 *  Returns false only if the computation could not run (memory allocation failure). */
bool YespowerHashBI3LYX(std::span<const std::byte> input, uint256& out);

#endif // BITCOIN_CRYPTO_YESPOWER_BI3LYX_H
