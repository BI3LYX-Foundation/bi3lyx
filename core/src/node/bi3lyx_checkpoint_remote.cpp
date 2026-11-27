// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_checkpoint_remote.h>

#include <dbwrapper.h>
#include <hash.h>
#include <random.h>
#include <serialize.h>
#include <streams.h>
#include <util/strencodings.h>
#include <node/protocol_version.h>

#include <openssl/err.h>
#include <openssl/evp.h>
#include <openssl/ssl.h>
#include <openssl/x509v3.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cctype>
#include <cerrno>
#include <csignal>
#include <climits>
#include <cstring>
#include <iostream>
#include <limits>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <system_error>
#include <utility>
#include <vector>

#include <arpa/inet.h>
#include <fcntl.h>
#include <netdb.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

namespace bi3lyx::lease {
namespace {

constexpr uint32_t PROTOCOL_VERSION{1};
constexpr uint32_t MAX_FRAME_SIZE{4096};
constexpr int TLS_MIN_VERSION{TLS1_2_VERSION};

void IgnoreSigPipe()
{
    static std::once_flag once;
    std::call_once(once, [] { std::signal(SIGPIPE, SIG_IGN); });
}

enum class Operation : uint8_t {
    READ = 1,
    ADVANCE = 2,
};

enum class ResponseStatus : uint8_t {
    OK = 1,
    EMPTY = 2,
    ADVANCED = 3,
    CONFLICT = 4,
    UNAVAILABLE = 5,
    INVALID = 6,
};

struct WireRequest {
    uint32_t version{PROTOCOL_VERSION};
    uint256 request_id{};
    std::string network;
    uint256 genesis{};
    uint8_t operation{0};
    CheckpointHead expected;
    CheckpointHead next;

    SERIALIZE_METHODS(WireRequest, obj)
    {
        READWRITE(obj.version, obj.request_id, obj.network, obj.genesis, obj.operation,
                  obj.expected, obj.next);
    }
};

struct WireResponse {
    uint32_t version{PROTOCOL_VERSION};
    uint256 request_id{};
    uint8_t status{static_cast<uint8_t>(ResponseStatus::INVALID)};
    CheckpointHead head;

    SERIALIZE_METHODS(WireResponse, obj)
    {
        READWRITE(obj.version, obj.request_id, obj.status, obj.head);
    }
};

struct StoredHead {
    CheckpointHead head;
    uint256 checksum;

    SERIALIZE_METHODS(StoredHead, obj) { READWRITE(obj.head, obj.checksum); }
};

struct StoredTransition {
    CheckpointHead expected;
    CheckpointHead next;

    SERIALIZE_METHODS(StoredTransition, obj) { READWRITE(obj.expected, obj.next); }
};

struct CachedResponse {
    WireRequest request;
    WireResponse response;

