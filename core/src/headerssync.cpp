// Copyright (c) 2022-present The Bitcoin Core developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <headerssync.h>

#include <pow.h>
#include <util/check.h>
#include <util/log.h>
#include <util/time.h>
#include <util/vector.h>

#include <limits>

// Our memory analysis in headerssync-params.py assumes this many bytes for a
// CompressedHeader (we should re-calculate parameters if we compress further).
static_assert(sizeof(CompressedHeader) == 48);

HeadersSyncState::HeadersSyncState(NodeId id,
                                   const Consensus::Params& consensus_params,
                                   const HeadersSyncParams& params,
                                   const CBlockIndex& chain_start,
                                   const arith_uint256& minimum_required_work)
    : m_commit_offset((assert(params.commitment_period > 0), // HeadersSyncParams field must be initialized to non-zero.
                       FastRandomContext().randrange(params.commitment_period))),
      m_id(id),
      m_consensus_params(consensus_params),
      m_params(params),
      m_chain_start(chain_start),
      m_minimum_required_work(minimum_required_work),
      m_current_chain_work(chain_start.nChainWork),
      m_last_header_received(m_chain_start.GetBlockHeader()),
      m_current_height(chain_start.nHeight)
{
    InitializeASERTAnchorState(m_presync_asert_anchor);
    InitializeASERTAnchorState(m_redownload_asert_anchor);

    // Estimate the number of blocks that could possibly exist on the peer's
    // chain *right now* using 6 blocks/second (fastest blockrate given the MTP
    // rule) times the number of seconds from the last allowed block until
    // today. This serves as a memory bound on how many commitments we might
    // store from this peer, and we can safely give up syncing if the peer
    // exceeds this bound, because it's not possible for a consensus-valid
    // chain to be longer than this (at the current time -- in the future we
    // could try again, if necessary, to sync a longer chain).
    const auto now{NodeClock::now()};
    const int64_t max_seconds_since_start{Ticks<std::chrono::seconds>(now - NodeSeconds{std::chrono::seconds{chain_start.GetMedianTimePast()}})
                                          + MAX_FUTURE_BLOCK_TIME};
    if (max_seconds_since_start < 0) {
        throw SystemClockError{strprintf(
            "System clock is more than %d minutes behind chain start MTP (%s vs %s).",
            MAX_FUTURE_BLOCK_TIME / 60,
            FormatISO8601DateTime(TicksSinceEpoch<std::chrono::seconds>(now)),
            FormatISO8601DateTime(chain_start.GetMedianTimePast()))};
    }
    m_max_commitments = 6 * max_seconds_since_start / m_params.commitment_period;

    LogDebug(BCLog::NET, "Initial headers sync started with peer=%d: height=%i, max_commitments=%i, min_work=%s\n", m_id, m_current_height, m_max_commitments, m_minimum_required_work.ToString());
}

void HeadersSyncState::InitializeASERTAnchorState(ASERTAnchorState& state) const
{
    const int yespower_height{m_consensus_params.YespowerHeight};
    if (yespower_height != std::numeric_limits<int>::max() && yespower_height > 0 &&
        m_chain_start.nHeight >= yespower_height - 1) {
        const CBlockIndex* yespower_parent{m_chain_start.GetAncestor(yespower_height - 1)};
        if (yespower_parent) state.yespower_parent_time = yespower_parent->nTime;
    }

    if (m_consensus_params.nASERTHalfLife <= 0 || m_consensus_params.nASERTAnchorHeight == 0) return;

    if (m_consensus_params.nASERTAnchorHeight > std::numeric_limits<int>::max()) return;
    const int anchor_height{static_cast<int>(m_consensus_params.nASERTAnchorHeight)};
    const int parent_height{anchor_height - 1};
    if (m_chain_start.nHeight >= parent_height) {
        const CBlockIndex* anchor_parent{m_chain_start.GetAncestor(parent_height)};
        if (anchor_parent) state.parent_time = anchor_parent->nTime;
    }
    if (m_chain_start.nHeight >= anchor_height) {
        const CBlockIndex* anchor{m_chain_start.GetAncestor(anchor_height)};
        if (anchor) state.bits = anchor->nBits;
    }

    const uint64_t reanchor_height_param{m_consensus_params.nASERTReanchorHeight};
    if (reanchor_height_param <= m_consensus_params.nASERTAnchorHeight ||
        reanchor_height_param > static_cast<uint64_t>(std::numeric_limits<int>::max())) return;
    const int reanchor_height{static_cast<int>(reanchor_height_param)};
    if (m_chain_start.nHeight >= reanchor_height - 1) {
        const CBlockIndex* reanchor_parent{m_chain_start.GetAncestor(reanchor_height - 1)};
        if (reanchor_parent) state.reanchor_parent_time = reanchor_parent->nTime;
    }
    if (m_chain_start.nHeight >= reanchor_height) {
        const CBlockIndex* reanchor{m_chain_start.GetAncestor(reanchor_height)};
        if (reanchor) state.reanchor_bits = reanchor->nBits;
    }
}

