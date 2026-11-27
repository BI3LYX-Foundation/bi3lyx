// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_checkpoint_remote.h>

#include <util/strencodings.h>

#include <charconv>
#include <iostream>
#include <map>
#include <stdexcept>
#include <string>
#include <string_view>

namespace {

std::map<std::string, std::string> ParseArguments(int argc, char* argv[])
{
    std::map<std::string, std::string> result;
    for (int i = 1; i < argc; ++i) {
        const std::string_view argument{argv[i]};
        if (!argument.starts_with("--")) {
            throw std::invalid_argument{"arguments must use --name=value syntax"};
        }
        const size_t separator = argument.find('=');
        if (separator == std::string_view::npos || separator == 2 ||
            separator + 1 == argument.size()) {
            throw std::invalid_argument{"arguments must use --name=value syntax"};
        }
        const std::string name{argument.substr(2, separator - 2)};
        const std::string value{argument.substr(separator + 1)};
        if (!result.emplace(name, value).second) {
            throw std::invalid_argument{"duplicate server argument"};
        }
    }
    return result;
}

std::string Required(const std::map<std::string, std::string>& arguments,
                     const std::string& name)
{
    const auto it = arguments.find(name);
    if (it == arguments.end()) throw std::invalid_argument{"missing required --" + name};
    return it->second;
}

uint16_t ParsePort(const std::string& value)
{
    unsigned int port{0};
    const auto [end, error] = std::from_chars(value.data(), value.data() + value.size(), port);
    if (error != std::errc{} || end != value.data() + value.size() ||
        port == 0 || port > 65535) {
        throw std::invalid_argument{"--port must be between 1 and 65535"};
    }
    return static_cast<uint16_t>(port);
}

} // namespace

int main(int argc, char* argv[])
{
    try {
        if (argc == 2 && std::string_view{argv[1]} == "--help") {
            std::cout << "Usage: bitcoin-checkpoint-server"
                      << " --bind=ADDRESS --port=PORT --data=PATH --network=NAME"
                      << " --genesis=HASH --ca-cert=PATH --server-cert=PATH"
                      << " --server-key=PATH --authorized-client-sha256=FINGERPRINT\n";
            return 0;
        }
        const auto arguments = ParseArguments(argc, argv);
        for (const auto& [name, unused] : arguments) {
            if (name != "bind" && name != "port" && name != "data" &&
                name != "network" && name != "genesis" && name != "ca-cert" &&
                name != "server-cert" && name != "server-key" &&
                name != "authorized-client-sha256") {
                throw std::invalid_argument{"unknown server argument --" + name};
            }
        }

        bi3lyx::lease::RemoteCheckpointServerConfig config;
        config.bind_address = Required(arguments, "bind");
        config.port = ParsePort(Required(arguments, "port"));
        config.database_path = fs::u8path(Required(arguments, "data"));
        config.network = Required(arguments, "network");
        const auto genesis = uint256::FromHex(Required(arguments, "genesis"));
        if (!genesis) throw std::invalid_argument{"--genesis must be a 32-byte hash"};
        config.genesis = *genesis;
        config.ca_certificate = fs::u8path(Required(arguments, "ca-cert"));
        config.server_certificate = fs::u8path(Required(arguments, "server-cert"));
        config.server_private_key = fs::u8path(Required(arguments, "server-key"));
        config.authorized_client_sha256 =
            Required(arguments, "authorized-client-sha256");

        bi3lyx::lease::RemoteCheckpointServer server{std::move(config)};
        std::clog << "BI3LYX checkpoint server listening on port " << server.Port() << '\n';
        server.Run();
        return 0;
    } catch (const std::exception& error) {
        std::cerr << "checkpoint server error: " << error.what() << '\n';
        return 1;
    }
}