    SERIALIZE_METHODS(CachedResponse, obj) { READWRITE(obj.request, obj.response); }
};

bool SameRequest(const WireRequest& left, const WireRequest& right)
{
    return left.version == right.version && left.request_id == right.request_id &&
           left.network == right.network && left.genesis == right.genesis &&
           left.operation == right.operation && left.expected == right.expected &&
           left.next == right.next;
}

bool ValidHead(const CheckpointHead& head)
{
    return (head.sequence == 0 && head.hash.IsNull()) ||
           (head.sequence != 0 && !head.hash.IsNull());
}

uint256 HeadChecksum(const CheckpointHead& head)
{
    HashWriter writer{TaggedHash("BI3LYX/RemoteCheckpointHead/v1")};
    writer << head.sequence << head.hash;
    return writer.GetHash();
}

std::string TransitionKey(uint64_t sequence)
{
    return strprintf("transition:%020llu", static_cast<unsigned long long>(sequence));
}

std::string TransitionRequestKey(uint64_t sequence)
{
    return strprintf("transition-request:%020llu",
                     static_cast<unsigned long long>(sequence));
}

std::string ConsumedGrantKey(const uint256& grant_hash)
{
    return "consumed-grant:" + grant_hash.GetHex();
}

std::string RequestKey(const uint256& request_id)
{
    return "request:" + request_id.GetHex();
}

std::string NormalizeFingerprint(std::string fingerprint)
{
    std::string result;
    result.reserve(fingerprint.size());
    for (const unsigned char ch : fingerprint) {
        if (ch == ':' || std::isspace(ch)) continue;
        result.push_back(static_cast<char>(std::tolower(ch)));
    }
    if (result.size() != 64 ||
        !std::all_of(result.begin(), result.end(), [](unsigned char ch) {
            return std::isxdigit(ch);
        })) {
        throw std::invalid_argument{"SHA-256 certificate fingerprint must contain 64 hex digits"};
    }
    return result;
}

std::string CertificateFingerprint(X509* certificate)
{
    std::array<unsigned char, EVP_MAX_MD_SIZE> digest{};
    unsigned int length{0};
    if (X509_digest(certificate, EVP_sha256(), digest.data(), &length) != 1 || length != 32) {
        throw std::runtime_error{"could not fingerprint TLS certificate"};
    }
    std::string fingerprint = HexStr(std::span{digest.data(), length});
    std::transform(fingerprint.begin(), fingerprint.end(), fingerprint.begin(),
                   [](unsigned char ch) { return static_cast<char>(std::tolower(ch)); });
    return fingerprint;
}

using SSLContext = std::unique_ptr<SSL_CTX, decltype(&SSL_CTX_free)>;
using SSLHandle = std::unique_ptr<SSL, decltype(&SSL_free)>;
using Certificate = std::unique_ptr<X509, decltype(&X509_free)>;

SSLContext MakeClientContext(const RemoteCheckpointClientConfig& config)
{
    SSLContext context{SSL_CTX_new(TLS_client_method()), SSL_CTX_free};
    if (!context) throw std::runtime_error{"could not create TLS client context"};
    if (SSL_CTX_set_min_proto_version(context.get(), TLS_MIN_VERSION) != 1 ||
        SSL_CTX_load_verify_locations(context.get(), config.ca_certificate.c_str(), nullptr) != 1 ||
        SSL_CTX_use_certificate_chain_file(context.get(), config.client_certificate.c_str()) != 1 ||
        SSL_CTX_use_PrivateKey_file(context.get(), config.client_private_key.c_str(),
                                    SSL_FILETYPE_PEM) != 1 ||
        SSL_CTX_check_private_key(context.get()) != 1) {
        throw std::runtime_error{"TLS client certificate configuration is invalid"};
    }
    SSL_CTX_set_verify(context.get(), SSL_VERIFY_PEER, nullptr);
    SSL_CTX_set_options(context.get(), SSL_OP_NO_COMPRESSION);
    SSL_CTX_set_session_cache_mode(context.get(), SSL_SESS_CACHE_OFF);
    return context;
}

SSLContext MakeServerContext(const RemoteCheckpointServerConfig& config)
{
    SSLContext context{SSL_CTX_new(TLS_server_method()), SSL_CTX_free};
    if (!context) throw std::runtime_error{"could not create TLS server context"};
    if (SSL_CTX_set_min_proto_version(context.get(), TLS_MIN_VERSION) != 1 ||
        SSL_CTX_load_verify_locations(context.get(), config.ca_certificate.c_str(), nullptr) != 1 ||
        SSL_CTX_use_certificate_chain_file(context.get(), config.server_certificate.c_str()) != 1 ||
        SSL_CTX_use_PrivateKey_file(context.get(), config.server_private_key.c_str(),
                                    SSL_FILETYPE_PEM) != 1 ||
        SSL_CTX_check_private_key(context.get()) != 1) {
        throw std::runtime_error{"TLS server certificate configuration is invalid"};
    }
    SSL_CTX_set_verify(context.get(), SSL_VERIFY_PEER | SSL_VERIFY_FAIL_IF_NO_PEER_CERT,
                       nullptr);
    SSL_CTX_set_options(context.get(), SSL_OP_NO_COMPRESSION);
    SSL_CTX_set_session_cache_mode(context.get(), SSL_SESS_CACHE_OFF);
    return context;
}

void SetSocketTimeout(int fd, std::chrono::milliseconds timeout)
{
    if (timeout <= std::chrono::milliseconds::zero()) {
        throw std::invalid_argument{"TLS socket timeout must be positive"};
    }
    const auto seconds = std::chrono::duration_cast<std::chrono::seconds>(timeout);
    const auto remainder = timeout - seconds;
    timeval value{static_cast<time_t>(seconds.count()),
                  static_cast<suseconds_t>(
                      std::chrono::duration_cast<std::chrono::microseconds>(remainder).count())};
    if (setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &value, sizeof(value)) != 0 ||
        setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &value, sizeof(value)) != 0) {
        throw std::system_error{errno, std::generic_category(), "could not set socket timeout"};
    }
}

