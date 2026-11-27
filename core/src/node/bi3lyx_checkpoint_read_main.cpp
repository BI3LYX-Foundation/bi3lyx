// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <node/bi3lyx_checkpoint_remote.h>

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
        if (!result.emplace(std::string{argument.substr(2, separator - 2)},
                            std::string{argument.substr(separator + 1)}).second) {
            throw std::invalid_argument{"duplicate read-only checkpoint argument"};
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
            std::cout << "Usage: bi3lyx-checkpoint-read"
                      << " --host=HOST --port=PORT --name=TLS_NAME --network=NAME"
                      << " --genesis=HASH --ca-cert=PATH --client-cert=PATH"
                      << " --client-key=PATH\n";
            return 0;
        }

        const auto arguments = ParseArguments(argc, argv);
        for (const auto& [name, unused] : arguments) {
            if (name != "host" && name != "port" && name != "name" &&
                name != "network" && name != "genesis" && name != "ca-cert" &&
                name != "client-cert" && name != "client-key") {
                throw std::invalid_argument{"unknown read-only checkpoint argument --" + name};
            }
        }

        bi3lyx::lease::RemoteCheckpointClientConfig config;
        config.host = Required(arguments, "host");
        config.port = ParsePort(Required(arguments, "port"));
        config.expected_server_name = Required(arguments, "name");
        config.network = Required(arguments, "network");
        const auto genesis = uint256::FromHex(Required(arguments, "genesis"));
        if (!genesis) throw std::invalid_argument{"--genesis must be a 32-byte hash"};
        config.genesis = *genesis;
        config.ca_certificate = fs::u8path(Required(arguments, "ca-cert"));
        config.client_certificate = fs::u8path(Required(arguments, "client-cert"));
        config.client_private_key = fs::u8path(Required(arguments, "client-key"));

        bi3lyx::lease::RemoteCheckpoint checkpoint{std::move(config)};
        bi3lyx::lease::CheckpointHead head;
        switch (checkpoint.Read(head)) {
        case bi3lyx::lease::CheckpointReadResult::EMPTY:
            std::cout << "status=EMPTY sequence=0 hash=" << head.hash.GetHex() << '\n';
            return 0;
        case bi3lyx::lease::CheckpointReadResult::OK:
            std::cout << "status=OK sequence=" << head.sequence
                      << " hash=" << head.hash.GetHex() << '\n';
            return 0;
        case bi3lyx::lease::CheckpointReadResult::UNAVAILABLE:
            throw std::runtime_error{"checkpoint witness is unavailable or rejected the read"};
        }
        throw std::runtime_error{"checkpoint witness returned an unknown state"};
    } catch (const std::exception& error) {
        std::cerr << "checkpoint read failed: " << error.what() << '\n';
        return 1;
    }
}
