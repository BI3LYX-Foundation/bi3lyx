// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#ifndef BITCOIN_NODE_BI3LYX_LEASE_H
#define BITCOIN_NODE_BI3LYX_LEASE_H

#include <node/bi3lyx_key_provider.h>
#include <util/fs.h>
#include <uint256.h>

#include <cstdint>
#include <functional>
#include <memory>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

namespace bi3lyx::lease {

struct CheckpointHead {
    uint64_t sequence{0};
    uint256 hash{};

    SERIALIZE_METHODS(CheckpointHead, obj) { READWRITE(obj.sequence, obj.hash); }
    friend bool operator==(const CheckpointHead&, const CheckpointHead&) = default;
};

enum class CheckpointReadResult {
    OK,
    EMPTY,
    UNAVAILABLE,
};

enum class CheckpointResult {
    ADVANCED,
    CONFLICT,
    UNAVAILABLE,
};

class Checkpoint {
public:
    virtual ~Checkpoint() = default;
    // Implementations must provide independent, durable storage and atomic CAS semantics.
    virtual CheckpointReadResult Read(CheckpointHead& head) noexcept = 0;
    virtual CheckpointResult Advance(const CheckpointHead& expected, const CheckpointHead& next) noexcept = 0;
};

struct ClockSample {
    // UTC seconds are used only as a fail-early bound; they never extend a lease.
    int64_t wall_utc_seconds{0};
    // Monotonic milliseconds are valid only within process_epoch.
    int64_t monotonic_milliseconds{0};
    std::string process_epoch;
};

class Clock {
public:
    virtual ~Clock() = default;
    virtual ClockSample Now() const = 0;
};

struct JournalMigrationOptions;
enum class MigrationPoint : uint8_t;
using MigrationProgressCallback =
    std::function<void(MigrationPoint point, uint64_t sequence)>;
void MigrateJournalV1ToV2(const JournalMigrationOptions& options, Clock& clock,
                          const MigrationProgressCallback& progress = {});

/**
 * Uses the system wall and steady clocks. A random process epoch deliberately
 * prevents treating steady-clock values as continuous across process restarts.
 */
class SystemClock final : public Clock
{
public:
    SystemClock();
    ClockSample Now() const override;

private:
    std::string m_process_epoch;
};

enum class ErrorCode {
    FROZEN,
    TIME_UNCERTAIN,
    CHECKPOINT_UNAVAILABLE,
    CHECKPOINT_CONFLICT,
    INVALID_STATE,
    EXPIRED,
    REPLAY,
    BAD_SIGNATURE,
    TIME_ROLLBACK,
    KEY_PROVIDER_UNAVAILABLE,
    KEY_UNKNOWN,
    KEY_REVOKED,
    KEY_GENERATION,
};

class Error : public std::runtime_error
{
public:
    Error(ErrorCode code, const std::string& message);
    ErrorCode Code() const noexcept { return m_code; }

private:
    ErrorCode m_code;
};

enum class Status : uint8_t {
    ACTIVE,
    REVOKED,
    EXPIRED,
    CONSUMED,
};

struct Lease {
    uint256 id{};
    uint64_t epoch{0};
    int64_t expires_at{0};
    int64_t expires_monotonic_milliseconds{0};
    std::string process_epoch;
    Status status{Status::ACTIVE};
};

struct Grant {
    uint256 id{};
    uint256 request_id{};
    uint256 nonce{};
    uint256 lease_id{};
    uint64_t epoch{0};
    uint64_t issued_sequence{0};
    std::string key_id;
    uint64_t key_generation{0};
    uint8_t signature_version{2};
    int64_t expires_at{0};
    int64_t expires_monotonic_milliseconds{0};
    std::string process_epoch;
    std::string network;
    uint256 genesis{};
    CPubKey signer;
    std::vector<unsigned char> signature;

