// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license.

#include <clientversion.h>
#include <node/bi3lyx_genesis_bootstrap.h>

#include <util/string.h>

#include <algorithm>
#include <array>
#include <fstream>
#include <iostream>
#include <iterator>
#include <map>
#include <stdexcept>
#include <string>
#include <string_view>

namespace {

constexpr std::string_view USAGE{
    "Usage: bi3lyx-bootstrap-verify --grant=<file> --signature=<hex-file> "
    "--authority-pubkey=<64-hex-chars> --coordinator-id=<id>\n"};

std::string ReadFile(const std::string& path, size_t max_size)
{
    if (path.empty()) throw std::invalid_argument{"file path is empty"};
    std::ifstream input{path, std::ios::binary};
    if (!input) throw std::runtime_error{"could not read file: " + path};

    std::string contents;
    std::array<char, 512> buffer{};
    while (input) {
        const size_t remaining{max_size + 1 - contents.size()};
        input.read(buffer.data(), static_cast<std::streamsize>(
                                      std::min(buffer.size(), remaining)));
        const auto count{input.gcount()};
        contents.append(buffer.data(), static_cast<size_t>(count));
        if (contents.size() > max_size) {
            throw std::invalid_argument{"file exceeds size limit: " + path};
        }
    }
    if (!input.eof()) throw std::runtime_error{"could not read file: " + path};
    if (contents.empty()) throw std::invalid_argument{"file is empty: " + path};
    return contents;
}

std::map<std::string, std::string> ParseArgs(int argc, char* argv[])
{
    std::map<std::string, std::string> options;
    for (int i = 1; i < argc; ++i) {
        const std::string_view argument{argv[i]};
        if (!argument.starts_with("--")) {
            throw std::invalid_argument{"unexpected argument"};
        }
        const size_t separator{argument.find('=')};
        if (separator == std::string_view::npos || separator == 2 ||
            separator + 1 == argument.size()) {
            throw std::invalid_argument{"options must use --name=value syntax"};
        }
        const std::string name{argument.substr(2, separator - 2)};
        const std::string value{argument.substr(separator + 1)};
        if (!options.emplace(name, value).second) {
            throw std::invalid_argument{"duplicate option: --" + name};
        }
    }
    for (const auto& [name, value] : options) {
        (void)value;
        if (name != "grant" && name != "signature" &&
            name != "authority-pubkey" && name != "coordinator-id") {
            throw std::invalid_argument{"unknown option: --" + name};
        }
    }
    return options;
}

const std::string& Require(const std::map<std::string, std::string>& options,
                           const std::string& name)
{
    const auto it{options.find(name)};
    if (it == options.end()) throw std::invalid_argument{"missing option: --" + name};
    return it->second;
}

} // namespace

int main(int argc, char* argv[])
{
    if (argc == 2 && std::string_view{argv[1]} == "--help") {
        std::cout << USAGE;
        return 0;
    }

    try {
        const auto options{ParseArgs(argc, argv)};
        const std::string payload{ReadFile(Require(options, "grant"), 4096)};
        const std::string signature{util::TrimString(
            ReadFile(Require(options, "signature"), 256))};
        const auto grant{bi3lyx::bootstrap::ParseGenesisBootstrapGrant(
            payload, signature, Require(options, "authority-pubkey"),
            Require(options, "coordinator-id"), CLIENT_VERSION_STRING)};
        std::cout << "Core grant verification: OK\n"
                  << "payout=" << grant.payout_address << '\n'
                  << "witness contacted: no\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << "Core grant verification failed: " << error.what() << '\n'
                  << USAGE;
        return 1;
    }
}
