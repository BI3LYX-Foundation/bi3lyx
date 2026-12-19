// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <crypto/yespower_bi3lyx.h>

#include <crypto/yespower/yespower.h>

#include <cstring>

namespace {
constexpr unsigned char PERSONALIZATION[]{'B', 'I', '3', 'L', 'Y', 'X'};
const yespower_params_t BI3LYX_YESPOWER_PARAMS{YESPOWER_1_0, 2048, 32, PERSONALIZATION, sizeof(PERSONALIZATION)};
} // namespace

bool YespowerHashBI3LYX(std::span<const std::byte> input, uint256& out)
{
    yespower_binary_t result;
    // yespower_tls keeps one 8 MiB work area per thread, allocated on first use.
    if (yespower_tls(reinterpret_cast<const uint8_t*>(input.data()), input.size(), &BI3LYX_YESPOWER_PARAMS, &result) != 0) {
        return false;
    }
    static_assert(sizeof(result.uc) == 32);
    std::memcpy(out.data(), result.uc, 32);
    return true;
}
