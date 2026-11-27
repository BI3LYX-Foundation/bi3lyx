// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_lease.h>
#include <node/bi3lyx_checkpoint_leveldb.h>

#include <dbwrapper.h>
#include <hash.h>
#include <random.h>
#include <util/string.h>

#include <algorithm>
#include <charconv>
#include <chrono>
#include <filesystem>
#include <limits>
#include <map>
#include <mutex>
#include <set>
#include <string_view>
#include <utility>

namespace bi3lyx::lease {
namespace {

enum class EventType : uint8_t {
    CREATE_LEASE,
    BEGIN_INTENT,
    EXPIRE_LEASE,
    PREPARE_GRANT,
    SIGN_GRANT,
    CONSUME_GRANT,
    TIME_OBSERVED,
    TIME_RECOVERY,
    KEY_ROTATION,
    KEY_REVOCATION,
};

struct Event {
    uint64_t sequence{0};
    uint256 event_id{};
    EventType type{EventType::CREATE_LEASE};
    uint256 previous_hash{};
    int64_t timestamp{0};
    int64_t monotonic_milliseconds{0};
    std::string process_epoch;
    std::string recovery_reference;
    std::string network;
    uint256 genesis{};
    Lease lease;
    Grant grant;
    uint256 grant_id{};
    uint256 grant_hash{};
    KeyReference key;
    KeyReference signing_key;
    uint256 key_operation_signature_hash{};
    std::vector<unsigned char> key_operation_signature;
    struct MigrationMarker {
        uint32_t version{1};
        CheckpointHead source_head;
        std::string network;
        uint256 genesis{};
        KeyReference initial_key;
        bool complete{false};

        SERIALIZE_METHODS(MigrationMarker, obj)
        {
            READWRITE(obj.version, obj.source_head, obj.network, obj.genesis,
                      obj.initial_key, obj.complete);
        }

        friend bool operator==(const MigrationMarker&, const MigrationMarker&) = default;
    } migration;
    uint256 hash{};

    SERIALIZE_METHODS(Event, obj)
    {
        uint8_t type = static_cast<uint8_t>(obj.type);
        uint8_t lease_status = static_cast<uint8_t>(obj.lease.status);
        READWRITE(obj.sequence, obj.event_id, type, obj.previous_hash, obj.timestamp,
                  obj.monotonic_milliseconds, obj.process_epoch, obj.recovery_reference,
                  obj.network, obj.genesis,
                  obj.lease.id, obj.lease.epoch, obj.lease.expires_at,
                  obj.lease.expires_monotonic_milliseconds, obj.lease.process_epoch, lease_status,
                  obj.grant.id, obj.grant.request_id, obj.grant.nonce, obj.grant.lease_id,
                  obj.grant.epoch, obj.grant.issued_sequence, obj.grant.expires_at,
                  obj.grant.expires_monotonic_milliseconds, obj.grant.process_epoch,
                  obj.grant.network, obj.grant.genesis, obj.grant.key_id,
                  obj.grant.key_generation, obj.grant.signature_version,
                  obj.grant.signer, obj.grant.signature,
                  obj.grant_id, obj.grant_hash, obj.key, obj.signing_key,
                  obj.key_operation_signature_hash, obj.key_operation_signature, obj.hash);
        SER_READ(obj, obj.type = static_cast<EventType>(type));
        SER_READ(obj, obj.lease.status = static_cast<Status>(lease_status));
        SER_WRITE(obj, type = static_cast<uint8_t>(obj.type));
        SER_WRITE(obj, lease_status = static_cast<uint8_t>(obj.lease.status));
    }

    uint256 GetHash() const
    {
        HashWriter writer{TaggedHash("BI3LYX/LeaseJournalEvent/v2")};
        writer << sequence << event_id << static_cast<uint8_t>(type) << previous_hash
               << timestamp << monotonic_milliseconds << process_epoch << recovery_reference
               << network << genesis
               << lease.id << lease.epoch << lease.expires_at
               << lease.expires_monotonic_milliseconds << lease.process_epoch
               << static_cast<uint8_t>(lease.status)
               << grant.id << grant.request_id << grant.nonce << grant.lease_id
               << grant.epoch << grant.issued_sequence << grant.expires_at
               << grant.expires_monotonic_milliseconds << grant.process_epoch
               << grant.network << grant.genesis << grant.key_id << grant.key_generation
               << grant.signature_version
               << grant.signer << grant.signature << grant_id << grant_hash
               << key << signing_key << key_operation_signature_hash
               << key_operation_signature;
        return writer.GetHash();
    }
};

struct Head : CheckpointHead {
    int64_t last_seen_time{0};
    int64_t last_seen_monotonic_milliseconds{0};
    std::string process_epoch;

    SERIALIZE_METHODS(Head, obj)
    {
        READWRITE(obj.sequence, obj.hash, obj.last_seen_time,
                  obj.last_seen_monotonic_milliseconds, obj.process_epoch);
    }
};

struct GrantState {
    Grant grant;
    bool signed_grant{false};
    bool consumed{false};
};

struct KeyState {
    KeyReference reference;
    bool revoked{false};
};

struct State {
    std::map<uint256, Lease> leases;
    std::map<uint256, GrantState> grants;
    std::map<uint256, uint256> requests;
    std::set<uint256> nonces;
    std::set<uint256> event_ids;
    std::map<std::pair<std::string, uint64_t>, KeyState> keys;
    KeyReference current_key;
    uint64_t last_epoch{0};
};

using MigrationMarker = Event::MigrationMarker;

struct LegacyGrantV1 {
    uint256 id{};
    uint256 request_id{};
    uint256 nonce{};
    uint256 lease_id{};
    uint64_t epoch{0};
    uint64_t issued_sequence{0};
    int64_t expires_at{0};
    int64_t expires_monotonic_milliseconds{0};
    std::string process_epoch;
    std::string network;
    uint256 genesis{};
    CPubKey signer;
    std::vector<unsigned char> signature;

    SERIALIZE_METHODS(LegacyGrantV1, obj)
    {
        READWRITE(obj.id, obj.request_id, obj.nonce, obj.lease_id, obj.epoch,
                  obj.issued_sequence, obj.expires_at, obj.expires_monotonic_milliseconds,
                  obj.process_epoch, obj.network, obj.genesis, obj.signer, obj.signature);
    }

    uint256 GetHash() const
    {
        HashWriter writer{TaggedHash("BI3LYX/LeaseGrant/v1")};
        writer << network << genesis << id << request_id << nonce << lease_id << epoch
               << issued_sequence << expires_at << expires_monotonic_milliseconds << process_epoch;
        return writer.GetHash();
    }
};

struct LegacyEventV1 {
    uint64_t sequence{0};
    uint256 event_id{};
    uint8_t type{0};
    uint256 previous_hash{};
    int64_t timestamp{0};
    int64_t monotonic_milliseconds{0};
    std::string process_epoch;
    std::string recovery_reference;
    std::string network;
    uint256 genesis{};
    Lease lease;
    LegacyGrantV1 grant;
    uint256 grant_id{};
    uint256 grant_hash{};
    uint256 hash{};

    SERIALIZE_METHODS(LegacyEventV1, obj)
    {
        uint8_t lease_status = static_cast<uint8_t>(obj.lease.status);
        READWRITE(obj.sequence, obj.event_id, obj.type, obj.previous_hash, obj.timestamp,
                  obj.monotonic_milliseconds, obj.process_epoch, obj.recovery_reference,
                  obj.network, obj.genesis, obj.lease.id, obj.lease.epoch, obj.lease.expires_at,
                  obj.lease.expires_monotonic_milliseconds, obj.lease.process_epoch,
                  lease_status, obj.grant.id, obj.grant.request_id, obj.grant.nonce,
                  obj.grant.lease_id, obj.grant.epoch, obj.grant.issued_sequence,
                  obj.grant.expires_at, obj.grant.expires_monotonic_milliseconds,
                  obj.grant.process_epoch, obj.grant.network, obj.grant.genesis,
                  obj.grant.signer, obj.grant.signature, obj.grant_id, obj.grant_hash,
                  obj.hash);
        SER_READ(obj, obj.lease.status = static_cast<Status>(lease_status));
        SER_WRITE(obj, lease_status = static_cast<uint8_t>(obj.lease.status));
    }

    uint256 GetHash() const
    {
        HashWriter writer{TaggedHash("BI3LYX/LeaseJournalEvent/v1")};
        writer << sequence << event_id << type << previous_hash << timestamp
               << monotonic_milliseconds << process_epoch << recovery_reference
               << network << genesis << lease.id << lease.epoch << lease.expires_at
               << lease.expires_monotonic_milliseconds << lease.process_epoch
               << static_cast<uint8_t>(lease.status)
               << grant.id << grant.request_id << grant.nonce << grant.lease_id
               << grant.epoch << grant.issued_sequence << grant.expires_at
               << grant.expires_monotonic_milliseconds << grant.process_epoch
               << grant.network << grant.genesis << grant.signer << grant.signature
               << grant_id << grant_hash;
        return writer.GetHash();
    }
};

std::string EventKey(uint64_t sequence)
{
    return strprintf("event:%020llu", static_cast<unsigned long long>(sequence));
}

uint256 NewIdentifier()
{
    uint256 id;
    do {
        id = GetRandHash();
    } while (id.IsNull());
    return id;
}

const std::string& SystemProcessEpoch()
{
    static const std::string process_epoch{NewIdentifier().GetHex()};
    return process_epoch;
}

uint256 EventHash(const Event& event)
{
    return event.GetHash();
}

bool ValidKeyReference(const KeyReference& key)
{
    return !key.key_id.empty() && key.key_id.size() <= 64 && key.generation != 0 &&
           std::all_of(key.key_id.begin(), key.key_id.end(), [](unsigned char ch) {
               return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') ||
                      (ch >= '0' && ch <= '9') || ch == '-' || ch == '_' || ch == '.';
           }) &&
           key.public_key.IsValid();
}

uint256 KeyOperationHash(const std::string& tag, const std::string& network,
                         const uint256& genesis, const KeyReference& current,
                         const KeyReference& target)
{
    HashWriter writer{TaggedHash(tag)};
    writer << network << genesis << current << target;
    return writer.GetHash();
}

std::optional<KeyReference> ProviderActiveKey(IKeyProvider& provider)
{
    try {
        return provider.ActiveKey();
    } catch (...) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "key provider operation failed"};
    }
}