int ConnectSocket(const std::string& host, uint16_t port,
                  std::chrono::milliseconds timeout)
{
    addrinfo hints{};
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    addrinfo* addresses_raw{nullptr};
    const std::string service{std::to_string(port)};
    const int lookup = getaddrinfo(host.c_str(), service.c_str(), &hints, &addresses_raw);
    if (lookup != 0) throw std::runtime_error{"checkpoint host lookup failed"};
    std::unique_ptr<addrinfo, decltype(&freeaddrinfo)> addresses{addresses_raw, freeaddrinfo};

    for (addrinfo* address = addresses.get(); address; address = address->ai_next) {
        const int fd = socket(address->ai_family, address->ai_socktype, address->ai_protocol);
        if (fd < 0) continue;
        const int original_flags = fcntl(fd, F_GETFL, 0);
        if (original_flags < 0 || fcntl(fd, F_SETFL, original_flags | O_NONBLOCK) < 0) {
            close(fd);
            continue;
        }
        int result = connect(fd, address->ai_addr, address->ai_addrlen);
        if (result < 0 && errno == EINPROGRESS) {
            pollfd poll_descriptor{fd, POLLOUT, 0};
            const auto timeout_count = std::min<int64_t>(
                timeout.count(), std::numeric_limits<int>::max());
            result = poll(&poll_descriptor, 1, static_cast<int>(timeout_count));
            if (result > 0) {
                int socket_error{0};
                socklen_t error_length = sizeof(socket_error);
                if (getsockopt(fd, SOL_SOCKET, SO_ERROR, &socket_error, &error_length) != 0 ||
                    socket_error != 0) {
                    result = -1;
                } else {
                    result = 0;
                }
            } else {
                result = -1;
            }
        }
        if (result == 0 && fcntl(fd, F_SETFL, original_flags) == 0) {
            try {
                SetSocketTimeout(fd, timeout);
                return fd;
            } catch (...) {
                close(fd);
                throw;
            }
        }
        close(fd);
    }
    throw std::runtime_error{"could not connect to checkpoint server"};
}

int ListenSocket(const std::string& bind_address, uint16_t port, uint16_t& bound_port)
{
    addrinfo hints{};
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    hints.ai_flags = AI_PASSIVE;
    addrinfo* addresses_raw{nullptr};
    const std::string service{std::to_string(port)};
    const char* host = bind_address.empty() ? nullptr : bind_address.c_str();
    if (getaddrinfo(host, service.c_str(), &hints, &addresses_raw) != 0) {
        throw std::runtime_error{"checkpoint bind address lookup failed"};
    }
    std::unique_ptr<addrinfo, decltype(&freeaddrinfo)> addresses{addresses_raw, freeaddrinfo};
    for (addrinfo* address = addresses.get(); address; address = address->ai_next) {
        const int fd = socket(address->ai_family, address->ai_socktype, address->ai_protocol);
        if (fd < 0) continue;
        int reuse{1};
        setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));
        if (bind(fd, address->ai_addr, address->ai_addrlen) != 0 || listen(fd, 16) != 0) {
            close(fd);
            continue;
        }
        sockaddr_storage local_address{};
        socklen_t address_length = sizeof(local_address);
        if (getsockname(fd, reinterpret_cast<sockaddr*>(&local_address), &address_length) != 0) {
            close(fd);
            continue;
        }
        if (local_address.ss_family == AF_INET) {
            bound_port = ntohs(reinterpret_cast<sockaddr_in*>(&local_address)->sin_port);
        } else if (local_address.ss_family == AF_INET6) {
            bound_port = ntohs(reinterpret_cast<sockaddr_in6*>(&local_address)->sin6_port);
        } else {
            close(fd);
            continue;
        }
        return fd;
    }
    throw std::runtime_error{"could not bind checkpoint listener"};
}