bool HeadersSyncState::ValidateDifficultyTransition(const CBlockHeader& header, const int64_t height,
                                                   const uint32_t previous_bits, ASERTAnchorState& state) const
{
    const int yespower_height{m_consensus_params.YespowerHeight};
    if (yespower_height != std::numeric_limits<int>::max() && height >= yespower_height) {
        // yespower segment: same rule as GetNextWorkRequired.
        if (height == yespower_height || m_consensus_params.nYespowerHalfLife <= 0) {
            return header.nBits == m_consensus_params.nYespowerInitialBits;
        }
        if (!state.yespower_parent_time || yespower_height <= 0) return false;
        const auto required{CalculateASERTWorkRequired(static_cast<uint64_t>(height), header.nTime,
                                                       m_consensus_params.nYespowerInitialBits, *state.yespower_parent_time,
                                                       static_cast<uint64_t>(yespower_height),
                                                       m_consensus_params.nYespowerHalfLife,
                                                       m_consensus_params.yespowerPowLimit, m_consensus_params)};
        return required && header.nBits == *required;
    }

    if (m_consensus_params.nASERTHalfLife <= 0) {
        return PermittedDifficultyTransition(m_consensus_params, height, previous_bits, header.nBits);
    }

    const uint32_t pow_limit_bits{UintToArith256(m_consensus_params.powLimit).GetCompact()};
    if (m_consensus_params.nASERTAnchorHeight == 0 ||
        m_consensus_params.nASERTAnchorHeight > static_cast<uint64_t>(std::numeric_limits<int64_t>::max()) ||
        height < 0) return false;
    const int64_t anchor_height{static_cast<int64_t>(m_consensus_params.nASERTAnchorHeight)};
    uint32_t expected_bits{0};
    if (height < anchor_height) {
        expected_bits = pow_limit_bits;
    } else if (height == anchor_height) {
        expected_bits = previous_bits;
    } else if (m_consensus_params.nASERTReanchorHeight > m_consensus_params.nASERTAnchorHeight &&
               static_cast<uint64_t>(height) > m_consensus_params.nASERTReanchorHeight) {
        if (!state.reanchor_bits || !state.reanchor_parent_time) return false;
        const auto required{CalculateASERTWorkRequired(static_cast<uint64_t>(height), header.nTime,
                                                       *state.reanchor_bits, *state.reanchor_parent_time,
                                                       m_consensus_params.nASERTReanchorHeight,
                                                       m_consensus_params.nASERTReanchorHalfLife,
                                                       m_consensus_params)};
        if (!required) return false;
        expected_bits = *required;
    } else {
        if (!state.bits || !state.parent_time) return false;
        const auto required{CalculateASERTWorkRequired(static_cast<uint64_t>(height), header.nTime, *state.bits,
                                                       *state.parent_time, m_consensus_params)};
        if (!required) return false;
        expected_bits = *required;
    }
    return header.nBits == expected_bits;
}