std::optional<KeyReference> ProviderLookupKey(IKeyProvider& provider,
                                                const std::string& key_id,
                                                uint64_t generation)
{
    try {
        return provider.LookupKey(key_id, generation);
    } catch (...) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "key provider operation failed"};
    }
}

bool ProviderSign(IKeyProvider& provider, const KeyReference& key, const uint256& digest,
                  std::vector<unsigned char>& signature)
{
    try {
        return provider.Sign(key.key_id, key.generation, digest, signature);
    } catch (...) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "key provider signing operation failed"};
    }
}

bool ProviderActivateKey(IKeyProvider& provider, const KeyReference& key)
{
    try {
        return provider.ActivateKey(key.key_id, key.generation);
    } catch (...) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "key provider activation failed"};
    }
}

bool ProviderRevokeKey(IKeyProvider& provider, const KeyReference& key)
{
    try {
        return provider.RevokeKey(key.key_id, key.generation);
    } catch (...) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "key provider revocation failed"};
    }
}

} // namespace

Error::Error(ErrorCode code, const std::string& message)
    : std::runtime_error(message), m_code{code}
{
}

uint256 KeyRotationMessage(const std::string& network, const uint256& genesis,
                           const KeyReference& current, const KeyReference& next)
{
    return KeyOperationHash("BI3LYX/LeaseKeyRotation/v1", network, genesis, current, next);
}

uint256 KeyRevocationMessage(const std::string& network, const uint256& genesis,
                             const KeyReference& current, const KeyReference& target)
{
    return KeyOperationHash("BI3LYX/LeaseKeyRevocation/v1", network, genesis, current, target);
}

uint256 Grant::GetHash() const
{
    HashWriter writer{TaggedHash("BI3LYX/LeaseGrant/v2")};
    writer << network << genesis << id << request_id << nonce << lease_id << epoch
           << issued_sequence << key_id << key_generation << signature_version << expires_at
           << expires_monotonic_milliseconds << process_epoch;
    return writer.GetHash();
}

uint256 Grant::GetSignatureHash() const
{
    if (signature_version == 2) return GetHash();
    if (signature_version != 1) return {};
    HashWriter writer{TaggedHash("BI3LYX/LeaseGrant/v1")};
    writer << network << genesis << id << request_id << nonce << lease_id << epoch
           << issued_sequence << expires_at << expires_monotonic_milliseconds << process_epoch;
    return writer.GetHash();
}

bool VerifyGrant(const Grant& grant, const std::string& network, const uint256& genesis,
                 const CPubKey& signer, const ClockSample& now)
{
    return now.wall_utc_seconds >= 0 && now.monotonic_milliseconds >= 0 &&
           !now.process_epoch.empty() &&
           VerifyGrantSignature(grant, network, genesis, signer) &&
           grant.process_epoch == now.process_epoch &&
           grant.expires_at > now.wall_utc_seconds &&
           grant.expires_monotonic_milliseconds > now.monotonic_milliseconds;
}

bool VerifyGrantSignature(const Grant& grant, const std::string& network,
                          const uint256& genesis, const CPubKey& signer)
{
    return !grant.id.IsNull() && !grant.request_id.IsNull() && !grant.nonce.IsNull() &&
           !grant.lease_id.IsNull() && grant.epoch != 0 && grant.issued_sequence != 0 &&
           !grant.key_id.empty() && grant.key_generation != 0 &&
           !grant.process_epoch.empty() && grant.expires_at > 0 &&
           grant.expires_monotonic_milliseconds > 0 &&
           grant.network == network && grant.genesis == genesis &&
           grant.signer == signer && grant.signer.IsValid() &&
           (grant.signature_version == 1 || grant.signature_version == 2) &&
           !grant.signature.empty() &&
           grant.signer.Verify(grant.GetSignatureHash(), grant.signature);
}

SystemClock::SystemClock()
    : m_process_epoch{SystemProcessEpoch()}
{
}

ClockSample SystemClock::Now() const
{
    const auto wall = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch());
    const auto monotonic = std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now().time_since_epoch());
    return {static_cast<int64_t>(wall.count()), static_cast<int64_t>(monotonic.count()),
            m_process_epoch};
}

struct Sequencer::Impl {
    std::string network;
    uint256 genesis;
    KeyReference initial_authority_key;
    Checkpoint& checkpoint;
    std::unique_ptr<Clock> owned_clock;
    Clock* clock;
    CDBWrapper db;
    mutable std::mutex mutex;
    Head head;
    State state;
    bool frozen{false};
    bool time_trusted{false};

    Impl(const fs::path& database, std::string network_in, uint256 genesis_in,
         KeyReference key, Checkpoint& checkpoint_in, Clock* clock_in)
        : network{std::move(network_in)}, genesis{genesis_in},
          initial_authority_key{std::move(key)}, checkpoint{checkpoint_in},
          owned_clock{clock_in == nullptr ? std::make_unique<SystemClock>() : nullptr},
          clock{clock_in == nullptr ? owned_clock.get() : clock_in},
          db{DBParams{.path = database, .cache_bytes = 1 << 20, .obfuscate = false}}
    {
        state.current_key = initial_authority_key;
        state.keys.emplace(std::pair{initial_authority_key.key_id,
                                     initial_authority_key.generation},
                           KeyState{initial_authority_key, false});
        Recover();
    }

    [[noreturn]] void Freeze(ErrorCode code, const std::string& reason)
    {
        frozen = true;
        throw Error{code, reason};
    }

    ClockSample SampleClock()
    {
        ClockSample sample;
        try {
            sample = clock->Now();
        } catch (const std::exception&) {
            time_trusted = false;
            throw Error{ErrorCode::TIME_UNCERTAIN, "clock sample is unavailable"};
        }

        if (sample.wall_utc_seconds < 0 || sample.monotonic_milliseconds < 0 ||
            sample.process_epoch.empty()) {
            time_trusted = false;
            throw Error{ErrorCode::TIME_UNCERTAIN, "clock sample is invalid"};
        }
        return sample;
    }

    void RequireCheckpoint()
    {
        CheckpointHead external;
        const CheckpointReadResult result = checkpoint.Read(external);
        if (result == CheckpointReadResult::UNAVAILABLE) {
            Freeze(ErrorCode::CHECKPOINT_UNAVAILABLE, "independent checkpoint is unavailable");
        }
        if (result == CheckpointReadResult::EMPTY && head.sequence != 0) {
            Freeze(ErrorCode::CHECKPOINT_CONFLICT, "checkpoint is absent while the journal is non-empty");
        }
        if (external != static_cast<const CheckpointHead&>(head)) {
            Freeze(ErrorCode::CHECKPOINT_CONFLICT, "local journal does not match checkpoint");
        }
    }

    ClockSample RequireReady()
    {
        if (frozen) throw Error{ErrorCode::FROZEN, "lease sequencer is frozen"};
        if (!time_trusted) {
            throw Error{ErrorCode::TIME_UNCERTAIN, "time continuity is untrusted; explicit recovery is required"};
        }
        const ClockSample sample = SampleClock();
        if ((!head.process_epoch.empty() && sample.process_epoch != head.process_epoch) ||
            sample.wall_utc_seconds < head.last_seen_time ||
            sample.monotonic_milliseconds < head.last_seen_monotonic_milliseconds) {
            time_trusted = false;
            throw Error{ErrorCode::TIME_UNCERTAIN, "clock moved backwards or its process epoch changed"};
        }
        RequireCheckpoint();
        return sample;
    }

    void Recover()
    {
        const std::string head_key{"head"};
        const auto read_head = db.TryRead(head_key, head);
        if (!read_head.has_value()) {
            frozen = true;
            return;
        }
        const bool has_head = read_head.value();
        if (!has_head) head = {};

        Head rebuilt;
        State rebuilt_state;
        rebuilt_state.current_key = initial_authority_key;
        rebuilt_state.keys.emplace(std::pair{initial_authority_key.key_id,
                                             initial_authority_key.generation},
                                   KeyState{initial_authority_key, false});
        for (uint64_t sequence = 1; sequence <= head.sequence; ++sequence) {
            Event event;
            const auto read_event = db.TryRead(EventKey(sequence), event);
            if (!read_event.has_value() || !read_event.value() ||
                event.sequence != sequence ||
                event.previous_hash != rebuilt.hash ||
                event.hash != EventHash(event)) {
                frozen = true;
                return;
            }
            if (!Apply(rebuilt_state, event, rebuilt)) {
                frozen = true;
                return;
            }
            rebuilt.sequence = sequence;
            rebuilt.hash = event.hash;
            rebuilt.last_seen_time = event.timestamp;
            rebuilt.last_seen_monotonic_milliseconds = event.monotonic_milliseconds;
            rebuilt.process_epoch = event.process_epoch;
            if (sequence == head.sequence) break;
        }
        if (rebuilt.sequence != head.sequence || rebuilt.hash != head.hash ||
            rebuilt.last_seen_time != head.last_seen_time ||
            rebuilt.last_seen_monotonic_milliseconds != head.last_seen_monotonic_milliseconds ||
            rebuilt.process_epoch != head.process_epoch) {
            frozen = true;
            return;
        }

        std::unique_ptr<CDBIterator> iterator{db.NewIterator()};
        size_t event_count{0};
        bool found_head{false};
        bool found_migration_marker{false};
        for (iterator->SeekToFirst(); iterator->Valid(); iterator->Next()) {
            std::string key;
            if (!iterator->GetKey(key)) {
                frozen = true;
                return;
            }
            if (key == head_key) {
                found_head = true;
                continue;
            }
            if (key == "migration:v1") {
                found_migration_marker = true;
                continue;
            }
            if (!std::string_view{key}.starts_with("event:") || key.size() != 26) {
                frozen = true;
                return;
            }
            uint64_t sequence{0};
            const auto digits = std::string_view{key}.substr(6);
            const auto [end, error] = std::from_chars(digits.data(), digits.data() + digits.size(), sequence);
            if (error != std::errc{} || end != digits.data() + digits.size() ||
                sequence == 0 || sequence > head.sequence) {
                frozen = true;
                return;
            }
            ++event_count;
        }
        if (event_count != head.sequence || found_head != has_head) {
            frozen = true;
            return;
        }
        if (found_migration_marker) {
            MigrationMarker marker;
            const auto marker_read = db.TryRead(std::string{"migration:v1"}, marker);
            if (!marker_read.has_value() || !marker_read.value() || marker.version != 1 ||
                !marker.complete || marker.network != network || marker.genesis != genesis ||
                marker.initial_key != initial_authority_key ||
                marker.source_head.sequence != head.sequence) {
                frozen = true;
                return;
            }
        }

        CheckpointHead external;
        const CheckpointReadResult checkpoint_result = checkpoint.Read(external);
        if (checkpoint_result == CheckpointReadResult::UNAVAILABLE ||
            (checkpoint_result == CheckpointReadResult::EMPTY && head.sequence != 0) ||
            external != static_cast<const CheckpointHead&>(head)) {
            frozen = true;
            return;
        }
        state = std::move(rebuilt_state);
        try {
            const ClockSample sample = SampleClock();
            time_trusted = head.sequence == 0 ||
                           (sample.process_epoch == head.process_epoch &&
                            sample.wall_utc_seconds >= head.last_seen_time &&
                            sample.monotonic_milliseconds >= head.last_seen_monotonic_milliseconds);
        } catch (const Error&) {
            time_trusted = false;
        }
    }