void SSLWriteAll(SSL* ssl, std::span<const unsigned char> bytes)
{
    size_t written{0};
    while (written < bytes.size()) {
        const size_t remaining = bytes.size() - written;
        const int count = SSL_write(ssl, bytes.data() + written,
                                    static_cast<int>(std::min<size_t>(remaining, INT_MAX)));
        if (count <= 0) throw std::runtime_error{"TLS write failed"};
        written += static_cast<size_t>(count);
    }
}

void SSLReadAll(SSL* ssl, std::span<unsigned char> bytes)
{
    size_t received{0};
    while (received < bytes.size()) {
        const size_t remaining = bytes.size() - received;
        const int count = SSL_read(ssl, bytes.data() + received,
                                   static_cast<int>(std::min<size_t>(remaining, INT_MAX)));
        if (count <= 0) throw std::runtime_error{"TLS read failed"};
        received += static_cast<size_t>(count);
    }
}

void SendFrame(SSL* ssl, const WireResponse& response)
{
    DataStream stream{};
    stream << response;
    std::vector<unsigned char> payload;
    payload.reserve(stream.size());
    for (const std::byte value : stream) payload.push_back(std::to_integer<unsigned char>(value));
    if (payload.empty() || payload.size() > MAX_FRAME_SIZE) {
        throw std::runtime_error{"invalid checkpoint response frame size"};
    }
    const uint32_t network_length = htonl(static_cast<uint32_t>(payload.size()));
    SSLWriteAll(ssl, std::span{reinterpret_cast<const unsigned char*>(&network_length),
                               sizeof(network_length)});
    SSLWriteAll(ssl, payload);
}

WireRequest ReadRequest(SSL* ssl)
{
    uint32_t network_length{0};
    SSLReadAll(ssl, std::span{reinterpret_cast<unsigned char*>(&network_length),
                              sizeof(network_length)});
    const uint32_t length = ntohl(network_length);
    if (length == 0 || length > MAX_FRAME_SIZE) {
        throw std::runtime_error{"invalid checkpoint request frame size"};
    }
    std::vector<unsigned char> payload(length);
    SSLReadAll(ssl, payload);
    DataStream stream{std::span<const uint8_t>{payload}};
    WireRequest request;
    stream >> request;
    if (!stream.empty()) throw std::runtime_error{"trailing checkpoint request data"};
    return request;
}

WireResponse ReadResponse(SSL* ssl)
{
    uint32_t network_length{0};
    SSLReadAll(ssl, std::span{reinterpret_cast<unsigned char*>(&network_length),
                              sizeof(network_length)});
    const uint32_t length = ntohl(network_length);
    if (length == 0 || length > MAX_FRAME_SIZE) {
        throw std::runtime_error{"invalid checkpoint response frame size"};
    }
    std::vector<unsigned char> payload(length);
    SSLReadAll(ssl, payload);
    DataStream stream{std::span<const uint8_t>{payload}};
    WireResponse response;
    stream >> response;
    if (!stream.empty()) throw std::runtime_error{"trailing checkpoint response data"};
    return response;
}

void ConfigureServerName(SSL* ssl, const std::string& hostname)
{
    in_addr ipv4{};
    in6_addr ipv6{};
    X509_VERIFY_PARAM* verify_parameters = SSL_get0_param(ssl);
    if (inet_pton(AF_INET, hostname.c_str(), &ipv4) == 1 ||
        inet_pton(AF_INET6, hostname.c_str(), &ipv6) == 1) {
        if (X509_VERIFY_PARAM_set1_ip_asc(verify_parameters, hostname.c_str()) != 1) {
            throw std::runtime_error{"could not configure TLS IP verification"};
        }
    } else {
        if (SSL_set_tlsext_host_name(ssl, hostname.c_str()) != 1 ||
            SSL_set1_host(ssl, hostname.c_str()) != 1) {
            throw std::runtime_error{"could not configure TLS hostname verification"};
        }
    }
}

