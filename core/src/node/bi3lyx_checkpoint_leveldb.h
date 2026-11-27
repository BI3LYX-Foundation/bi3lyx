// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#ifndef BITCOIN_NODE_BI3LYX_CHECKPOINT_LEVELDB_H
#define BITCOIN_NODE_BI3LYX_CHECKPOINT_LEVELDB_H

#include <node/bi3lyx_lease.h>

#include <memory>

namespace bi3lyx::lease {

/**
 * Durable LevelDB adapter for the independent checkpoint interface.
 *
 * This adapter provides local persistence and atomic compare-and-swap only.
 * The caller must place its database on independently controlled,
 * rollback-protected storage; using the same host and backup domain as O does
 * not provide anti-rollback independence.
 */
class LevelDBCheckpoint final : public Checkpoint
{
public:
    explicit LevelDBCheckpoint(const fs::path& database);
    ~LevelDBCheckpoint() override;
    LevelDBCheckpoint(const LevelDBCheckpoint&) = delete;
    LevelDBCheckpoint& operator=(const LevelDBCheckpoint&) = delete;

    CheckpointReadResult Read(CheckpointHead& head) noexcept override;
    CheckpointResult Advance(const CheckpointHead& expected,
                             const CheckpointHead& next) noexcept override;

private:
    struct Impl;
    std::unique_ptr<Impl> m_impl;
};

} // namespace bi3lyx::lease

#endif // BITCOIN_NODE_BI3LYX_CHECKPOINT_LEVELDB_H