    bool Apply(State& candidate, const Event& event, const Head& previous_head) const
    {
        if (event.event_id.IsNull() || !candidate.event_ids.insert(event.event_id).second ||
            event.network != network || event.genesis != genesis ||
            event.timestamp < 0 || event.monotonic_milliseconds < 0 || event.process_epoch.empty()) {
            return false;
        }
        if (event.type != EventType::TIME_RECOVERY &&
            (event.timestamp < previous_head.last_seen_time ||
             event.monotonic_milliseconds < previous_head.last_seen_monotonic_milliseconds ||
             (!previous_head.process_epoch.empty() &&
              event.process_epoch != previous_head.process_epoch) ||
             !event.recovery_reference.empty())) {
            return false;
        }
        if (event.type == EventType::TIME_RECOVERY &&
            (event.recovery_reference.empty() || event.recovery_reference.size() > 256)) {
            return false;
        }
        switch (event.type) {
        case EventType::CREATE_LEASE: {
            if (candidate.last_epoch == std::numeric_limits<uint64_t>::max() ||
                event.lease.id.IsNull() || event.lease.epoch != candidate.last_epoch + 1 ||
                event.lease.expires_at <= event.timestamp ||
                event.lease.expires_monotonic_milliseconds <= event.monotonic_milliseconds ||
                event.lease.process_epoch != event.process_epoch ||
                event.lease.status != Status::ACTIVE ||
                (candidate.leases.contains(event.lease.id))) {
                return false;
            }
            for (const auto& [unused_id, lease] : candidate.leases) {
                if (lease.status == Status::ACTIVE) return false;
            }
            candidate.leases.emplace(event.lease.id, event.lease);
            candidate.last_epoch = event.lease.epoch;
            return true;
        }
        case EventType::BEGIN_INTENT:
        case EventType::EXPIRE_LEASE: {
            const auto it = candidate.leases.find(event.lease.id);
            if (it == candidate.leases.end() || it->second.epoch != event.lease.epoch ||
                it->second.expires_at != event.lease.expires_at ||
                it->second.expires_monotonic_milliseconds !=
                    event.lease.expires_monotonic_milliseconds ||
                it->second.process_epoch != event.lease.process_epoch ||
                event.lease.status != Status::ACTIVE ||
                it->second.status != Status::ACTIVE) {
                return false;
            }
            if (event.type == EventType::BEGIN_INTENT &&
                (event.process_epoch != it->second.process_epoch ||
                 event.timestamp >= it->second.expires_at ||
                 event.monotonic_milliseconds >= it->second.expires_monotonic_milliseconds)) {
                return false;
            }
            if (event.type == EventType::EXPIRE_LEASE &&
                (event.lease.process_epoch != event.process_epoch ||
                 (event.timestamp < it->second.expires_at &&
                  event.monotonic_milliseconds < it->second.expires_monotonic_milliseconds))) {
                return false;
            }
            it->second.status = event.type == EventType::BEGIN_INTENT ? Status::REVOKED : Status::EXPIRED;
            return true;
        }
        case EventType::PREPARE_GRANT: {
            const auto lease_it = candidate.leases.find(event.grant.lease_id);
            if (lease_it == candidate.leases.end() || lease_it->second.status != Status::ACTIVE ||
                lease_it->second.epoch != event.grant.epoch ||
                event.grant.id.IsNull() || event.grant.request_id.IsNull() ||
                event.grant.nonce.IsNull() || event.grant.issued_sequence != event.sequence ||
                event.grant.expires_at <= event.timestamp ||
                event.grant.expires_monotonic_milliseconds <= event.monotonic_milliseconds ||
                event.grant.expires_at > lease_it->second.expires_at ||
                event.grant.expires_monotonic_milliseconds >
                    lease_it->second.expires_monotonic_milliseconds ||
                event.grant.process_epoch != event.process_epoch ||
                event.grant.process_epoch != lease_it->second.process_epoch ||
                event.grant.network != network || event.grant.genesis != genesis ||
                event.grant.key_id != candidate.current_key.key_id ||
                event.grant.key_generation != candidate.current_key.generation ||
                event.grant.signer.IsValid() || !event.grant.signature.empty() ||
                candidate.grants.contains(event.grant.id) ||
                candidate.requests.contains(event.grant.request_id) ||
                !candidate.nonces.insert(event.grant.nonce).second) {
                return false;
            }
            for (const auto& [unused_id, existing] : candidate.grants) {
                if (existing.grant.lease_id == event.grant.lease_id) return false;
            }
            candidate.requests.emplace(event.grant.request_id, event.grant.id);
            candidate.grants.emplace(event.grant.id, GrantState{event.grant, false, false});
            return true;
        }
        case EventType::SIGN_GRANT: {
            const auto it = candidate.grants.find(event.grant.id);
            const auto lease_it = candidate.leases.find(event.grant.lease_id);
            const auto key_it = candidate.keys.find(
                {event.grant.key_id, event.grant.key_generation});
            if (it == candidate.grants.end() || it->second.signed_grant ||
                it->second.grant.GetHash() != event.grant.GetHash() ||
                key_it == candidate.keys.end() || key_it->second.revoked ||
                candidate.current_key.key_id != event.grant.key_id ||
                candidate.current_key.generation != event.grant.key_generation ||
                lease_it == candidate.leases.end() || lease_it->second.status != Status::ACTIVE ||
                lease_it->second.epoch != event.grant.epoch ||
                event.timestamp >= event.grant.expires_at ||
                event.monotonic_milliseconds >= event.grant.expires_monotonic_milliseconds ||
                event.process_epoch != event.grant.process_epoch ||
                event.timestamp >= lease_it->second.expires_at ||
                event.monotonic_milliseconds >= lease_it->second.expires_monotonic_milliseconds ||
                event.process_epoch != lease_it->second.process_epoch ||
                event.grant.signer != key_it->second.reference.public_key ||
                !event.grant.signer.Verify(event.grant.GetSignatureHash(),
                                           event.grant.signature)) {
                return false;
            }
            it->second.grant = event.grant;
            it->second.signed_grant = true;
            return true;
        }
        case EventType::CONSUME_GRANT: {
            const auto grant_it = candidate.grants.find(event.grant_id);
            if (grant_it == candidate.grants.end() || !grant_it->second.signed_grant ||
                grant_it->second.consumed ||
                grant_it->second.grant.GetHash() != event.grant_hash ||
                event.timestamp >= grant_it->second.grant.expires_at) {
                return false;
            }
            auto lease_it = candidate.leases.find(grant_it->second.grant.lease_id);
            if (lease_it == candidate.leases.end() || lease_it->second.status != Status::ACTIVE ||
                lease_it->second.epoch != grant_it->second.grant.epoch ||
                event.timestamp >= lease_it->second.expires_at ||
                event.monotonic_milliseconds >= grant_it->second.grant.expires_monotonic_milliseconds ||
                event.monotonic_milliseconds >= lease_it->second.expires_monotonic_milliseconds ||
                event.process_epoch != grant_it->second.grant.process_epoch ||
                event.process_epoch != lease_it->second.process_epoch) {
                return false;
            }
            grant_it->second.consumed = true;
            lease_it->second.status = Status::CONSUMED;
            return true;
        }
        case EventType::TIME_OBSERVED:
            return true;
        case EventType::TIME_RECOVERY:
            for (auto& [unused_id, lease] : candidate.leases) {
                if (lease.status == Status::ACTIVE) lease.status = Status::REVOKED;
            }
            return true;
        case EventType::KEY_ROTATION: {
            const auto current_it = candidate.keys.find(
                {candidate.current_key.key_id, candidate.current_key.generation});
            const bool public_key_used = std::any_of(
                candidate.keys.begin(), candidate.keys.end(),
                [&event](const auto& entry) {
                    return entry.second.reference.public_key == event.key.public_key;
                });
            if (current_it == candidate.keys.end() || current_it->second.revoked ||
                event.signing_key != candidate.current_key ||
                !ValidKeyReference(event.key) ||
                event.key.key_id != candidate.current_key.key_id ||
                candidate.current_key.generation == std::numeric_limits<uint64_t>::max() ||
                event.key.generation != candidate.current_key.generation + 1 ||
                public_key_used ||
                candidate.keys.contains({event.key.key_id, event.key.generation}) ||
                event.key_operation_signature.empty() ||
                event.key_operation_signature_hash !=
                    KeyRotationMessage(network, genesis, candidate.current_key, event.key) ||
                !current_it->second.reference.public_key.Verify(
                    event.key_operation_signature_hash, event.key_operation_signature)) {
                return false;
            }
            candidate.keys.emplace(std::pair{event.key.key_id, event.key.generation},
                                   KeyState{event.key, false});
            candidate.current_key = event.key;
            return true;
        }
        case EventType::KEY_REVOCATION: {
            const auto current_it = candidate.keys.find(
                {candidate.current_key.key_id, candidate.current_key.generation});
            const auto target_it = candidate.keys.find({event.key.key_id, event.key.generation});
            if (current_it == candidate.keys.end() || current_it->second.revoked ||
                target_it == candidate.keys.end() || target_it->second.revoked ||
                event.key != target_it->second.reference ||
                event.key == candidate.current_key ||
                event.signing_key != candidate.current_key ||
                event.key_operation_signature.empty() ||
                event.key_operation_signature_hash !=
                    KeyRevocationMessage(network, genesis, candidate.current_key, event.key) ||
                !current_it->second.reference.public_key.Verify(
                    event.key_operation_signature_hash, event.key_operation_signature)) {
                return false;
            }
            target_it->second.revoked = true;
            return true;
        }
        }
        return false;
    }

