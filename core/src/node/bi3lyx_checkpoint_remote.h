// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#ifndef BITCOIN_NODE_BI3LYX_CHECKPOINT_REMOTE_H
#define BITCOIN_NODE_BI3LYX_CHECKPOINT_REMOTE_H

#include <node/bi3lyx_lease.h>

#include <atomic>
#include <chrono>
#include <cstdint>
#include <memory>
#include <string>

namespace bi3lyx::lease {

struct RemoteCheckpointClientConfig {
    std::string host;
    uint16_t port{0};
    std::string expected_server_name;
    std::string network;
    uint256 genesis{};
    fs::path ca_certificate;
    fs::path client_certificate;
    fs::path client_private_key;
    std::chrono::milliseconds timeout{3000};
};

class RemoteCheckpoint final : public Checkpoint
{
public:
    explicit RemoteCheckpoint(RemoteCheckpointClientConfig config);
    ~RemoteCheckpoint() override;
    RemoteCheckpoint(const RemoteCheckpoint&) = delete;
    RemoteCheckpoint& operator=(const RemoteCheckpoint&) = delete;

    CheckpointReadResult Read(CheckpointHead& head) noexcept override;
    CheckpointResult Advance(const CheckpointHead& expected,
                             const CheckpointHead& next) noexcept override;

private:
    struct Impl;
    std::unique_ptr<Impl> m_impl;
};

struct RemoteCheckpointServerConfig {
    std::string bind_address{"127.0.0.1"};
    uint16_t port{0};
    std::string network;
    uint256 genesis{};
    fs::path database_path;
    fs::path ca_certificate;
    fs::path server_certificate;
    fs::path server_private_key;
    std::string authorized_client_sha256;
};

class RemoteCheckpointServer
{
public:
    explicit RemoteCheckpointServer(RemoteCheckpointServerConfig config);
    ~RemoteCheckpointServer();
    RemoteCheckpointServer(const RemoteCheckpointServer&) = delete;
    RemoteCheckpointServer& operator=(const RemoteCheckpointServer&) = delete;

    uint16_t Port() const noexcept;
    void Run();
    void Stop() noexcept;

private:
    struct Impl;
    std::unique_ptr<Impl> m_impl;
};

} // namespace bi3lyx::lease

#endif // BITCOIN_NODE_BI3LYX_CHECKPOINT_REMOTE_H
