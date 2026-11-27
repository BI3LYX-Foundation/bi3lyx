// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#ifndef BITCOIN_NODE_BI3LYX_GENESIS_BOOTSTRAP_H
#define BITCOIN_NODE_BI3LYX_GENESIS_BOOTSTRAP_H

#include <node/bi3lyx_checkpoint_remote.h>

#include <mutex>
#include <string>
#include <string_view>

namespace bi3lyx::bootstrap {

struct GenesisBootstrapState {
    std::string network;
    uint256 genesis;
    int tip_height{-1};
    uint256 tip_hash;
    int header_height{-1};
    uint256 header_hash;
    bool initial_block_download{false};
    bool loading{true};
    bool minimum_work_satisfied{false};
    bool has_peer{false};
};

struct GenesisBootstrapGrant {
    std::string payout_address;
    uint256 hash;
};

bool IsEligibleGenesisBootstrap(const GenesisBootstrapState& state) noexcept;
void VerifyGenesisBootstrapSignature(std::string_view signature_hex,
                                     std::string_view authority_public_key_hex,
                                     std::string_view payload);
GenesisBootstrapGrant ParseGenesisBootstrapGrant(std::string_view payload,
                                                std::string_view signature_hex,
                                                std::string_view authority_public_key_hex,
                                                std::string_view coordinator_id,
                                                std::string_view build);
bool ConsumeGrantOnce(lease::Checkpoint& witness, lease::Checkpoint& anchor,
                      const uint256& grant_hash) noexcept;

class GenesisBootstrapAuthorization
{
public:
    GenesisBootstrapAuthorization(fs::path payload_file, fs::path signature_file,
                                  std::string authority_public_key,
                                  std::string coordinator_id, std::string build,
                                  lease::RemoteCheckpointClientConfig witness,
                                  lease::RemoteCheckpointClientConfig anchor);

    const std::string& PayoutAddress() const noexcept { return m_payout_address; }
    bool ConsumeTemplateOnce() noexcept;

private:
    std::string m_payout_address;
    uint256 m_grant_hash;
    lease::RemoteCheckpoint m_witness;
    lease::RemoteCheckpoint m_anchor;
    std::mutex m_mutex;
    bool m_attempted{false};
};

} // namespace bi3lyx::bootstrap

#endif // BITCOIN_NODE_BI3LYX_GENESIS_BOOTSTRAP_H
