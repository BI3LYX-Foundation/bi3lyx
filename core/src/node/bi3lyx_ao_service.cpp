// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_ao_service.h>

#include <stdexcept>
#include <system_error>
#include <utility>

namespace bi3lyx::lease {
namespace {

fs::path CanonicalDatabasePath(const fs::path& path, const char* name)
{
    if (path.empty() || !path.is_absolute()) {
        throw std::invalid_argument{std::string{name} + " path must be absolute"};
    }

    std::error_code error;
    const fs::path canonical = fs::weakly_canonical(path, error);
    if (error || canonical.empty()) {
        throw std::invalid_argument{std::string{name} + " path cannot be resolved"};
    }
    const bool exists = std::filesystem::exists(canonical.std_path(), error);
    if (error) throw std::invalid_argument{std::string{name} + " path cannot be inspected"};
    if (exists && !fs::is_directory(canonical, error)) {
        throw std::invalid_argument{std::string{name} + " path is not a directory"};
    }
    if (error) throw std::invalid_argument{std::string{name} + " path cannot be inspected"};
    return canonical;
}

bool IsPathPrefix(const fs::path& parent, const fs::path& child)
{
    auto parent_it = parent.begin();
    auto child_it = child.begin();
    for (; parent_it != parent.end(); ++parent_it, ++child_it) {
        if (child_it == child.end() || *parent_it != *child_it) return false;
    }
    return true;
}

void ValidateConfig(ServiceConfig& config)
{
    config.journal_path = CanonicalDatabasePath(config.journal_path, "journal");
    config.checkpoint_path = CanonicalDatabasePath(config.checkpoint_path, "checkpoint");
    if (IsPathPrefix(config.journal_path, config.checkpoint_path) ||
        IsPathPrefix(config.checkpoint_path, config.journal_path)) {
        throw std::invalid_argument{"journal and checkpoint paths must be separate, non-overlapping directories"};
    }
    if (config.network.empty() || config.genesis.IsNull() || !config.authority_key.IsValid() ||
        config.authority_key_id.empty() || config.authority_key_generation == 0) {
        throw std::invalid_argument{"network, genesis, and initial authority key reference are required"};
    }
    if (config.maximum_lease_ttl_seconds <= 0 ||
        config.maximum_grant_ttl_seconds <= 0 ||
        config.maximum_grant_ttl_seconds > config.maximum_lease_ttl_seconds) {
        throw std::invalid_argument{"maximum lease/grant TTL configuration is invalid"};
    }
    switch (config.mode) {
    case ServiceMode::ACTIVE:
    case ServiceMode::MAINTENANCE:
        break;
    default:
        throw std::invalid_argument{"service mode is invalid"};
    }
}

} // namespace

AOService::~AOService()
{
    Stop();
}

bool AOService::Start(ServiceConfig config, IKeyProvider& key_provider,
                      std::unique_ptr<Clock> clock)
{
    std::lock_guard lock{m_mutex};
    if (m_state != ServiceState::STOPPED) {
        m_last_error = "service must be stopped before it can start";
        return false;
    }
    m_state = ServiceState::STARTING;
    m_last_error.clear();

    try {
        ValidateConfig(config);
        m_config = std::move(config);
        m_key_provider = &key_provider;
        m_clock = clock ? std::move(clock) : std::make_unique<SystemClock>();
        m_checkpoint = std::make_unique<LevelDBCheckpoint>(m_config.checkpoint_path);
        m_sequencer = std::make_unique<Sequencer>(
            m_config.journal_path, m_config.network, m_config.genesis,
            KeyReference{m_config.authority_key_id, m_config.authority_key_generation,
                         m_config.authority_key},
            *m_checkpoint, *m_clock);
        m_authority = std::make_unique<Authority>(*m_sequencer, key_provider);

        if (m_sequencer->IsFrozen() || !m_sequencer->IsTimeTrusted() ||
            !m_authority->IsReady()) {
            m_state = ServiceState::FROZEN;
            m_last_error = "journal, checkpoint, time continuity, or key provider is untrusted";
            return false;
        }
        m_state = ServiceState::READY;
        return true;
    } catch (const std::exception& error) {
        CloseResources();
        m_state = ServiceState::ERROR;
        m_last_error = error.what();
        return false;
    } catch (...) {
        CloseResources();
        m_state = ServiceState::ERROR;
        m_last_error = "unknown service startup error";
        return false;
    }
}

void AOService::Stop() noexcept
{
    std::lock_guard lock{m_mutex};
    CloseResources();
    m_last_error.clear();
    m_state = ServiceState::STOPPED;
}

ServiceState AOService::State() const
{
    std::lock_guard lock{m_mutex};
    return m_state;
}

std::string AOService::LastError() const
{
    std::lock_guard lock{m_mutex};
    return m_last_error;
}

void AOService::RequireReady() const
{
    if (m_state != ServiceState::READY || !m_sequencer || !m_authority ||
        !m_authority->IsReady()) {
        throw Error{ErrorCode::FROZEN, "A/O service is not READY"};
    }
}

void AOService::RequireActiveMode() const
{
    if (m_config.mode != ServiceMode::ACTIVE) {
        throw Error{ErrorCode::INVALID_STATE, "A/O service is in maintenance mode"};
    }
}

void AOService::RefreshState() noexcept
{
    bool untrusted = m_sequencer && m_sequencer->IsFrozen();
    try {
        untrusted = untrusted || (m_authority && !m_authority->IsReady());
    } catch (const std::exception&) {
        untrusted = true;
    } catch (...) {
        untrusted = true;
    }
    if (untrusted) {
        m_state = ServiceState::FROZEN;
        m_last_error = "journal, checkpoint, time continuity, or key provider is untrusted";
    }
}

void AOService::CloseResources() noexcept
{
    m_authority.reset();
    m_sequencer.reset();
    m_checkpoint.reset();
    m_clock.reset();
    m_key_provider = nullptr;
}

Lease AOService::CreateLease(int64_t ttl_seconds)
{
    std::lock_guard lock{m_mutex};
    RequireReady();
    RequireActiveMode();
    if (ttl_seconds <= 0 || ttl_seconds > m_config.maximum_lease_ttl_seconds) {
        throw Error{ErrorCode::INVALID_STATE, "lease TTL exceeds service policy"};
    }
    try {
        return m_authority->CreateLease(ttl_seconds);
    } catch (...) {
        RefreshState();
        throw;
    }
}

Lease AOService::CheckLease(const uint256& lease_id, uint64_t epoch)
{
    std::lock_guard lock{m_mutex};
    RequireReady();
    RequireActiveMode();
    try {
        return m_sequencer->CheckLease(lease_id, epoch);
    } catch (...) {
        RefreshState();
        throw;
    }
}

void AOService::BeginIntent(const uint256& lease_id, uint64_t epoch)
{
    std::lock_guard lock{m_mutex};
    RequireReady();
    RequireActiveMode();
    try {
        m_sequencer->BeginIntent(lease_id, epoch);
    } catch (...) {
        RefreshState();
        throw;
    }
}

Grant AOService::PrepareGrant(const uint256& request_id, int64_t ttl_seconds)
{
    std::lock_guard lock{m_mutex};
    RequireReady();
    RequireActiveMode();
    if (ttl_seconds <= 0 || ttl_seconds > m_config.maximum_grant_ttl_seconds) {
        throw Error{ErrorCode::INVALID_STATE, "grant TTL exceeds service policy"};
    }
    try {
        return m_authority->PrepareGrant(request_id, ttl_seconds);
    } catch (...) {
        RefreshState();
        throw;
    }
}

Grant AOService::CommitGrant(const Grant& grant)
{
    std::lock_guard lock{m_mutex};
    RequireReady();
    RequireActiveMode();
    try {
        return m_authority->CommitGrant(grant);
    } catch (...) {
        RefreshState();
        throw;
    }
}

bool AOService::VerifyGrant(const Grant& grant)
{
    std::lock_guard lock{m_mutex};
    RequireReady();
    try {
        return m_sequencer->VerifyGrant(grant);
    } catch (...) {
        RefreshState();
        throw;
    }
}

void AOService::ConsumeGrant(const uint256& grant_id, const uint256& grant_hash)
{
    std::lock_guard lock{m_mutex};
    RequireReady();
    RequireActiveMode();
    try {
        m_sequencer->ConsumeGrant(grant_id, grant_hash);
    } catch (...) {
        RefreshState();
        throw;
    }
}

void AOService::RecoverTimeUncertainty(const std::string& recovery_reference)
{
    std::lock_guard lock{m_mutex};
    if (m_state != ServiceState::FROZEN || !m_sequencer) {
        throw Error{ErrorCode::INVALID_STATE, "time recovery requires a FROZEN service"};
    }
    try {
        m_sequencer->RecoverTimeUncertainty(recovery_reference);
        if (m_sequencer->IsFrozen() || !m_sequencer->IsTimeTrusted()) {
            m_state = ServiceState::FROZEN;
            throw Error{ErrorCode::TIME_UNCERTAIN, "time recovery did not restore trusted state"};
        }
        m_state = ServiceState::READY;
        m_last_error.clear();
    } catch (...) {
        RefreshState();
        throw;
    }
}

void AOService::RotateKey(const std::string& key_id, uint64_t generation)
{
    std::lock_guard lock{m_mutex};
    RequireReady();
    RequireActiveMode();
    try {
        m_authority->RotateKey(key_id, generation);
    } catch (...) {
        RefreshState();
        throw;
    }
}

void AOService::RevokeKey(const std::string& key_id, uint64_t generation)
{
    std::lock_guard lock{m_mutex};
    RequireReady();
    RequireActiveMode();
    try {
        m_authority->RevokeKey(key_id, generation);
    } catch (...) {
        RefreshState();
        throw;
    }
}

} // namespace bi3lyx::lease
