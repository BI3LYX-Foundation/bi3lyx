// Copyright (c) 2026 The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or http://www.opensource.org/licenses/mit-license.php.

#include <script/bi3qs.h>

#include <hash.h>
#include <script/script.h>

#include <vector>

namespace bi3qs {

static const HashWriter HASHER_BI3QS_COMMIT{TaggedHash("BI3QS/Commit")};
static const HashWriter HASHER_BI3QS_SIGHASH{TaggedHash("BI3QS/Sighash")};

uint256 ComputeCommitment(std::span<const unsigned char> ecdsa_pubkey, std::span<const unsigned char> mldsa_pubkey)
{
    // Fixed-size fields: plain concatenation is unambiguous.
    HashWriter hasher{HASHER_BI3QS_COMMIT};
    hasher.write(std::as_bytes(ecdsa_pubkey));
    hasher.write(std::as_bytes(mldsa_pubkey));
    return hasher.GetSHA256();
}

uint256 ComputeMessage(const uint256& bip341_sighash)
{
    return (HashWriter{HASHER_BI3QS_SIGHASH} << bip341_sighash).GetSHA256();
}

std::span<const unsigned char> MLDSAContext()
{
    return {reinterpret_cast<const unsigned char*>(MLDSA_CONTEXT.data()), MLDSA_CONTEXT.size()};
}

bool IsBI3QSScript(const CScript& script)
{
    int version;
    std::vector<unsigned char> program;
    return script.IsWitnessProgram(version, program) && version == WITNESS_VERSION && program.size() == PROGRAM_SIZE;
}

} // namespace bi3qs