    void CommitEvent(Event event, const ClockSample& sample)
    {
        if (head.sequence == std::numeric_limits<uint64_t>::max()) {
            Freeze(ErrorCode::FROZEN, "journal sequence exhausted");
        }
        event.sequence = head.sequence + 1;
        do {
            event.event_id = NewIdentifier();
        } while (state.event_ids.contains(event.event_id));
        event.previous_hash = head.hash;
        event.timestamp = sample.wall_utc_seconds;
        event.monotonic_milliseconds = sample.monotonic_milliseconds;
        event.process_epoch = sample.process_epoch;
        event.network = network;
        event.genesis = genesis;
        event.hash = EventHash(event);

        State candidate = state;
        if (!Apply(candidate, event, head)) {
            throw Error{ErrorCode::INVALID_STATE,
                        "event violates the lease state machine"};
        }

        Head next;
        next.sequence = event.sequence;
        next.hash = event.hash;
        next.last_seen_time = event.timestamp;
        next.last_seen_monotonic_milliseconds = event.monotonic_milliseconds;
        next.process_epoch = event.process_epoch;
        try {
            CDBBatch batch{db};
            batch.Write(EventKey(event.sequence), event);
            batch.Write(std::string{"head"}, next);
            db.WriteBatch(batch, true);
        } catch (const std::exception&) {
            frozen = true;
            throw;
        }

        const CheckpointResult result = checkpoint.Advance(
            static_cast<const CheckpointHead&>(head),
            static_cast<const CheckpointHead&>(next));
        if (result != CheckpointResult::ADVANCED) {
            frozen = true;
            if (result == CheckpointResult::UNAVAILABLE) {
                throw Error{ErrorCode::CHECKPOINT_UNAVAILABLE, "checkpoint update failed after local commit"};
            }
            throw Error{ErrorCode::CHECKPOINT_CONFLICT, "checkpoint conflict after local commit"};
        }
        head = next;
        state = std::move(candidate);
    }

    void ExpireIfNeeded(const ClockSample& sample)
    {
        for (const auto& [id, lease] : state.leases) {
            if (lease.status == Status::ACTIVE &&
                (sample.wall_utc_seconds >= lease.expires_at ||
                 sample.monotonic_milliseconds >= lease.expires_monotonic_milliseconds)) {
                Event event;
                event.type = EventType::EXPIRE_LEASE;
                event.lease = lease;
                CommitEvent(std::move(event), sample);
                return;
            }
        }
    }

    Lease RequireActiveLease(const ClockSample& sample)
    {
        ExpireIfNeeded(sample);
        for (const auto& [unused_id, lease] : state.leases) {
            if (lease.status == Status::ACTIVE) return lease;
        }
        throw Error{ErrorCode::INVALID_STATE, "there is no active lease"};
    }

    void RecoverTime(const ClockSample& sample, const std::string& recovery_reference)
    {
        if (frozen) throw Error{ErrorCode::FROZEN, "lease sequencer is frozen"};
        if (time_trusted) {
            throw Error{ErrorCode::INVALID_STATE, "time recovery is only valid while time is uncertain"};
        }
        if (sample.wall_utc_seconds < 0 || sample.monotonic_milliseconds < 0 ||
            sample.process_epoch.empty() || recovery_reference.empty() ||
            recovery_reference.size() > 256) {
            throw Error{ErrorCode::TIME_UNCERTAIN, "recovery clock sample is invalid"};
        }
        RequireCheckpoint();
        Event event;
        event.type = EventType::TIME_RECOVERY;
        event.recovery_reference = recovery_reference;
        CommitEvent(std::move(event), sample);
        time_trusted = true;
    }
};

namespace {

struct MigratedGrantHashes {
    uint256 legacy;
    uint256 current;
};

using MigratedGrantMap = std::map<uint256, MigratedGrantHashes>;

Event ConvertLegacyEvent(const LegacyEventV1& source, const KeyReference& initial_key,
                         const MigratedGrantMap& grants, const uint256& previous_hash)
{
    if (source.type > static_cast<uint8_t>(EventType::TIME_RECOVERY)) {
        throw Error{ErrorCode::INVALID_STATE, "legacy journal contains an unknown event type"};
    }

    Event event;
    event.sequence = source.sequence;
    event.event_id = source.event_id;
    event.type = static_cast<EventType>(source.type);
    event.previous_hash = previous_hash;
    event.timestamp = source.timestamp;
    event.monotonic_milliseconds = source.monotonic_milliseconds;
    event.process_epoch = source.process_epoch;
    event.recovery_reference = source.recovery_reference;
    event.network = source.network;
    event.genesis = source.genesis;
    event.lease = source.lease;
    event.grant.id = source.grant.id;
    event.grant.request_id = source.grant.request_id;
    event.grant.nonce = source.grant.nonce;
    event.grant.lease_id = source.grant.lease_id;
    event.grant.epoch = source.grant.epoch;
    event.grant.issued_sequence = source.grant.issued_sequence;
    event.grant.key_id = initial_key.key_id;
    event.grant.key_generation = initial_key.generation;
    event.grant.signature_version = 1;
    event.grant.expires_at = source.grant.expires_at;
    event.grant.expires_monotonic_milliseconds =
        source.grant.expires_monotonic_milliseconds;
    event.grant.process_epoch = source.grant.process_epoch;
    event.grant.network = source.grant.network;
    event.grant.genesis = source.grant.genesis;
    event.grant.signer = source.grant.signer;
    event.grant.signature = source.grant.signature;
    event.grant_id = source.grant_id;
    event.grant_hash = source.grant_hash;

    if (event.type == EventType::CONSUME_GRANT) {
        const auto grant = grants.find(event.grant_id);
        if (grant == grants.end() || grant->second.legacy != source.grant_hash) {
            throw Error{ErrorCode::INVALID_STATE,
                        "legacy consume event does not match its prepared grant"};
        }
        event.grant_hash = grant->second.current;
    }
    return event;
}

bool SameLease(const Lease& left, const Lease& right)
{
    return left.id == right.id && left.epoch == right.epoch &&
           left.expires_at == right.expires_at &&
           left.expires_monotonic_milliseconds == right.expires_monotonic_milliseconds &&
           left.process_epoch == right.process_epoch && left.status == right.status;
}

bool SameGrant(const Grant& left, const Grant& right)
{
    return left.GetHash() == right.GetHash() && left.request_id == right.request_id &&
           left.nonce == right.nonce && left.lease_id == right.lease_id &&
           left.epoch == right.epoch && left.issued_sequence == right.issued_sequence &&
           left.signer == right.signer && left.signature == right.signature;
}

bool SameState(const State& left, const State& right)
{
    if (left.leases.size() != right.leases.size() ||
        left.grants.size() != right.grants.size() || left.requests != right.requests ||
        left.nonces != right.nonces || left.event_ids != right.event_ids ||
        left.last_epoch != right.last_epoch || left.current_key != right.current_key ||
        left.keys.size() != right.keys.size()) {
        return false;
    }
    for (const auto& [id, lease] : left.leases) {
        const auto it = right.leases.find(id);
        if (it == right.leases.end() || !SameLease(lease, it->second)) return false;
    }
    for (const auto& [id, grant] : left.grants) {
        const auto it = right.grants.find(id);
        if (it == right.grants.end() || !SameGrant(grant.grant, it->second.grant) ||
            grant.signed_grant != it->second.signed_grant ||
            grant.consumed != it->second.consumed) {
            return false;
        }
    }
    for (const auto& [id, key] : left.keys) {
        const auto it = right.keys.find(id);
        if (it == right.keys.end() || key.reference != it->second.reference ||
            key.revoked != it->second.revoked) {
            return false;
        }
    }
    return true;
}

fs::path MigrationPath(const fs::path& path, const char* name, bool must_exist)
{
    if (path.empty() || !path.is_absolute()) {
        throw Error{ErrorCode::INVALID_STATE,
                    strprintf("%s path must be absolute", name)};
    }
    std::error_code error;
    const fs::path canonical = fs::weakly_canonical(path, error);
    if (error || canonical.empty()) {
        throw Error{ErrorCode::INVALID_STATE,
                    strprintf("%s path cannot be resolved", name)};
    }
    const bool exists = std::filesystem::exists(canonical.std_path(), error);
    if (error || (must_exist && !exists) ||
        (exists && !fs::is_directory(canonical, error)) || error) {
        throw Error{ErrorCode::INVALID_STATE,
                    strprintf("%s path is missing or is not a directory", name)};
    }
    return canonical;
}

bool PathsOverlap(const fs::path& left, const fs::path& right)
{
    const auto is_prefix = [](const fs::path& parent, const fs::path& child) {
        auto parent_it = parent.begin();
        auto child_it = child.begin();
        for (; parent_it != parent.end(); ++parent_it, ++child_it) {
            if (child_it == child.end() || *parent_it != *child_it) return false;
        }
        return true;
    };
    return is_prefix(left, right) || is_prefix(right, left);
}

} // namespace

