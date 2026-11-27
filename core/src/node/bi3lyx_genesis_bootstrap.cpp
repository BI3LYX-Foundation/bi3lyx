// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_genesis_bootstrap.h>

#include <hash.h>
#include <util/strencodings.h>
#include <util/string.h>

#include <openssl/evp.h>

#include <algorithm>
#include <array>
#include <charconv>
#include <chrono>
#include <fstream>
#include <memory>
#include <span>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace bi3lyx::bootstrap {
namespace {

constexpr std::string_view GENESIS_HASH{
    "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8"};
constexpr int64_t MAX_GRANT_TTL_SECONDS{3600};

std::string ReadTextFile(const fs::path& path, size_t max_size)
{
    if (path.empty()) throw std::invalid_argument{"bootstrap grant path is empty"};
    std::ifstream input{path.std_path()};
    if (!input) throw std::runtime_error{"could not read bootstrap grant file"};
    std::string text;
    std::array<char, 512> buffer{};
    while (input) {
        const size_t remaining{max_size + 1 - text.size()};
        input.read(buffer.data(), static_cast<std::streamsize>(
                                      std::min(buffer.size(), remaining)));
        const auto count{input.gcount()};
        text.append(buffer.data(), static_cast<size_t>(count));
        if (text.size() > max_size) {
            throw std::invalid_argument{"bootstrap grant file size is invalid"};
        }
    }
    if (!input.eof()) throw std::runtime_error{"could not read bootstrap grant file"};
    if (text.empty()) {
        throw std::invalid_argument{"bootstrap grant file size is invalid"};
    }
    return text;
}

std::vector<std::string_view> SplitLines(std::string_view text)
{
    if (text.back() != '\n') throw std::invalid_argument{"bootstrap grant must end with a newline"};
    std::vector<std::string_view> lines;
    size_t start{0};
    while (start < text.size()) {
        const size_t end = text.find('\n', start);
        if (end == std::string::npos || end == start ||
            text.find('\r', start) != std::string::npos) {
            throw std::invalid_argument{"bootstrap grant is not canonical"};
        }
        lines.emplace_back(text.data() + start, end - start);
        start = end + 1;
    }
    return lines;
}

std::string_view Value(std::string_view line, std::string_view prefix)
{
    if (!line.starts_with(prefix) || line.size() == prefix.size()) {
        throw std::invalid_argument{"bootstrap grant fields are missing or out of order"};
    }
    return line.substr(prefix.size());
}

int64_t ParseExpiry(std::string_view value)
{
    int64_t expiry{0};
    const auto [end, error] = std::from_chars(value.data(), value.data() + value.size(), expiry);
    if (error != std::errc{} || end != value.data() + value.size() || expiry <= 0) {
        throw std::invalid_argument{"bootstrap grant expiry is invalid"};
    }
    return expiry;
}

void VerifyEd25519(std::span<const unsigned char> public_key,
                   std::span<const unsigned char> signature,
                   std::string_view payload)
{
    if (public_key.size() != 32 || signature.size() != 64) {
        throw std::invalid_argument{"bootstrap authority key or signature has an invalid size"};
    }
    EVP_PKEY* raw_key = EVP_PKEY_new_raw_public_key(EVP_PKEY_ED25519, nullptr,
                                                     public_key.data(), public_key.size());
    if (!raw_key) throw std::runtime_error{"could not load bootstrap authority public key"};
    std::unique_ptr<EVP_PKEY, decltype(&EVP_PKEY_free)> key{raw_key, EVP_PKEY_free};
    EVP_MD_CTX* raw_context = EVP_MD_CTX_new();
    if (!raw_context) throw std::runtime_error{"could not create bootstrap signature context"};
    std::unique_ptr<EVP_MD_CTX, decltype(&EVP_MD_CTX_free)> context{raw_context, EVP_MD_CTX_free};
    if (EVP_DigestVerifyInit(context.get(), nullptr, nullptr, nullptr, key.get()) != 1 ||
        EVP_DigestVerify(context.get(), signature.data(), signature.size(),
                         reinterpret_cast<const unsigned char*>(payload.data()),
                         payload.size()) != 1) {
        throw std::invalid_argument{"bootstrap grant signature is invalid"};
    }
}

uint256 GrantHash(std::string_view payload)
{
    HashWriter writer{TaggedHash("BI3LYX/GenesisBootstrapGrant/v1")};
    writer << std::string{payload};
    return writer.GetHash();
}

} // namespace