void HeadersSyncState::UpdateASERTAnchorState(const CBlockHeader& header, const int64_t height,
                                             ASERTAnchorState& state) const
{
    if (m_consensus_params.YespowerHeight != std::numeric_limits<int>::max() &&
        height == static_cast<int64_t>(m_consensus_params.YespowerHeight) - 1) {
        state.yespower_parent_time = header.nTime;
    }
    if (m_consensus_params.nASERTHalfLife <= 0) return;
    if (m_consensus_params.nASERTAnchorHeight == 0 ||
        m_consensus_params.nASERTAnchorHeight > static_cast<uint64_t>(std::numeric_limits<int64_t>::max())) return;
    const int64_t anchor_height{static_cast<int64_t>(m_consensus_params.nASERTAnchorHeight)};
    if (height == anchor_height - 1) state.parent_time = header.nTime;
    if (height == anchor_height) state.bits = header.nBits;
    const uint64_t reanchor_height{m_consensus_params.nASERTReanchorHeight};
    if (reanchor_height > m_consensus_params.nASERTAnchorHeight &&
        reanchor_height <= static_cast<uint64_t>(std::numeric_limits<int64_t>::max())) {
        if (height == static_cast<int64_t>(reanchor_height) - 1) state.reanchor_parent_time = header.nTime;
        if (height == static_cast<int64_t>(reanchor_height)) state.reanchor_bits = header.nBits;
    }
}

/** Free any memory in use, and mark this object as no longer usable. This is
 * required to guarantee that we won't reuse this object with the same
 * SaltedUint256Hasher for another sync. */
void HeadersSyncState::Finalize()
{
    Assume(m_download_state != State::FINAL);
    ClearShrink(m_header_commitments);
    m_last_header_received.SetNull();
    ClearShrink(m_redownloaded_headers);
    m_redownload_buffer_last_hash.SetNull();
    m_redownload_buffer_first_prev_hash.SetNull();
    m_process_all_remaining_headers = false;
    m_current_height = 0;

    m_download_state = State::FINAL;
}

/** Process the next batch of headers received from our peer.
 *  Validate and store commitments, and compare total chainwork to our target to
 *  see if we can switch to REDOWNLOAD mode.  */
HeadersSyncState::ProcessingResult HeadersSyncState::ProcessNextHeaders(
        std::span<const CBlockHeader> received_headers, const bool full_headers_message)
{
    ProcessingResult ret;

    Assume(!received_headers.empty());
    if (received_headers.empty()) return ret;

    Assume(m_download_state != State::FINAL);
    if (m_download_state == State::FINAL) return ret;

    if (m_download_state == State::PRESYNC) {
        // During PRESYNC, we minimally validate block headers and
        // occasionally add commitments to them, until we reach our work
        // threshold (at which point m_download_state is updated to REDOWNLOAD).
        ret.success = ValidateAndStoreHeadersCommitments(received_headers);
        if (ret.success) {
            if (full_headers_message || m_download_state == State::REDOWNLOAD) {
                // A full headers message means the peer may have more to give us;
                // also if we just switched to REDOWNLOAD then we need to re-request
                // headers from the beginning.
                ret.request_more = true;
            } else {
                Assume(m_download_state == State::PRESYNC);
                // If we're in PRESYNC and we get a non-full headers
                // message, then the peer's chain has ended and definitely doesn't
                // have enough work, so we can stop our sync.
                LogDebug(BCLog::NET, "Initial headers sync aborted with peer=%d: incomplete headers message at height=%i (presync phase)\n", m_id, m_current_height);
            }
        }
    } else if (m_download_state == State::REDOWNLOAD) {
        // During REDOWNLOAD, we compare our stored commitments to what we
        // receive, and add headers to our redownload buffer. When the buffer
        // gets big enough (meaning that we've checked enough commitments),
        // we'll return a batch of headers to the caller for processing.
        ret.success = true;
        for (const auto& hdr : received_headers) {
            if (!ValidateAndStoreRedownloadedHeader(hdr)) {
                // Something went wrong -- the peer gave us an unexpected chain.
                // We could consider looking at the reason for failure and
                // punishing the peer, but for now just give up on sync.
                ret.success = false;
                break;
            }
        }

        if (ret.success) {
            // Return any headers that are ready for acceptance.
            ret.pow_validated_headers = PopHeadersReadyForAcceptance();

            // If we hit our target blockhash, then all remaining headers will be
            // returned and we can clear any leftover internal state.
            if (m_redownloaded_headers.empty() && m_process_all_remaining_headers) {
                LogDebug(BCLog::NET, "Initial headers sync complete with peer=%d: releasing all at height=%i (redownload phase)\n", m_id, m_redownload_buffer_last_height);
            } else if (full_headers_message) {
                // If the headers message is full, we need to request more.
                ret.request_more = true;
            } else {
                // For some reason our peer gave us a high-work chain, but is now
                // declining to serve us that full chain again. Give up.
                // Note that there's no more processing to be done with these
                // headers, so we can still return success.
                LogDebug(BCLog::NET, "Initial headers sync aborted with peer=%d: incomplete headers message at height=%i (redownload phase)\n", m_id, m_redownload_buffer_last_height);
            }
        }
    }

    if (!(ret.success && ret.request_more)) Finalize();
    return ret;
}