Sequencer::Sequencer(const fs::path& database, std::string network, uint256 genesis,
                     CPubKey authority_key, Checkpoint& checkpoint)
    : Sequencer{database, std::move(network), genesis,
                KeyReference{"authority", 1, std::move(authority_key)}, checkpoint}
{
}

Sequencer::Sequencer(const fs::path& database, std::string network, uint256 genesis,
                     CPubKey authority_key, Checkpoint& checkpoint, Clock& clock)
    : Sequencer{database, std::move(network), genesis,
                KeyReference{"authority", 1, std::move(authority_key)}, checkpoint, clock}
{
}

Sequencer::Sequencer(const fs::path& database, std::string network, uint256 genesis,
                     KeyReference initial_authority_key, Checkpoint& checkpoint)
{
    if (database.empty() || network.empty() || genesis.IsNull() ||
        !ValidKeyReference(initial_authority_key)) {
        throw Error{ErrorCode::INVALID_STATE, "database, network, genesis, and authority key are required"};
    }
    m_impl = std::make_unique<Impl>(database, std::move(network), genesis,
                                    std::move(initial_authority_key), checkpoint, nullptr);
}

Sequencer::Sequencer(const fs::path& database, std::string network, uint256 genesis,
                     KeyReference initial_authority_key, Checkpoint& checkpoint, Clock& clock)
{
    if (database.empty() || network.empty() || genesis.IsNull() ||
        !ValidKeyReference(initial_authority_key)) {
        throw Error{ErrorCode::INVALID_STATE, "database, network, genesis, and authority key are required"};
    }
    m_impl = std::make_unique<Impl>(database, std::move(network), genesis,
                                    std::move(initial_authority_key), checkpoint, &clock);
}

Sequencer::~Sequencer() = default;

Lease Sequencer::CreateLease(int64_t ttl_seconds)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->RequireReady();
    m_impl->ExpireIfNeeded(sample);
    if (ttl_seconds <= 0 ||
        ttl_seconds > std::numeric_limits<int64_t>::max() / 1000 ||
        sample.wall_utc_seconds > std::numeric_limits<int64_t>::max() - ttl_seconds ||
        sample.monotonic_milliseconds >
            std::numeric_limits<int64_t>::max() - ttl_seconds * 1000) {
        throw Error{ErrorCode::INVALID_STATE, "lease TTL is invalid"};
    }
    for (const auto& [unused_id, lease] : m_impl->state.leases) {
        if (lease.status == Status::ACTIVE) {
            throw Error{ErrorCode::INVALID_STATE, "an active lease already exists"};
        }
    }
    if (m_impl->state.last_epoch == std::numeric_limits<uint64_t>::max()) {
        m_impl->Freeze(ErrorCode::FROZEN, "lease epoch exhausted");
    }
    Lease lease{NewIdentifier(), m_impl->state.last_epoch + 1,
                sample.wall_utc_seconds + ttl_seconds,
                sample.monotonic_milliseconds + ttl_seconds * 1000,
                sample.process_epoch, Status::ACTIVE};
    Event event;
    event.type = EventType::CREATE_LEASE;
    event.lease = lease;
    m_impl->CommitEvent(std::move(event), sample);
    return lease;
}

Lease Sequencer::CheckLease(const uint256& lease_id, uint64_t epoch)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->RequireReady();
    m_impl->ExpireIfNeeded(sample);
    const auto it = m_impl->state.leases.find(lease_id);
    if (it == m_impl->state.leases.end() || it->second.epoch != epoch) {
        throw Error{ErrorCode::INVALID_STATE, "lease identity or epoch is unknown"};
    }
    const Lease lease = it->second;
    Event event;
    event.type = EventType::TIME_OBSERVED;
    m_impl->CommitEvent(std::move(event), sample);
    return lease;
}

void Sequencer::BeginIntent(const uint256& lease_id, uint64_t epoch)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->RequireReady();
    m_impl->ExpireIfNeeded(sample);
    const auto it = m_impl->state.leases.find(lease_id);
    if (it == m_impl->state.leases.end() || it->second.epoch != epoch) {
        throw Error{ErrorCode::INVALID_STATE, "lease identity or epoch is unknown"};
    }
    if (it->second.status == Status::REVOKED) return;
    if (it->second.status != Status::ACTIVE) {
        throw Error{ErrorCode::INVALID_STATE, "terminal lease cannot be revoked or reactivated"};
    }
    Event event;
    event.type = EventType::BEGIN_INTENT;
    event.lease = it->second;
    m_impl->CommitEvent(std::move(event), sample);
}

Grant Sequencer::PrepareGrant(const uint256& request_id, int64_t ttl_seconds)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->RequireReady();
    m_impl->ExpireIfNeeded(sample);
    if (request_id.IsNull()) throw Error{ErrorCode::INVALID_STATE, "grant request ID is null"};
    if (ttl_seconds <= 0 ||
        ttl_seconds > std::numeric_limits<int64_t>::max() / 1000 ||
        sample.wall_utc_seconds > std::numeric_limits<int64_t>::max() - ttl_seconds ||
        sample.monotonic_milliseconds >
            std::numeric_limits<int64_t>::max() - ttl_seconds * 1000) {
        throw Error{ErrorCode::INVALID_STATE, "grant TTL is invalid"};
    }
    const Lease lease = m_impl->RequireActiveLease(sample);
    if (const auto existing = m_impl->state.requests.find(request_id);
        existing != m_impl->state.requests.end()) {
        const Grant& grant = m_impl->state.grants.at(existing->second).grant;
        if (grant.key_id != m_impl->state.current_key.key_id ||
            grant.key_generation != m_impl->state.current_key.generation) {
            throw Error{ErrorCode::KEY_GENERATION,
                        "previous grant request belongs to an inactive key generation"};
        }
        if (grant.lease_id != lease.id || grant.epoch != lease.epoch ||
            sample.wall_utc_seconds >= grant.expires_at ||
            sample.monotonic_milliseconds >= grant.expires_monotonic_milliseconds ||
            grant.process_epoch != sample.process_epoch) {
            throw Error{ErrorCode::EXPIRED, "previous grant request is no longer active"};
        }
        return grant;
    }

    Grant grant;
    grant.id = NewIdentifier();
    grant.request_id = request_id;
    grant.nonce = NewIdentifier();
    grant.lease_id = lease.id;
    grant.epoch = lease.epoch;
    grant.issued_sequence = m_impl->head.sequence + 1;
    grant.key_id = m_impl->state.current_key.key_id;
    grant.key_generation = m_impl->state.current_key.generation;
    grant.expires_at = std::min(lease.expires_at, sample.wall_utc_seconds + ttl_seconds);
    grant.expires_monotonic_milliseconds =
        std::min(lease.expires_monotonic_milliseconds,
                 sample.monotonic_milliseconds + ttl_seconds * 1000);
    grant.process_epoch = sample.process_epoch;
    grant.network = m_impl->network;
    grant.genesis = m_impl->genesis;

    Event event;
    event.type = EventType::PREPARE_GRANT;
    event.grant = grant;
    m_impl->CommitEvent(std::move(event), sample);
    return grant;
}

Grant Sequencer::CommitGrant(const Grant& grant, const KeyReference& signer,
                             const std::vector<unsigned char>& signature)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->RequireReady();
    m_impl->ExpireIfNeeded(sample);
    const Lease active_lease = m_impl->RequireActiveLease(sample);
    const auto it = m_impl->state.grants.find(grant.id);
    if (it == m_impl->state.grants.end() ||
        it->second.grant.GetHash() != grant.GetHash()) {
        throw Error{ErrorCode::REPLAY, "grant was not prepared by this sequencer"};
    }
    const auto key_it = m_impl->state.keys.find({grant.key_id, grant.key_generation});
    if (key_it == m_impl->state.keys.end()) {
        throw Error{ErrorCode::KEY_UNKNOWN, "grant refers to an unknown key generation"};
    }
    if (key_it->second.revoked) {
        throw Error{ErrorCode::KEY_REVOKED, "grant key generation has been revoked"};
    }
    if (m_impl->state.current_key != signer || signer != key_it->second.reference ||
        grant.key_id != signer.key_id || grant.key_generation != signer.generation) {
        throw Error{ErrorCode::KEY_GENERATION, "grant is not signed by the current key generation"};
    }
    if (it->second.signed_grant) {
        if (it->second.grant.signature == signature &&
            it->second.grant.signer == signer.public_key &&
            it->second.grant.lease_id == active_lease.id &&
            it->second.grant.epoch == active_lease.epoch &&
            sample.wall_utc_seconds < it->second.grant.expires_at &&
            sample.monotonic_milliseconds < it->second.grant.expires_monotonic_milliseconds) {
            return it->second.grant;
        }
        throw Error{ErrorCode::REPLAY, "grant already has a different signature"};
    }
    if (grant.signature_version != 2 ||
        !signer.public_key.Verify(grant.GetSignatureHash(), signature)) {
        throw Error{ErrorCode::BAD_SIGNATURE, "grant signature does not match the current key"};
    }
    if (active_lease.id != grant.lease_id || active_lease.epoch != grant.epoch ||
        sample.wall_utc_seconds >= grant.expires_at ||
        sample.monotonic_milliseconds >= grant.expires_monotonic_milliseconds ||
        sample.process_epoch != grant.process_epoch) {
        throw Error{ErrorCode::EXPIRED, "grant authorization expired before signature commit"};
    }
    Grant signed_grant = grant;
    signed_grant.signer = signer.public_key;
    signed_grant.signature = signature;
    Event event;
    event.type = EventType::SIGN_GRANT;
    event.grant = signed_grant;
    m_impl->CommitEvent(std::move(event), sample);
    return signed_grant;
}

