// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_lease.h>
#include <node/bi3lyx_checkpoint_leveldb.h>
#include <node/bi3lyx_ao_service.h>

#include <dbwrapper.h>
#include <random.h>
#include <test/util/setup_common.h>
#include <util/strencodings.h>

#include <algorithm>
#include <atomic>
#include <barrier>
#include <cerrno>
#include <csignal>
#include <condition_variable>
#include <cstring>
#include <latch>
#include <limits>
#include <mutex>
#include <span>
#include <thread>
#include <type_traits>
#include <utility>

#ifndef _WIN32
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>
#endif

#include <boost/test/unit_test.hpp>

// <windows.h> (pulled in by the test framework on Windows) defines ERROR as a macro.
#ifdef ERROR
#undef ERROR
#endif

using namespace bi3lyx::lease;

namespace {

class TestCheckpoint final : public Checkpoint
{
public:
    CheckpointReadResult Read(CheckpointHead& head) noexcept override
    {
        std::lock_guard lock{m_mutex};
        if (!m_read_available) return CheckpointReadResult::UNAVAILABLE;
        if (!m_present) {
            head = {};
            return CheckpointReadResult::EMPTY;
        }
        head = m_head;
        return CheckpointReadResult::OK;
    }

    CheckpointResult Advance(const CheckpointHead& expected, const CheckpointHead& next) noexcept override
    {
        std::lock_guard lock{m_mutex};
        if (!m_advance_available) return CheckpointResult::UNAVAILABLE;
        if (m_head != expected || expected.sequence == std::numeric_limits<uint64_t>::max() ||
            next.sequence != expected.sequence + 1 || next.hash.IsNull() || next.hash == expected.hash) {
            return CheckpointResult::CONFLICT;
        }
        m_head = next;
        m_present = true;
        return CheckpointResult::ADVANCED;
    }

    void SetAvailable(bool available)
    {
        std::lock_guard lock{m_mutex};
        m_read_available = available;
        m_advance_available = available;
    }

    void SetAdvanceAvailable(bool available)
    {
        std::lock_guard lock{m_mutex};
        m_advance_available = available;
    }

    void SetHead(const CheckpointHead& head)
    {
        std::lock_guard lock{m_mutex};
        m_head = head;
        m_present = true;
    }

    void Clear()
    {
        std::lock_guard lock{m_mutex};
        m_head = {};
        m_present = false;
    }

private:
    std::mutex m_mutex;
    CheckpointHead m_head;
    bool m_present{false};
    bool m_read_available{true};
    bool m_advance_available{true};
};

enum class LegacyEventTypeV1 : uint8_t {
    CREATE_LEASE,
    BEGIN_INTENT,
    EXPIRE_LEASE,
    PREPARE_GRANT,
    SIGN_GRANT,
    CONSUME_GRANT,
    TIME_OBSERVED,
    TIME_RECOVERY,
};

struct LegacyGrantV1Test {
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

    SERIALIZE_METHODS(LegacyGrantV1Test, obj)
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

struct LegacyEventV1Test {
    uint64_t sequence{0};
    uint256 event_id{};
    LegacyEventTypeV1 type{LegacyEventTypeV1::CREATE_LEASE};
    uint256 previous_hash{};
    int64_t timestamp{0};
    int64_t monotonic_milliseconds{0};
    std::string process_epoch;
    std::string recovery_reference;
    std::string network;
    uint256 genesis{};
    Lease lease;
    LegacyGrantV1Test grant;
    uint256 grant_id{};
    uint256 grant_hash{};
    uint256 hash{};

    SERIALIZE_METHODS(LegacyEventV1Test, obj)
    {
        uint8_t type = static_cast<uint8_t>(obj.type);
        uint8_t lease_status = static_cast<uint8_t>(obj.lease.status);
        READWRITE(obj.sequence, obj.event_id, type, obj.previous_hash, obj.timestamp,
                  obj.monotonic_milliseconds, obj.process_epoch, obj.recovery_reference,
                  obj.network, obj.genesis, obj.lease.id, obj.lease.epoch, obj.lease.expires_at,
                  obj.lease.expires_monotonic_milliseconds, obj.lease.process_epoch,
                  lease_status, obj.grant.id, obj.grant.request_id, obj.grant.nonce,
                  obj.grant.lease_id, obj.grant.epoch, obj.grant.issued_sequence,
                  obj.grant.expires_at, obj.grant.expires_monotonic_milliseconds,
                  obj.grant.process_epoch, obj.grant.network, obj.grant.genesis,
                  obj.grant.signer, obj.grant.signature, obj.grant_id, obj.grant_hash,
                  obj.hash);
        SER_READ(obj, obj.type = static_cast<LegacyEventTypeV1>(type));
        SER_READ(obj, obj.lease.status = static_cast<Status>(lease_status));
        SER_WRITE(obj, type = static_cast<uint8_t>(obj.type));
        SER_WRITE(obj, lease_status = static_cast<uint8_t>(obj.lease.status));
    }