bool HeadersSyncState::ValidateAndStoreHeadersCommitments(std::span<const CBlockHeader> headers)
{
    // The caller should not give us an empty set of headers.
    Assume(headers.size() > 0);
    if (headers.size() == 0) return true;

    Assume(m_download_state == State::PRESYNC);
    if (m_download_state != State::PRESYNC) return false;

    if (headers[0].hashPrevBlock != m_last_header_received.GetHash()) {
        // Somehow our peer gave us a header that doesn't connect.
        // This might be benign -- perhaps our peer reorged away from the chain
        // they were on. Give up on this sync for now (likely we will start a
        // new sync with a new starting point).
        LogDebug(BCLog::NET, "Initial headers sync aborted with peer=%d: non-continuous headers at height=%i (presync phase)\n", m_id, m_current_height);
        return false;
    }

    // If it does connect, (minimally) validate and occasionally store
    // commitments.
    for (const auto& hdr : headers) {
        if (!ValidateAndProcessSingleHeader(hdr)) {
            return false;
        }
    }

    if (m_current_chain_work >= m_minimum_required_work) {
        m_redownloaded_headers.clear();
        m_redownload_buffer_last_height = m_chain_start.nHeight;
        m_redownload_buffer_first_prev_hash = m_chain_start.GetBlockHash();
        m_redownload_buffer_last_hash = m_chain_start.GetBlockHash();
        m_redownload_chain_work = m_chain_start.nChainWork;
        m_download_state = State::REDOWNLOAD;
        LogDebug(BCLog::NET, "Initial headers sync transition with peer=%d: reached sufficient work at height=%i, redownloading from height=%i\n", m_id, m_current_height, m_redownload_buffer_last_height);
    }
    return true;
}

bool HeadersSyncState::ValidateAndProcessSingleHeader(const CBlockHeader& current)
{
    Assume(m_download_state == State::PRESYNC);
    if (m_download_state != State::PRESYNC) return false;

    int next_height = m_current_height + 1;

    // Verify that the difficulty isn't growing too fast; an adversary with
    // limited hashing capability has a greater chance of producing a high
    // work chain if they compress the work into as few blocks as possible,
    // so don't let anyone give a chain that would violate the difficulty
    // adjustment maximum.
    if (!ValidateDifficultyTransition(current, next_height,
                                      m_last_header_received.nBits, m_presync_asert_anchor)) {
        LogDebug(BCLog::NET, "Initial headers sync aborted with peer=%d: invalid difficulty transition at height=%i (presync phase)\n", m_id, next_height);
        return false;
    }
    UpdateASERTAnchorState(current, next_height, m_presync_asert_anchor);

    if (next_height % m_params.commitment_period == m_commit_offset) {
        // Add a commitment.
        m_header_commitments.push_back(m_hasher(current.GetHash()) & 1);
        if (m_header_commitments.size() > m_max_commitments) {
            // The peer's chain is too long; give up.
            // It's possible the chain grew since we started the sync; so
            // potentially we could succeed in syncing the peer's chain if we
            // try again later.
            LogDebug(BCLog::NET, "Initial headers sync aborted with peer=%d: exceeded max commitments at height=%i (presync phase)\n", m_id, next_height);
            return false;
        }
    }

    m_current_chain_work += GetBlockProof(current);
    m_last_header_received = current;
    m_current_height = next_height;

    return true;
}