void Sequencer::RotateKey(const KeyReference& expected_current, const KeyReference& next,
                          const std::vector<unsigned char>& signature)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->RequireReady();
    if (m_impl->state.current_key != expected_current) {
        throw Error{ErrorCode::KEY_GENERATION, "key rotation lost the current-generation race"};
    }
    if (!ValidKeyReference(next) || next.key_id != expected_current.key_id ||
        expected_current.generation == std::numeric_limits<uint64_t>::max() ||
        next.generation != expected_current.generation + 1) {
        throw Error{ErrorCode::KEY_GENERATION, "next key generation is not monotonic"};
    }
    if (signature.empty() ||
        !expected_current.public_key.Verify(
            KeyRotationMessage(m_impl->network, m_impl->genesis, expected_current, next),
            signature)) {
        throw Error{ErrorCode::BAD_SIGNATURE, "key rotation authorization signature is invalid"};
    }
    Event event;
    event.type = EventType::KEY_ROTATION;
    event.key = next;
    event.signing_key = expected_current;
    event.key_operation_signature_hash =
        KeyRotationMessage(m_impl->network, m_impl->genesis, expected_current, next);
    event.key_operation_signature = signature;
    m_impl->CommitEvent(std::move(event), sample);
}

void Sequencer::RevokeKey(const KeyReference& expected_current, const KeyReference& target,
                          const std::vector<unsigned char>& signature)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->RequireReady();
    if (m_impl->state.current_key != expected_current) {
        throw Error{ErrorCode::KEY_GENERATION, "key revocation lost the current-generation race"};
    }
    const auto target_it = m_impl->state.keys.find({target.key_id, target.generation});
    if (target_it == m_impl->state.keys.end() || target_it->second.reference != target) {
        throw Error{ErrorCode::KEY_UNKNOWN, "cannot revoke an unknown key generation"};
    }
    if (target_it->second.revoked) {
        throw Error{ErrorCode::KEY_REVOKED, "key generation is already revoked"};
    }
    if (target == expected_current) {
        throw Error{ErrorCode::KEY_GENERATION, "the current key must be rotated before revocation"};
    }
    const uint256 digest =
        KeyRevocationMessage(m_impl->network, m_impl->genesis, expected_current, target);
    if (signature.empty() || !expected_current.public_key.Verify(digest, signature)) {
        throw Error{ErrorCode::BAD_SIGNATURE, "key revocation authorization signature is invalid"};
    }
    Event event;
    event.type = EventType::KEY_REVOCATION;
    event.key = target;
    event.signing_key = expected_current;
    event.key_operation_signature_hash = digest;
    event.key_operation_signature = signature;
    m_impl->CommitEvent(std::move(event), sample);
}

uint256 Sequencer::KeyRotationChallenge(const KeyReference& current,
                                        const KeyReference& next) const
{
    std::lock_guard lock{m_impl->mutex};
    return KeyRotationMessage(m_impl->network, m_impl->genesis, current, next);
}

uint256 Sequencer::KeyRevocationChallenge(const KeyReference& current,
                                          const KeyReference& target) const
{
    std::lock_guard lock{m_impl->mutex};
    return KeyRevocationMessage(m_impl->network, m_impl->genesis, current, target);
}

KeyReference Sequencer::CurrentKey() const
{
    std::lock_guard lock{m_impl->mutex};
    return m_impl->state.current_key;
}

std::optional<KeyReference> Sequencer::LookupKey(const std::string& key_id,
                                                 uint64_t generation) const
{
    std::lock_guard lock{m_impl->mutex};
    const auto it = m_impl->state.keys.find({key_id, generation});
    if (it == m_impl->state.keys.end()) return std::nullopt;
    return it->second.reference;
}

void Sequencer::ConsumeGrant(const uint256& grant_id, const uint256& grant_hash)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->RequireReady();
    m_impl->ExpireIfNeeded(sample);
    const auto it = m_impl->state.grants.find(grant_id);
    if (it == m_impl->state.grants.end() ||
        it->second.grant.GetHash() != grant_hash ||
        !it->second.signed_grant) {
        throw Error{ErrorCode::REPLAY, "unknown or unsigned grant"};
    }
    if (it->second.consumed) throw Error{ErrorCode::REPLAY, "grant was already consumed"};
    const Grant& grant = it->second.grant;
    if (sample.wall_utc_seconds >= grant.expires_at ||
        sample.monotonic_milliseconds >= grant.expires_monotonic_milliseconds ||
        sample.process_epoch != grant.process_epoch) {
        throw Error{ErrorCode::EXPIRED, "grant expired before consumption"};
    }
    const auto lease = m_impl->state.leases.find(grant.lease_id);
    if (lease == m_impl->state.leases.end() || lease->second.status != Status::ACTIVE ||
        lease->second.epoch != grant.epoch) {
        throw Error{ErrorCode::EXPIRED, "grant lease is no longer active"};
    }
    Event event;
    event.type = EventType::CONSUME_GRANT;
    event.grant_id = grant_id;
    event.grant_hash = grant_hash;
    m_impl->CommitEvent(std::move(event), sample);
}

void Sequencer::RecoverTimeUncertainty(const std::string& recovery_reference)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->SampleClock();
    m_impl->RecoverTime(sample, recovery_reference);
}

bool Sequencer::VerifyGrant(const Grant& grant)
{
    std::lock_guard lock{m_impl->mutex};
    const ClockSample sample = m_impl->RequireReady();
    m_impl->ExpireIfNeeded(sample);
    const auto grant_it = m_impl->state.grants.find(grant.id);
    if (grant_it == m_impl->state.grants.end() || !grant_it->second.signed_grant ||
        grant_it->second.consumed || grant_it->second.grant.GetHash() != grant.GetHash()) {
        return false;
    }
    const auto lease_it = m_impl->state.leases.find(grant.lease_id);
    if (lease_it == m_impl->state.leases.end() ||
        lease_it->second.status != Status::ACTIVE ||
        lease_it->second.epoch != grant.epoch) {
        return false;
    }
    const auto key_it = m_impl->state.keys.find({grant.key_id, grant.key_generation});
    if (key_it == m_impl->state.keys.end() || key_it->second.revoked ||
        key_it->second.reference.public_key != grant.signer) {
        return false;
    }
    return bi3lyx::lease::VerifyGrant(
        grant, m_impl->network, m_impl->genesis, key_it->second.reference.public_key, sample);
}

CheckpointHead Sequencer::GetHead() const
{
    std::lock_guard lock{m_impl->mutex};
    if (m_impl->frozen) throw Error{ErrorCode::FROZEN, "lease sequencer is frozen"};
    if (!m_impl->time_trusted) {
        throw Error{ErrorCode::TIME_UNCERTAIN, "time continuity is untrusted"};
    }
    return static_cast<const CheckpointHead&>(m_impl->head);
}

bool Sequencer::IsFrozen() const
{
    std::lock_guard lock{m_impl->mutex};
    return m_impl->frozen || !m_impl->time_trusted;
}

bool Sequencer::IsTimeTrusted() const
{
    std::lock_guard lock{m_impl->mutex};
    return m_impl->time_trusted && !m_impl->frozen;
}

bool Sequencer::IsAuthorityKey(const CPubKey& key) const
{
    std::lock_guard lock{m_impl->mutex};
    return key == m_impl->state.current_key.public_key;
}

bool Sequencer::IsActiveKey(const KeyReference& key) const
{
    std::lock_guard lock{m_impl->mutex};
    return key == m_impl->state.current_key;
}

Authority::Authority(Sequencer& sequencer, IKeyProvider& key_provider)
    : m_sequencer{sequencer}, m_key_provider{key_provider}
{
    if (!IsReady()) throw Error{ErrorCode::KEY_GENERATION, "key provider does not match the journal"};
}

Lease Authority::CreateLease(int64_t ttl_seconds)
{
    if (!IsReady()) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "active key provider is unavailable or out of sync"};
    }
    return m_sequencer.CreateLease(ttl_seconds);
}

Grant Authority::PrepareGrant(const uint256& request_id, int64_t ttl_seconds)
{
    if (!IsReady()) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "active key provider is unavailable or out of sync"};
    }
    return m_sequencer.PrepareGrant(request_id, ttl_seconds);
}

Grant Authority::CommitGrant(const Grant& grant)
{
    const std::optional<KeyReference> signer = ProviderActiveKey(m_key_provider);
    if (!signer) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "active signing key is unavailable"};
    }
    if (!m_sequencer.IsActiveKey(*signer) || grant.key_id != signer->key_id ||
        grant.key_generation != signer->generation) {
        throw Error{ErrorCode::KEY_GENERATION, "grant key generation is no longer active"};
    }
    std::vector<unsigned char> signature = grant.signature;
    if (signature.empty() && !ProviderSign(m_key_provider, *signer, grant.GetHash(), signature)) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "key provider could not sign the grant"};
    }
    const Grant committed = m_sequencer.CommitGrant(grant, *signer, signature);
    if (!VerifyGrantSignature(committed, committed.network, committed.genesis,
                              signer->public_key)) {
        throw Error{ErrorCode::BAD_SIGNATURE, "persisted grant signature failed verification"};
    }
    return committed;
}

Grant Authority::IssueGrant(const uint256& request_id, int64_t ttl_seconds)
{
    return CommitGrant(PrepareGrant(request_id, ttl_seconds));
}

void Authority::RotateKey(const std::string& key_id, uint64_t generation)
{
    const std::optional<KeyReference> current = ProviderActiveKey(m_key_provider);
    if (!current) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "active signing key is unavailable"};
    }
    if (!m_sequencer.IsActiveKey(*current)) {
        throw Error{ErrorCode::KEY_GENERATION, "key provider is not aligned with the journal"};
    }
    const std::optional<KeyReference> next =
        ProviderLookupKey(m_key_provider, key_id, generation);
    if (!next) throw Error{ErrorCode::KEY_UNKNOWN, "next key generation is unknown"};
    std::vector<unsigned char> signature;
    if (!ProviderSign(m_key_provider, *current,
                      m_sequencer.KeyRotationChallenge(*current, *next), signature)) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "key provider could not authorize rotation"};
    }
    m_sequencer.RotateKey(*current, *next, signature);
    if (!ProviderActivateKey(m_key_provider, *next)) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE,
                    "rotation is durable but the provider could not activate the new generation"};
    }
}

