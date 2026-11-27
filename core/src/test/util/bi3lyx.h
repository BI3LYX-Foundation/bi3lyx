// Copyright (c) 2026-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#ifndef BITCOIN_TEST_UTIL_BI3LYX_H
#define BITCOIN_TEST_UTIL_BI3LYX_H

#include <base58.h>
#include <bech32.h>
#include <chainparams.h>

#include <algorithm>
#include <array>
#include <string>
#include <string_view>
#include <vector>

namespace test::bi3lyx {

inline std::string ReencodeBitcoinBase58CheckForActiveChain(std::string_view encoded)
{
    std::vector<unsigned char> data;
    if (!DecodeBase58Check(std::string{encoded}, data, 128)) return std::string{encoded};

    CChainParams::Base58Type type;
    size_t old_prefix_size;
    if (data.size() == 21 && data[0] == 0x00) {
        type = CChainParams::PUBKEY_ADDRESS;
        old_prefix_size = 1;
    } else if (data.size() == 21 && data[0] == 0x05) {
        type = CChainParams::SCRIPT_ADDRESS;
        old_prefix_size = 1;
    } else if ((data.size() == 33 || data.size() == 34) && data[0] == 0x80) {
        type = CChainParams::SECRET_KEY;
        old_prefix_size = 1;
    } else if (data.size() == 78 && std::equal(data.begin(), data.begin() + 4, std::array<unsigned char, 4>{0x04, 0x88, 0xb2, 0x1e}.begin())) {
        type = CChainParams::EXT_PUBLIC_KEY;
        old_prefix_size = 4;
    } else if (data.size() == 78 && std::equal(data.begin(), data.begin() + 4, std::array<unsigned char, 4>{0x04, 0x88, 0xad, 0xe4}.begin())) {
        type = CChainParams::EXT_SECRET_KEY;
        old_prefix_size = 4;
    } else {
        return std::string{encoded};
    }

    const auto& new_prefix{Params().Base58Prefix(type)};
    data.erase(data.begin(), data.begin() + old_prefix_size);
    data.insert(data.begin(), new_prefix.begin(), new_prefix.end());
    return EncodeBase58Check(data);
}

inline std::string ReencodeActiveChainBase58CheckToBitcoin(std::string_view encoded)
{
    std::vector<unsigned char> data;
    if (!DecodeBase58Check(std::string{encoded}, data, 128)) return std::string{encoded};
    const auto has_prefix{[&](CChainParams::Base58Type candidate) {
        const auto& prefix{Params().Base58Prefix(candidate)};
        return data.size() >= prefix.size() && std::equal(prefix.begin(), prefix.end(), data.begin());
    }};

    CChainParams::Base58Type type;
    std::vector<unsigned char> bitcoin_prefix;
    size_t active_prefix_size;
    if (data.size() == 21 && has_prefix(CChainParams::PUBKEY_ADDRESS)) {
        type = CChainParams::PUBKEY_ADDRESS;
        bitcoin_prefix = {0x00};
        active_prefix_size = 1;
    } else if (data.size() == 21 && has_prefix(CChainParams::SCRIPT_ADDRESS)) {
        type = CChainParams::SCRIPT_ADDRESS;
        bitcoin_prefix = {0x05};
        active_prefix_size = 1;
    } else if ((data.size() == 33 || data.size() == 34) && has_prefix(CChainParams::SECRET_KEY)) {
        type = CChainParams::SECRET_KEY;
        bitcoin_prefix = {0x80};
        active_prefix_size = 1;
    } else if (data.size() == 78 && has_prefix(CChainParams::EXT_PUBLIC_KEY)) {
        type = CChainParams::EXT_PUBLIC_KEY;
        bitcoin_prefix = {0x04, 0x88, 0xb2, 0x1e};
        active_prefix_size = 4;
    } else if (data.size() == 78 && has_prefix(CChainParams::EXT_SECRET_KEY)) {
        type = CChainParams::EXT_SECRET_KEY;
        bitcoin_prefix = {0x04, 0x88, 0xad, 0xe4};
        active_prefix_size = 4;
    } else {
        return std::string{encoded};
    }

    const auto& active_prefix{Params().Base58Prefix(type)};
    if (!std::equal(active_prefix.begin(), active_prefix.end(), data.begin())) return std::string{encoded};
    data.erase(data.begin(), data.begin() + active_prefix_size);
    data.insert(data.begin(), bitcoin_prefix.begin(), bitcoin_prefix.end());
    return EncodeBase58Check(data);
}

inline std::string ReencodeActiveChainBase58CheckTokensToBitcoin(std::string_view text)
{
    constexpr std::string_view BASE58_ALPHABET{"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"};
    std::string result{text};
    size_t pos{0};
    while ((pos = result.find_first_of(BASE58_ALPHABET, pos)) != std::string::npos) {
        const size_t end{result.find_first_not_of(BASE58_ALPHABET, pos)};
        const size_t token_end{end == std::string::npos ? result.size() : end};
        const std::string token{result.substr(pos, token_end - pos)};
        const std::string converted{ReencodeActiveChainBase58CheckToBitcoin(token)};
        if (converted != token) {
            result.replace(pos, token.size(), converted);
            pos += converted.size();
        } else {
            pos = token_end;
        }
    }
    return result;
}

inline std::string ReencodeActiveChainBech32ToBitcoin(std::string_view encoded)
{
    auto decoded{bech32::Decode(std::string{encoded})};
    if (decoded.encoding == bech32::Encoding::INVALID || decoded.hrp != Params().Bech32HRP()) return std::string{encoded};
    return bech32::Encode(decoded.encoding, "bc", decoded.data);
}

inline std::string ReencodeActiveChainTokensToBitcoin(std::string_view text)
{
    constexpr std::string_view BASE58_ALPHABET{"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"};
    std::string result{text};
    size_t pos{0};
    while ((pos = result.find_first_of(BASE58_ALPHABET, pos)) != std::string::npos) {
        const size_t end{result.find_first_not_of(BASE58_ALPHABET, pos)};
        const size_t token_end{end == std::string::npos ? result.size() : end};
        const std::string token{result.substr(pos, token_end - pos)};
        std::string converted{ReencodeActiveChainBase58CheckToBitcoin(token)};
        if (converted == token) converted = ReencodeActiveChainBech32ToBitcoin(token);
        if (converted != token) {
            result.replace(pos, token.size(), converted);
            pos += converted.size();
        } else {
            pos = token_end;
        }
    }
    return result;
}

inline std::string ReencodeBitcoinBech32ForActiveChain(std::string_view encoded);

inline std::string ReencodeBitcoinBase58CheckTokensForActiveChain(std::string_view text)
{
    constexpr std::string_view BASE58_ALPHABET{"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"};
    std::string result{text};
    size_t pos{0};
    while ((pos = result.find_first_of(BASE58_ALPHABET, pos)) != std::string::npos) {
        const size_t end{result.find_first_not_of(BASE58_ALPHABET, pos)};
        const size_t token_end{end == std::string::npos ? result.size() : end};
        const std::string token{result.substr(pos, token_end - pos)};
        std::string converted{ReencodeBitcoinBase58CheckForActiveChain(token)};
        if (converted == token) converted = ReencodeBitcoinBech32ForActiveChain(token);
        if (converted != token) {
            result.replace(pos, token.size(), converted);
            pos += converted.size();
        } else {
            pos = token_end;
        }
    }
    return result;
}

inline std::string ReencodeBitcoinBech32ForActiveChain(std::string_view encoded)
{
    auto decoded{bech32::Decode(std::string{encoded})};
    if (decoded.encoding == bech32::Encoding::INVALID || decoded.hrp != "bc") return std::string{encoded};
    return bech32::Encode(decoded.encoding, Params().Bech32HRP(), decoded.data);
}

} // namespace test::bi3lyx

#endif // BITCOIN_TEST_UTIL_BI3LYX_H
