// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_checkpoint_remote.h>
#include <node/bi3lyx_checkpoint_leveldb.h>

#include <dbwrapper.h>
#include <key.h>
#include <random.h>
#include <serialize.h>
#include <streams.h>
#include <test/util/setup_common.h>

#include <openssl/evp.h>
#include <openssl/pem.h>
#include <openssl/ssl.h>
#include <openssl/x509v3.h>

#include <boost/test/unit_test.hpp>

#include <algorithm>
#include <array>
#include <atomic>
#include <barrier>
#include <cerrno>
#include <csignal>
#include <climits>
#include <cstdio>
#include <filesystem>
#include <exception>
#include <mutex>
#include <memory>
#include <optional>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#include <arpa/inet.h>
#include <netinet/in.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

using namespace bi3lyx::lease;

namespace {

using PrivateKey = std::unique_ptr<EVP_PKEY, decltype(&EVP_PKEY_free)>;
using X509Certificate = std::unique_ptr<X509, decltype(&X509_free)>;
using TestSSLContext = std::unique_ptr<SSL_CTX, decltype(&SSL_CTX_free)>;
using TestSSL = std::unique_ptr<SSL, decltype(&SSL_free)>;

enum class TestOperation : uint8_t {
    READ = 1,
    ADVANCE = 2,
};

enum class TestResponseStatus : uint8_t {
    OK = 1,
    EMPTY = 2,
    ADVANCED = 3,
    CONFLICT = 4,
    UNAVAILABLE = 5,
    INVALID = 6,
};

struct TestWireRequest {
    uint32_t version{1};
    uint256 request_id{};
    std::string network;
    uint256 genesis{};
    uint8_t operation{0};
    CheckpointHead expected;
    CheckpointHead next;

    SERIALIZE_METHODS(TestWireRequest, obj)
    {
        READWRITE(obj.version, obj.request_id, obj.network, obj.genesis, obj.operation,
                  obj.expected, obj.next);
    }
};

struct TestWireResponse {
    uint32_t version{1};
    uint256 request_id{};
    uint8_t status{static_cast<uint8_t>(TestResponseStatus::INVALID)};
    CheckpointHead head;