void Authority::RevokeKey(const std::string& key_id, uint64_t generation)
{
    const std::optional<KeyReference> current = ProviderActiveKey(m_key_provider);
    if (!current) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "active signing key is unavailable"};
    }
    if (!m_sequencer.IsActiveKey(*current)) {
        throw Error{ErrorCode::KEY_GENERATION, "key provider is not aligned with the journal"};
    }
    const std::optional<KeyReference> target = m_sequencer.LookupKey(key_id, generation);
    if (!target) throw Error{ErrorCode::KEY_UNKNOWN, "key generation is unknown"};
    const uint256 digest = m_sequencer.KeyRevocationChallenge(*current, *target);
    std::vector<unsigned char> signature;
    if (!ProviderSign(m_key_provider, *current, digest, signature)) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE, "key provider could not authorize revocation"};
    }
    m_sequencer.RevokeKey(*current, *target, signature);
    if (!ProviderRevokeKey(m_key_provider, *target)) {
        throw Error{ErrorCode::KEY_PROVIDER_UNAVAILABLE,
                    "revocation is durable but the provider could not erase the old key"};
    }
}

bool Authority::IsReady() const
{
    try {
        const std::optional<KeyReference> active = m_key_provider.ActiveKey();
        return active && m_sequencer.IsActiveKey(*active);
    } catch (const std::exception&) {
        return false;
    } catch (...) {
        return false;
    }
}