class RemoteStore {
public:
    RemoteStore(const fs::path& path, std::string network, uint256 genesis)
        : m_db{DBParams{.path = path, .cache_bytes = 1 << 20, .obfuscate = false}},
          m_network{std::move(network)}, m_genesis{genesis}
    {
        InitializeJournal();
    }

    WireResponse Process(const WireRequest& request)
    {
        std::lock_guard lock{m_mutex};
        WireResponse response;
        response.request_id = request.request_id;
        response.status = static_cast<uint8_t>(ResponseStatus::INVALID);

        if (request.version != PROTOCOL_VERSION || request.request_id.IsNull() ||
            request.network != m_network || request.genesis != m_genesis) {
            return response;
        }
        if (request.operation == static_cast<uint8_t>(Operation::READ)) {
            CheckpointHead head;
            const CheckpointReadResult result = ReadHead(head);
            response.status = static_cast<uint8_t>(
                result == CheckpointReadResult::OK ? ResponseStatus::OK :
                result == CheckpointReadResult::EMPTY ? ResponseStatus::EMPTY :
                                                        ResponseStatus::UNAVAILABLE);
            response.head = head;
            return response;
        }
        if (request.operation != static_cast<uint8_t>(Operation::ADVANCE)) return response;

        const std::string request_key = RequestKey(request.request_id);
        CachedResponse cached;
        const auto cached_read = m_db.TryRead(request_key, cached);
        if (!cached_read.has_value()) {
            response.status = static_cast<uint8_t>(ResponseStatus::UNAVAILABLE);
            return response;
        }
        if (cached_read.value()) {
            if (SameRequest(cached.request, request)) return cached.response;
            CheckpointHead head;
            if (ReadHead(head) != CheckpointReadResult::UNAVAILABLE) response.head = head;
            response.status = static_cast<uint8_t>(ResponseStatus::CONFLICT);
            return response;
        }

        CheckpointHead current;
        const CheckpointReadResult read_result = ReadHead(current);
        if (read_result == CheckpointReadResult::UNAVAILABLE) {
            response.status = static_cast<uint8_t>(ResponseStatus::UNAVAILABLE);
            return response;
        }
        response.head = current;

        if (!ValidHead(request.expected) || !ValidHead(request.next) ||
            request.expected.sequence == std::numeric_limits<uint64_t>::max() ||
            request.next.sequence != request.expected.sequence + 1 ||
            request.next.hash.IsNull() || request.next.hash == request.expected.hash) {
            response.status = static_cast<uint8_t>(ResponseStatus::CONFLICT);
            return PersistRequest(request, response);
        }

        StoredTransition prior_transition;
        const auto transition_read =
            m_db.TryRead(TransitionKey(request.next.sequence), prior_transition);
        if (!transition_read.has_value()) {
            response.status = static_cast<uint8_t>(ResponseStatus::UNAVAILABLE);
            return response;
        }
        if (transition_read.value()) {
            uint256 original_request_id;
            const auto request_id_read =
                m_db.TryRead(TransitionRequestKey(request.next.sequence), original_request_id);
            if (!request_id_read.has_value()) {
                response.status = static_cast<uint8_t>(ResponseStatus::UNAVAILABLE);
                return response;
            }
            response.status = static_cast<uint8_t>(
                prior_transition.expected == request.expected &&
                        prior_transition.next == request.next &&
                        request_id_read.value() &&
                        original_request_id == request.request_id
                    ? ResponseStatus::ADVANCED
                    : ResponseStatus::CONFLICT);
            response.head = current;
            return PersistRequest(request, response);
        }

        if ((read_result == CheckpointReadResult::EMPTY &&
             request.expected != CheckpointHead{}) ||
            (read_result == CheckpointReadResult::OK && current != request.expected)) {
            response.status = static_cast<uint8_t>(ResponseStatus::CONFLICT);
            return PersistRequest(request, response);
        }

        uint64_t consumed_sequence{0};
        const auto consumed_read =
            m_db.TryRead(ConsumedGrantKey(request.next.hash), consumed_sequence);
        if (!consumed_read.has_value()) {
            response.status = static_cast<uint8_t>(ResponseStatus::UNAVAILABLE);
            return response;
        }
        if (consumed_read.value()) {
            response.status = static_cast<uint8_t>(ResponseStatus::CONFLICT);
            return PersistRequest(request, response);
        }

        StoredHead stored{request.next, HeadChecksum(request.next)};
        StoredTransition transition{request.expected, request.next};
        response.status = static_cast<uint8_t>(ResponseStatus::ADVANCED);
        response.head = request.next;
        CachedResponse record{request, response};
        CDBBatch batch{m_db};
        batch.Write(std::string{"head"}, stored);
        batch.Write(TransitionKey(request.next.sequence), transition);
        batch.Write(TransitionRequestKey(request.next.sequence), request.request_id);
        batch.Write(ConsumedGrantKey(request.next.hash), request.next.sequence);
        batch.Write(request_key, record);
        m_db.WriteBatch(batch, /*fSync=*/true);
        return response;
    }

private:
    void InitializeJournal()
    {
        CheckpointHead current;
        if (ReadHead(current) == CheckpointReadResult::UNAVAILABLE) {
            throw std::runtime_error{"checkpoint head is corrupt"};
        }
        if (current.sequence == 0) return;

        CDBBatch migration{m_db};
        bool needs_migration{false};
        CheckpointHead previous;
        for (uint64_t sequence = 1;; ++sequence) {
            StoredTransition transition;
            const auto transition_read =
                m_db.TryRead(TransitionKey(sequence), transition);
            if (!transition_read.has_value() || !transition_read.value() ||
                transition.expected != previous ||
                transition.next.sequence != sequence ||
                transition.next.hash.IsNull()) {
                throw std::runtime_error{"checkpoint transition journal is incomplete or invalid"};
            }

            uint64_t consumed_sequence{0};
            const std::string consumed_key{ConsumedGrantKey(transition.next.hash)};
            const auto consumed_read = m_db.TryRead(consumed_key, consumed_sequence);
            if (!consumed_read.has_value()) {
                throw std::runtime_error{"checkpoint grant tombstone could not be read"};
            }
            if (consumed_read.value()) {
                if (consumed_sequence != sequence) {
                    throw std::runtime_error{"checkpoint grant tombstone conflicts with its journal"};
                }
            } else {
                migration.Write(consumed_key, sequence);
                needs_migration = true;
            }

            previous = transition.next;
            if (sequence == current.sequence) break;
        }
        if (previous != current) {
            throw std::runtime_error{"checkpoint head does not match the transition journal"};
        }
        if (needs_migration) m_db.WriteBatch(migration, /*fSync=*/true);
    }