    SERIALIZE_METHODS(TestWireResponse, obj)
    {
        READWRITE(obj.version, obj.request_id, obj.status, obj.head);
    }
};

void SSLWriteTestBytes(SSL* ssl, std::span<const unsigned char> bytes)
{
    size_t written{0};
    while (written < bytes.size()) {
        const int count = SSL_write(
            ssl, bytes.data() + written,
            static_cast<int>(std::min<size_t>(bytes.size() - written, INT_MAX)));
        if (count <= 0) throw std::runtime_error{"test TLS write failed"};
        written += static_cast<size_t>(count);
    }
}

void SSLReadTestBytes(SSL* ssl, std::span<unsigned char> bytes)
{
    size_t received{0};
    while (received < bytes.size()) {
        const int count = SSL_read(
            ssl, bytes.data() + received,
            static_cast<int>(std::min<size_t>(bytes.size() - received, INT_MAX)));
        if (count <= 0) throw std::runtime_error{"test TLS read failed"};
        received += static_cast<size_t>(count);
    }
}

template <typename Message>
void SendTestFrame(SSL* ssl, const Message& message)
{
    DataStream stream{};
    stream << message;
    std::vector<unsigned char> payload;
    payload.reserve(stream.size());
    for (const std::byte value : stream) payload.push_back(std::to_integer<unsigned char>(value));
    const uint32_t network_length = htonl(static_cast<uint32_t>(payload.size()));
    SSLWriteTestBytes(ssl, std::span{reinterpret_cast<const unsigned char*>(&network_length),
                                     sizeof(network_length)});
    SSLWriteTestBytes(ssl, payload);
}

template <typename Message>
Message ReadTestFrame(SSL* ssl)
{
    uint32_t network_length{0};
    SSLReadTestBytes(ssl, std::span{reinterpret_cast<unsigned char*>(&network_length),
                                    sizeof(network_length)});
    const uint32_t length = ntohl(network_length);
    if (length == 0 || length > 4096) throw std::runtime_error{"invalid test TLS frame"};
    std::vector<unsigned char> payload(length);
    SSLReadTestBytes(ssl, payload);
    DataStream stream{std::span<const uint8_t>{payload}};
    Message message;
    stream >> message;
    if (!stream.empty()) throw std::runtime_error{"trailing test TLS frame data"};
    return message;
}

TestSSLContext MakeProxyServerContext(const RemoteCheckpointServerConfig& config)
{
    TestSSLContext context{SSL_CTX_new(TLS_server_method()), SSL_CTX_free};
    if (!context ||
        SSL_CTX_set_min_proto_version(context.get(), TLS1_2_VERSION) != 1 ||
        SSL_CTX_load_verify_locations(context.get(), config.ca_certificate.c_str(), nullptr) != 1 ||
        SSL_CTX_use_certificate_chain_file(context.get(), config.server_certificate.c_str()) != 1 ||
        SSL_CTX_use_PrivateKey_file(context.get(), config.server_private_key.c_str(),
                                    SSL_FILETYPE_PEM) != 1 ||
        SSL_CTX_check_private_key(context.get()) != 1) {
        throw std::runtime_error{"test proxy server TLS setup failed"};
    }
    SSL_CTX_set_verify(context.get(), SSL_VERIFY_PEER | SSL_VERIFY_FAIL_IF_NO_PEER_CERT,
                       nullptr);
    return context;
}

TestSSLContext MakeProxyClientContext(const RemoteCheckpointClientConfig& config)
{
    TestSSLContext context{SSL_CTX_new(TLS_client_method()), SSL_CTX_free};
    if (!context ||
        SSL_CTX_set_min_proto_version(context.get(), TLS1_2_VERSION) != 1 ||
        SSL_CTX_load_verify_locations(context.get(), config.ca_certificate.c_str(), nullptr) != 1 ||
        SSL_CTX_use_certificate_chain_file(context.get(), config.client_certificate.c_str()) != 1 ||
        SSL_CTX_use_PrivateKey_file(context.get(), config.client_private_key.c_str(),
                                    SSL_FILETYPE_PEM) != 1 ||
        SSL_CTX_check_private_key(context.get()) != 1) {
        throw std::runtime_error{"test proxy client TLS setup failed"};
    }
    SSL_CTX_set_verify(context.get(), SSL_VERIFY_PEER, nullptr);
    return context;
}

PrivateKey GeneratePrivateKey()
{
    std::unique_ptr<EVP_PKEY_CTX, decltype(&EVP_PKEY_CTX_free)> context{
        EVP_PKEY_CTX_new_id(EVP_PKEY_EC, nullptr), EVP_PKEY_CTX_free};
    EVP_PKEY* key{nullptr};
    if (!context || EVP_PKEY_keygen_init(context.get()) <= 0 ||
        EVP_PKEY_CTX_set_ec_paramgen_curve_nid(context.get(), NID_X9_62_prime256v1) <= 0 ||
        EVP_PKEY_keygen(context.get(), &key) <= 0) {
        throw std::runtime_error{"test certificate key generation failed"};
    }
    return PrivateKey{key, EVP_PKEY_free};
}

void AddCertificateExtension(X509* certificate, X509* issuer, int nid,
                             const char* value)
{
    X509V3_CTX context;
    X509V3_set_ctx(&context, issuer, certificate, nullptr, nullptr, 0);
    X509_EXTENSION* extension =
        X509V3_EXT_conf_nid(nullptr, &context, nid, const_cast<char*>(value));
    if (!extension) throw std::runtime_error{"test certificate extension creation failed"};
    const int added = X509_add_ext(certificate, extension, -1);
    X509_EXTENSION_free(extension);
    if (added != 1) throw std::runtime_error{"test certificate extension insertion failed"};
}

X509Certificate GenerateCertificate(EVP_PKEY* public_key, X509* issuer,
                                    EVP_PKEY* issuer_key, const std::string& common_name,
                                    long serial, bool is_ca, bool server_certificate,
                                    bool expired = false)
{
    X509Certificate certificate{X509_new(), X509_free};
    if (!certificate || X509_set_version(certificate.get(), 2) != 1 ||
        ASN1_INTEGER_set(X509_get_serialNumber(certificate.get()), serial) != 1 ||
        !X509_gmtime_adj(X509_getm_notBefore(certificate.get()), expired ? -7200 : -60) ||
        !X509_gmtime_adj(X509_getm_notAfter(certificate.get()),
                         expired ? -3600 : 30 * 24 * 60 * 60) ||
        X509_set_pubkey(certificate.get(), public_key) != 1) {
        throw std::runtime_error{"test certificate initialization failed"};
    }
    X509_NAME* subject = X509_get_subject_name(certificate.get());
    if (X509_NAME_add_entry_by_txt(
            subject, "CN", MBSTRING_ASC,
            reinterpret_cast<const unsigned char*>(common_name.c_str()), -1, -1, 0) != 1 ||
        X509_set_issuer_name(certificate.get(),
                             issuer ? X509_get_subject_name(issuer) : subject) != 1) {
        throw std::runtime_error{"test certificate subject initialization failed"};
    }

    AddCertificateExtension(certificate.get(), issuer ? issuer : certificate.get(),
                            NID_basic_constraints,
                            is_ca ? "critical,CA:TRUE" : "critical,CA:FALSE");
    AddCertificateExtension(certificate.get(), issuer ? issuer : certificate.get(),
                            NID_key_usage,
                            is_ca ? "critical,keyCertSign,cRLSign"
                                  : "critical,digitalSignature");
    if (!is_ca) {
        AddCertificateExtension(certificate.get(), issuer, NID_ext_key_usage,
                                server_certificate ? "serverAuth" : "clientAuth");
        if (server_certificate) {
            AddCertificateExtension(certificate.get(), issuer, NID_subject_alt_name,
                                    "DNS:localhost,IP:127.0.0.1");
        }
    }
    if (X509_sign(certificate.get(), issuer_key, EVP_sha256()) <= 0) {
        throw std::runtime_error{"test certificate signing failed"};
    }
    return certificate;
}

void WritePrivateKey(EVP_PKEY* key, const fs::path& path)
{
    FILE* file = std::fopen(path.c_str(), "wb");
    if (!file) throw std::runtime_error{"could not create test private key"};
    const int written = PEM_write_PrivateKey(file, key, nullptr, nullptr, 0, nullptr, nullptr);
    std::fclose(file);
    if (written != 1) throw std::runtime_error{"could not write test private key"};
    if (chmod(path.c_str(), S_IRUSR | S_IWUSR) != 0) {
        throw std::runtime_error{"could not restrict test private key permissions"};
    }
}

void WriteCertificate(X509* certificate, const fs::path& path)
{
    FILE* file = std::fopen(path.c_str(), "wb");
    if (!file) throw std::runtime_error{"could not create test certificate"};
    const int written = PEM_write_X509(file, certificate);
    std::fclose(file);
    if (written != 1) throw std::runtime_error{"could not write test certificate"};
}

std::string Fingerprint(X509* certificate)
{
    std::array<unsigned char, EVP_MAX_MD_SIZE> digest{};
    unsigned int length{0};
    if (X509_digest(certificate, EVP_sha256(), digest.data(), &length) != 1 || length != 32) {
        throw std::runtime_error{"could not fingerprint test certificate"};
    }
    static constexpr char HEX[] = "0123456789abcdef";
    std::string result;
    result.reserve(length * 2);
    for (unsigned int i = 0; i < length; ++i) {
        result.push_back(HEX[digest[i] >> 4]);
        result.push_back(HEX[digest[i] & 15]);
    }
    return result;
}

struct TestCertificates {
    fs::path ca;
    fs::path server_certificate;
    fs::path server_key;
    fs::path bad_server_certificate;
    fs::path bad_server_key;
    fs::path expired_server_certificate;
    fs::path expired_server_key;
    fs::path client_certificate;
    fs::path client_key;
    fs::path bad_client_certificate;
    fs::path bad_client_key;
    fs::path expired_client_certificate;
    fs::path expired_client_key;
    std::string client_fingerprint;
};

TestCertificates CreateTestCertificates(const fs::path& root)
{
    fs::create_directories(root);
    PrivateKey ca_key = GeneratePrivateKey();
    X509Certificate ca_certificate =
        GenerateCertificate(ca_key.get(), nullptr, ca_key.get(), "BI3LYX Test CA", 1, true, false);
    PrivateKey alternate_ca_key = GeneratePrivateKey();
    X509Certificate alternate_ca_certificate =
        GenerateCertificate(alternate_ca_key.get(), nullptr, alternate_ca_key.get(),
                            "BI3LYX Alternate Test CA", 2, true, false);

    TestCertificates files;
    files.ca = root / "test-ca.pem";
    WriteCertificate(ca_certificate.get(), files.ca);
    const auto write_leaf = [&](const std::string& name, long serial, X509* issuer,
                                EVP_PKEY* issuer_key, bool server, bool expired,
                                fs::path& certificate_path, fs::path& key_path) {
        PrivateKey key = GeneratePrivateKey();
        X509Certificate certificate = GenerateCertificate(
            key.get(), issuer, issuer_key, name, serial, false, server, expired);
        certificate_path = root / fs::u8path(name + ".pem");
        key_path = root / fs::u8path(name + ".key");
        WriteCertificate(certificate.get(), certificate_path);
        WritePrivateKey(key.get(), key_path);
        return std::pair{std::move(key), std::move(certificate)};
    };

    (void)write_leaf("server", 10, ca_certificate.get(), ca_key.get(),
                     true, false, files.server_certificate, files.server_key);
    auto client = write_leaf("client", 11, ca_certificate.get(), ca_key.get(),
                             false, false, files.client_certificate, files.client_key);
    files.client_fingerprint = Fingerprint(client.second.get());
    (void)write_leaf("bad-server", 12, alternate_ca_certificate.get(),
                     alternate_ca_key.get(), true, false,
                     files.bad_server_certificate, files.bad_server_key);
    (void)write_leaf("expired-server", 13, ca_certificate.get(), ca_key.get(),
                     true, true, files.expired_server_certificate,
                     files.expired_server_key);
    (void)write_leaf("bad-client", 14, alternate_ca_certificate.get(),
                     alternate_ca_key.get(), false, false,
                     files.bad_client_certificate, files.bad_client_key);
    (void)write_leaf("expired-client", 15, ca_certificate.get(), ca_key.get(),
                     false, true, files.expired_client_certificate,
                     files.expired_client_key);
    return files;
}

class CheckpointServerProcess {
public:
    explicit CheckpointServerProcess(RemoteCheckpointServerConfig config)
        : m_config{std::move(config)}
    {
        Start();
    }