void MigrateJournalV1ToV2(const JournalMigrationOptions& options, Clock& clock,
                          const MigrationProgressCallback& progress)
{
    const fs::path source_journal =
        MigrationPath(options.source_journal, "source journal", /*must_exist=*/true);
    const fs::path source_checkpoint_path =
        MigrationPath(options.source_checkpoint, "source checkpoint", /*must_exist=*/true);
    const fs::path destination =
        MigrationPath(options.destination_directory, "destination", /*must_exist=*/false);
    if (PathsOverlap(source_journal, source_checkpoint_path) ||
        PathsOverlap(source_journal, destination) ||
        PathsOverlap(source_checkpoint_path, destination)) {
        throw Error{ErrorCode::INVALID_STATE,
                    "migration source and destination paths must be separate"};
    }
    if (options.network.empty() || options.genesis.IsNull() ||
        !ValidKeyReference(options.initial_authority_key) ||
        options.initial_authority_key.generation != 1) {
        throw Error{ErrorCode::INVALID_STATE,
                    "migration requires network, genesis, and a generation-one initial key"};
    }

    LevelDBCheckpoint source_checkpoint{source_checkpoint_path};
    CheckpointHead source_external;
    const CheckpointReadResult source_checkpoint_result =
        source_checkpoint.Read(source_external);
    if (source_checkpoint_result != CheckpointReadResult::OK &&
        source_checkpoint_result != CheckpointReadResult::EMPTY) {
        throw Error{ErrorCode::CHECKPOINT_UNAVAILABLE,
                    "source checkpoint cannot be verified"};
    }

    Head source_head;
    Head source_rebuilt;
    bool source_has_head{false};
    CDBWrapper source_db{
        DBParams{.path = source_journal, .cache_bytes = 1 << 20, .obfuscate = false}};
    {
        const auto read_head = source_db.TryRead(std::string{"head"}, source_head);
        if (!read_head.has_value()) {
            throw Error{ErrorCode::INVALID_STATE, "source journal head is unreadable"};
        }
        source_has_head = read_head.value();
        if (!source_has_head) source_head = {};

        for (uint64_t sequence = 1; sequence <= source_head.sequence; ++sequence) {
            LegacyEventV1 source_event;
            const auto read_event = source_db.TryRead(EventKey(sequence), source_event);
            if (!read_event.has_value() || !read_event.value() ||
                source_event.sequence != sequence ||
                source_event.previous_hash != source_rebuilt.hash ||
                source_event.hash != source_event.GetHash() ||
                source_event.type > static_cast<uint8_t>(EventType::TIME_RECOVERY)) {
                throw Error{ErrorCode::INVALID_STATE,
                            "source journal contains a missing, unknown, or invalid v1 event"};
            }
            source_rebuilt.sequence = sequence;
            source_rebuilt.hash = source_event.hash;
            source_rebuilt.last_seen_time = source_event.timestamp;
            source_rebuilt.last_seen_monotonic_milliseconds =
                source_event.monotonic_milliseconds;
            source_rebuilt.process_epoch = source_event.process_epoch;
            if (sequence == source_head.sequence) break;
        }
        if (source_rebuilt.sequence != source_head.sequence ||
            source_rebuilt.hash != source_head.hash ||
            source_rebuilt.last_seen_time != source_head.last_seen_time ||
            source_rebuilt.last_seen_monotonic_milliseconds !=
                source_head.last_seen_monotonic_milliseconds ||
            source_rebuilt.process_epoch != source_head.process_epoch) {
            throw Error{ErrorCode::INVALID_STATE,
                        "source v1 journal head does not match its event chain"};
        }

        std::unique_ptr<CDBIterator> iterator{source_db.NewIterator()};
        size_t event_count{0};
        bool found_head{false};
        for (iterator->SeekToFirst(); iterator->Valid(); iterator->Next()) {
            std::string key;
            if (!iterator->GetKey(key)) {
                throw Error{ErrorCode::INVALID_STATE, "source journal key is unreadable"};
            }
            if (key == "head") {
                found_head = true;
                continue;
            }
            if (!std::string_view{key}.starts_with("event:") || key.size() != 26) {
                throw Error{ErrorCode::INVALID_STATE,
                            "source journal contains an unknown database record"};
            }
            uint64_t sequence{0};
            const std::string_view digits{key.data() + 6, key.size() - 6};
            const auto [end, error] =
                std::from_chars(digits.data(), digits.data() + digits.size(), sequence);
            if (error != std::errc{} || end != digits.data() + digits.size() ||
                sequence == 0 || sequence > source_head.sequence) {
                throw Error{ErrorCode::INVALID_STATE,
                            "source journal contains an invalid event key"};
            }
            ++event_count;
        }
        if (event_count != source_head.sequence || found_head != source_has_head) {
            throw Error{ErrorCode::INVALID_STATE,
                        "source journal contains missing or extra records"};
        }
    }

    const CheckpointHead expected_source_checkpoint{
        source_head.sequence, source_head.hash};
    if (source_external != expected_source_checkpoint ||
        (source_checkpoint_result == CheckpointReadResult::EMPTY &&
         source_head.sequence != 0)) {
        throw Error{ErrorCode::CHECKPOINT_CONFLICT,
                    "source journal and checkpoint do not match"};
    }

    std::error_code create_error;
    fs::create_directories(destination, create_error);
    if (create_error) {
        throw Error{ErrorCode::INVALID_STATE, "destination directory cannot be created"};
    }

    const fs::path destination_journal = destination / "journal";
    const fs::path destination_checkpoint_path = destination / "checkpoint";
    auto destination_checkpoint =
        std::make_unique<LevelDBCheckpoint>(destination_checkpoint_path);
    auto destination_sequencer = std::make_unique<Sequencer>(
        destination_journal, options.network, options.genesis,
        options.initial_authority_key, *destination_checkpoint, clock);
    CDBWrapper& destination_db = destination_sequencer->m_impl->db;

    MigrationMarker marker;
    marker.source_head = expected_source_checkpoint;
    marker.network = options.network;
    marker.genesis = options.genesis;
    marker.initial_key = options.initial_authority_key;
    const auto existing_marker =
        destination_db.TryRead(std::string{"migration:v1"}, marker);
    if (!existing_marker.has_value()) {
        throw Error{ErrorCode::INVALID_STATE, "destination migration marker is unreadable"};
    }
    const bool has_marker = existing_marker.value();
    if (has_marker) {
        if (marker.version != 1 || marker.complete ||
            marker.source_head != expected_source_checkpoint ||
            marker.network != options.network || marker.genesis != options.genesis ||
            marker.initial_key != options.initial_authority_key) {
            throw Error{ErrorCode::INVALID_STATE,
                        marker.complete ? "migration destination is already complete"
                                        : "destination belongs to a different migration"};
        }
    }

    Head destination_head;
    const auto destination_head_read =
        destination_db.TryRead(std::string{"head"}, destination_head);
    if (!destination_head_read.has_value()) {
        throw Error{ErrorCode::INVALID_STATE, "destination journal head is unreadable"};
    }
    const bool destination_has_head = destination_head_read.value();
    if (!destination_has_head) destination_head = {};
    if (destination_head.sequence > source_head.sequence) {
        throw Error{ErrorCode::INVALID_STATE,
                    "destination journal is ahead of the verified source"};
    }

    {
        std::unique_ptr<CDBIterator> iterator{destination_db.NewIterator()};
        size_t event_count{0};
        bool found_head{false};
        bool found_marker{false};
        for (iterator->SeekToFirst(); iterator->Valid(); iterator->Next()) {
            std::string key;
            if (!iterator->GetKey(key)) {
                throw Error{ErrorCode::INVALID_STATE, "destination journal key is unreadable"};
            }
            if (key == "head") {
                found_head = true;
                continue;
            }
            if (key == "migration:v1") {
                found_marker = true;
                continue;
            }
            if (!std::string_view{key}.starts_with("event:") || key.size() != 26) {
                throw Error{ErrorCode::INVALID_STATE,
                            "destination journal contains an unknown record"};
            }
            uint64_t sequence{0};
            const std::string_view digits{key.data() + 6, key.size() - 6};
            const auto [end, error] =
                std::from_chars(digits.data(), digits.data() + digits.size(), sequence);
            if (error != std::errc{} || end != digits.data() + digits.size() ||
                sequence == 0 || sequence > destination_head.sequence) {
                throw Error{ErrorCode::INVALID_STATE,
                            "destination journal contains an invalid event key"};
            }
            ++event_count;
        }
        if (event_count != destination_head.sequence ||
            found_head != destination_has_head || found_marker != has_marker ||
            (!has_marker && destination_head.sequence != 0)) {
            throw Error{ErrorCode::INVALID_STATE,
                        "destination is not an empty or resumable migration"};
        }
    }

    State expected_state;
    expected_state.current_key = options.initial_authority_key;
    expected_state.keys.emplace(
        std::pair{options.initial_authority_key.key_id,
                  options.initial_authority_key.generation},
        KeyState{options.initial_authority_key, false});
    Head expected_v2_head;
    MigratedGrantMap grant_hashes;
    {
        for (uint64_t sequence = 1; sequence <= source_head.sequence; ++sequence) {
            LegacyEventV1 source_event;
            const auto read_event = source_db.TryRead(EventKey(sequence), source_event);
            if (!read_event.has_value() || !read_event.value()) {
                throw Error{ErrorCode::INVALID_STATE,
                            "source event disappeared during migration validation"};
            }
            Event event = ConvertLegacyEvent(
                source_event, options.initial_authority_key, grant_hashes,
                expected_v2_head.hash);
            event.hash = EventHash(event);
            State candidate = expected_state;
            if (!destination_sequencer->m_impl->Apply(candidate, event, expected_v2_head)) {
                throw Error{ErrorCode::INVALID_STATE,
                            "source v1 event violates the verified lease state machine"};
            }
            if (event.type == EventType::PREPARE_GRANT) {
                const auto [unused, inserted] = grant_hashes.emplace(
                    event.grant.id,
                    MigratedGrantHashes{source_event.grant.GetHash(), event.grant.GetHash()});
                if (!inserted) {
                    throw Error{ErrorCode::INVALID_STATE,
                                "source v1 journal repeats a grant identity"};
                }
            }
            expected_state = std::move(candidate);
            expected_v2_head.sequence = sequence;
            expected_v2_head.hash = event.hash;
            expected_v2_head.last_seen_time = event.timestamp;
            expected_v2_head.last_seen_monotonic_milliseconds =
                event.monotonic_milliseconds;
            expected_v2_head.process_epoch = event.process_epoch;
            if (sequence == source_head.sequence) break;
        }
    }

    if (has_marker && destination_head.sequence != 0 &&
        destination_head.sequence > source_head.sequence) {
        throw Error{ErrorCode::INVALID_STATE, "migration progress exceeds source history"};
    }
    if (!has_marker) {
        CheckpointHead empty_checkpoint;
        if (destination_checkpoint->Read(empty_checkpoint) != CheckpointReadResult::EMPTY) {
            throw Error{ErrorCode::CHECKPOINT_CONFLICT,
                        "new migration destination checkpoint is not empty"};
        }
        CDBBatch batch{destination_db};
        batch.Write(std::string{"migration:v1"}, marker);
        destination_db.WriteBatch(batch, /*fSync=*/true);
    }

    Head verified_destination_head;
    {
        MigratedGrantMap replay_grants;
        Head replayed_v2_head;
        for (uint64_t sequence = 1; sequence <= source_head.sequence; ++sequence) {
            LegacyEventV1 source_event;
            const auto read_event = source_db.TryRead(EventKey(sequence), source_event);
            if (!read_event.has_value() || !read_event.value()) {
                throw Error{ErrorCode::INVALID_STATE,
                            "source event disappeared during migration replay"};
            }
            Event expected = ConvertLegacyEvent(
                source_event, options.initial_authority_key, replay_grants,
                replayed_v2_head.hash);
            expected.hash = EventHash(expected);
            if (sequence <= destination_head.sequence) {
                Event actual;
                const auto read_actual =
                    destination_db.TryRead(EventKey(sequence), actual);
                if (!read_actual.has_value() || !read_actual.value() ||
                    actual.sequence != sequence || actual.hash != expected.hash ||
                    EventHash(actual) != expected.hash ||
                    actual.previous_hash != replayed_v2_head.hash) {
                    throw Error{ErrorCode::INVALID_STATE,
                                "destination prefix differs from verified v1 history"};
                }
            }
            if (expected.type == EventType::PREPARE_GRANT) {
                replay_grants.emplace(
                    expected.grant.id,
                    MigratedGrantHashes{source_event.grant.GetHash(), expected.grant.GetHash()});
            }
            replayed_v2_head.sequence = sequence;
            replayed_v2_head.hash = expected.hash;
            replayed_v2_head.last_seen_time = expected.timestamp;
            replayed_v2_head.last_seen_monotonic_milliseconds =
                expected.monotonic_milliseconds;
            replayed_v2_head.process_epoch = expected.process_epoch;
            if (sequence == source_head.sequence) break;
        }
    }

    CheckpointHead destination_external;
    const CheckpointReadResult destination_checkpoint_result =
        destination_checkpoint->Read(destination_external);
    if (destination_checkpoint_result == CheckpointReadResult::UNAVAILABLE ||
        destination_external.sequence > destination_head.sequence) {
        throw Error{ErrorCode::CHECKPOINT_CONFLICT,
                    "destination checkpoint is unavailable or ahead of its journal"};
    }
    if (destination_external.sequence == destination_head.sequence &&
        destination_external != static_cast<const CheckpointHead&>(destination_head)) {
        throw Error{ErrorCode::CHECKPOINT_CONFLICT,
                    "destination checkpoint disagrees with its journal"};
    }
    if (destination_external.sequence < destination_head.sequence) {
        if (destination_checkpoint_result == CheckpointReadResult::EMPTY &&
            destination_external.sequence != 0) {
            throw Error{ErrorCode::CHECKPOINT_CONFLICT,
                        "destination checkpoint is absent during migration recovery"};
        }
        for (uint64_t sequence = destination_external.sequence + 1;
             sequence <= destination_head.sequence; ++sequence) {
            Event event;
            const auto read_event = destination_db.TryRead(EventKey(sequence), event);
            if (!read_event.has_value() || !read_event.value()) {
                throw Error{ErrorCode::INVALID_STATE,
                            "destination event is missing while repairing checkpoint progress"};
            }
            const CheckpointHead next{sequence, event.hash};
            if (destination_checkpoint->Advance(destination_external, next) !=
                CheckpointResult::ADVANCED) {
                throw Error{ErrorCode::CHECKPOINT_CONFLICT,
                            "destination checkpoint recovery CAS failed"};
            }
            destination_external = next;
        }
    }

    {
        MigratedGrantMap replay_grants;
        Head replayed_v2_head;
        for (uint64_t sequence = 1; sequence <= source_head.sequence; ++sequence) {
            LegacyEventV1 source_event;
            const auto read_event = source_db.TryRead(EventKey(sequence), source_event);
            if (!read_event.has_value() || !read_event.value()) {
                throw Error{ErrorCode::INVALID_STATE,
                            "source event disappeared while writing migrated journal"};
            }
            Event event = ConvertLegacyEvent(
                source_event, options.initial_authority_key, replay_grants,
                replayed_v2_head.hash);
            event.hash = EventHash(event);
            Head next;
            next.sequence = sequence;
            next.hash = event.hash;
            next.last_seen_time = event.timestamp;
            next.last_seen_monotonic_milliseconds = event.monotonic_milliseconds;
            next.process_epoch = event.process_epoch;

            if (sequence > destination_head.sequence) {
                CDBBatch batch{destination_db};
                batch.Write(EventKey(sequence), event);
                batch.Write(std::string{"head"}, next);
                destination_db.WriteBatch(batch, /*fSync=*/true);
                if (progress) progress(MigrationPoint::AFTER_JOURNAL_COMMIT, sequence);
                const CheckpointHead checkpoint_next{sequence, event.hash};
                if (destination_checkpoint->Advance(
                        static_cast<const CheckpointHead&>(replayed_v2_head),
                        checkpoint_next) != CheckpointResult::ADVANCED) {
                    throw Error{ErrorCode::CHECKPOINT_CONFLICT,
                                "migration checkpoint CAS failed"};
                }
                if (progress) progress(MigrationPoint::AFTER_CHECKPOINT_ADVANCE, sequence);
            }
            if (event.type == EventType::PREPARE_GRANT) {
                replay_grants.emplace(
                    event.grant.id,
                    MigratedGrantHashes{source_event.grant.GetHash(), event.grant.GetHash()});
            }
            replayed_v2_head = next;
            if (sequence == source_head.sequence) break;
        }
        verified_destination_head = replayed_v2_head;
    }

    if (verified_destination_head.sequence != source_head.sequence ||
        verified_destination_head.hash != expected_v2_head.hash ||
        verified_destination_head.last_seen_time != expected_v2_head.last_seen_time ||
        verified_destination_head.last_seen_monotonic_milliseconds !=
            expected_v2_head.last_seen_monotonic_milliseconds ||
        verified_destination_head.process_epoch != expected_v2_head.process_epoch) {
        throw Error{ErrorCode::INVALID_STATE,
                    "migrated journal head does not match the verified conversion"};
    }
    marker.complete = true;
    CDBBatch complete_batch{destination_db};
    complete_batch.Write(std::string{"migration:v1"}, marker);
    destination_db.WriteBatch(complete_batch, /*fSync=*/true);

    destination_sequencer.reset();
    destination_checkpoint.reset();
    LevelDBCheckpoint replay_checkpoint{destination_checkpoint_path};
    Sequencer replayed{
        destination_journal, options.network, options.genesis,
        options.initial_authority_key, replay_checkpoint, clock};
    if (replayed.m_impl->frozen ||
        replayed.m_impl->head.sequence != source_head.sequence ||
        replayed.m_impl->head.hash != expected_v2_head.hash ||
        !SameState(expected_state, replayed.m_impl->state)) {
        throw Error{ErrorCode::INVALID_STATE,
                    "migrated journal replay does not preserve the source state"};
    }
}

} // namespace bi3lyx::lease
