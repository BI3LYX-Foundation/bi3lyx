// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#ifndef BITCOIN_NODE_BI3LYX_KEY_PROVIDER_H
#define BITCOIN_NODE_BI3LYX_KEY_PROVIDER_H

#include <key.h>
#include <uint256.h>

#include <cstdint>
#include <map>
#include <mutex>
#include <optional>
#include <set>
#include <string>
#include <vector>

namespace bi3lyx::lease {

struct KeyReference {
    std::string key_id;
    uint64_t generation{0};
    CPubKey public_key;

    SERIALIZE_METHODS(KeyReference, obj)
    {
        READWRITE(obj.key_id, obj.generation, obj.public_key);
    }

    friend bool operator==(const KeyReference&, const KeyReference&) = default;
};

class IKeyProvider
{
public:
    virtual ~IKeyProvider() = default;

    virtual std::optional<KeyReference> ActiveKey() const = 0;
    virtual std::optional<KeyReference> LookupKey(const std::string& key_id,
                                                   uint64_t generation) const = 0;
    virtual bool Sign(const std::string& key_id, uint64_t generation,
                      const uint256& digest, std::vector<unsigned char>& signature) = 0;
    virtual bool ActivateKey(const std::string& key_id, uint64_t generation) = 0;
    virtual bool RevokeKey(const std::string& key_id, uint64_t generation) = 0;
};

/**
 * Development-only provider. Private keys remain in secure CKey objects in
 * process memory; this adapter is not persistent storage, a vault, or an HSM.
 */
class LocalCKeyProvider final : public IKeyProvider
{
public:
    LocalCKeyProvider() = default;
    ~LocalCKeyProvider() override = default;
    LocalCKeyProvider(const LocalCKeyProvider&) = delete;
    LocalCKeyProvider& operator=(const LocalCKeyProvider&) = delete;

    void AddKey(std::string key_id, uint64_t generation, CKey&& key, bool activate);

    std::optional<KeyReference> ActiveKey() const override;
    std::optional<KeyReference> LookupKey(const std::string& key_id,
                                          uint64_t generation) const override;
    bool Sign(const std::string& key_id, uint64_t generation,
              const uint256& digest, std::vector<unsigned char>& signature) override;
    bool ActivateKey(const std::string& key_id, uint64_t generation) override;
    bool RevokeKey(const std::string& key_id, uint64_t generation) override;

private:
    struct Entry {
        CKey secret;
        KeyReference reference;
    };

    using KeyMap = std::map<std::pair<std::string, uint64_t>, Entry>;
    mutable std::mutex m_mutex;
    KeyMap m_keys;
    std::set<std::pair<std::string, uint64_t>> m_revoked;
    std::optional<std::pair<std::string, uint64_t>> m_active;
};

} // namespace bi3lyx::lease

#endif // BITCOIN_NODE_BI3LYX_KEY_PROVIDER_H