    ~CheckpointServerProcess() { Stop(); }

    CheckpointServerProcess(const CheckpointServerProcess&) = delete;
    CheckpointServerProcess& operator=(const CheckpointServerProcess&) = delete;

    uint16_t Port() const { return m_port; }

    void Restart()
    {
        Stop();
        Start();
    }

    void Stop()
    {
        if (m_pid <= 0) return;
        if (kill(m_pid, SIGTERM) != 0 && errno != ESRCH) {
            throw std::runtime_error{"could not stop owned test checkpoint process"};
        }
        int status{0};
        while (waitpid(m_pid, &status, 0) < 0 && errno == EINTR) {}
        m_pid = -1;
    }

private:
    void Start()
    {
        int ready_pipe[2];
        if (pipe(ready_pipe) != 0) throw std::runtime_error{"test process pipe failed"};
        const pid_t child = fork();
        if (child < 0) {
            close(ready_pipe[0]);
            close(ready_pipe[1]);
            throw std::runtime_error{"test checkpoint server fork failed"};
        }
        if (child == 0) {
            close(ready_pipe[0]);
            try {
                RemoteCheckpointServer server{m_config};
                const uint16_t port = server.Port();
                const auto* bytes = reinterpret_cast<const unsigned char*>(&port);
                size_t written{0};
                while (written < sizeof(port)) {
                    const ssize_t count = write(ready_pipe[1], bytes + written,
                                                sizeof(port) - written);
                    if (count <= 0) _exit(70);
                    written += static_cast<size_t>(count);
                }
                close(ready_pipe[1]);
                server.Run();
                _exit(0);
            } catch (...) {
                _exit(71);
            }
        }
        close(ready_pipe[1]);
        size_t received{0};
        auto* bytes = reinterpret_cast<unsigned char*>(&m_port);
        while (received < sizeof(m_port)) {
            const ssize_t count = read(ready_pipe[0], bytes + received,
                                       sizeof(m_port) - received);
            if (count <= 0) {
                close(ready_pipe[0]);
                int status{0};
                waitpid(child, &status, 0);
                throw std::runtime_error{"test checkpoint server failed to start"};
            }
            received += static_cast<size_t>(count);
        }
        close(ready_pipe[0]);
        m_pid = child;
    }

    RemoteCheckpointServerConfig m_config;
    pid_t m_pid{-1};
    uint16_t m_port{0};
};

class DropCommittedResponseProxy {
public:
    DropCommittedResponseProxy(RemoteCheckpointClientConfig client_config,
                               RemoteCheckpointServerConfig server_config)
        : m_client_config{std::move(client_config)},
          m_server_config{std::move(server_config)},
          m_server_context{MakeProxyServerContext(m_server_config)},
          m_client_context{MakeProxyClientContext(m_client_config)}
    {
        m_listener = socket(AF_INET, SOCK_STREAM, 0);
        if (m_listener < 0) throw std::runtime_error{"test proxy socket creation failed"};
        int reuse{1};
        setsockopt(m_listener, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));
        sockaddr_in address{};
        address.sin_family = AF_INET;
        address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        address.sin_port = 0;
        if (bind(m_listener, reinterpret_cast<sockaddr*>(&address), sizeof(address)) != 0 ||
            listen(m_listener, 4) != 0) {
            close(m_listener);
            m_listener = -1;
            throw std::runtime_error{"test proxy listener setup failed"};
        }
        socklen_t address_length = sizeof(address);
        if (getsockname(m_listener, reinterpret_cast<sockaddr*>(&address), &address_length) != 0) {
            close(m_listener);
            m_listener = -1;
            throw std::runtime_error{"test proxy port lookup failed"};
        }
        m_port = ntohs(address.sin_port);
        m_thread = std::thread{[this] { Run(); }};
    }

    ~DropCommittedResponseProxy() { Stop(); }

    DropCommittedResponseProxy(const DropCommittedResponseProxy&) = delete;
    DropCommittedResponseProxy& operator=(const DropCommittedResponseProxy&) = delete;

    uint16_t Port() const { return m_port; }

    void Stop()
    {
        if (!m_thread.joinable()) return;
        m_stopping.store(true);
        shutdown(m_listener, SHUT_RDWR);
        m_thread.join();
        close(m_listener);
        m_listener = -1;
    }

    std::vector<TestWireRequest> Requests() const
    {
        std::lock_guard lock{m_mutex};
        if (m_error) std::rethrow_exception(m_error);
        return m_requests;
    }

    TestWireResponse ReplayDroppedRequest()
    {
        TestWireRequest request;
        {
            std::lock_guard lock{m_mutex};
            if (m_error) std::rethrow_exception(m_error);
            if (!m_dropped_request) {
                throw std::runtime_error{"test proxy did not drop a committed response"};
            }
            request = *m_dropped_request;
        }

        const int fd = ConnectUpstream();
        TestSSL ssl{SSL_new(m_client_context.get()), SSL_free};
        if (!ssl || SSL_set_fd(ssl.get(), fd) != 1) {
            close(fd);
            throw std::runtime_error{"test replay TLS setup failed"};
        }
        if (SSL_set_tlsext_host_name(ssl.get(), m_client_config.expected_server_name.c_str()) != 1 ||
            SSL_set1_host(ssl.get(), m_client_config.expected_server_name.c_str()) != 1 ||
            SSL_connect(ssl.get()) != 1 || SSL_get_verify_result(ssl.get()) != X509_V_OK) {
            close(fd);
            throw std::runtime_error{"test replay TLS authentication failed"};
        }
        SendTestFrame(ssl.get(), request);
        TestWireResponse response = ReadTestFrame<TestWireResponse>(ssl.get());
        close(fd);
        return response;
    }