    uint256 GetHash() const
    {
        HashWriter writer{TaggedHash("BI3LYX/LeaseJournalEvent/v1")};
        writer << sequence << event_id << static_cast<uint8_t>(type) << previous_hash
               << timestamp << monotonic_milliseconds << process_epoch << recovery_reference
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

struct LegacyJournalHeadTest {
    uint64_t sequence{0};
    uint256 hash{};
    int64_t last_seen_time{0};
    int64_t last_seen_monotonic_milliseconds{0};
    std::string process_epoch;

    SERIALIZE_METHODS(LegacyJournalHeadTest, obj)
    {
        READWRITE(obj.sequence, obj.hash, obj.last_seen_time,
                  obj.last_seen_monotonic_milliseconds, obj.process_epoch);
    }
};

class TestClock final : public Clock
{
public:
    explicit TestClock(std::string process_epoch = "test-process-1")
        : m_sample{100, 100'000, std::move(process_epoch)}
    {
    }

    ClockSample Now() const override { return m_sample; }

    void SetTime(int64_t wall_utc_seconds, int64_t monotonic_milliseconds)
    {
        m_sample.wall_utc_seconds = wall_utc_seconds;
        m_sample.monotonic_milliseconds = monotonic_milliseconds;
    }

    void SetWall(int64_t wall_utc_seconds) { m_sample.wall_utc_seconds = wall_utc_seconds; }

    void SetMonotonic(int64_t monotonic_milliseconds)
    {
        m_sample.monotonic_milliseconds = monotonic_milliseconds;
    }

private:
    ClockSample m_sample;
};

class BlockingClock final : public Clock
{
public:
    ClockSample Now() const override
    {
        std::unique_lock lock{m_mutex};
        if (m_block_next) {
            m_block_next = false;
            m_blocked = true;
            m_condition.notify_all();
            m_condition.wait(lock, [this] { return m_released; });
        }
        return m_sample;
    }

    void BlockNextCall()
    {
        std::lock_guard lock{m_mutex};
        m_block_next = true;
        m_blocked = false;
        m_released = false;
    }

    void WaitUntilBlocked()
    {
        std::unique_lock lock{m_mutex};
        m_condition.wait(lock, [this] { return m_blocked; });
    }

    void Release()
    {
        std::lock_guard lock{m_mutex};
        m_released = true;
        m_condition.notify_all();
    }

private:
    mutable std::mutex m_mutex;
    mutable std::condition_variable m_condition;
    mutable bool m_block_next{false};
    mutable bool m_blocked{false};
    mutable bool m_released{false};
    ClockSample m_sample{100, 100'000, "blocking-test-process"};
};

#ifndef _WIN32
struct CrashRecord {
    uint32_t result{1};
    uint64_t sequence{0};
    uint64_t consumed_epoch{0};
    uint64_t revoked_epoch{0};
    char consumed_lease_id[65]{};
    char revoked_lease_id[65]{};
    char grant_id[65]{};
    char grant_hash[65]{};
    char head_hash[65]{};
};

struct HeadSignal {
    uint64_t sequence{0};
    char hash[65]{};
};

struct PersistedJournalHead {
    uint64_t sequence{0};
    uint256 hash{};
    int64_t last_seen_time{0};
    int64_t last_seen_monotonic_milliseconds{0};
    std::string process_epoch;

    SERIALIZE_METHODS(PersistedJournalHead, obj)
    {
        READWRITE(obj.sequence, obj.hash, obj.last_seen_time,
                  obj.last_seen_monotonic_milliseconds, obj.process_epoch);
    }
};

void CopyHash(char (&output)[65], const uint256& hash)
{
    const std::string hex{hash.GetHex()};
    std::copy(hex.begin(), hex.end(), output);
    output[hex.size()] = '\0';
}

bool WriteAll(int descriptor, const void* data, size_t size)
{
    const auto* bytes = static_cast<const unsigned char*>(data);
    while (size != 0) {
        const ssize_t written = ::write(descriptor, bytes, size);
        if (written < 0 && errno == EINTR) continue;
        if (written <= 0) return false;
        bytes += written;
        size -= static_cast<size_t>(written);
    }
    return true;
}

bool ReadAll(int descriptor, void* data, size_t size)
{
    auto* bytes = static_cast<unsigned char*>(data);
    while (size != 0) {
        const ssize_t received = ::read(descriptor, bytes, size);
        if (received < 0 && errno == EINTR) continue;
        if (received <= 0) return false;
        bytes += received;
        size -= static_cast<size_t>(received);
    }
    return true;
}

class FileDescriptor
{
public:
    explicit FileDescriptor(int descriptor) : m_descriptor{descriptor} {}
    ~FileDescriptor() { Close(); }
    FileDescriptor(const FileDescriptor&) = delete;
    FileDescriptor& operator=(const FileDescriptor&) = delete;

    int Get() const { return m_descriptor; }
    void Close()
    {
        if (m_descriptor >= 0) {
            ::close(m_descriptor);
            m_descriptor = -1;
        }
    }

private:
    int m_descriptor;
};

class ChildProcess
{
public:
    explicit ChildProcess(pid_t pid) : m_pid{pid} {}
    ~ChildProcess()
    {
        if (m_pid > 0) {
            ::kill(m_pid, SIGKILL);
            while (::waitpid(m_pid, nullptr, 0) < 0 && errno == EINTR) {
            }
        }
    }
    ChildProcess(const ChildProcess&) = delete;
    ChildProcess& operator=(const ChildProcess&) = delete;

    bool KillAndWait(int& status)
    {
        if (m_pid <= 0 || ::kill(m_pid, SIGKILL) != 0) return false;
        pid_t waited;
        do {
            waited = ::waitpid(m_pid, &status, 0);
        } while (waited < 0 && errno == EINTR);
        if (waited != m_pid) return false;
        m_pid = -1;
        return true;
    }

private:
    pid_t m_pid;
};

class PauseBeforeCheckpoint final : public Checkpoint
{
public:
    explicit PauseBeforeCheckpoint(int notify_fd) : m_notify_fd{notify_fd} {}

    CheckpointReadResult Read(CheckpointHead& head) noexcept override
    {
        head = {};
        return CheckpointReadResult::EMPTY;
    }

    CheckpointResult Advance(const CheckpointHead& expected,
                             const CheckpointHead& next) noexcept override
    {
        if (expected.sequence != 0 || expected != CheckpointHead{} ||
            next.sequence != 1 || next.hash.IsNull()) {
            return CheckpointResult::CONFLICT;
        }
        HeadSignal signal;
        signal.sequence = next.sequence;
        CopyHash(signal.hash, next.hash);
        if (!WriteAll(m_notify_fd, &signal, sizeof(signal))) return CheckpointResult::UNAVAILABLE;
        for (;;) ::pause();
    }

private:
    int m_notify_fd;
};
#endif

struct TestContext {
    CKey key;
    LocalCKeyProvider key_provider;
    uint256 genesis{GetRandHash()};
    std::string network{"BI3LYX-MAINNET"};

    TestContext()
    {
        key.MakeNewKey(true);
        key_provider.AddKey("authority", 1, CKey{key}, true);
    }
};

class SwitchableKeyProvider final : public IKeyProvider
{
public:
    explicit SwitchableKeyProvider(IKeyProvider& provider) : m_provider{provider} {}

    void SetAvailable(bool available) { m_available = available; }
    void SetSignError(std::string error) { m_sign_error = std::move(error); }

    std::optional<KeyReference> ActiveKey() const override
    {
        return m_available ? m_provider.ActiveKey() : std::nullopt;
    }

    std::optional<KeyReference> LookupKey(const std::string& key_id,
                                          uint64_t generation) const override
    {
        return m_available ? m_provider.LookupKey(key_id, generation) : std::nullopt;
    }

    bool Sign(const std::string& key_id, uint64_t generation, const uint256& digest,
              std::vector<unsigned char>& signature) override
    {
        if (!m_sign_error.empty()) throw std::runtime_error{m_sign_error};
        return m_available && m_provider.Sign(key_id, generation, digest, signature);
    }

    bool ActivateKey(const std::string& key_id, uint64_t generation) override
    {
        return m_available && m_provider.ActivateKey(key_id, generation);
    }

    bool RevokeKey(const std::string& key_id, uint64_t generation) override
    {
        return m_available && m_provider.RevokeKey(key_id, generation);
    }

private:
    IKeyProvider& m_provider;
    bool m_available{true};
    std::string m_sign_error;
};

struct LegacyJournalFixture {
    fs::path root;
    fs::path journal;
    fs::path checkpoint;
    uint64_t event_count{0};
    Lease consumed_lease;
    Lease revoked_lease;
    Lease expired_lease;
    Lease active_lease;
    uint256 consumed_grant_id{};
    uint256 expired_grant_id{};
    uint256 prepared_grant_id{};
    LegacyGrantV1Test signed_grant;
};

LegacyJournalFixture MakeLegacyJournal(const fs::path& root, const TestContext& context,
                                       bool invalid_signature = false,
                                       bool unknown_event = false)
{
    fs::create_directories(root);
    LegacyJournalFixture fixture;
    fixture.root = root;
    fixture.journal = root / "journal";
    fixture.checkpoint = root / "checkpoint";
    LevelDBCheckpoint checkpoint{fixture.checkpoint};
    CDBWrapper database{
        DBParams{.path = fixture.journal, .cache_bytes = 1 << 20, .obfuscate = false}};
    CheckpointHead checkpoint_head;
    LegacyJournalHeadTest head;
    const std::string epoch{"legacy-process"};

    const auto append = [&](LegacyEventV1Test event) {
        event.sequence = head.sequence + 1;
        event.event_id = GetRandHash();
        event.previous_hash = head.hash;
        event.network = context.network;
        event.genesis = context.genesis;
        event.timestamp = event.timestamp == 0 ? 100 : event.timestamp;
        event.monotonic_milliseconds =
            event.monotonic_milliseconds == 0 ? 100'000 : event.monotonic_milliseconds;
        event.process_epoch = epoch;
        event.hash = event.GetHash();

        LegacyJournalHeadTest next;
        next.sequence = event.sequence;
        next.hash = event.hash;
        next.last_seen_time = event.timestamp;
        next.last_seen_monotonic_milliseconds = event.monotonic_milliseconds;
        next.process_epoch = event.process_epoch;
        CDBBatch batch{database};
        batch.Write(strprintf("event:%020llu",
                              static_cast<unsigned long long>(event.sequence)), event);
        batch.Write(std::string{"head"}, next);
        database.WriteBatch(batch, /*fSync=*/true);
        const CheckpointHead checkpoint_next{next.sequence, next.hash};
        if (checkpoint.Advance(checkpoint_head, checkpoint_next) !=
            CheckpointResult::ADVANCED) {
            throw std::runtime_error{"failed to create v1 fixture checkpoint"};
        }
        checkpoint_head = checkpoint_next;
        head = next;
    };

    const auto event = [](LegacyEventTypeV1 type, int64_t wall, int64_t monotonic) {
        LegacyEventV1Test result;
        result.type = type;
        result.timestamp = wall;
        result.monotonic_milliseconds = monotonic;
        return result;
    };
    const auto make_lease = [&](uint64_t number, int64_t wall_expiry,
                                int64_t monotonic_expiry) {
        Lease lease;
        lease.id = GetRandHash();
        lease.epoch = number;
        lease.expires_at = wall_expiry;
        lease.expires_monotonic_milliseconds = monotonic_expiry;
        lease.process_epoch = epoch;
        lease.status = Status::ACTIVE;
        return lease;
    };
    const auto make_grant = [&](const Lease& lease, uint64_t issued_sequence,
                                int64_t wall_expiry, int64_t monotonic_expiry) {
        LegacyGrantV1Test grant;
        grant.id = GetRandHash();
        grant.request_id = GetRandHash();
        grant.nonce = GetRandHash();
        grant.lease_id = lease.id;
        grant.epoch = lease.epoch;
        grant.issued_sequence = issued_sequence;
        grant.expires_at = wall_expiry;
        grant.expires_monotonic_milliseconds = monotonic_expiry;
        grant.process_epoch = epoch;
        grant.network = context.network;
        grant.genesis = context.genesis;
        return grant;
    };

    fixture.consumed_lease = make_lease(1, 400, 400'000);
    auto create = event(LegacyEventTypeV1::CREATE_LEASE, 100, 100'000);
    create.lease = fixture.consumed_lease;
    append(create);

    LegacyGrantV1Test consumed = make_grant(fixture.consumed_lease, 2, 300, 300'000);
    auto prepare = event(LegacyEventTypeV1::PREPARE_GRANT, 110, 110'000);
    prepare.grant = consumed;
    append(prepare);
    consumed.signer = context.key.GetPubKey();
    if (!context.key.Sign(consumed.GetHash(), consumed.signature)) {
        throw std::runtime_error{"failed to sign v1 fixture grant"};
    }
    if (invalid_signature && !consumed.signature.empty()) consumed.signature[0] ^= 0x01;
    auto sign = event(LegacyEventTypeV1::SIGN_GRANT, 120, 120'000);
    sign.grant = consumed;
    append(sign);
    fixture.signed_grant = consumed;
    fixture.consumed_grant_id = consumed.id;
    auto consume = event(LegacyEventTypeV1::CONSUME_GRANT, 130, 130'000);
    consume.grant_id = consumed.id;
    consume.grant_hash = consumed.GetHash();
    append(consume);

    fixture.revoked_lease = make_lease(2, 240, 240'000);
    create = event(LegacyEventTypeV1::CREATE_LEASE, 140, 140'000);
    create.lease = fixture.revoked_lease;
    append(create);
    auto revoke = event(LegacyEventTypeV1::BEGIN_INTENT, 150, 150'000);
    revoke.lease = fixture.revoked_lease;
    append(revoke);

    fixture.expired_lease = make_lease(3, 260, 260'000);
    create = event(LegacyEventTypeV1::CREATE_LEASE, 160, 160'000);
    create.lease = fixture.expired_lease;
    append(create);
    LegacyGrantV1Test expiring = make_grant(fixture.expired_lease, 8, 230, 230'000);
    prepare = event(LegacyEventTypeV1::PREPARE_GRANT, 170, 170'000);
    prepare.grant = expiring;
    append(prepare);
    expiring.signer = context.key.GetPubKey();
    if (!context.key.Sign(expiring.GetHash(), expiring.signature)) {
        throw std::runtime_error{"failed to sign v1 fixture grant"};
    }
    sign = event(LegacyEventTypeV1::SIGN_GRANT, 180, 180'000);
    sign.grant = expiring;
    append(sign);
    fixture.expired_grant_id = expiring.id;
    append(event(LegacyEventTypeV1::TIME_OBSERVED, 190, 190'000));
    auto expire = event(LegacyEventTypeV1::EXPIRE_LEASE, 261, 261'000);
    expire.lease = fixture.expired_lease;
    append(expire);
    append(event(LegacyEventTypeV1::TIME_OBSERVED, 262, 262'000));

    fixture.active_lease = make_lease(4, 370, 370'000);
    create = event(LegacyEventTypeV1::CREATE_LEASE, 270, 270'000);
    create.lease = fixture.active_lease;
    append(create);
    LegacyGrantV1Test pending = make_grant(fixture.active_lease, 14, 330, 330'000);
    prepare = event(LegacyEventTypeV1::PREPARE_GRANT, 280, 280'000);
    prepare.grant = pending;
    append(prepare);
    fixture.prepared_grant_id = pending.id;

    if (unknown_event) {
        auto unknown = event(static_cast<LegacyEventTypeV1>(250), 281, 281'000);
        append(unknown);
    }
    fixture.event_count = head.sequence;
    return fixture;
}

uint256 LegacyJournalSnapshot(const LegacyJournalFixture& fixture)
{
    CDBWrapper database{
        DBParams{.path = fixture.journal, .cache_bytes = 1 << 20, .obfuscate = false}};
    LegacyJournalHeadTest head;
    const auto read_head = database.TryRead(std::string{"head"}, head);
    if (!read_head.has_value() || !read_head.value()) {
        throw std::runtime_error{"legacy source head is unavailable for snapshot"};
    }

    HashWriter writer{TaggedHash("BI3LYX/TestLegacySourceSnapshot/v1")};
    writer << head.sequence << head.hash << head.last_seen_time
           << head.last_seen_monotonic_milliseconds << head.process_epoch;
    std::unique_ptr<CDBIterator> iterator{database.NewIterator()};
    size_t key_count{0};
    for (iterator->SeekToFirst(); iterator->Valid(); iterator->Next()) {
        std::string key;
        if (!iterator->GetKey(key)) {
            throw std::runtime_error{"legacy source key is unreadable for snapshot"};
        }
        writer << key;
        ++key_count;
    }
    writer << key_count;
    for (uint64_t sequence = 1; sequence <= head.sequence; ++sequence) {
        LegacyEventV1Test event;
        const auto read_event =
            database.TryRead(strprintf("event:%020llu",
                                       static_cast<unsigned long long>(sequence)),
                             event);
        if (!read_event.has_value() || !read_event.value()) {
            throw std::runtime_error{"legacy source event is unavailable for snapshot"};
        }
        writer << event.GetHash() << event.hash;
    }

    LevelDBCheckpoint checkpoint{fixture.checkpoint};
    CheckpointHead checkpoint_head;
    if (checkpoint.Read(checkpoint_head) != CheckpointReadResult::OK) {
        throw std::runtime_error{"legacy source checkpoint is unavailable for snapshot"};
    }
    writer << checkpoint_head.sequence << checkpoint_head.hash;
    return writer.GetHash();
}

ServiceConfig MakeServiceConfig(const fs::path& root, const TestContext& context)
{
    ServiceConfig config;
    config.journal_path = root / "journal";
    config.checkpoint_path = root / "checkpoint";
    config.network = context.network;
    config.genesis = context.genesis;
    config.authority_key = context.key.GetPubKey();
    config.authority_key_id = "authority";
    config.authority_key_generation = 1;
    config.maximum_lease_ttl_seconds = 300;
    config.maximum_grant_ttl_seconds = 120;
    return config;
}

std::unique_ptr<Clock> MakeServiceClock(std::string process_epoch = "service-process-1")
{
    return std::make_unique<TestClock>(std::move(process_epoch));
}

struct LeaseTestingSetup : BasicTestingSetup {
    LeaseTestingSetup()
        : BasicTestingSetup(ChainType::REGTEST, TestOpts{.setup_net = false, .setup_validation_interface = false})
    {
    }
};

} // namespace

BOOST_FIXTURE_TEST_SUITE(bi3lyx_lease_tests, LeaseTestingSetup)

BOOST_AUTO_TEST_CASE(lease_grant_signature_and_single_consumption)
{
    const fs::path path{m_path_root / "lease-signature"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Lease lease;
    Grant grant;
    {
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        lease = authority.CreateLease(/*ttl_seconds=*/300);
        const uint256 request_id{GetRandHash()};
        clock.SetTime(110, 110'000);
        grant = authority.IssueGrant(request_id, /*ttl_seconds=*/100);
        BOOST_CHECK(VerifyGrant(grant, context.network, context.genesis, context.key.GetPubKey(), clock.Now()));

        clock.SetTime(120, 120'000);
        Grant replay = authority.IssueGrant(request_id, /*ttl_seconds=*/10);
        BOOST_CHECK(replay.id == grant.id);
        BOOST_CHECK(replay.nonce == grant.nonce);
        BOOST_CHECK_EQUAL(sequencer.GetHead().sequence, 3U);

        Grant modified = grant;
        modified.nonce = GetRandHash();
        BOOST_CHECK(!VerifyGrant(modified, context.network, context.genesis, context.key.GetPubKey(), clock.Now()));

        clock.SetTime(130, 130'000);
        sequencer.ConsumeGrant(grant.id, grant.GetHash());
        BOOST_CHECK(sequencer.CheckLease(lease.id, lease.epoch).status == Status::CONSUMED);
        BOOST_CHECK_THROW(sequencer.ConsumeGrant(grant.id, grant.GetHash()), Error);
    }
}

BOOST_AUTO_TEST_CASE(revocation_expiration_and_monotonic_epochs)
{
    const fs::path path{m_path_root / "lease-terminal-states"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, context.key_provider};

    const Lease first = authority.CreateLease(/*ttl_seconds=*/100);
    clock.SetTime(110, 110'000);
    sequencer.BeginIntent(first.id, first.epoch);
    BOOST_CHECK(sequencer.CheckLease(first.id, first.epoch).status == Status::REVOKED);

    clock.SetTime(120, 120'000);
    const Lease second = authority.CreateLease(/*ttl_seconds=*/100);
    BOOST_CHECK_EQUAL(second.epoch, first.epoch + 1);
    BOOST_CHECK(second.id != first.id);
    clock.SetTime(220, 220'000);
    BOOST_CHECK(sequencer.CheckLease(second.id, second.epoch).status == Status::EXPIRED);
    clock.SetTime(221, 221'000);
    const Lease third = authority.CreateLease(/*ttl_seconds=*/100);
    BOOST_CHECK_EQUAL(third.epoch, second.epoch + 1);
    clock.SetTime(222, 222'000);
    BOOST_CHECK_THROW(sequencer.BeginIntent(second.id, second.epoch), Error);
}

BOOST_AUTO_TEST_CASE(revocation_and_consumption_are_serialized)
{
    const fs::path path{m_path_root / "lease-race"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, context.key_provider};
    const Lease lease = authority.CreateLease(/*ttl_seconds=*/500);
    clock.SetTime(110, 110'000);
    const Grant grant = authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/200);
    clock.SetTime(120, 120'000);

    std::atomic<int> successes{0};
    std::thread revoke{[&] {
        try {
            sequencer.BeginIntent(lease.id, lease.epoch);
            ++successes;
        } catch (const Error&) {
        }
    }};
    std::thread consume{[&] {
        try {
            sequencer.ConsumeGrant(grant.id, grant.GetHash());
            ++successes;
        } catch (const Error&) {
        }
    }};
    revoke.join();
    consume.join();

    BOOST_CHECK_EQUAL(successes.load(), 1);
    clock.SetTime(121, 121'000);
    const Status status = sequencer.CheckLease(lease.id, lease.epoch).status;
    BOOST_CHECK(status == Status::REVOKED || status == Status::CONSUMED);
}

BOOST_AUTO_TEST_CASE(durable_restart_and_stale_restore_freeze)
{
    const fs::path path{m_path_root / "lease-restore"};
    const fs::path snapshot{m_path_root / "lease-snapshot"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Lease lease;
    {
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        lease = authority.CreateLease(/*ttl_seconds=*/500);
    }
    fs::copy(path, snapshot, fs::copy_options::recursive);

    {
        clock.SetTime(101, 101'000);
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
        BOOST_CHECK(sequencer.CheckLease(lease.id, lease.epoch).status == Status::ACTIVE);
        clock.SetTime(110, 110'000);
        sequencer.BeginIntent(lease.id, lease.epoch);
    }

    fs::remove_all(path);
    fs::copy(snapshot, path, fs::copy_options::recursive);
    clock.SetTime(111, 111'000);
    Sequencer restored{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    BOOST_CHECK(restored.IsFrozen());
    BOOST_CHECK_THROW(restored.CheckLease(lease.id, lease.epoch), Error);
}

BOOST_AUTO_TEST_CASE(checkpoint_loss_fails_closed)
{
    const fs::path path{m_path_root / "lease-checkpoint-loss"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, context.key_provider};
    const Lease lease = authority.CreateLease(/*ttl_seconds=*/100);
    checkpoint.SetAvailable(false);

    BOOST_CHECK_THROW(authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/30), Error);
    BOOST_CHECK(sequencer.IsFrozen());
    BOOST_CHECK_THROW(sequencer.RecoverTimeUncertainty("checkpoint-unavailable"), Error);
    (void)lease;
}

BOOST_AUTO_TEST_CASE(local_commit_without_checkpoint_ack_freezes_on_restart)
{
    const fs::path path{m_path_root / "lease-checkpoint-gap"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    {
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
        checkpoint.SetAdvanceAvailable(false);
        BOOST_CHECK_THROW(sequencer.CreateLease(/*ttl_seconds=*/100), Error);
        BOOST_CHECK(sequencer.IsFrozen());
    }

    Sequencer restarted{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    BOOST_CHECK(restarted.IsFrozen());
}

BOOST_AUTO_TEST_CASE(prepared_grant_is_resumed_without_nonce_reuse)
{
    const fs::path path{m_path_root / "lease-pending-grant"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    const uint256 request_id{GetRandHash()};
    Grant prepared;
    {
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        authority.CreateLease(/*ttl_seconds=*/200);
        clock.SetTime(110, 110'000);
        prepared = sequencer.PrepareGrant(request_id, /*ttl_seconds=*/100);
    }
    {
        clock.SetTime(111, 111'000);
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        const Grant resumed = authority.IssueGrant(request_id, /*ttl_seconds=*/50);
        BOOST_CHECK(resumed.id == prepared.id);
        BOOST_CHECK(resumed.nonce == prepared.nonce);
        BOOST_CHECK(VerifyGrant(resumed, context.network, context.genesis, context.key.GetPubKey(), clock.Now()));
    }
}

BOOST_AUTO_TEST_CASE(journal_corruption_freezes_and_second_writer_is_rejected)
{
    const fs::path path{m_path_root / "lease-corruption"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Lease lease;
    {
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        lease = authority.CreateLease(/*ttl_seconds=*/200);
    }
    {
        CDBWrapper db{{.path = path, .cache_bytes = 1 << 20, .obfuscate = false}};
        db.Write(std::string{"head"}, std::string{"corrupt"}, /*fSync=*/true);
    }
    Sequencer corrupted{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    BOOST_CHECK(corrupted.IsFrozen());

    const fs::path writer_path{m_path_root / "lease-writer-lock"};
    Sequencer first{writer_path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    BOOST_CHECK_THROW(
        (Sequencer{writer_path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock}),
        dbwrapper_error);
    (void)lease;
}

BOOST_AUTO_TEST_CASE(time_rollback_freezes_the_sequencer)
{
    const fs::path path{m_path_root / "lease-clock"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, context.key_provider};
    const Lease lease = authority.CreateLease(/*ttl_seconds=*/100);
    clock.SetWall(99);
    BOOST_CHECK_THROW(sequencer.CheckLease(lease.id, lease.epoch), Error);
    BOOST_CHECK(sequencer.IsFrozen());
    BOOST_CHECK(!sequencer.IsTimeTrusted());
    BOOST_CHECK_THROW(authority.CreateLease(/*ttl_seconds=*/100), Error);
    BOOST_CHECK_THROW(sequencer.RecoverTimeUncertainty(""), Error);
    sequencer.RecoverTimeUncertainty("wall-clock-rollback");
    BOOST_CHECK(sequencer.IsTimeTrusted());
    BOOST_CHECK(sequencer.CheckLease(lease.id, lease.epoch).status == Status::REVOKED);
    const Lease recovered = authority.CreateLease(/*ttl_seconds=*/100);
    BOOST_CHECK_EQUAL(recovered.epoch, lease.epoch + 1);
    clock.SetMonotonic(99'000);
    BOOST_CHECK_THROW(sequencer.CheckLease(recovered.id, recovered.epoch), Error);
    BOOST_CHECK(!sequencer.IsTimeTrusted());
}

BOOST_AUTO_TEST_CASE(monotonic_time_expires_lease_and_grant_without_wall_advance)
{
    const fs::path path{m_path_root / "monotonic-expiry"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, context.key_provider};
    const Lease lease = authority.CreateLease(/*ttl_seconds=*/20);
    const Grant grant = authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/5);

    clock.SetMonotonic(105'000);
    BOOST_CHECK(!VerifyGrant(grant, context.network, context.genesis, context.key.GetPubKey(), clock.Now()));
    BOOST_CHECK_THROW(sequencer.ConsumeGrant(grant.id, grant.GetHash()), Error);
    BOOST_CHECK(sequencer.CheckLease(lease.id, lease.epoch).status == Status::ACTIVE);

    clock.SetMonotonic(120'000);
    BOOST_CHECK(sequencer.CheckLease(lease.id, lease.epoch).status == Status::EXPIRED);
}

BOOST_AUTO_TEST_CASE(restart_with_inconsistent_time_reference_requires_recovery)
{
    const fs::path path{m_path_root / "restart-time-inconsistent"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Lease lease;
    {
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        lease = authority.CreateLease(/*ttl_seconds=*/100);
    }

    clock.SetWall(90);
    Sequencer restarted{path, context.network, context.genesis, context.key.GetPubKey(), checkpoint, clock};
    BOOST_CHECK(restarted.IsFrozen());
    BOOST_CHECK(!restarted.IsTimeTrusted());
    BOOST_CHECK_THROW(restarted.CheckLease(lease.id, lease.epoch), Error);

    restarted.RecoverTimeUncertainty("operator-approved-time-reset");
    BOOST_CHECK(restarted.IsTimeTrusted());
    BOOST_CHECK(restarted.CheckLease(lease.id, lease.epoch).status == Status::REVOKED);
}

BOOST_AUTO_TEST_CASE(restart_without_continuity_proof_revokes_old_grants_on_recovery)
{
    const fs::path path{m_path_root / "restart-time-unproven"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock first_clock{"first-process"};
    Lease lease;
    Grant grant;
    const uint256 request_id{GetRandHash()};
    {
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(),
                            checkpoint, first_clock};
        Authority authority{sequencer, context.key_provider};
        lease = authority.CreateLease(/*ttl_seconds=*/100);
        grant = authority.IssueGrant(request_id, /*ttl_seconds=*/50);
    }

    TestClock restarted_clock{"second-process"};
    Sequencer restarted{path, context.network, context.genesis, context.key.GetPubKey(),
                        checkpoint, restarted_clock};
    Authority authority{restarted, context.key_provider};
    BOOST_CHECK(restarted.IsFrozen());
    BOOST_CHECK_THROW(authority.CreateLease(/*ttl_seconds=*/100), Error);
    restarted.RecoverTimeUncertainty("restart-without-continuity-proof");
    BOOST_CHECK(restarted.CheckLease(lease.id, lease.epoch).status == Status::REVOKED);

    const Lease next_lease = authority.CreateLease(/*ttl_seconds=*/100);
    BOOST_CHECK_EQUAL(next_lease.epoch, lease.epoch + 1);
    BOOST_CHECK_THROW(authority.IssueGrant(request_id, /*ttl_seconds=*/50), Error);
    BOOST_CHECK_THROW(restarted.ConsumeGrant(grant.id, grant.GetHash()), Error);
}

BOOST_AUTO_TEST_CASE(checkpoint_missing_divergent_or_rolled_back_fails_closed)
{
    const auto assert_frozen_after = [&](const char* name, const auto& alter_checkpoint) {
        const fs::path path{m_path_root / name};
        TestCheckpoint checkpoint;
        TestContext context;
        TestClock clock;
        Sequencer sequencer{path, context.network, context.genesis, context.key.GetPubKey(),
                            checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        const Lease lease = authority.CreateLease(/*ttl_seconds=*/100);
        const CheckpointHead current = sequencer.GetHead();
        alter_checkpoint(checkpoint, current);
        BOOST_CHECK_THROW(sequencer.CheckLease(lease.id, lease.epoch), Error);
        BOOST_CHECK(sequencer.IsFrozen());
    };

    assert_frozen_after("checkpoint-hash-divergent", [](TestCheckpoint& checkpoint, const CheckpointHead& head) {
        checkpoint.SetHead({head.sequence, GetRandHash()});
    });
    assert_frozen_after("checkpoint-sequence-incoherent", [](TestCheckpoint& checkpoint, const CheckpointHead& head) {
        checkpoint.SetHead({head.sequence + 1, head.hash});
    });
    assert_frozen_after("checkpoint-restored-old", [](TestCheckpoint& checkpoint, const CheckpointHead&) {
        checkpoint.SetHead({});
    });
    assert_frozen_after("checkpoint-disappeared", [](TestCheckpoint& checkpoint, const CheckpointHead&) {
        checkpoint.Clear();
    });
}

BOOST_AUTO_TEST_CASE(leveldb_checkpoint_cas_is_durable_and_fails_closed)
{
    const fs::path path{m_path_root / "leveldb-checkpoint"};
    CheckpointHead zero;
    CheckpointHead first{1, GetRandHash()};
    CheckpointHead second{2, GetRandHash()};
    {
        LevelDBCheckpoint checkpoint{path};
        CheckpointHead actual;
        BOOST_CHECK(checkpoint.Read(actual) == CheckpointReadResult::EMPTY);
        BOOST_CHECK(actual == zero);
        BOOST_CHECK(checkpoint.Advance(zero, first) == CheckpointResult::ADVANCED);
        BOOST_CHECK(checkpoint.Advance(zero, second) == CheckpointResult::CONFLICT);
        BOOST_CHECK(checkpoint.Advance(first, CheckpointHead{3, GetRandHash()}) ==
                    CheckpointResult::CONFLICT);
        BOOST_CHECK(checkpoint.Advance(first, CheckpointHead{2, first.hash}) ==
                    CheckpointResult::CONFLICT);
        BOOST_CHECK(checkpoint.Read(actual) == CheckpointReadResult::OK);
        BOOST_CHECK(actual == first);
    }
    {
        LevelDBCheckpoint checkpoint{path};
        CheckpointHead actual;
        BOOST_CHECK(checkpoint.Read(actual) == CheckpointReadResult::OK);
        BOOST_CHECK(actual == first);
        BOOST_CHECK(checkpoint.Advance(first, second) == CheckpointResult::ADVANCED);
    }

    {
        CDBWrapper db{{.path = path, .cache_bytes = 1 << 20, .obfuscate = false}};
        db.Write(std::string{"head"}, std::string{"corrupt"}, /*fSync=*/true);
    }
    {
        LevelDBCheckpoint corrupted{path};
        CheckpointHead actual;
        BOOST_CHECK(corrupted.Read(actual) == CheckpointReadResult::UNAVAILABLE);
        BOOST_CHECK(corrupted.Advance(second, CheckpointHead{3, GetRandHash()}) ==
                    CheckpointResult::UNAVAILABLE);
    }
}

BOOST_AUTO_TEST_CASE(ao_service_starts_ready_and_exposes_local_api)
{
    const fs::path root{m_path_root / "ao-service-api"};
    TestContext context;
    AOService service;
    BOOST_REQUIRE(service.Start(MakeServiceConfig(root, context), context.key_provider, MakeServiceClock()));
    BOOST_CHECK(service.State() == ServiceState::READY);

    const Lease lease = service.CreateLease(/*ttl_seconds=*/200);
    const uint256 request_id{GetRandHash()};
    const Grant prepared = service.PrepareGrant(request_id, /*ttl_seconds=*/100);
    const Grant committed = service.CommitGrant(prepared);
    BOOST_CHECK(service.VerifyGrant(committed));
    BOOST_CHECK(service.CheckLease(lease.id, lease.epoch).status == Status::ACTIVE);
    service.ConsumeGrant(committed.id, committed.GetHash());
    BOOST_CHECK(!service.VerifyGrant(committed));
    BOOST_CHECK(service.CheckLease(lease.id, lease.epoch).status == Status::CONSUMED);
}

BOOST_AUTO_TEST_CASE(ao_service_rejects_incoherent_checkpoint)
{
    const fs::path root{m_path_root / "ao-service-checkpoint"};
    TestContext context;
    ServiceConfig config = MakeServiceConfig(root, context);
    AOService service;
    BOOST_REQUIRE(service.Start(config, context.key_provider, MakeServiceClock()));
    service.CreateLease(/*ttl_seconds=*/200);
    service.Stop();

    {
        LevelDBCheckpoint checkpoint{config.checkpoint_path};
        CheckpointHead head;
        BOOST_REQUIRE(checkpoint.Read(head) == CheckpointReadResult::OK);
        BOOST_CHECK(checkpoint.Advance(head, CheckpointHead{head.sequence + 1, GetRandHash()}) ==
                    CheckpointResult::ADVANCED);
    }

    AOService restarted;
    BOOST_CHECK(!restarted.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK(restarted.State() == ServiceState::FROZEN);
    BOOST_CHECK_THROW(restarted.CreateLease(/*ttl_seconds=*/10), Error);
}

BOOST_AUTO_TEST_CASE(ao_service_rejects_corrupt_journal)
{
    const fs::path root{m_path_root / "ao-service-corrupt"};
    TestContext context;
    ServiceConfig config = MakeServiceConfig(root, context);
    AOService service;
    BOOST_REQUIRE(service.Start(config, context.key_provider, MakeServiceClock()));
    service.CreateLease(/*ttl_seconds=*/200);
    service.Stop();

    {
        CDBWrapper db{{.path = config.journal_path, .cache_bytes = 1 << 20, .obfuscate = false}};
        db.Write(std::string{"head"}, std::string{"corrupt"}, /*fSync=*/true);
    }

    AOService restarted;
    BOOST_CHECK(!restarted.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK(restarted.State() == ServiceState::FROZEN);
    BOOST_CHECK_THROW(restarted.CheckLease(GetRandHash(), 1), Error);
}

BOOST_AUTO_TEST_CASE(ao_service_refuses_second_writer)
{
    const fs::path root{m_path_root / "ao-service-writer"};
    TestContext context;
    ServiceConfig config = MakeServiceConfig(root, context);
    AOService first;
    BOOST_REQUIRE(first.Start(config, context.key_provider, MakeServiceClock()));

    AOService second;
    BOOST_CHECK(!second.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK(second.State() == ServiceState::ERROR);
    BOOST_CHECK(!second.LastError().empty());
    first.Stop();
}

BOOST_AUTO_TEST_CASE(ao_service_stops_and_closes_cleanly)
{
    const fs::path root{m_path_root / "ao-service-stop"};
    TestContext context;
    AOService service;
    BOOST_REQUIRE(service.Start(MakeServiceConfig(root, context), context.key_provider, MakeServiceClock()));
    service.Stop();
    BOOST_CHECK(service.State() == ServiceState::STOPPED);
    BOOST_CHECK_THROW(service.CreateLease(/*ttl_seconds=*/10), Error);
}

BOOST_AUTO_TEST_CASE(ao_service_restarts_from_coherent_persistent_state)
{
    const fs::path root{m_path_root / "ao-service-restart"};
    TestContext context;
    ServiceConfig config = MakeServiceConfig(root, context);
    Lease lease;
    {
        AOService service;
        BOOST_REQUIRE(service.Start(config, context.key_provider, MakeServiceClock()));
        lease = service.CreateLease(/*ttl_seconds=*/200);
        service.Stop();
    }

    AOService restarted;
    BOOST_REQUIRE(restarted.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK(restarted.State() == ServiceState::READY);
    BOOST_CHECK(restarted.CheckLease(lease.id, lease.epoch).status == Status::ACTIVE);
}

BOOST_AUTO_TEST_CASE(ao_service_freezes_after_restart_without_time_continuity)
{
    const fs::path root{m_path_root / "ao-service-time-restart"};
    TestContext context;
    ServiceConfig config = MakeServiceConfig(root, context);
    Lease lease;
    {
        AOService service;
        BOOST_REQUIRE(service.Start(config, context.key_provider, MakeServiceClock("before-restart")));
        lease = service.CreateLease(/*ttl_seconds=*/200);
        service.Stop();
    }

    AOService restarted;
    BOOST_CHECK(!restarted.Start(config, context.key_provider, MakeServiceClock("after-restart")));
    BOOST_CHECK(restarted.State() == ServiceState::FROZEN);
    BOOST_CHECK_THROW(restarted.CheckLease(lease.id, lease.epoch), Error);
    restarted.RecoverTimeUncertainty("operator-approved-local-recovery");
    BOOST_CHECK(restarted.State() == ServiceState::READY);
    BOOST_CHECK(restarted.CheckLease(lease.id, lease.epoch).status == Status::REVOKED);
}

BOOST_AUTO_TEST_CASE(ao_service_validates_storage_paths_and_limits)
{
    const fs::path root{m_path_root / "ao-service-paths"};
    TestContext context;
    ServiceConfig config = MakeServiceConfig(root, context);
    config.checkpoint_path = config.journal_path;
    AOService same_path;
    BOOST_CHECK(!same_path.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK(same_path.State() == ServiceState::ERROR);

    config = MakeServiceConfig(root / "nested", context);
    config.checkpoint_path = config.journal_path / "checkpoint";
    AOService overlapping;
    BOOST_CHECK(!overlapping.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK(overlapping.State() == ServiceState::ERROR);

    config = MakeServiceConfig(root / "ttl", context);
    AOService limited;
    BOOST_REQUIRE(limited.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK_THROW(limited.CreateLease(/*ttl_seconds=*/301), Error);
}

BOOST_AUTO_TEST_CASE(ao_service_maintenance_mode_blocks_mutations)
{
    const fs::path root{m_path_root / "ao-service-maintenance"};
    TestContext context;
    ServiceConfig config = MakeServiceConfig(root, context);
    config.mode = ServiceMode::MAINTENANCE;
    AOService service;
    BOOST_REQUIRE(service.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK(service.State() == ServiceState::READY);
    BOOST_CHECK_THROW(service.CreateLease(/*ttl_seconds=*/10), Error);
    BOOST_CHECK(service.State() == ServiceState::READY);
}

BOOST_AUTO_TEST_CASE(ao_service_refuses_sensitive_calls_while_frozen)
{
    const fs::path root{m_path_root / "ao-service-frozen-api"};
    TestContext context;
    ServiceConfig config = MakeServiceConfig(root, context);
    {
        AOService service;
        BOOST_REQUIRE(service.Start(config, context.key_provider, MakeServiceClock("initial-process")));
        service.CreateLease(/*ttl_seconds=*/100);
        service.Stop();
    }

    AOService frozen;
    BOOST_CHECK(!frozen.Start(config, context.key_provider, MakeServiceClock("new-process")));
    BOOST_CHECK(frozen.State() == ServiceState::FROZEN);
    BOOST_CHECK_THROW(frozen.CreateLease(/*ttl_seconds=*/10), Error);
    BOOST_CHECK_THROW(frozen.CheckLease(GetRandHash(), 1), Error);
    BOOST_CHECK_THROW(frozen.PrepareGrant(GetRandHash(), /*ttl_seconds=*/10), Error);
}

BOOST_AUTO_TEST_CASE(ao_service_errors_do_not_expose_private_key_material)
{
    const fs::path root{m_path_root / "ao-service-no-key-leak"};
    TestContext context;
    TestContext wrong_authority;
    ServiceConfig config = MakeServiceConfig(root, context);
    config.authority_key = wrong_authority.key.GetPubKey();
    AOService service;
    BOOST_CHECK(!service.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK(service.State() == ServiceState::ERROR);

    const std::string private_key_hex = HexStr(
        std::span{context.key.data(), static_cast<size_t>(context.key.size())});
    BOOST_CHECK(service.LastError().find(private_key_hex) == std::string::npos);
}

BOOST_AUTO_TEST_CASE(ao_service_serializes_simultaneous_lease_creation)
{
    const fs::path root{m_path_root / "ao-service-create-race"};
    TestContext context;
    AOService service;
    BOOST_REQUIRE(service.Start(MakeServiceConfig(root, context), context.key_provider, MakeServiceClock()));

    std::barrier start{3};
    std::atomic<int> created{0};
    std::atomic<int> rejected{0};
    std::atomic<bool> unexpected{false};
    const auto create = [&] {
        start.arrive_and_wait();
        try {
            service.CreateLease(/*ttl_seconds=*/100);
            ++created;
        } catch (const Error&) {
            ++rejected;
        } catch (...) {
            unexpected = true;
        }
    };
    std::thread first{create};
    std::thread second{create};
    start.arrive_and_wait();
    first.join();
    second.join();

    BOOST_CHECK_EQUAL(created.load(), 1);
    BOOST_CHECK_EQUAL(rejected.load(), 1);
    BOOST_CHECK(!unexpected.load());
    BOOST_CHECK(service.State() == ServiceState::READY);
}

BOOST_AUTO_TEST_CASE(ao_service_revocation_races_grant_commit)
{
    const fs::path root{m_path_root / "ao-service-commit-revoke-race"};
    TestContext context;
    AOService service;
    BOOST_REQUIRE(service.Start(MakeServiceConfig(root, context), context.key_provider, MakeServiceClock()));
    const Lease lease = service.CreateLease(/*ttl_seconds=*/200);
    const Grant prepared = service.PrepareGrant(GetRandHash(), /*ttl_seconds=*/100);

    std::barrier start{3};
    std::atomic<int> committed{0};
    std::atomic<int> rejected{0};
    std::atomic<bool> revoked{false};
    std::atomic<bool> unexpected{false};
    std::thread commit{[&] {
        start.arrive_and_wait();
        try {
            (void)service.CommitGrant(prepared);
            ++committed;
        } catch (const Error&) {
            ++rejected;
        } catch (...) {
            unexpected = true;
        }
    }};
    std::thread revoke{[&] {
        start.arrive_and_wait();
        try {
            service.BeginIntent(lease.id, lease.epoch);
            revoked = true;
        } catch (const Error&) {
            unexpected = true;
        } catch (...) {
            unexpected = true;
        }
    }};
    start.arrive_and_wait();
    commit.join();
    revoke.join();

    BOOST_CHECK(revoked.load());
    BOOST_CHECK_EQUAL(committed.load() + rejected.load(), 1);
    BOOST_CHECK(!unexpected.load());
    BOOST_CHECK(service.CheckLease(lease.id, lease.epoch).status == Status::REVOKED);
    if (committed.load() == 1) BOOST_CHECK(!service.VerifyGrant(prepared));
}

BOOST_AUTO_TEST_CASE(ao_service_verification_races_revocation)
{
    const fs::path root{m_path_root / "ao-service-verify-revoke-race"};
    TestContext context;
    AOService service;
    BOOST_REQUIRE(service.Start(MakeServiceConfig(root, context), context.key_provider, MakeServiceClock()));
    const Lease lease = service.CreateLease(/*ttl_seconds=*/200);
    const Grant grant = service.CommitGrant(service.PrepareGrant(GetRandHash(), /*ttl_seconds=*/100));

    std::barrier start{3};
    std::atomic<bool> verification_completed{false};
    std::atomic<bool> unexpected{false};
    std::thread verify{[&] {
        start.arrive_and_wait();
        try {
            (void)service.VerifyGrant(grant);
            verification_completed = true;
        } catch (...) {
            unexpected = true;
        }
    }};
    std::thread revoke{[&] {
        start.arrive_and_wait();
        try {
            service.BeginIntent(lease.id, lease.epoch);
        } catch (...) {
            unexpected = true;
        }
    }};
    start.arrive_and_wait();
    verify.join();
    revoke.join();

    BOOST_CHECK(verification_completed.load());
    BOOST_CHECK(!unexpected.load());
    BOOST_CHECK(service.CheckLease(lease.id, lease.epoch).status == Status::REVOKED);
    BOOST_CHECK(!service.VerifyGrant(grant));
}

BOOST_AUTO_TEST_CASE(ao_service_serializes_multiple_stops_and_rejects_later_calls)
{
    const fs::path root{m_path_root / "ao-service-multi-stop"};
    TestContext context;
    AOService service;
    BOOST_REQUIRE(service.Start(MakeServiceConfig(root, context), context.key_provider, MakeServiceClock()));

    constexpr int STOPPERS{4};
    std::barrier start{STOPPERS + 1};
    std::vector<std::thread> stoppers;
    std::atomic<bool> unexpected{false};
    stoppers.reserve(STOPPERS);
    for (int i = 0; i < STOPPERS; ++i) {
        stoppers.emplace_back([&] {
            start.arrive_and_wait();
            try {
                service.Stop();
            } catch (...) {
                unexpected = true;
            }
        });
    }
    start.arrive_and_wait();
    for (auto& stopper : stoppers) stopper.join();

    BOOST_CHECK(!unexpected.load());
    BOOST_CHECK(service.State() == ServiceState::STOPPED);
    BOOST_CHECK_THROW(service.CreateLease(/*ttl_seconds=*/10), Error);
    BOOST_CHECK_THROW(service.CheckLease(GetRandHash(), 1), Error);
}

BOOST_AUTO_TEST_CASE(ao_service_stop_waits_for_an_inflight_operation)
{
    const fs::path root{m_path_root / "ao-service-stop-inflight"};
    TestContext context;
    AOService service;
    auto clock = std::make_unique<BlockingClock>();
    BlockingClock* const blocking_clock = clock.get();
    BOOST_REQUIRE(service.Start(MakeServiceConfig(root, context), context.key_provider, std::move(clock)));

    blocking_clock->BlockNextCall();
    std::atomic<bool> created{false};
    std::atomic<bool> stopped{false};
    std::atomic<bool> unexpected{false};
    std::thread operation{[&] {
        try {
            (void)service.CreateLease(/*ttl_seconds=*/100);
            created = true;
        } catch (const Error&) {
        } catch (...) {
            unexpected = true;
        }
    }};
    blocking_clock->WaitUntilBlocked();

    std::latch stop_started{1};
    std::thread stop{[&] {
        stop_started.count_down();
        try {
            service.Stop();
            stopped = true;
        } catch (...) {
            unexpected = true;
        }
    }};
    stop_started.wait();
    blocking_clock->Release();
    operation.join();
    stop.join();

    BOOST_CHECK(created.load());
    BOOST_CHECK(stopped.load());
    BOOST_CHECK(!unexpected.load());
    BOOST_CHECK(service.State() == ServiceState::STOPPED);
    BOOST_CHECK_THROW(service.CreateLease(/*ttl_seconds=*/10), Error);
}

BOOST_AUTO_TEST_CASE(ao_service_allows_only_one_concurrent_consumption)
{
    const fs::path root{m_path_root / "ao-service-consume-race"};
    TestContext context;
    AOService service;
    BOOST_REQUIRE(service.Start(MakeServiceConfig(root, context), context.key_provider, MakeServiceClock()));
    service.CreateLease(/*ttl_seconds=*/200);
    const Grant grant = service.CommitGrant(service.PrepareGrant(GetRandHash(), /*ttl_seconds=*/100));

    std::barrier start{3};
    std::atomic<int> consumed{0};
    std::atomic<int> rejected{0};
    std::atomic<bool> unexpected{false};
    const auto consume = [&] {
        start.arrive_and_wait();
        try {
            service.ConsumeGrant(grant.id, grant.GetHash());
            ++consumed;
        } catch (const Error&) {
            ++rejected;
        } catch (...) {
            unexpected = true;
        }
    };
    std::thread first{consume};
    std::thread second{consume};
    start.arrive_and_wait();
    first.join();
    second.join();

    BOOST_CHECK_EQUAL(consumed.load(), 1);
    BOOST_CHECK_EQUAL(rejected.load(), 1);
    BOOST_CHECK(!unexpected.load());
    BOOST_CHECK(!service.VerifyGrant(grant));
}

BOOST_AUTO_TEST_CASE(ao_service_does_not_restore_consumed_grant_after_restart)
{
    const fs::path root{m_path_root / "ao-service-consumed-restart"};
    TestContext context;
    ServiceConfig config = MakeServiceConfig(root, context);
    Grant grant;
    {
        AOService service;
        BOOST_REQUIRE(service.Start(config, context.key_provider, MakeServiceClock()));
        service.CreateLease(/*ttl_seconds=*/200);
        grant = service.CommitGrant(service.PrepareGrant(GetRandHash(), /*ttl_seconds=*/100));
        service.ConsumeGrant(grant.id, grant.GetHash());
        service.Stop();
    }

    AOService restarted;
    BOOST_REQUIRE(restarted.Start(config, context.key_provider, MakeServiceClock()));
    BOOST_CHECK(!restarted.VerifyGrant(grant));
    BOOST_CHECK_THROW(restarted.ConsumeGrant(grant.id, grant.GetHash()), Error);
}

BOOST_AUTO_TEST_CASE(key_provider_signs_grants_with_a_generation_reference)
{
    const fs::path path{m_path_root / "key-provider-signature"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, context.key_provider};

    authority.CreateLease(/*ttl_seconds=*/200);
    const Grant grant = authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/100);
    BOOST_CHECK_EQUAL(grant.key_id, "authority");
    BOOST_CHECK_EQUAL(grant.key_generation, 1U);
    BOOST_CHECK(VerifyGrantSignature(grant, context.network, context.genesis,
                                     context.key.GetPubKey()));
}

BOOST_AUTO_TEST_CASE(key_provider_unavailability_blocks_grant_preparation)
{
    const fs::path path{m_path_root / "key-provider-unavailable"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    SwitchableKeyProvider provider{context.key_provider};
    Sequencer sequencer{path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, provider};
    authority.CreateLease(/*ttl_seconds=*/200);
    const uint64_t before = sequencer.GetHead().sequence;

    provider.SetAvailable(false);
    try {
        (void)authority.PrepareGrant(GetRandHash(), /*ttl_seconds=*/100);
        BOOST_FAIL("grant preparation unexpectedly succeeded without a key provider");
    } catch (const Error& error) {
        BOOST_CHECK(error.Code() == ErrorCode::KEY_PROVIDER_UNAVAILABLE);
    }
    BOOST_CHECK_EQUAL(sequencer.GetHead().sequence, before);
}

BOOST_AUTO_TEST_CASE(key_rotation_rejects_an_unknown_generation)
{
    const fs::path path{m_path_root / "key-provider-unknown-generation"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, context.key_provider};
    const uint64_t before = sequencer.GetHead().sequence;

    try {
        authority.RotateKey("authority", 2);
        BOOST_FAIL("rotation unexpectedly accepted a key absent from the provider");
    } catch (const Error& error) {
        BOOST_CHECK(error.Code() == ErrorCode::KEY_UNKNOWN);
    }
    BOOST_CHECK_EQUAL(sequencer.GetHead().sequence, before);
}

BOOST_AUTO_TEST_CASE(key_rotation_and_revocation_are_journaled_and_enforced)
{
    const fs::path path{m_path_root / "key-provider-rotation-revocation"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, context.key_provider};

    const Lease first_lease = authority.CreateLease(/*ttl_seconds=*/300);
    const Grant old_grant = authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/200);
    CKey next_key;
    next_key.MakeNewKey(true);
    context.key_provider.AddKey("authority", 2, std::move(next_key), false);

    authority.RotateKey("authority", 2);
    BOOST_CHECK_EQUAL(context.key_provider.ActiveKey()->generation, 2U);
    BOOST_CHECK(sequencer.VerifyGrant(old_grant));
    authority.RevokeKey("authority", 1);
    BOOST_CHECK(!sequencer.VerifyGrant(old_grant));
    BOOST_CHECK(!context.key_provider.LookupKey("authority", 1).has_value());

    sequencer.BeginIntent(first_lease.id, first_lease.epoch);
    authority.CreateLease(/*ttl_seconds=*/200);
    const Grant new_grant = authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/100);
    BOOST_CHECK_EQUAL(new_grant.key_generation, 2U);
    BOOST_CHECK(sequencer.VerifyGrant(new_grant));
}

BOOST_AUTO_TEST_CASE(old_grant_generation_cannot_be_committed_after_rotation_restart)
{
    const fs::path path{m_path_root / "key-provider-old-generation-restart"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Grant old_prepared;
    CKey next_key;
    next_key.MakeNewKey(true);
    context.key_provider.AddKey("authority", 2, std::move(next_key), false);
    {
        Sequencer sequencer{path, context.network, context.genesis,
                            context.key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        authority.CreateLease(/*ttl_seconds=*/300);
        old_prepared = authority.PrepareGrant(GetRandHash(), /*ttl_seconds=*/200);
        authority.RotateKey("authority", 2);
    }

    Sequencer restarted{path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, clock};
    LocalCKeyProvider stale_provider;
    stale_provider.AddKey("authority", 1, CKey{context.key}, true);
    BOOST_CHECK_THROW((Authority{restarted, stale_provider}), Error);
    Authority authority{restarted, context.key_provider};
    BOOST_CHECK_EQUAL(restarted.CurrentKey().generation, 2U);
    try {
        (void)authority.CommitGrant(old_prepared);
        BOOST_FAIL("old generation grant unexpectedly committed after replay");
    } catch (const Error& error) {
        BOOST_CHECK(error.Code() == ErrorCode::KEY_GENERATION);
    }
    BOOST_CHECK(!context.key_provider.ActivateKey("authority", 1));
}

BOOST_AUTO_TEST_CASE(key_rotation_is_recovered_after_restart)
{
    const fs::path path{m_path_root / "key-provider-rotation-restart"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    CKey next_key;
    next_key.MakeNewKey(true);
    context.key_provider.AddKey("authority", 2, std::move(next_key), false);
    {
        Sequencer sequencer{path, context.network, context.genesis,
                            context.key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        authority.RotateKey("authority", 2);
    }

    Sequencer restarted{path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, clock};
    Authority authority{restarted, context.key_provider};
    BOOST_CHECK(authority.IsReady());
    BOOST_CHECK_EQUAL(restarted.CurrentKey().generation, 2U);
}

BOOST_AUTO_TEST_CASE(revoked_key_grant_stays_invalid_after_restart)
{
    const fs::path path{m_path_root / "key-provider-revoked-restart"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Grant revoked_grant;
    CKey next_key;
    next_key.MakeNewKey(true);
    context.key_provider.AddKey("authority", 2, std::move(next_key), false);
    {
        Sequencer sequencer{path, context.network, context.genesis,
                            context.key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, context.key_provider};
        authority.CreateLease(/*ttl_seconds=*/300);
        revoked_grant = authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/200);
        authority.RotateKey("authority", 2);
        authority.RevokeKey("authority", 1);
    }

    Sequencer restarted{path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, clock};
    BOOST_CHECK(!restarted.VerifyGrant(revoked_grant));
    BOOST_CHECK_EQUAL(restarted.CurrentKey().generation, 2U);
}

BOOST_AUTO_TEST_CASE(revoked_key_cannot_sign_or_authorize_its_existing_grant)
{
    const fs::path path{m_path_root / "key-provider-revoked-grant"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, clock};
    Authority authority{sequencer, context.key_provider};
    authority.CreateLease(/*ttl_seconds=*/300);
    const Grant old_grant = authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/200);
    CKey next_key;
    next_key.MakeNewKey(true);
    context.key_provider.AddKey("authority", 2, std::move(next_key), false);
    authority.RotateKey("authority", 2);
    authority.RevokeKey("authority", 1);

    std::vector<unsigned char> signature;
    BOOST_CHECK(!context.key_provider.Sign("authority", 1, old_grant.GetHash(), signature));
    BOOST_CHECK(!sequencer.VerifyGrant(old_grant));
}

BOOST_AUTO_TEST_CASE(key_provider_errors_do_not_expose_private_material)
{
    const fs::path path{m_path_root / "key-provider-no-secret-leak"};
    TestCheckpoint checkpoint;
    TestContext context;
    TestClock clock;
    Sequencer sequencer{path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, clock};
    const std::string private_key_hex = HexStr(
        std::span{context.key.data(), static_cast<size_t>(context.key.size())});
    SwitchableKeyProvider provider{context.key_provider};
    Authority authority{sequencer, provider};
    authority.CreateLease(/*ttl_seconds=*/200);
    const Grant prepared = authority.PrepareGrant(GetRandHash(), /*ttl_seconds=*/100);
    provider.SetSignError(private_key_hex);

    try {
        (void)authority.CommitGrant(prepared);
        BOOST_FAIL("provider signing error unexpectedly succeeded");
    } catch (const Error& error) {
        BOOST_CHECK(std::string{error.what()}.find(private_key_hex) == std::string::npos);
    }

    try {
        authority.RotateKey("missing-key", 1);
        BOOST_FAIL("unknown key rotation unexpectedly succeeded");
    } catch (const Error& error) {
        BOOST_CHECK(std::string{error.what()}.find(private_key_hex) == std::string::npos);
    }
}

BOOST_AUTO_TEST_CASE(journal_v1_migration_preserves_history_and_terminal_states)
{
    const fs::path root{m_path_root / "migration-v1-valid"};
    TestContext context;
    LegacyJournalFixture fixture = MakeLegacyJournal(root / "source", context);
    const fs::path destination{root / "destination"};
    const KeyReference initial_key{"authority", 1, context.key.GetPubKey()};
    JournalMigrationOptions options{
        fixture.journal, fixture.checkpoint, destination,
        context.network, context.genesis, initial_key};
    TestClock clock{"legacy-process"};
    clock.SetTime(281, 281'000);

    MigrateJournalV1ToV2(options, clock);
    {
        LevelDBCheckpoint checkpoint{destination / "checkpoint"};
        Sequencer migrated{destination / "journal", context.network,
                           context.genesis, initial_key, checkpoint, clock};
        BOOST_CHECK(!migrated.IsFrozen());
        BOOST_CHECK_EQUAL(migrated.GetHead().sequence, fixture.event_count);
        BOOST_CHECK(migrated.CheckLease(fixture.consumed_lease.id,
                                        fixture.consumed_lease.epoch).status == Status::CONSUMED);
        BOOST_CHECK(migrated.CheckLease(fixture.revoked_lease.id,
                                        fixture.revoked_lease.epoch).status == Status::REVOKED);
        BOOST_CHECK(migrated.CheckLease(fixture.expired_lease.id,
                                        fixture.expired_lease.epoch).status == Status::EXPIRED);
        BOOST_CHECK(migrated.CheckLease(fixture.active_lease.id,
                                        fixture.active_lease.epoch).status == Status::ACTIVE);
        Grant consumed_grant;
        consumed_grant.id = fixture.consumed_grant_id;
        Grant expired_grant;
        expired_grant.id = fixture.expired_grant_id;
        BOOST_CHECK(!migrated.VerifyGrant(consumed_grant));
        BOOST_CHECK(!migrated.VerifyGrant(expired_grant));
        BOOST_CHECK_EQUAL(migrated.GetHead().sequence, fixture.event_count + 4);
    }

    Grant preserved_signature;
    preserved_signature.id = fixture.signed_grant.id;
    preserved_signature.request_id = fixture.signed_grant.request_id;
    preserved_signature.nonce = fixture.signed_grant.nonce;
    preserved_signature.lease_id = fixture.signed_grant.lease_id;
    preserved_signature.epoch = fixture.signed_grant.epoch;
    preserved_signature.issued_sequence = fixture.signed_grant.issued_sequence;
    preserved_signature.key_id = "authority";
    preserved_signature.key_generation = 1;
    preserved_signature.signature_version = 1;
    preserved_signature.expires_at = fixture.signed_grant.expires_at;
    preserved_signature.expires_monotonic_milliseconds =
        fixture.signed_grant.expires_monotonic_milliseconds;
    preserved_signature.process_epoch = fixture.signed_grant.process_epoch;
    preserved_signature.network = fixture.signed_grant.network;
    preserved_signature.genesis = fixture.signed_grant.genesis;
    preserved_signature.signer = fixture.signed_grant.signer;
    preserved_signature.signature = fixture.signed_grant.signature;
    BOOST_CHECK(VerifyGrantSignature(preserved_signature, context.network,
                                     context.genesis, context.key.GetPubKey()));

    BOOST_CHECK_THROW(MigrateJournalV1ToV2(options, clock), Error);
    LevelDBCheckpoint checkpoint{destination / "checkpoint"};
    CheckpointHead output_head;
    BOOST_CHECK(checkpoint.Read(output_head) == CheckpointReadResult::OK);
    BOOST_CHECK_EQUAL(output_head.sequence, fixture.event_count + 4);
}

BOOST_AUTO_TEST_CASE(journal_v1_migration_does_not_alter_source)
{
    const fs::path root{m_path_root / "migration-v1-source-preserved"};
    TestContext context;
    LegacyJournalFixture fixture = MakeLegacyJournal(root / "source", context);
    const uint256 source_before = LegacyJournalSnapshot(fixture);
    const fs::path destination{root / "destination"};
    JournalMigrationOptions options{
        fixture.journal, fixture.checkpoint, destination, context.network,
        context.genesis, KeyReference{"authority", 1, context.key.GetPubKey()}};
    TestClock clock{"legacy-process"};
    clock.SetTime(281, 281'000);

    MigrateJournalV1ToV2(options, clock);

    BOOST_CHECK(LegacyJournalSnapshot(fixture) == source_before);
}

BOOST_AUTO_TEST_CASE(journal_v1_migration_rejects_corruption_without_output)
{
    const fs::path root{m_path_root / "migration-v1-corrupt"};
    TestContext context;
    LegacyJournalFixture fixture = MakeLegacyJournal(root / "source", context);
    {
        CDBWrapper database{
            DBParams{.path = fixture.journal, .cache_bytes = 1 << 20, .obfuscate = false}};
        LegacyEventV1Test event;
        const auto read = database.TryRead(std::string{"event:00000000000000000002"}, event);
        BOOST_REQUIRE(read.has_value());
        BOOST_REQUIRE(read.value());
        event.grant.nonce = GetRandHash();
        database.Write(std::string{"event:00000000000000000002"}, event, /*fSync=*/true);
    }
    const fs::path destination{root / "destination"};
    JournalMigrationOptions options{
        fixture.journal, fixture.checkpoint, destination, context.network,
        context.genesis, KeyReference{"authority", 1, context.key.GetPubKey()}};
    TestClock clock{"legacy-process"};
    BOOST_CHECK_THROW(MigrateJournalV1ToV2(options, clock), Error);
    BOOST_CHECK(!fs::exists(destination));
}

BOOST_AUTO_TEST_CASE(journal_v1_migration_rejects_unknown_event_types)
{
    const fs::path root{m_path_root / "migration-v1-unknown-event"};
    TestContext context;
    LegacyJournalFixture fixture =
        MakeLegacyJournal(root / "source", context, /*invalid_signature=*/false,
                          /*unknown_event=*/true);
    JournalMigrationOptions options{
        fixture.journal, fixture.checkpoint, root / "destination", context.network,
        context.genesis, KeyReference{"authority", 1, context.key.GetPubKey()}};
    TestClock clock{"legacy-process"};
    BOOST_CHECK_THROW(MigrateJournalV1ToV2(options, clock), Error);
}

BOOST_AUTO_TEST_CASE(journal_v1_migration_rejects_invalid_signatures)
{
    const fs::path root{m_path_root / "migration-v1-invalid-signature"};
    TestContext context;
    LegacyJournalFixture fixture =
        MakeLegacyJournal(root / "source", context, /*invalid_signature=*/true);
    const fs::path destination{root / "destination"};
    JournalMigrationOptions options{
        fixture.journal, fixture.checkpoint, destination, context.network,
        context.genesis, KeyReference{"authority", 1, context.key.GetPubKey()}};
    TestClock clock{"legacy-process"};
    clock.SetTime(281, 281'000);
    BOOST_CHECK_THROW(MigrateJournalV1ToV2(options, clock), Error);

    LevelDBCheckpoint checkpoint{destination / "checkpoint"};
    CheckpointHead head;
    BOOST_CHECK(checkpoint.Read(head) == CheckpointReadResult::EMPTY);
    CDBWrapper journal{
        DBParams{.path = destination / "journal", .cache_bytes = 1 << 20, .obfuscate = false}};
    LegacyJournalHeadTest output_head;
    const auto read = journal.TryRead(std::string{"head"}, output_head);
    BOOST_REQUIRE(read.has_value());
    BOOST_CHECK(!read.value());
}

BOOST_AUTO_TEST_CASE(journal_v1_migration_resumes_after_journal_checkpoint_gap)
{
    const fs::path root{m_path_root / "migration-v1-resume"};
    TestContext context;
    LegacyJournalFixture fixture = MakeLegacyJournal(root / "source", context);
    const fs::path destination{root / "destination"};
    JournalMigrationOptions options{
        fixture.journal, fixture.checkpoint, destination, context.network,
        context.genesis, KeyReference{"authority", 1, context.key.GetPubKey()}};
    TestClock clock{"legacy-process"};
    clock.SetTime(281, 281'000);
    bool interrupted{false};
    BOOST_CHECK_THROW(
        MigrateJournalV1ToV2(options, clock,
                             [&interrupted](MigrationPoint point, uint64_t sequence) {
                                 if (!interrupted && point == MigrationPoint::AFTER_JOURNAL_COMMIT &&
                                     sequence == 1) {
                                     interrupted = true;
                                     throw std::runtime_error{"simulated migration interruption"};
                                 }
                             }),
        std::runtime_error);
    BOOST_CHECK(interrupted);

    {
        LevelDBCheckpoint checkpoint{destination / "checkpoint"};
        CheckpointHead head;
        BOOST_CHECK(checkpoint.Read(head) == CheckpointReadResult::EMPTY);
        CDBWrapper journal{
            DBParams{.path = destination / "journal", .cache_bytes = 1 << 20, .obfuscate = false}};
        LegacyJournalHeadTest journal_head;
        const auto read = journal.TryRead(std::string{"head"}, journal_head);
        BOOST_REQUIRE(read.has_value());
        BOOST_REQUIRE(read.value());
        BOOST_CHECK_EQUAL(journal_head.sequence, 1U);
    }

    MigrateJournalV1ToV2(options, clock);
    LevelDBCheckpoint checkpoint{destination / "checkpoint"};
    Sequencer migrated{destination / "journal", context.network, context.genesis,
                       KeyReference{"authority", 1, context.key.GetPubKey()},
                       checkpoint, clock};
    BOOST_CHECK(!migrated.IsFrozen());
    BOOST_CHECK_EQUAL(migrated.GetHead().sequence, fixture.event_count);
}

#ifndef _WIN32
BOOST_AUTO_TEST_CASE(ao_service_recovers_terminal_state_after_real_sigkill)
{
    const fs::path root{m_path_root / "ao-service-real-sigkill"};
    const fs::path journal_path{root / "journal"};
    const fs::path checkpoint_path{root / "checkpoint"};
    BOOST_REQUIRE(!fs::exists(root));
    TestContext context;
    int descriptors[2];
    BOOST_REQUIRE_EQUAL(::pipe(descriptors), 0);
    FileDescriptor read_end{descriptors[0]};
    FileDescriptor write_end{descriptors[1]};

    const pid_t child_pid = ::fork();
    if (child_pid == 0) {
        read_end.Close();
        CrashRecord record;
        try {
            LevelDBCheckpoint checkpoint{checkpoint_path};
            TestClock clock{"sigkill-child-epoch"};
            Sequencer sequencer{journal_path, context.network, context.genesis,
                                context.key.GetPubKey(), checkpoint, clock};
            Authority authority{sequencer, context.key_provider};
            const Lease consumed = authority.CreateLease(/*ttl_seconds=*/300);
            const Grant grant = authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/200);
            sequencer.ConsumeGrant(grant.id, grant.GetHash());
            const Lease revoked = authority.CreateLease(/*ttl_seconds=*/300);
            sequencer.BeginIntent(revoked.id, revoked.epoch);
            const CheckpointHead head = sequencer.GetHead();

            record.sequence = head.sequence;
            record.consumed_epoch = consumed.epoch;
            record.revoked_epoch = revoked.epoch;
            CopyHash(record.consumed_lease_id, consumed.id);
            CopyHash(record.revoked_lease_id, revoked.id);
            CopyHash(record.grant_id, grant.id);
            CopyHash(record.grant_hash, grant.GetHash());
            CopyHash(record.head_hash, head.hash);
            record.result = 0;
        } catch (...) {
            record.result = 1;
        }
        if (!WriteAll(write_end.Get(), &record, sizeof(record))) _exit(2);
        write_end.Close();
        for (;;) ::pause();
    }

    BOOST_REQUIRE(child_pid > 0);
    write_end.Close();
    ChildProcess child{child_pid};
    CrashRecord record;
    BOOST_REQUIRE(ReadAll(read_end.Get(), &record, sizeof(record)));
    read_end.Close();
    BOOST_REQUIRE_EQUAL(record.result, 0);

    int wait_status{0};
    BOOST_REQUIRE(child.KillAndWait(wait_status));
    BOOST_REQUIRE(WIFSIGNALED(wait_status));
    BOOST_CHECK_EQUAL(WTERMSIG(wait_status), SIGKILL);

    const auto consumed_id = uint256::FromHex(record.consumed_lease_id);
    const auto revoked_id = uint256::FromHex(record.revoked_lease_id);
    const auto grant_id = uint256::FromHex(record.grant_id);
    const auto grant_hash = uint256::FromHex(record.grant_hash);
    const auto child_hash = uint256::FromHex(record.head_hash);
    BOOST_REQUIRE(consumed_id.has_value());
    BOOST_REQUIRE(revoked_id.has_value());
    BOOST_REQUIRE(grant_id.has_value());
    BOOST_REQUIRE(grant_hash.has_value());
    BOOST_REQUIRE(child_hash.has_value());

    LevelDBCheckpoint checkpoint{checkpoint_path};
    CheckpointHead stored_checkpoint;
    BOOST_REQUIRE(checkpoint.Read(stored_checkpoint) == CheckpointReadResult::OK);
    BOOST_CHECK_EQUAL(stored_checkpoint.sequence, record.sequence);
    BOOST_CHECK(stored_checkpoint.hash == *child_hash);

    TestClock recovery_clock{"sigkill-recovery-epoch"};
    Sequencer recovered{journal_path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, recovery_clock};
    BOOST_CHECK(recovered.IsFrozen());
    recovered.RecoverTimeUncertainty("verified-sigkill-recovery");
    const CheckpointHead recovered_head = recovered.GetHead();
    BOOST_CHECK_EQUAL(recovered_head.sequence, record.sequence + 1);
    BOOST_CHECK(recovered_head.hash != *child_hash);

    BOOST_CHECK(recovered.CheckLease(*consumed_id, record.consumed_epoch).status == Status::CONSUMED);
    BOOST_CHECK(recovered.CheckLease(*revoked_id, record.revoked_epoch).status == Status::REVOKED);
    BOOST_CHECK_THROW(recovered.ConsumeGrant(*grant_id, *grant_hash), Error);
}

BOOST_AUTO_TEST_CASE(ao_service_sigkill_between_journal_and_checkpoint_fails_closed)
{
    const fs::path root{m_path_root / "ao-service-sigkill-checkpoint-gap"};
    const fs::path journal_path{root / "journal"};
    const fs::path checkpoint_path{root / "checkpoint"};
    BOOST_REQUIRE(!fs::exists(root));
    TestContext context;
    int descriptors[2];
    BOOST_REQUIRE_EQUAL(::pipe(descriptors), 0);
    FileDescriptor read_end{descriptors[0]};
    FileDescriptor write_end{descriptors[1]};

    const pid_t child_pid = ::fork();
    if (child_pid == 0) {
        read_end.Close();
        PauseBeforeCheckpoint checkpoint{write_end.Get()};
        TestClock clock{"checkpoint-gap-child"};
        try {
            Sequencer sequencer{journal_path, context.network, context.genesis,
                                context.key.GetPubKey(), checkpoint, clock};
            (void)sequencer.CreateLease(/*ttl_seconds=*/100);
        } catch (...) {
            _exit(3);
        }
        _exit(4);
    }

    BOOST_REQUIRE(child_pid > 0);
    write_end.Close();
    ChildProcess child{child_pid};
    HeadSignal signal;
    BOOST_REQUIRE(ReadAll(read_end.Get(), &signal, sizeof(signal)));
    read_end.Close();

    int wait_status{0};
    BOOST_REQUIRE(child.KillAndWait(wait_status));
    BOOST_REQUIRE(WIFSIGNALED(wait_status));
    BOOST_CHECK_EQUAL(WTERMSIG(wait_status), SIGKILL);

    const auto signaled_hash = uint256::FromHex(signal.hash);
    BOOST_REQUIRE(signaled_hash.has_value());
    {
        CDBWrapper journal{DBParams{.path = journal_path, .cache_bytes = 1 << 20, .obfuscate = false}};
        PersistedJournalHead persisted;
        const auto read_head = journal.TryRead(std::string{"head"}, persisted);
        BOOST_REQUIRE(read_head.has_value());
        BOOST_REQUIRE(read_head.value());
        BOOST_CHECK_EQUAL(persisted.sequence, signal.sequence);
        BOOST_CHECK(persisted.hash == *signaled_hash);
        BOOST_CHECK(journal.Exists(std::string{"event:00000000000000000001"}));
    }

    LevelDBCheckpoint checkpoint{checkpoint_path};
    CheckpointHead stored_checkpoint;
    BOOST_CHECK(checkpoint.Read(stored_checkpoint) == CheckpointReadResult::EMPTY);
    TestClock recovery_clock{"checkpoint-gap-recovery"};
    Sequencer recovered{journal_path, context.network, context.genesis,
                        context.key.GetPubKey(), checkpoint, recovery_clock};
    BOOST_CHECK(recovered.IsFrozen());
    BOOST_CHECK_THROW(recovered.CheckLease(uint256{1}, 1), Error);
    BOOST_CHECK_THROW(recovered.RecoverTimeUncertainty("must-remain-frozen"), Error);
    BOOST_CHECK(checkpoint.Read(stored_checkpoint) == CheckpointReadResult::EMPTY);
}
#endif

BOOST_AUTO_TEST_SUITE_END()