    CheckpointReadResult ReadHead(CheckpointHead& head)
    {
        StoredHead stored;
        const auto result = m_db.TryRead(std::string{"head"}, stored);
        if (!result.has_value()) return CheckpointReadResult::UNAVAILABLE;
        if (!result.value()) {
            head = {};
            return CheckpointReadResult::EMPTY;
        }
        if (!ValidHead(stored.head) || stored.checksum != HeadChecksum(stored.head)) {
            return CheckpointReadResult::UNAVAILABLE;
        }
        head = stored.head;
        return CheckpointReadResult::OK;
    }

    WireResponse PersistRequest(const WireRequest& request, WireResponse response)
    {
        CachedResponse record{request, response};
        CDBBatch batch{m_db};
        batch.Write(RequestKey(request.request_id), record);
        m_db.WriteBatch(batch, /*fSync=*/true);
        return response;
    }

    CDBWrapper m_db;
    const std::string m_network;
    const uint256 m_genesis;
    std::mutex m_mutex;
};

} // namespace

struct RemoteCheckpoint::Impl {
    explicit Impl(RemoteCheckpointClientConfig client_config)
        : config{std::move(client_config)}, context{MakeClientContext(config)}
    {
        IgnoreSigPipe();
        if (config.host.empty() || config.port == 0 || config.expected_server_name.empty() ||
            config.network.empty() || config.genesis.IsNull()) {
            throw std::invalid_argument{"remote checkpoint client configuration is incomplete"};
        }
        if (config.timeout <= std::chrono::milliseconds::zero()) {
            throw std::invalid_argument{"remote checkpoint timeout must be positive"};
        }
    }