bool HeadersSyncState::ValidateAndStoreRedownloadedHeader(const CBlockHeader& header)
{
    Assume(m_download_state == State::REDOWNLOAD);
    if (m_download_state != State::REDOWNLOAD) return false;

    int64_t next_height = m_redownload_buffer_last_height + 1;

    // Ensure that we're working on a header that connects to the chain we're
    // downloading.
    if (header.hashPrevBlock != m_redownload_buffer_last_hash) {
        LogDebug(BCLog::NET, "Initial headers sync aborted with peer=%d: non-continuous headers at height=%i (redownload phase)\n", m_id, next_height);
        return false;
    }

    // Check that the difficulty adjustments are within our tolerance:
    uint32_t previous_nBits{0};
    if (!m_redownloaded_headers.empty()) {
        previous_nBits = m_redownloaded_headers.back().nBits;
    } else {
        previous_nBits = m_chain_start.nBits;
    }

    if (!ValidateDifficultyTransition(header, next_height,
                                      previous_nBits, m_redownload_asert_anchor)) {
        LogDebug(BCLog::NET, "Initial headers sync aborted with peer=%d: invalid difficulty transition at height=%i (redownload phase)\n", m_id, next_height);
        return false;
    }
    UpdateASERTAnchorState(header, next_height, m_redownload_asert_anchor);

    // Track work on the redownloaded chain
    m_redownload_chain_work += GetBlockProof(header);

    if (m_redownload_chain_work >= m_minimum_required_work) {
        m_process_all_remaining_headers = true;
    }

    // If we're at a header for which we previously stored a commitment, verify
    // it is correct. Failure will result in aborting download.
    // Also, don't check commitments once we've gotten to our target blockhash;
    // it's possible our peer has extended its chain between our first sync and
    // our second, and we don't want to return failure after we've seen our
    // target blockhash just because we ran out of commitments.
    if (!m_process_all_remaining_headers && next_height % m_params.commitment_period == m_commit_offset) {
        if (m_header_commitments.size() == 0) {
            LogDebug(BCLog::NET, "Initial headers sync aborted with peer=%d: commitment overrun at height=%i (redownload phase)\n", m_id, next_height);
            // Somehow our peer managed to feed us a different chain and
            // we've run out of commitments.
            return false;
        }
        bool commitment = m_hasher(header.GetHash()) & 1;
        bool expected_commitment = m_header_commitments.front();
        m_header_commitments.pop_front();
        if (commitment != expected_commitment) {
            LogDebug(BCLog::NET, "Initial headers sync aborted with peer=%d: commitment mismatch at height=%i (redownload phase)\n", m_id, next_height);
            return false;
        }
    }

    // Store this header for later processing.
    m_redownloaded_headers.emplace_back(header);
    m_redownload_buffer_last_height = next_height;
    m_redownload_buffer_last_hash = header.GetHash();

    return true;
}

std::vector<CBlockHeader> HeadersSyncState::PopHeadersReadyForAcceptance()
{
    std::vector<CBlockHeader> ret;

    Assume(m_download_state == State::REDOWNLOAD);
    if (m_download_state != State::REDOWNLOAD) return ret;

    while (m_redownloaded_headers.size() > m_params.redownload_buffer_size ||
            (m_redownloaded_headers.size() > 0 && m_process_all_remaining_headers)) {
        ret.emplace_back(m_redownloaded_headers.front().GetFullHeader(m_redownload_buffer_first_prev_hash));
        m_redownloaded_headers.pop_front();
        m_redownload_buffer_first_prev_hash = ret.back().GetHash();
    }
    return ret;
}

CBlockLocator HeadersSyncState::NextHeadersRequestLocator() const
{
    Assume(m_download_state != State::FINAL);
    if (m_download_state == State::FINAL) return {};

    auto chain_start_locator = LocatorEntries(&m_chain_start);
    std::vector<uint256> locator;

    if (m_download_state == State::PRESYNC) {
        // During pre-synchronization, we continue from the last header received.
        locator.push_back(m_last_header_received.GetHash());
    }

    if (m_download_state == State::REDOWNLOAD) {
        // During redownload, we will download from the last received header that we stored.
        locator.push_back(m_redownload_buffer_last_hash);
    }

    locator.insert(locator.end(), chain_start_locator.begin(), chain_start_locator.end());

    return CBlockLocator{std::move(locator)};
}
