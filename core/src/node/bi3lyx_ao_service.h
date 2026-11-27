// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#ifndef BITCOIN_NODE_BI3LYX_AO_SERVICE_H
#define BITCOIN_NODE_BI3LYX_AO_SERVICE_H

#include <node/bi3lyx_checkpoint_leveldb.h>
#include <node/bi3lyx_lease.h>

#include <memory>
#include <mutex>
#include <string>

namespace bi3lyx::lease {

enum class ServiceMode {
    ACTIVE,
    MAINTENANCE,
};

enum class ServiceState {
    STOPPED,
    STARTING,
    READY,
    FROZEN,
    ERROR,
};

struct ServiceConfig {
    fs::path journal_path;
    fs::path checkpoint_path;
    std::string network;
    uint256 genesis{};
    CPubKey authority_key;
    std::string authority_key_id{"authority"};
    uint64_t authority_key_generation{1};
    int64_t maximum_lease_ttl_seconds{0};
    int64_t maximum_grant_ttl_seconds{0};
    ServiceMode mode{ServiceMode::ACTIVE};
};

class AOService
{
public:
    AOService() = default;
    ~AOService();
    AOService(const AOService&) = delete;
    AOService& operator=(const AOService&) = delete;

    bool Start(ServiceConfig config, IKeyProvider& key_provider,
               std::unique_ptr<Clock> clock = {});
    void Stop() noexcept;

    ServiceState State() const;
    std::string LastError() const;

    Lease CreateLease(int64_t ttl_seconds);
    Lease CheckLease(const uint256& lease_id, uint64_t epoch);
    void BeginIntent(const uint256& lease_id, uint64_t epoch);
    Grant PrepareGrant(const uint256& request_id, int64_t ttl_seconds);
    Grant CommitGrant(const Grant& grant);
    bool VerifyGrant(const Grant& grant);
    void ConsumeGrant(const uint256& grant_id, const uint256& grant_hash);
    void RecoverTimeUncertainty(const std::string& recovery_reference);
    void RotateKey(const std::string& key_id, uint64_t generation);
    void RevokeKey(const std::string& key_id, uint64_t generation);

private:
    void RequireReady() const;
    void RequireActiveMode() const;
    void RefreshState() noexcept;
    void CloseResources() noexcept;

    mutable std::mutex m_mutex;
    ServiceState m_state{ServiceState::STOPPED};
    ServiceConfig m_config;
    std::string m_last_error;
    std::unique_ptr<Clock> m_clock;
    std::unique_ptr<LevelDBCheckpoint> m_checkpoint;
    std::unique_ptr<Sequencer> m_sequencer;
    std::unique_ptr<Authority> m_authority;
    IKeyProvider* m_key_provider{nullptr};
};

} // namespace bi3lyx::lease

#endif // BITCOIN_NODE_BI3LYX_AO_SERVICE_H