    uint256 GetHash() const;
    uint256 GetSignatureHash() const;
};

bool VerifyGrant(const Grant& grant, const std::string& network, const uint256& genesis,
                 const CPubKey& signer, const ClockSample& now);
// Signature validity alone does not establish that a grant is currently authorized.
bool VerifyGrantSignature(const Grant& grant, const std::string& network,
                          const uint256& genesis, const CPubKey& signer);

class Sequencer
{
public:
    // The default clock is process-scoped; restart continuity is never assumed.
    Sequencer(const fs::path& database, std::string network, uint256 genesis,
              CPubKey authority_key, Checkpoint& checkpoint);
    Sequencer(const fs::path& database, std::string network, uint256 genesis,
              CPubKey authority_key, Checkpoint& checkpoint, Clock& clock);
    Sequencer(const fs::path& database, std::string network, uint256 genesis,
              KeyReference initial_authority_key, Checkpoint& checkpoint);
    Sequencer(const fs::path& database, std::string network, uint256 genesis,
              KeyReference initial_authority_key, Checkpoint& checkpoint, Clock& clock);
    ~Sequencer();
    Sequencer(const Sequencer&) = delete;
    Sequencer& operator=(const Sequencer&) = delete;

    Lease CreateLease(int64_t ttl_seconds);
    Lease CheckLease(const uint256& lease_id, uint64_t epoch);
    void BeginIntent(const uint256& lease_id, uint64_t epoch);
    Grant PrepareGrant(const uint256& request_id, int64_t ttl_seconds);
    Grant CommitGrant(const Grant& grant, const KeyReference& signer,
                      const std::vector<unsigned char>& signature);
    void RotateKey(const KeyReference& expected_current, const KeyReference& next,
                   const std::vector<unsigned char>& signature);
    void RevokeKey(const KeyReference& expected_current, const KeyReference& target,
                   const std::vector<unsigned char>& signature);
    uint256 KeyRotationChallenge(const KeyReference& current, const KeyReference& next) const;
    uint256 KeyRevocationChallenge(const KeyReference& current,
                                   const KeyReference& target) const;
    KeyReference CurrentKey() const;
    std::optional<KeyReference> LookupKey(const std::string& key_id,
                                          uint64_t generation) const;
    void ConsumeGrant(const uint256& grant_id, const uint256& grant_hash);
    // Explicit recovery commits an audit event and revokes every active lease.
    void RecoverTimeUncertainty(const std::string& recovery_reference);
    bool VerifyGrant(const Grant& grant);
    CheckpointHead GetHead() const;
    bool IsFrozen() const;
    bool IsTimeTrusted() const;
    bool IsAuthorityKey(const CPubKey& key) const;
    bool IsActiveKey(const KeyReference& key) const;

private:
    struct Impl;
    std::unique_ptr<Impl> m_impl;

    friend void MigrateJournalV1ToV2(const JournalMigrationOptions&, Clock&,
                                     const MigrationProgressCallback&);
};

struct JournalMigrationOptions {
    fs::path source_journal;
    fs::path source_checkpoint;
    fs::path destination_directory;
    std::string network;
    uint256 genesis{};
    KeyReference initial_authority_key;
};

enum class MigrationPoint : uint8_t {
    AFTER_JOURNAL_COMMIT,
    AFTER_CHECKPOINT_ADVANCE,
};

class Authority
{
public:
    Authority(Sequencer& sequencer, IKeyProvider& key_provider);
    Lease CreateLease(int64_t ttl_seconds);
    Grant PrepareGrant(const uint256& request_id, int64_t ttl_seconds);
    Grant CommitGrant(const Grant& grant);
    Grant IssueGrant(const uint256& request_id, int64_t ttl_seconds);
    void RotateKey(const std::string& key_id, uint64_t generation);
    void RevokeKey(const std::string& key_id, uint64_t generation);
    bool IsReady() const;

private:
    Sequencer& m_sequencer;
    IKeyProvider& m_key_provider;
};

uint256 KeyRotationMessage(const std::string& network, const uint256& genesis,
                           const KeyReference& current, const KeyReference& next);
uint256 KeyRevocationMessage(const std::string& network, const uint256& genesis,
                             const KeyReference& current, const KeyReference& target);

} // namespace bi3lyx::lease

#endif // BITCOIN_NODE_BI3LYX_LEASE_H
