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

constexpr std::string_view MAINNET_GENESIS{
    "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8"};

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
            throw std::invalid_argument{"duplicate anchor initialization argument"};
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
        throw std::invalid_argument{"checkpoint port must be between 1 and 65535"};
    }
    return static_cast<uint16_t>(port);
}

bi3lyx::lease::RemoteCheckpointClientConfig MakeConfig(
    const std::map<std::string, std::string>& arguments, const std::string& prefix)
{
    bi3lyx::lease::RemoteCheckpointClientConfig config;
    config.host = Required(arguments, prefix + "-host");
    config.port = ParsePort(Required(arguments, prefix + "-port"));
    config.expected_server_name = Required(arguments, prefix + "-name");
    config.network = "main";
    config.genesis = uint256::FromHex(MAINNET_GENESIS).value();
    config.ca_certificate = fs::u8path(Required(arguments, "ca-cert"));
    config.client_certificate = fs::u8path(Required(arguments, "client-cert"));
    config.client_private_key = fs::u8path(Required(arguments, "client-key"));
    return config;
}

} // namespace

int main(int argc, char* argv[])
{
    try {
        if (argc == 2 && std::string_view{argv[1]} == "--help") {
            std::cout << "Usage: bi3lyx-checkpoint-anchor-init"
                      << " --source-host=HOST --source-port=PORT --source-name=TLS_NAME"
                      << " --target-host=HOST --target-port=PORT --target-name=TLS_NAME"
                      << " --ca-cert=PATH --client-cert=PATH --client-key=PATH\n"
                      << "Copies only a verified Mainnet sequence-1 head to an empty anchor.\n";
            return 0;
        }

        const auto arguments = ParseArguments(argc, argv);
        for (const auto& [name, unused] : arguments) {
            if (name != "source-host" && name != "source-port" &&
                name != "source-name" && name != "target-host" &&
                name != "target-port" && name != "target-name" &&
                name != "ca-cert" && name != "client-cert" &&
                name != "client-key") {
                throw std::invalid_argument{"unknown anchor initialization argument --" + name};
            }
        }

        bi3lyx::lease::RemoteCheckpoint source{MakeConfig(arguments, "source")};
        bi3lyx::lease::RemoteCheckpoint target{MakeConfig(arguments, "target")};
        bi3lyx::lease::CheckpointHead source_head;
        bi3lyx::lease::CheckpointHead target_head;
        if (source.Read(source_head) != bi3lyx::lease::CheckpointReadResult::OK ||
            source_head.sequence != 1 || source_head.hash.IsNull()) {
            throw std::runtime_error{"source witness is not at a valid sequence-1 head"};
        }
        if (target.Read(target_head) != bi3lyx::lease::CheckpointReadResult::EMPTY ||
            target_head != bi3lyx::lease::CheckpointHead{}) {
            throw std::runtime_error{"target anchor is not empty; refusing to alter it"};
        }
        if (target.Advance(target_head, source_head) !=
            bi3lyx::lease::CheckpointResult::ADVANCED) {
            throw std::runtime_error{"target anchor failed to store the sequence-1 head"};
        }
        if (target.Read(target_head) != bi3lyx::lease::CheckpointReadResult::OK ||
            target_head != source_head) {
            throw std::runtime_error{"target anchor does not match the source head"};
        }
        std::cout << "status=ANCHORED sequence=1 hash=" << source_head.hash.GetHex() << '\n';
        return 0;
    } catch (const std::exception& error) {
        std::cerr << "checkpoint anchor initialization failed: " << error.what() << '\n';
        return 1;
    }
}
