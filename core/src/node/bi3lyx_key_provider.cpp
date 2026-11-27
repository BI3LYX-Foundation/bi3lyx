// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_key_provider.h>

#include <algorithm>
#include <stdexcept>
#include <utility>

namespace bi3lyx::lease {
namespace {

bool ValidKeyId(const std::string& key_id)
{
    return !key_id.empty() && key_id.size() <= 64 &&
           std::all_of(key_id.begin(), key_id.end(), [](unsigned char ch) {
               return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') ||
                      (ch >= '0' && ch <= '9') || ch == '-' || ch == '_' || ch == '.';
           });
}

} // namespace

void LocalCKeyProvider::AddKey(std::string key_id, uint64_t generation, CKey&& key,
                               bool activate)
{
    if (!ValidKeyId(key_id) || generation == 0 || !key.IsValid()) {
        throw std::invalid_argument{"local signing key identity is invalid"};
    }
    KeyReference reference{key_id, generation, key.GetPubKey()};
    if (!reference.public_key.IsValid() || !key.VerifyPubKey(reference.public_key)) {
        throw std::invalid_argument{"local signing key is invalid"};
    }

    std::lock_guard lock{m_mutex};
    const auto id = std::pair{key_id, generation};
    if (m_keys.contains(id) || m_revoked.contains(id)) {
        throw std::invalid_argument{"key identity already exists or was revoked"};
    }
    if (activate && m_active && m_active->first != key_id) {
        throw std::invalid_argument{"local provider supports one stable key ID"};
    }
    if (activate && m_active && generation < m_active->second) {
        throw std::invalid_argument{"key generation cannot move backwards"};
    }
    m_keys.emplace(id, Entry{std::move(key), std::move(reference)});
    if (activate) m_active = id;
}

std::optional<KeyReference> LocalCKeyProvider::ActiveKey() const
{
    std::lock_guard lock{m_mutex};
    if (!m_active) return std::nullopt;
    const auto it = m_keys.find(*m_active);
    if (it == m_keys.end()) return std::nullopt;
    return it->second.reference;
}

std::optional<KeyReference> LocalCKeyProvider::LookupKey(const std::string& key_id,
                                                          uint64_t generation) const
{
    std::lock_guard lock{m_mutex};
    const auto it = m_keys.find({key_id, generation});
    if (it == m_keys.end()) return std::nullopt;
    return it->second.reference;
}

bool LocalCKeyProvider::Sign(const std::string& key_id, uint64_t generation,
                             const uint256& digest, std::vector<unsigned char>& signature)
{
    std::lock_guard lock{m_mutex};
    if (!m_active || *m_active != std::pair{key_id, generation}) return false;
    const auto it = m_keys.find(*m_active);
    if (it == m_keys.end()) return false;
    return it->second.secret.Sign(digest, signature);
}

bool LocalCKeyProvider::ActivateKey(const std::string& key_id, uint64_t generation)
{
    std::lock_guard lock{m_mutex};
    const auto it = m_keys.find({key_id, generation});
    if (it == m_keys.end()) return false;
    if (m_active &&
        (m_active->first != key_id || generation < m_active->second)) {
        return false;
    }
    m_active = it->first;
    return true;
}

bool LocalCKeyProvider::RevokeKey(const std::string& key_id, uint64_t generation)
{
    std::lock_guard lock{m_mutex};
    const auto id = std::pair{key_id, generation};
    if (!m_keys.contains(id) || (m_active && *m_active == id)) return false;
    m_revoked.insert(id);
    m_keys.erase(id);
    return true;
}

} // namespace bi3lyx::lease
