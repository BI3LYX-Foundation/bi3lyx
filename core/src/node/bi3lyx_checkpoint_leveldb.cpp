// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_checkpoint_leveldb.h>

#include <dbwrapper.h>
#include <hash.h>

#include <limits>
#include <mutex>
#include <stdexcept>
#include <string>
#include <utility>

namespace bi3lyx::lease {
namespace {

constexpr const char* CHECKPOINT_KEY{"head"};

struct StoredCheckpoint {
    CheckpointHead head;
    uint256 checksum;

    SERIALIZE_METHODS(StoredCheckpoint, obj) { READWRITE(obj.head, obj.checksum); }
};

uint256 Checksum(const CheckpointHead& head)
{
    HashWriter writer{TaggedHash("BI3LYX/IndependentCheckpointRecord/v1")};
    writer << head.sequence << head.hash;
    return writer.GetHash();
}

bool IsValid(const StoredCheckpoint& record)
{
    return record.checksum == Checksum(record.head) &&
           ((record.head.sequence == 0 && record.head.hash.IsNull()) ||
            (record.head.sequence != 0 && !record.head.hash.IsNull()));
}

} // namespace

struct LevelDBCheckpoint::Impl {
    CDBWrapper db;
    std::mutex mutex;

    explicit Impl(const fs::path& database)
        : db{DBParams{.path = database, .cache_bytes = 1 << 20, .obfuscate = false}}
    {
    }

    CheckpointReadResult ReadHead(CheckpointHead& head)
    {
        StoredCheckpoint record;
        const auto result = db.TryRead(std::string{CHECKPOINT_KEY}, record);
        if (!result.has_value()) return CheckpointReadResult::UNAVAILABLE;
        if (!result.value()) {
            head = {};
            return CheckpointReadResult::EMPTY;
        }
        if (!IsValid(record)) return CheckpointReadResult::UNAVAILABLE;
        head = record.head;
        return CheckpointReadResult::OK;
    }
};

LevelDBCheckpoint::LevelDBCheckpoint(const fs::path& database)
{
    if (database.empty()) throw std::invalid_argument{"checkpoint database path is empty"};
    m_impl = std::make_unique<Impl>(database);
}

LevelDBCheckpoint::~LevelDBCheckpoint() = default;

CheckpointReadResult LevelDBCheckpoint::Read(CheckpointHead& head) noexcept
{
    try {
        std::lock_guard lock{m_impl->mutex};
        return m_impl->ReadHead(head);
    } catch (const std::exception&) {
        return CheckpointReadResult::UNAVAILABLE;
    }
}

CheckpointResult LevelDBCheckpoint::Advance(const CheckpointHead& expected,
                                            const CheckpointHead& next) noexcept
{
    try {
        std::lock_guard lock{m_impl->mutex};
        CheckpointHead current;
        const CheckpointReadResult read_result = m_impl->ReadHead(current);
        if (read_result == CheckpointReadResult::UNAVAILABLE) return CheckpointResult::UNAVAILABLE;
        if (current != expected) return CheckpointResult::CONFLICT;
        if (expected.sequence == std::numeric_limits<uint64_t>::max() ||
            next.sequence != expected.sequence + 1 || next.hash.IsNull() ||
            next.hash == expected.hash) {
            return CheckpointResult::CONFLICT;
        }

        StoredCheckpoint record{next, Checksum(next)};
        CDBBatch batch{m_impl->db};
        batch.Write(std::string{CHECKPOINT_KEY}, record);
        m_impl->db.WriteBatch(batch, /*fSync=*/true);
        return CheckpointResult::ADVANCED;
    } catch (const std::exception&) {
        return CheckpointResult::UNAVAILABLE;
    }
}

} // namespace bi3lyx::lease