    TestWireResponse DroppedResponse() const
    {
        std::lock_guard lock{m_mutex};
        if (m_error) std::rethrow_exception(m_error);
        if (!m_dropped_response) {
            throw std::runtime_error{"test proxy did not capture a committed response"};
        }
        return *m_dropped_response;
    }

private:
    int ConnectUpstream() const
    {
        const int fd = socket(AF_INET, SOCK_STREAM, 0);
        if (fd < 0) throw std::runtime_error{"test proxy upstream socket failed"};
        timeval timeout{5, 0};
        setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
        setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof(timeout));
        sockaddr_in address{};
        address.sin_family = AF_INET;
        address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        address.sin_port = htons(m_server_config.port);
        if (connect(fd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) != 0) {
            close(fd);
            throw std::runtime_error{"test proxy could not connect upstream"};
        }
        return fd;
    }

    void Handle(int downstream_fd)
    {
        timeval timeout{5, 0};
        setsockopt(downstream_fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
        setsockopt(downstream_fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof(timeout));
        TestSSL downstream{SSL_new(m_server_context.get()), SSL_free};
        if (!downstream || SSL_set_fd(downstream.get(), downstream_fd) != 1 ||
            SSL_accept(downstream.get()) != 1) {
            throw std::runtime_error{"test proxy client TLS handshake failed"};
        }
        TestWireRequest request = ReadTestFrame<TestWireRequest>(downstream.get());

        const int upstream_fd = ConnectUpstream();
        TestSSL upstream{SSL_new(m_client_context.get()), SSL_free};
        if (!upstream || SSL_set_fd(upstream.get(), upstream_fd) != 1 ||
            SSL_set_tlsext_host_name(upstream.get(),
                                     m_client_config.expected_server_name.c_str()) != 1 ||
            SSL_set1_host(upstream.get(), m_client_config.expected_server_name.c_str()) != 1 ||
            SSL_connect(upstream.get()) != 1 ||
            SSL_get_verify_result(upstream.get()) != X509_V_OK) {
            close(upstream_fd);
            throw std::runtime_error{"test proxy upstream TLS authentication failed"};
        }
        SendTestFrame(upstream.get(), request);
        const TestWireResponse response = ReadTestFrame<TestWireResponse>(upstream.get());
        close(upstream_fd);

        {
            std::lock_guard lock{m_mutex};
            m_requests.push_back(request);
            if (!m_dropped_request &&
                request.operation == static_cast<uint8_t>(TestOperation::ADVANCE) &&
                response.status == static_cast<uint8_t>(TestResponseStatus::ADVANCED)) {
                m_dropped_request = request;
                m_dropped_response = response;
                return;
            }
        }
        SendTestFrame(downstream.get(), response);
    }

    void Run() noexcept
    {
        try {
            while (!m_stopping.load()) {
                pollfd descriptor{m_listener, POLLIN, 0};
                const int ready = poll(&descriptor, 1, 100);
                if (ready == 0) continue;
                if (ready < 0) {
                    if (errno == EINTR || m_stopping.load()) continue;
                    throw std::runtime_error{"test proxy poll failed"};
                }
                const int downstream = accept(m_listener, nullptr, nullptr);
                if (downstream < 0) {
                    if (errno == EINTR || m_stopping.load()) continue;
                    throw std::runtime_error{"test proxy accept failed"};
                }
                try {
                    Handle(downstream);
                } catch (...) {
                    close(downstream);
                    throw;
                }
                close(downstream);
            }
        } catch (...) {
            std::lock_guard lock{m_mutex};
            m_error = std::current_exception();
        }
    }

    RemoteCheckpointClientConfig m_client_config;
    RemoteCheckpointServerConfig m_server_config;
    TestSSLContext m_server_context;
    TestSSLContext m_client_context;
    int m_listener{-1};
    uint16_t m_port{0};
    std::atomic_bool m_stopping{false};
    std::thread m_thread;
    mutable std::mutex m_mutex;
    std::vector<TestWireRequest> m_requests;
    std::optional<TestWireRequest> m_dropped_request;
    std::optional<TestWireResponse> m_dropped_response;
    std::exception_ptr m_error;
};

struct RemoteCheckpointTestSetup : BasicTestingSetup {
    RemoteCheckpointTestSetup()
        : BasicTestingSetup(ChainType::REGTEST,
                            TestOpts{.setup_net = false,
                                     .setup_validation_interface = false}),
          root{m_path_root / "remote-checkpoint-tls"},
          certificates{CreateTestCertificates(root / "certs")},
          network{"remote-checkpoint-test"},
          genesis{GetRandHash()}
    {
    }

    RemoteCheckpointServerConfig ServerConfig(const fs::path& database) const
    {
        RemoteCheckpointServerConfig config;
        config.bind_address = "127.0.0.1";
        config.port = 0;
        config.network = network;
        config.genesis = genesis;
        config.database_path = database;
        config.ca_certificate = certificates.ca;
        config.server_certificate = certificates.server_certificate;
        config.server_private_key = certificates.server_key;
        config.authorized_client_sha256 = certificates.client_fingerprint;
        return config;
    }

    RemoteCheckpointClientConfig ClientConfig(uint16_t port) const
    {
        RemoteCheckpointClientConfig config;
        config.host = "127.0.0.1";
        config.port = port;
        config.expected_server_name = "localhost";
        config.network = network;
        config.genesis = genesis;
        config.ca_certificate = certificates.ca;
        config.client_certificate = certificates.client_certificate;
        config.client_private_key = certificates.client_key;
        config.timeout = std::chrono::milliseconds{1500};
        return config;
    }

    fs::path root;
    TestCertificates certificates;
    std::string network;
    uint256 genesis;
};