    WireResponse Exchange(const WireRequest& request)
    {
        const int fd = ConnectSocket(config.host, config.port, config.timeout);
        struct SocketGuard {
            int fd;
            ~SocketGuard() { if (fd >= 0) close(fd); }
        } socket_guard{fd};
        SSLHandle ssl{SSL_new(context.get()), SSL_free};
        if (!ssl || SSL_set_fd(ssl.get(), fd) != 1) {
            throw std::runtime_error{"could not initialize checkpoint TLS session"};
        }
        ConfigureServerName(ssl.get(), config.expected_server_name);
        if (SSL_connect(ssl.get()) != 1 || SSL_get_verify_result(ssl.get()) != X509_V_OK) {
            throw std::runtime_error{"checkpoint server TLS authentication failed"};
        }
        DataStream request_stream{};
        request_stream << request;
        std::vector<unsigned char> payload;
        payload.reserve(request_stream.size());
        for (const std::byte value : request_stream) {
            payload.push_back(std::to_integer<unsigned char>(value));
        }
        if (payload.empty() || payload.size() > MAX_FRAME_SIZE) {
            throw std::runtime_error{"invalid checkpoint request frame size"};
        }
        const uint32_t network_length = htonl(static_cast<uint32_t>(payload.size()));
        SSLWriteAll(ssl.get(), std::span{reinterpret_cast<const unsigned char*>(&network_length),
                                         sizeof(network_length)});
        SSLWriteAll(ssl.get(), payload);
        WireResponse response = ReadResponse(ssl.get());
        if (response.version != PROTOCOL_VERSION || response.request_id != request.request_id ||
            !ValidHead(response.head)) {
            throw std::runtime_error{"checkpoint server returned an invalid response"};
        }
        return response;
    }

    RemoteCheckpointClientConfig config;
    SSLContext context;
};

RemoteCheckpoint::RemoteCheckpoint(RemoteCheckpointClientConfig config)
{
    m_impl = std::make_unique<Impl>(std::move(config));
}

RemoteCheckpoint::~RemoteCheckpoint() = default;

CheckpointReadResult RemoteCheckpoint::Read(CheckpointHead& head) noexcept
{
    try {
        WireRequest request;
        request.request_id = GetRandHash();
        request.network = m_impl->config.network;
        request.genesis = m_impl->config.genesis;
        request.operation = static_cast<uint8_t>(Operation::READ);
        const WireResponse response = m_impl->Exchange(request);
        const auto status = static_cast<ResponseStatus>(response.status);
        if (status == ResponseStatus::OK || status == ResponseStatus::EMPTY) {
            head = response.head;
            return status == ResponseStatus::OK ? CheckpointReadResult::OK
                                                : CheckpointReadResult::EMPTY;
        }
        return CheckpointReadResult::UNAVAILABLE;
    } catch (const std::exception&) {
        return CheckpointReadResult::UNAVAILABLE;
    } catch (...) {
        return CheckpointReadResult::UNAVAILABLE;
    }
}

CheckpointResult RemoteCheckpoint::Advance(const CheckpointHead& expected,
                                           const CheckpointHead& next) noexcept
{
    try {
        WireRequest request;
        request.request_id = GetRandHash();
        request.network = m_impl->config.network;
        request.genesis = m_impl->config.genesis;
        request.operation = static_cast<uint8_t>(Operation::ADVANCE);
        request.expected = expected;
        request.next = next;
        for (int attempt = 0; attempt < 2; ++attempt) {
            try {
                const WireResponse response = m_impl->Exchange(request);
                switch (static_cast<ResponseStatus>(response.status)) {
                case ResponseStatus::ADVANCED:
                    return CheckpointResult::ADVANCED;
                case ResponseStatus::CONFLICT:
                case ResponseStatus::INVALID:
                    return CheckpointResult::CONFLICT;
                case ResponseStatus::OK:
                case ResponseStatus::EMPTY:
                case ResponseStatus::UNAVAILABLE:
                    return CheckpointResult::UNAVAILABLE;
                }
            } catch (const std::exception&) {
                if (attempt == 1) return CheckpointResult::UNAVAILABLE;
            }
        }
    } catch (...) {
        return CheckpointResult::UNAVAILABLE;
    }
    return CheckpointResult::UNAVAILABLE;
}