bool IsEligibleGenesisBootstrap(const GenesisBootstrapState& state) noexcept
{
    return state.network == "main" && !state.genesis.IsNull() &&
           state.tip_height == 0 && state.tip_hash == state.genesis &&
           state.header_height == 0 && state.header_hash == state.genesis &&
           state.initial_block_download && !state.loading &&
           state.minimum_work_satisfied && state.has_peer;
}

void VerifyGenesisBootstrapSignature(std::string_view signature_hex,
                                     std::string_view authority_public_key_hex,
                                     std::string_view payload)
{
    const std::vector<unsigned char> public_key{ParseHex(authority_public_key_hex)};
    const std::vector<unsigned char> signature{ParseHex(signature_hex)};
    VerifyEd25519(public_key, signature, payload);
}

GenesisBootstrapGrant ParseGenesisBootstrapGrant(
    std::string_view payload, std::string_view signature_hex,
    std::string_view authority_public_key_hex, std::string_view coordinator_id,
    std::string_view build)
{
    const std::vector<std::string_view> lines{SplitLines(payload)};
    if (lines.size() != 8 || lines[0] != "BI3LYX-GENESIS-BOOTSTRAP-V1") {
        throw std::invalid_argument{"bootstrap grant format is invalid"};
    }
    if (Value(lines[1], "network=") != "main" ||
        Value(lines[2], "genesis=") != GENESIS_HASH ||
        Value(lines[3], "coordinator_id=") != coordinator_id ||
        Value(lines[4], "build=") != build) {
        throw std::invalid_argument{"bootstrap grant does not match this network, node, or build"};
    }
    GenesisBootstrapGrant grant;
    grant.payout_address = Value(lines[5], "payout=");
    const int64_t expiry{ParseExpiry(Value(lines[6], "expires_at="))};
    const std::string_view nonce{Value(lines[7], "nonce=")};
    if (nonce.size() != 64 || !IsHex(nonce)) {
        throw std::invalid_argument{"bootstrap grant nonce is invalid"};
    }
    const int64_t now = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    if (expiry <= now || expiry - now > MAX_GRANT_TTL_SECONDS) {
        throw std::invalid_argument{"bootstrap grant is expired or has an excessive lifetime"};
    }

    VerifyGenesisBootstrapSignature(signature_hex, authority_public_key_hex, payload);
    grant.hash = GrantHash(payload);
    if (grant.hash.IsNull()) throw std::invalid_argument{"bootstrap grant hash is null"};
    return grant;
}

bool ConsumeGrantOnce(lease::Checkpoint& witness, lease::Checkpoint& anchor,
                      const uint256& grant_hash) noexcept
{
    if (grant_hash.IsNull()) return false;
    lease::CheckpointHead witness_head;
    lease::CheckpointHead anchor_head;
    if (witness.Read(witness_head) != lease::CheckpointReadResult::EMPTY ||
        anchor.Read(anchor_head) != lease::CheckpointReadResult::EMPTY ||
        witness_head != anchor_head) {
        return false;
    }
    const lease::CheckpointHead next{1, grant_hash};
    if (witness.Advance(witness_head, next) != lease::CheckpointResult::ADVANCED ||
        anchor.Advance(anchor_head, next) != lease::CheckpointResult::ADVANCED) {
        return false;
    }

    lease::CheckpointHead witness_after;
    lease::CheckpointHead anchor_after;
    return witness.Read(witness_after) == lease::CheckpointReadResult::OK &&
           anchor.Read(anchor_after) == lease::CheckpointReadResult::OK &&
           witness_after == next && anchor_after == next;
}

GenesisBootstrapAuthorization::GenesisBootstrapAuthorization(
    fs::path payload_file, fs::path signature_file, std::string authority_public_key,
    std::string coordinator_id, std::string build,
    lease::RemoteCheckpointClientConfig witness,
    lease::RemoteCheckpointClientConfig anchor)
    : m_witness{std::move(witness)}, m_anchor{std::move(anchor)}
{
    const std::string payload{ReadTextFile(payload_file, 4096)};
    const std::string signature_text{util::TrimString(ReadTextFile(signature_file, 256))};
    GenesisBootstrapGrant grant{ParseGenesisBootstrapGrant(
        payload, signature_text, authority_public_key, coordinator_id, build)};
    m_payout_address = std::move(grant.payout_address);
    m_grant_hash = grant.hash;
}

bool GenesisBootstrapAuthorization::ConsumeTemplateOnce() noexcept
{
    std::lock_guard lock{m_mutex};
    if (m_attempted) return false;
    const bool consumed{ConsumeGrantOnce(m_witness, m_anchor, m_grant_hash)};
    m_attempted = consumed;
    return consumed;
}

} // namespace bi3lyx::bootstrap