class TestClock final : public Clock {
public:
    ClockSample Now() const override { return {1000, 100'000, "remote-checkpoint-test"}; }
};

class AdjustableTestClock final : public Clock {
public:
    ClockSample Now() const override { return m_sample; }

    void Set(int64_t wall_seconds, int64_t monotonic_milliseconds)
    {
        m_sample.wall_utc_seconds = wall_seconds;
        m_sample.monotonic_milliseconds = monotonic_milliseconds;
    }

private:
    ClockSample m_sample{1000, 100'000, "remote-checkpoint-restore-test"};
};

struct TestJournalHead {
    uint64_t sequence{0};
    uint256 hash{};
    int64_t last_seen_time{0};
    int64_t last_seen_monotonic_milliseconds{0};
    std::string process_epoch;

    SERIALIZE_METHODS(TestJournalHead, obj)
    {
        READWRITE(obj.sequence, obj.hash, obj.last_seen_time,
                  obj.last_seen_monotonic_milliseconds, obj.process_epoch);
    }
};

CheckpointHead ReadJournalHead(const fs::path& path)
{
    CDBWrapper database{
        DBParams{.path = path, .cache_bytes = 1 << 20, .obfuscate = false}};
    TestJournalHead head;
    const auto result = database.TryRead(std::string{"head"}, head);
    if (!result.has_value() || !result.value()) {
        throw std::runtime_error{"test journal head is unavailable"};
    }
    return {head.sequence, head.hash};
}

void CopyDatabaseSnapshot(const fs::path& source, const fs::path& destination)
{
    fs::remove_all(destination);
    fs::copy(source, destination, fs::copy_options::recursive);
}

} // namespace

BOOST_FIXTURE_TEST_SUITE(bi3lyx_remote_checkpoint_tests, RemoteCheckpointTestSetup)

BOOST_AUTO_TEST_CASE(remote_checkpoint_valid_mtls_initializes_and_advances)
{
    CheckpointServerProcess server{ServerConfig(root / "valid-store")};
    RemoteCheckpoint checkpoint{ClientConfig(server.Port())};
    CheckpointHead head;
    BOOST_CHECK(checkpoint.Read(head) == CheckpointReadResult::EMPTY);
    BOOST_CHECK(head == CheckpointHead{});

    const CheckpointHead first{1, GetRandHash()};
    BOOST_CHECK(checkpoint.Advance({}, first) == CheckpointResult::ADVANCED);
    BOOST_CHECK(checkpoint.Read(head) == CheckpointReadResult::OK);
    BOOST_CHECK(head == first);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_retries_lost_post_commit_response_after_restart)
{
    const fs::path database = root / "lost-response-store";
    auto server_config = ServerConfig(database);
    CheckpointServerProcess server{server_config};
    server_config.port = server.Port();

    RemoteCheckpoint direct{ClientConfig(server.Port())};
    CheckpointHead head;
    BOOST_REQUIRE(direct.Read(head) == CheckpointReadResult::EMPTY);
    BOOST_CHECK_EQUAL(head.sequence, 0U);
    BOOST_CHECK(head.hash.IsNull());

    DropCommittedResponseProxy proxy{ClientConfig(server.Port()), server_config};
    auto proxied_config = ClientConfig(proxy.Port());
    RemoteCheckpoint checkpoint{proxied_config};
    const CheckpointHead committed{1, GetRandHash()};
    BOOST_REQUIRE(checkpoint.Advance({}, committed) == CheckpointResult::ADVANCED);

    const auto requests_after_retry = proxy.Requests();
    BOOST_REQUIRE_EQUAL(requests_after_retry.size(), 2U);
    BOOST_CHECK_EQUAL(requests_after_retry[0].operation,
                      static_cast<uint8_t>(TestOperation::ADVANCE));
    BOOST_CHECK(requests_after_retry[0].request_id ==
                requests_after_retry[1].request_id);
    BOOST_CHECK(requests_after_retry[0].expected == requests_after_retry[1].expected);
    BOOST_CHECK(requests_after_retry[0].next == requests_after_retry[1].next);
    BOOST_CHECK(requests_after_retry[0].next == committed);

    const TestWireResponse lost_response = proxy.DroppedResponse();
    BOOST_CHECK_EQUAL(lost_response.status,
                      static_cast<uint8_t>(TestResponseStatus::ADVANCED));
    BOOST_CHECK(lost_response.request_id == requests_after_retry[0].request_id);
    BOOST_CHECK(lost_response.head == committed);
    BOOST_REQUIRE(direct.Read(head) == CheckpointReadResult::OK);
    BOOST_CHECK_EQUAL(head.sequence, 1U);
    BOOST_CHECK(head.hash == committed.hash);

    server.Stop();
    CheckpointServerProcess restarted{server_config};
    const CheckpointHead second{2, GetRandHash()};
    BOOST_CHECK(checkpoint.Advance(committed, second) == CheckpointResult::ADVANCED);
    const TestWireResponse replayed = proxy.ReplayDroppedRequest();
    BOOST_CHECK_EQUAL(replayed.status, static_cast<uint8_t>(TestResponseStatus::ADVANCED));
    BOOST_CHECK(replayed.request_id == requests_after_retry[0].request_id);
    BOOST_CHECK(replayed.head == lost_response.head);

    const CheckpointHead conflicting{1, GetRandHash()};
    BOOST_REQUIRE(conflicting.hash != committed.hash);
    BOOST_CHECK(checkpoint.Advance({}, conflicting) == CheckpointResult::CONFLICT);
    const auto all_requests = proxy.Requests();
    BOOST_REQUIRE_EQUAL(all_requests.size(), 4U);
    BOOST_CHECK(all_requests[2].request_id != requests_after_retry[0].request_id);
    BOOST_CHECK(all_requests[3].request_id != requests_after_retry[0].request_id);
    BOOST_CHECK(all_requests[3].request_id != all_requests[2].request_id);
    BOOST_CHECK(all_requests[3].expected == CheckpointHead{});
    BOOST_CHECK(all_requests[3].next == conflicting);

    BOOST_REQUIRE(direct.Read(head) == CheckpointReadResult::OK);
    BOOST_CHECK_EQUAL(head.sequence, 2U);
    BOOST_CHECK(head.hash == second.hash);

    restarted.Stop();
    RemoteCheckpoint unavailable{ClientConfig(server.Port())};
    BOOST_CHECK(unavailable.Advance({}, CheckpointHead{1, GetRandHash()}) ==
                CheckpointResult::UNAVAILABLE);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_freezes_when_only_remote_checkpoint_is_restored)
{
    const fs::path journal = root / "journal-ahead";
    const fs::path database = root / "checkpoint-ahead-snapshot";
    auto server_config = ServerConfig(database);
    CheckpointServerProcess initial_server{server_config};
    server_config.port = initial_server.Port();

    CKey key;
    key.MakeNewKey(true);
    TestClock clock;
    Lease lease;
    CheckpointHead old_head;
    {
        RemoteCheckpoint checkpoint{ClientConfig(initial_server.Port())};
        Sequencer sequencer{journal, network, genesis, key.GetPubKey(), checkpoint, clock};
        lease = sequencer.CreateLease(/*ttl_seconds=*/30);
        old_head = sequencer.GetHead();
    }
    initial_server.Stop();
    const fs::path old_checkpoint_snapshot = root / "old-checkpoint-snapshot";
    CopyDatabaseSnapshot(database, old_checkpoint_snapshot);

    CheckpointHead advanced_head;
    {
        CheckpointServerProcess current_server{server_config};
        RemoteCheckpoint checkpoint{ClientConfig(current_server.Port())};
        Sequencer sequencer{journal, network, genesis, key.GetPubKey(), checkpoint, clock};
        BOOST_REQUIRE(!sequencer.IsFrozen());
        sequencer.BeginIntent(lease.id, lease.epoch);
        advanced_head = sequencer.GetHead();
        BOOST_CHECK_EQUAL(advanced_head.sequence, old_head.sequence + 1);
        BOOST_CHECK(advanced_head.hash != old_head.hash);
        current_server.Stop();
    }

    CopyDatabaseSnapshot(old_checkpoint_snapshot, database);
    CheckpointServerProcess restored_server{server_config};
    RemoteCheckpoint stale_checkpoint{ClientConfig(restored_server.Port())};
    CheckpointHead restored_head;
    BOOST_REQUIRE(stale_checkpoint.Read(restored_head) == CheckpointReadResult::OK);
    BOOST_CHECK(restored_head == old_head);
    BOOST_CHECK(ReadJournalHead(journal) == advanced_head);

    Sequencer recovered{journal, network, genesis, key.GetPubKey(),
                        stale_checkpoint, clock};
    BOOST_CHECK(recovered.IsFrozen());
    BOOST_CHECK_THROW(recovered.GetHead(), Error);
    BOOST_CHECK_THROW(recovered.CheckLease(lease.id, lease.epoch), Error);
    BOOST_CHECK(recovered.IsFrozen());
    BOOST_REQUIRE(stale_checkpoint.Read(restored_head) == CheckpointReadResult::OK);
    BOOST_CHECK(restored_head == old_head);
    restored_server.Stop();
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_freezes_when_only_journal_is_restored)
{
    const fs::path journal = root / "journal-rollback";
    const fs::path database = root / "checkpoint-current";
    auto server_config = ServerConfig(database);
    CheckpointServerProcess initial_server{server_config};
    server_config.port = initial_server.Port();

    CKey key;
    key.MakeNewKey(true);
    TestClock clock;
    Lease lease;
    CheckpointHead old_head;
    {
        RemoteCheckpoint checkpoint{ClientConfig(initial_server.Port())};
        Sequencer sequencer{journal, network, genesis, key.GetPubKey(), checkpoint, clock};
        lease = sequencer.CreateLease(/*ttl_seconds=*/30);
        old_head = sequencer.GetHead();
    }
    initial_server.Stop();
    const fs::path old_journal_snapshot = root / "old-journal-snapshot";
    CopyDatabaseSnapshot(journal, old_journal_snapshot);

    CheckpointHead current_head;
    {
        CheckpointServerProcess current_server{server_config};
        RemoteCheckpoint checkpoint{ClientConfig(current_server.Port())};
        Sequencer sequencer{journal, network, genesis, key.GetPubKey(), checkpoint, clock};
        BOOST_REQUIRE(!sequencer.IsFrozen());
        sequencer.BeginIntent(lease.id, lease.epoch);
        current_head = sequencer.GetHead();
        BOOST_CHECK_EQUAL(current_head.sequence, old_head.sequence + 1);
        BOOST_CHECK(current_head.hash != old_head.hash);
        current_server.Stop();
    }

    CopyDatabaseSnapshot(old_journal_snapshot, journal);
    CheckpointServerProcess restarted_server{server_config};
    RemoteCheckpoint current_checkpoint{ClientConfig(restarted_server.Port())};
    CheckpointHead remote_head;
    BOOST_REQUIRE(current_checkpoint.Read(remote_head) == CheckpointReadResult::OK);
    BOOST_CHECK(remote_head == current_head);
    BOOST_CHECK(ReadJournalHead(journal) == old_head);

    Sequencer recovered{journal, network, genesis, key.GetPubKey(),
                        current_checkpoint, clock};
    BOOST_CHECK(recovered.IsFrozen());
    BOOST_CHECK_THROW(recovered.GetHead(), Error);
    BOOST_CHECK_THROW(recovered.CheckLease(lease.id, lease.epoch), Error);
    BOOST_CHECK(recovered.IsFrozen());
    BOOST_REQUIRE(current_checkpoint.Read(remote_head) == CheckpointReadResult::OK);
    BOOST_CHECK(remote_head == current_head);
    restarted_server.Stop();
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_freezes_on_same_sequence_hash_divergence)
{
    const fs::path journal = root / "divergent-journal";
    const fs::path journal_checkpoint_db = root / "journal-source-store";
    auto journal_server_config = ServerConfig(journal_checkpoint_db);
    CheckpointServerProcess journal_server{journal_server_config};
    journal_server_config.port = journal_server.Port();

    CKey key;
    key.MakeNewKey(true);
    TestClock clock;
    CheckpointHead journal_head;
    {
        RemoteCheckpoint checkpoint{ClientConfig(journal_server.Port())};
        Sequencer sequencer{journal, network, genesis, key.GetPubKey(), checkpoint, clock};
        sequencer.CreateLease(/*ttl_seconds=*/30);
        journal_head = sequencer.GetHead();
    }
    journal_server.Stop();

    const fs::path divergent_store = root / "divergent-checkpoint";
    CheckpointServerProcess divergent_server{ServerConfig(divergent_store)};
    RemoteCheckpoint divergent_checkpoint{ClientConfig(divergent_server.Port())};
    const CheckpointHead divergent_head{journal_head.sequence, GetRandHash()};
    BOOST_REQUIRE(divergent_head.hash != journal_head.hash);
    BOOST_REQUIRE(divergent_checkpoint.Advance({}, divergent_head) ==
                  CheckpointResult::ADVANCED);
    CheckpointHead observed;
    BOOST_REQUIRE(divergent_checkpoint.Read(observed) == CheckpointReadResult::OK);
    BOOST_CHECK_EQUAL(observed.sequence, journal_head.sequence);
    BOOST_CHECK(observed.hash == divergent_head.hash);
    BOOST_CHECK(observed.hash != journal_head.hash);

    Sequencer recovered{journal, network, genesis, key.GetPubKey(),
                        divergent_checkpoint, clock};
    BOOST_CHECK(recovered.IsFrozen());
    BOOST_CHECK_THROW(recovered.GetHead(), Error);
    BOOST_CHECK(recovered.IsFrozen());
    divergent_server.Stop();
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_terminal_grants_and_single_restore_fail_closed)
{
    const fs::path journal = root / "terminal-journal";
    const fs::path database = root / "terminal-checkpoint";
    auto server_config = ServerConfig(database);
    CheckpointServerProcess initial_server{server_config};
    server_config.port = initial_server.Port();

    CKey key;
    key.MakeNewKey(true);
    LocalCKeyProvider provider;
    provider.AddKey("authority", 1, CKey{key}, true);
    AdjustableTestClock clock;
    Lease consumed_lease;
    Lease revoked_lease;
    Lease expired_lease;
    Grant formerly_active_grant;
    CheckpointHead snapshot_head;
    {
        RemoteCheckpoint checkpoint{ClientConfig(initial_server.Port())};
        Sequencer sequencer{journal, network, genesis, key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, provider};
        consumed_lease = authority.CreateLease(/*ttl_seconds=*/1000);
        formerly_active_grant =
            authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/100);
        snapshot_head = sequencer.GetHead();
        BOOST_CHECK(sequencer.VerifyGrant(formerly_active_grant));
    }
    initial_server.Stop();

    const fs::path snapshot_journal = root / "terminal-journal-snapshot";
    const fs::path snapshot_checkpoint = root / "terminal-checkpoint-snapshot";
    CopyDatabaseSnapshot(journal, snapshot_journal);
    CopyDatabaseSnapshot(database, snapshot_checkpoint);

    CheckpointHead terminal_head;
    {
        CheckpointServerProcess current_server{server_config};
        RemoteCheckpoint checkpoint{ClientConfig(current_server.Port())};
        Sequencer sequencer{journal, network, genesis, key.GetPubKey(), checkpoint, clock};
        Authority authority{sequencer, provider};
        BOOST_REQUIRE(!sequencer.IsFrozen());
        sequencer.ConsumeGrant(formerly_active_grant.id, formerly_active_grant.GetHash());
        BOOST_CHECK(sequencer.CheckLease(consumed_lease.id, consumed_lease.epoch).status ==
                    Status::CONSUMED);
        BOOST_CHECK(!sequencer.VerifyGrant(formerly_active_grant));

        revoked_lease = authority.CreateLease(/*ttl_seconds=*/1000);
        sequencer.BeginIntent(revoked_lease.id, revoked_lease.epoch);
        BOOST_CHECK(sequencer.CheckLease(revoked_lease.id, revoked_lease.epoch).status ==
                    Status::REVOKED);

        expired_lease = authority.CreateLease(/*ttl_seconds=*/2);
        const Grant expired_grant = authority.IssueGrant(GetRandHash(), /*ttl_seconds=*/1);
        clock.Set(1003, 103'000);
        BOOST_CHECK(sequencer.CheckLease(expired_lease.id, expired_lease.epoch).status ==
                    Status::EXPIRED);
        BOOST_CHECK(!sequencer.VerifyGrant(expired_grant));
        terminal_head = sequencer.GetHead();
        BOOST_CHECK(terminal_head.sequence > snapshot_head.sequence);
        current_server.Stop();
    }

    CopyDatabaseSnapshot(snapshot_checkpoint, database);
    CheckpointServerProcess one_copy_restored_server{server_config};
    RemoteCheckpoint stale_checkpoint{ClientConfig(one_copy_restored_server.Port())};
    CheckpointHead stale_head;
    BOOST_REQUIRE(stale_checkpoint.Read(stale_head) == CheckpointReadResult::OK);
    BOOST_CHECK(stale_head == snapshot_head);
    BOOST_CHECK(ReadJournalHead(journal) == terminal_head);
    {
        Sequencer recovered{journal, network, genesis, key.GetPubKey(),
                            stale_checkpoint, clock};
        BOOST_CHECK(recovered.IsFrozen());
        BOOST_CHECK_THROW(recovered.VerifyGrant(formerly_active_grant), Error);
        BOOST_CHECK_THROW(recovered.ConsumeGrant(formerly_active_grant.id,
                                                 formerly_active_grant.GetHash()), Error);
        BOOST_CHECK_THROW(recovered.RecoverTimeUncertainty("rollback-recovery-attempt"), Error);
        BOOST_CHECK(recovered.IsFrozen());
    }
    one_copy_restored_server.Stop();

    CopyDatabaseSnapshot(snapshot_journal, journal);
    CheckpointServerProcess both_copies_restored_server{server_config};
    RemoteCheckpoint matching_checkpoint{ClientConfig(both_copies_restored_server.Port())};
    CheckpointHead matching_head;
    BOOST_REQUIRE(matching_checkpoint.Read(matching_head) == CheckpointReadResult::OK);
    BOOST_CHECK(matching_head == snapshot_head);
    BOOST_CHECK(ReadJournalHead(journal) == snapshot_head);
    {
        Sequencer jointly_restored{journal, network, genesis, key.GetPubKey(),
                                   matching_checkpoint, clock};
        BOOST_CHECK(!jointly_restored.IsFrozen());
        BOOST_CHECK(jointly_restored.IsTimeTrusted());
        BOOST_CHECK(jointly_restored.VerifyGrant(formerly_active_grant));
        BOOST_CHECK(jointly_restored.GetHead() == snapshot_head);
        BOOST_CHECK(jointly_restored.CheckLease(consumed_lease.id,
                                                consumed_lease.epoch).status == Status::ACTIVE);
    }
    both_copies_restored_server.Stop();
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_rejects_untrusted_and_expired_client_certificates)
{
    CheckpointServerProcess server{ServerConfig(root / "client-auth-store")};
    auto invalid_client = ClientConfig(server.Port());
    invalid_client.client_certificate = certificates.bad_client_certificate;
    invalid_client.client_private_key = certificates.bad_client_key;
    RemoteCheckpoint untrusted_client{invalid_client};
    CheckpointHead head;
    BOOST_CHECK(untrusted_client.Read(head) == CheckpointReadResult::UNAVAILABLE);

    auto expired_client = ClientConfig(server.Port());
    expired_client.client_certificate = certificates.expired_client_certificate;
    expired_client.client_private_key = certificates.expired_client_key;
    RemoteCheckpoint stale_client{expired_client};
    BOOST_CHECK(stale_client.Read(head) == CheckpointReadResult::UNAVAILABLE);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_rejects_untrusted_and_expired_server_certificates)
{
    auto config = ServerConfig(root / "bad-server-store");
    config.server_certificate = certificates.bad_server_certificate;
    config.server_private_key = certificates.bad_server_key;
    CheckpointServerProcess server{config};
    RemoteCheckpoint checkpoint{ClientConfig(server.Port())};
    CheckpointHead head;
    BOOST_CHECK(checkpoint.Read(head) == CheckpointReadResult::UNAVAILABLE);

    server.Stop();
    config.database_path = root / "expired-server-store";
    config.server_certificate = certificates.expired_server_certificate;
    config.server_private_key = certificates.expired_server_key;
    CheckpointServerProcess expired_server{config};
    RemoteCheckpoint expired_checkpoint{ClientConfig(expired_server.Port())};
    BOOST_CHECK(expired_checkpoint.Read(head) == CheckpointReadResult::UNAVAILABLE);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_cas_is_atomic_under_concurrent_clients)
{
    CheckpointServerProcess server{ServerConfig(root / "concurrent-store")};
    RemoteCheckpoint first{ClientConfig(server.Port())};
    RemoteCheckpoint second{ClientConfig(server.Port())};
    const CheckpointHead expected{};
    const CheckpointHead next_first{1, GetRandHash()};
    const CheckpointHead next_second{1, GetRandHash()};
    std::barrier start{3};
    std::atomic<CheckpointResult> first_result{CheckpointResult::UNAVAILABLE};
    std::atomic<CheckpointResult> second_result{CheckpointResult::UNAVAILABLE};
    std::thread first_thread{[&] {
        start.arrive_and_wait();
        first_result = first.Advance(expected, next_first);
    }};
    std::thread second_thread{[&] {
        start.arrive_and_wait();
        second_result = second.Advance(expected, next_second);
    }};
    start.arrive_and_wait();
    first_thread.join();
    second_thread.join();
    const int accepted = (first_result == CheckpointResult::ADVANCED) +
                         (second_result == CheckpointResult::ADVANCED);
    const int conflicted = (first_result == CheckpointResult::CONFLICT) +
                           (second_result == CheckpointResult::CONFLICT);
    BOOST_CHECK_EQUAL(accepted, 1);
    BOOST_CHECK_EQUAL(conflicted, 1);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_rejects_replayed_transition_with_new_request_id)
{
    CheckpointServerProcess server{ServerConfig(root / "idempotent-store")};
    RemoteCheckpoint checkpoint{ClientConfig(server.Port())};
    const CheckpointHead first{1, GetRandHash()};
    BOOST_CHECK(checkpoint.Advance({}, first) == CheckpointResult::ADVANCED);
    BOOST_CHECK(checkpoint.Advance({}, first) == CheckpointResult::CONFLICT);
    CheckpointHead head;
    BOOST_CHECK(checkpoint.Read(head) == CheckpointReadResult::OK);
    BOOST_CHECK(head == first);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_rejects_reuse_of_consumed_grant_hash)
{
    CheckpointServerProcess server{ServerConfig(root / "consumed-grant-store")};
    RemoteCheckpoint checkpoint{ClientConfig(server.Port())};
    const uint256 consumed_grant{GetRandHash()};
    const CheckpointHead first{1, consumed_grant};
    const CheckpointHead second{2, GetRandHash()};
    BOOST_REQUIRE(checkpoint.Advance({}, first) == CheckpointResult::ADVANCED);
    BOOST_REQUIRE(checkpoint.Advance(first, second) == CheckpointResult::ADVANCED);
    BOOST_CHECK(checkpoint.Advance(second, CheckpointHead{3, consumed_grant}) ==
                CheckpointResult::CONFLICT);
    CheckpointHead head;
    BOOST_CHECK(checkpoint.Read(head) == CheckpointReadResult::OK);
    BOOST_CHECK(head == second);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_rejects_sequence_and_hash_conflicts)
{
    CheckpointServerProcess server{ServerConfig(root / "conflict-store")};
    RemoteCheckpoint checkpoint{ClientConfig(server.Port())};
    const CheckpointHead first{1, GetRandHash()};
    BOOST_CHECK(checkpoint.Advance({}, first) == CheckpointResult::ADVANCED);
    BOOST_CHECK(checkpoint.Advance({}, CheckpointHead{1, GetRandHash()}) ==
                CheckpointResult::CONFLICT);
    BOOST_CHECK(checkpoint.Advance(first, CheckpointHead{3, GetRandHash()}) ==
                CheckpointResult::CONFLICT);
    BOOST_CHECK(checkpoint.Advance(CheckpointHead{1, GetRandHash()},
                                   CheckpointHead{2, GetRandHash()}) ==
                CheckpointResult::CONFLICT);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_survives_server_restart_and_network_loss)
{
    auto config = ServerConfig(root / "restart-store");
    CheckpointServerProcess server{config};
    const uint16_t old_port = server.Port();
    RemoteCheckpoint checkpoint{ClientConfig(old_port)};
    const CheckpointHead first{1, GetRandHash()};
    BOOST_CHECK(checkpoint.Advance({}, first) == CheckpointResult::ADVANCED);

    server.Restart();
    RemoteCheckpoint after_restart{ClientConfig(server.Port())};
    CheckpointHead head;
    BOOST_CHECK(after_restart.Read(head) == CheckpointReadResult::OK);
    BOOST_CHECK(head == first);

    const uint16_t closed_port = server.Port();
    server.Stop();
    RemoteCheckpoint disconnected{ClientConfig(closed_port)};
    BOOST_CHECK(disconnected.Read(head) == CheckpointReadResult::UNAVAILABLE);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_fails_closed_on_corrupt_storage)
{
    const fs::path database = root / "corrupt-store";
    auto server_config = ServerConfig(database);
    CheckpointServerProcess server{server_config};
    server_config.port = server.Port();
    const fs::path journal = root / "corrupt-store-journal";
    CKey key;
    key.MakeNewKey(true);
    TestClock clock;
    CheckpointHead first;
    {
        RemoteCheckpoint checkpoint{ClientConfig(server.Port())};
        Sequencer sequencer{journal, network, genesis, key.GetPubKey(), checkpoint, clock};
        sequencer.CreateLease(/*ttl_seconds=*/30);
        first = sequencer.GetHead();
    }
    server.Stop();

    {
        CDBWrapper corrupt{
            DBParams{.path = database, .cache_bytes = 1 << 20, .obfuscate = false}};
        corrupt.Write(std::string{"head"}, std::string{"corrupt-record"}, /*fSync=*/true);
    }
    BOOST_CHECK_THROW(CheckpointServerProcess{server_config}, std::runtime_error);
    BOOST_CHECK(ReadJournalHead(journal) == first);
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_rejects_restored_old_state_against_current_journal)
{
    const fs::path journal = root / "current-journal";
    CKey authority_key;
    authority_key.MakeNewKey(true);
    TestClock clock;
    {
        LevelDBCheckpoint local_checkpoint{root / "current-local-checkpoint"};
        Sequencer sequencer{journal, network, genesis, authority_key.GetPubKey(),
                            local_checkpoint, clock};
        BOOST_REQUIRE(!sequencer.IsFrozen());
        sequencer.CreateLease(/*ttl_seconds=*/30);
    }

    CheckpointServerProcess old_server{ServerConfig(root / "old-server-snapshot")};
    old_server.Stop();
    CheckpointServerProcess restored_server{ServerConfig(root / "old-server-snapshot")};
    RemoteCheckpoint stale_checkpoint{ClientConfig(restored_server.Port())};
    CheckpointHead absent_head;
    BOOST_CHECK(stale_checkpoint.Read(absent_head) == CheckpointReadResult::EMPTY);
    BOOST_CHECK(absent_head == CheckpointHead{});
    BOOST_CHECK(ReadJournalHead(journal).sequence > 0);
    {
        Sequencer recovered{journal, network, genesis, authority_key.GetPubKey(),
                            stale_checkpoint, clock};
        BOOST_CHECK(recovered.IsFrozen());
        BOOST_CHECK_THROW(recovered.CreateLease(/*ttl_seconds=*/30), Error);
    }
    restored_server.Stop();
}

BOOST_AUTO_TEST_CASE(remote_checkpoint_unavailability_freezes_a_o)
{
    CheckpointServerProcess server{ServerConfig(root / "unavailable-store")};
    auto config = ClientConfig(server.Port());
    const uint16_t closed_port = server.Port();
    server.Stop();
    config.port = closed_port;
    RemoteCheckpoint unavailable{config};
    CKey authority_key;
    authority_key.MakeNewKey(true);
    TestClock clock;
    Sequencer sequencer{root / "unavailable-journal", network, genesis,
                        authority_key.GetPubKey(), unavailable, clock};
    BOOST_CHECK(sequencer.IsFrozen());
    BOOST_CHECK_THROW(sequencer.CreateLease(/*ttl_seconds=*/30), Error);
}

BOOST_AUTO_TEST_SUITE_END()