struct RemoteCheckpointServer::Impl {
    explicit Impl(RemoteCheckpointServerConfig server_config)
        : config{std::move(server_config)},
          authorized_fingerprint{NormalizeFingerprint(config.authorized_client_sha256)},
          context{MakeServerContext(config)},
          bound_port{0},
          store{config.database_path, config.network, config.genesis},
          listener{ListenSocket(config.bind_address, config.port, bound_port)}
    {
        if (config.network.empty() || config.genesis.IsNull() ||
            config.database_path.empty()) {
            throw std::invalid_argument{"remote checkpoint server configuration is incomplete"};
        }
    }

    WireResponse Handle(SSL* ssl)
    {
        Certificate client{SSL_get1_peer_certificate(ssl), X509_free};
        if (!client || SSL_get_verify_result(ssl) != X509_V_OK ||
            CertificateFingerprint(client.get()) != authorized_fingerprint) {
            std::clog << "checkpoint TLS client authentication rejected\n";
            throw std::runtime_error{"unauthorized checkpoint client"};
        }
        const WireRequest request = ReadRequest(ssl);
        WireResponse response = store.Process(request);
        std::clog << "checkpoint operation="
                  << (request.operation == static_cast<uint8_t>(Operation::READ) ? "read" :
                      request.operation == static_cast<uint8_t>(Operation::ADVANCE) ? "advance" :
                                                                                       "invalid")
                  << " status=" << static_cast<unsigned int>(response.status)
                  << " sequence=" << response.head.sequence << '\n';
        return response;
    }

    void ServeConnection(int fd) noexcept
    {
        try {
            SetSocketTimeout(fd, std::chrono::seconds{5});
            SSLHandle ssl{SSL_new(context.get()), SSL_free};
            if (!ssl || SSL_set_fd(ssl.get(), fd) != 1) {
                std::clog << "checkpoint TLS session initialization failed\n";
                return;
            }
            if (SSL_accept(ssl.get()) != 1) {
                std::clog << "checkpoint TLS handshake rejected\n";
                return;
            }
            SendFrame(ssl.get(), Handle(ssl.get()));
        } catch (const std::exception&) {
            std::clog << "checkpoint request rejected\n";
        } catch (...) {
            std::clog << "checkpoint request failed\n";
        }
    }

    RemoteCheckpointServerConfig config;
    std::string authorized_fingerprint;
    SSLContext context;
    uint16_t bound_port{0};
    RemoteStore store;
    int listener{-1};
    std::atomic_bool stopping{false};
};

RemoteCheckpointServer::RemoteCheckpointServer(RemoteCheckpointServerConfig config)
{
    if (config.database_path.empty() || config.network.empty() || config.genesis.IsNull() ||
        config.bind_address.empty()) {
        throw std::invalid_argument{"remote checkpoint server configuration is incomplete"};
    }
    m_impl = std::make_unique<Impl>(std::move(config));
}

RemoteCheckpointServer::~RemoteCheckpointServer()
{
    Stop();
    if (m_impl && m_impl->listener >= 0) close(m_impl->listener);
}

uint16_t RemoteCheckpointServer::Port() const noexcept
{
    return m_impl->bound_port;
}

void RemoteCheckpointServer::Run()
{
    IgnoreSigPipe();
    while (!m_impl->stopping.load()) {
        pollfd descriptor{m_impl->listener, POLLIN, 0};
        const int ready = poll(&descriptor, 1, 250);
        if (ready == 0) continue;
        if (ready < 0) {
            if (errno == EINTR) continue;
            throw std::system_error{errno, std::generic_category(), "checkpoint listener poll failed"};
        }
        const int client = accept(m_impl->listener, nullptr, nullptr);
        if (client < 0) {
            if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) continue;
            if (m_impl->stopping.load()) return;
            throw std::system_error{errno, std::generic_category(), "checkpoint accept failed"};
        }
        m_impl->ServeConnection(client);
        close(client);
    }
}

void RemoteCheckpointServer::Stop() noexcept
{
    if (!m_impl) return;
    m_impl->stopping.store(true);
    if (m_impl->listener >= 0) shutdown(m_impl->listener, SHUT_RDWR);
}

} // namespace bi3lyx::lease
