// Copyright (c) 2026-present The BI3LYX developers
// Distributed under the MIT software license, see the accompanying
// file COPYING or https://opensource.org/license/mit/.

#include <qt/bip39.h>

#include <crypto/hmac_sha512.h>
#include <crypto/sha256.h>
#include <random.h>
#include <support/cleanse.h>
#include <util/translation.h>

#include <QByteArray>
#include <QFile>
#include <QHash>
#include <QRegularExpression>
#include <QResource>
#include <QStringList>
#include <QStringView>

#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <string_view>
#include <utility>

static void InitBip39Resources()
{
    Q_INIT_RESOURCE(bip39);
}

namespace {

constexpr qsizetype BIP39_DICTIONARY_SIZE{2048};
constexpr qsizetype BIP39_MIN_MNEMONIC_WORDS{12};
constexpr qsizetype BIP39_MAX_MNEMONIC_WORDS{24};
constexpr int BIP39_PBKDF2_ITERATIONS{2048};

struct CleanseGuard {
    void* data;
    size_t size;
    CleanseGuard(void* data_in, size_t size_in) : data{data_in}, size{size_in} {}
    CleanseGuard(const CleanseGuard&) = delete;
    CleanseGuard& operator=(const CleanseGuard&) = delete;
    ~CleanseGuard() { memory_cleanse(data, size); }
};

struct QStringCleanseGuard {
    QString& value;
    ~QStringCleanseGuard()
    {
        value.fill(QChar{});
        value.clear();
    }
};

struct QByteArrayCleanseGuard {
    QByteArray& value;
    ~QByteArrayCleanseGuard()
    {
        if (!value.isEmpty()) memory_cleanse(value.data(), static_cast<size_t>(value.size()));
    }
};

struct QStringListCleanseGuard {
    QStringList& value;
    ~QStringListCleanseGuard()
    {
        for (QString& word : value) {
            word.fill(QChar{});
            word.clear();
        }
        value.clear();
    }
};

struct EnglishWordList {
    QStringList words;
    QHash<QString, uint16_t> indices;
};

bool IsValidMnemonicWordCount(qsizetype count)
{
    return count >= BIP39_MIN_MNEMONIC_WORDS && count <= BIP39_MAX_MNEMONIC_WORDS && count % 3 == 0;
}

bool IsValidEntropySize(size_t size)
{
    return size >= 16 && size <= 32 && size % 4 == 0;
}

bool IsWellFormedUtf16(QStringView text)
{
    for (qsizetype i = 0; i < text.size(); ++i) {
        const ushort code_unit = text.at(i).unicode();
        if (code_unit >= 0xd800 && code_unit <= 0xdbff) {
            if (i + 1 >= text.size()) return false;
            const ushort next = text.at(++i).unicode();
            if (next < 0xdc00 || next > 0xdfff) return false;
        } else if (code_unit >= 0xdc00 && code_unit <= 0xdfff) {
            return false;
        }
    }
    return true;
}

std::optional<EnglishWordList> LoadEnglishWordList()
{
    QFile file{":/bip39/english.txt"};
    if (!file.open(QIODevice::ReadOnly | QIODevice::Text)) return std::nullopt;

    QStringList words = QString::fromUtf8(file.readAll()).split(QLatin1Char('\n'), Qt::SkipEmptyParts);
    for (QString& word : words) word = word.trimmed();
    if (words.size() != BIP39_DICTIONARY_SIZE) return std::nullopt;

    EnglishWordList list;
    list.words = std::move(words);
    list.indices.reserve(list.words.size());
    for (qsizetype i = 0; i < list.words.size(); ++i) {
        const QString& word = list.words.at(i);
        if (word.isEmpty() || (i > 0 && list.words.at(i - 1) >= word)) return std::nullopt;
        list.indices.insert(word, static_cast<uint16_t>(i));
    }
    return list;
}

const EnglishWordList* GetEnglishWordList()
{
    static const std::optional<EnglishWordList> list = [] {
        InitBip39Resources();
        return LoadEnglishWordList();
    }();
    return list ? &*list : nullptr;
}

util::Error WordListError()
{
    return util::Error{Untranslated("The BIP39 English word list is unavailable or invalid.")};
}

util::Error InvalidMnemonicError()
{
    return util::Error{Untranslated("The recovery phrase is invalid.")};
}

void HmacSha512(std::span<const unsigned char> key, std::span<const unsigned char> data, unsigned char output[64])
{
    CHMAC_SHA512{key.data(), key.size()}.Write(data.data(), data.size()).Finalize(output);
}

} // namespace

namespace wallet::bip39 {

util::Result<QString> EntropyToMnemonic(std::span<const unsigned char> entropy)
{
    if (!IsValidEntropySize(entropy.size())) {
        return util::Error{Untranslated("BIP39 entropy must be 128, 160, 192, 224, or 256 bits.")};
    }

    const EnglishWordList* const word_list = GetEnglishWordList();
    if (!word_list) return WordListError();

    const size_t entropy_bits = entropy.size() * 8;
    const size_t checksum_bits = entropy_bits / 32;
    const size_t total_bits = entropy_bits + checksum_bits;
    const size_t word_count = total_bits / 11;

    std::array<unsigned char, CSHA256::OUTPUT_SIZE> checksum{};
    const CleanseGuard cleanse_checksum{checksum.data(), checksum.size()};
    CSHA256{}.Write(entropy.data(), entropy.size()).Finalize(checksum.data());

    QStringList mnemonic_words;
    const QStringListCleanseGuard cleanse_words{mnemonic_words};
    mnemonic_words.reserve(static_cast<qsizetype>(word_count));
    for (size_t word = 0; word < word_count; ++word) {
        uint16_t index{0};
        for (size_t bit = 0; bit < 11; ++bit) {
            const size_t bit_index = word * 11 + bit;
            const unsigned char source = bit_index < entropy_bits
                ? entropy[bit_index / 8]
                : checksum[(bit_index - entropy_bits) / 8];
            const size_t source_bit = bit_index < entropy_bits ? bit_index : bit_index - entropy_bits;
            index = static_cast<uint16_t>((index << 1) | ((source >> (7 - (source_bit % 8))) & 1));
        }
        mnemonic_words.append(word_list->words.at(index));
    }
    return mnemonic_words.join(QLatin1Char(' '));
}

util::Result<QString> GenerateMnemonic24()
{
    SecureBytes entropy(32);
    GetStrongRandBytes(std::span<unsigned char>{entropy.data(), entropy.size()});
    return EntropyToMnemonic(std::span<const unsigned char>{entropy.data(), entropy.size()});
}

util::Result<SecureBytes> MnemonicToEntropy(const QString& mnemonic)
{
    if (!IsWellFormedUtf16(mnemonic)) return InvalidMnemonicError();
    const EnglishWordList* const word_list = GetEnglishWordList();
    if (!word_list) return WordListError();

    QString normalized = mnemonic.normalized(QString::NormalizationForm_KD);
    const QStringCleanseGuard cleanse_normalized{normalized};
    QString trimmed = normalized.trimmed();
    const QStringCleanseGuard cleanse_trimmed{trimmed};
    QStringList words = trimmed.split(QRegularExpression{QStringLiteral("\\s+")}, Qt::SkipEmptyParts);
    const QStringListCleanseGuard cleanse_words{words};
    if (!IsValidMnemonicWordCount(words.size())) return InvalidMnemonicError();

    const size_t total_bits = static_cast<size_t>(words.size()) * 11;
    const size_t checksum_bits = total_bits / 33;
    const size_t entropy_bits = total_bits - checksum_bits;
    const size_t entropy_size = entropy_bits / 8;
    SecureBytes decoded((total_bits + 7) / 8, 0);
    for (size_t word = 0; word < static_cast<size_t>(words.size()); ++word) {
        const auto it = word_list->indices.constFind(words.at(static_cast<qsizetype>(word)));
        if (it == word_list->indices.cend()) return InvalidMnemonicError();
        const uint16_t index = it.value();
        for (size_t bit = 0; bit < 11; ++bit) {
            const size_t bit_index = word * 11 + bit;
            const unsigned char value = static_cast<unsigned char>((index >> (10 - bit)) & 1);
            decoded[bit_index / 8] |= static_cast<unsigned char>(value << (7 - (bit_index % 8)));
        }
    }

    std::array<unsigned char, CSHA256::OUTPUT_SIZE> checksum{};
    const CleanseGuard cleanse_checksum{checksum.data(), checksum.size()};
    CSHA256{}.Write(decoded.data(), entropy_size).Finalize(checksum.data());
    for (size_t bit = 0; bit < checksum_bits; ++bit) {
        const unsigned char decoded_bit = (decoded[(entropy_bits + bit) / 8] >> (7 - ((entropy_bits + bit) % 8))) & 1;
        const unsigned char expected_bit = (checksum[bit / 8] >> (7 - (bit % 8))) & 1;
        if (decoded_bit != expected_bit) return InvalidMnemonicError();
    }

    return SecureBytes{decoded.begin(), decoded.begin() + static_cast<std::ptrdiff_t>(entropy_size)};
}

util::Result<SecureBytes> MnemonicToSeed(const QString& mnemonic, const QString& passphrase)
{
    auto entropy = MnemonicToEntropy(mnemonic);
    if (!entropy) return util::Error{util::ErrorString(entropy)};
    if (!IsWellFormedUtf16(passphrase)) {
        return util::Error{Untranslated("The BIP39 passphrase contains invalid Unicode.")};
    }

    QString normalized_mnemonic = mnemonic.normalized(QString::NormalizationForm_KD);
    const QStringCleanseGuard cleanse_mnemonic{normalized_mnemonic};
    QString trimmed_mnemonic = normalized_mnemonic.trimmed();
    const QStringCleanseGuard cleanse_trimmed_mnemonic{trimmed_mnemonic};
    QStringList mnemonic_words = trimmed_mnemonic.split(QRegularExpression{QStringLiteral("\\s+")}, Qt::SkipEmptyParts);
    const QStringListCleanseGuard cleanse_mnemonic_words{mnemonic_words};
    if (!IsValidMnemonicWordCount(mnemonic_words.size())) return InvalidMnemonicError();
    QString canonical_mnemonic = mnemonic_words.join(QLatin1Char(' '));
    const QStringCleanseGuard cleanse_canonical_mnemonic{canonical_mnemonic};

    QString normalized_passphrase = passphrase.normalized(QString::NormalizationForm_KD);
    const QStringCleanseGuard cleanse_passphrase{normalized_passphrase};

    QByteArray mnemonic_bytes = canonical_mnemonic.toUtf8();
    const QByteArrayCleanseGuard cleanse_mnemonic_bytes{mnemonic_bytes};
    QByteArray passphrase_bytes = normalized_passphrase.toUtf8();
    const QByteArrayCleanseGuard cleanse_passphrase_bytes{passphrase_bytes};

    SecureString password{mnemonic_bytes.constData(), static_cast<size_t>(mnemonic_bytes.size())};
    SecureBytes salt;
    constexpr std::string_view salt_prefix{"mnemonic"};
    salt.reserve(salt_prefix.size() + static_cast<size_t>(passphrase_bytes.size()) + 4);
    salt.insert(salt.end(), salt_prefix.begin(), salt_prefix.end());
    for (const char byte : passphrase_bytes) salt.push_back(static_cast<unsigned char>(byte));
    salt.insert(salt.end(), {0, 0, 0, 1});

    std::array<unsigned char, CHMAC_SHA512::OUTPUT_SIZE> u{};
    const CleanseGuard cleanse_u{u.data(), u.size()};
    std::array<unsigned char, CHMAC_SHA512::OUTPUT_SIZE> next_u{};
    const CleanseGuard cleanse_next_u{next_u.data(), next_u.size()};
    std::array<unsigned char, CHMAC_SHA512::OUTPUT_SIZE> result{};
    const CleanseGuard cleanse_result{result.data(), result.size()};

    const std::span<const unsigned char> password_bytes{
        reinterpret_cast<const unsigned char*>(password.data()), password.size()};
    HmacSha512(password_bytes, std::span<const unsigned char>{salt.data(), salt.size()}, u.data());
    std::copy(u.begin(), u.end(), result.begin());

    for (int iteration = 1; iteration < BIP39_PBKDF2_ITERATIONS; ++iteration) {
        HmacSha512(password_bytes, std::span<const unsigned char>{u}, next_u.data());
        u.swap(next_u);
        for (size_t i = 0; i < result.size(); ++i) result[i] ^= u[i];
    }

    return SecureBytes{result.begin(), result.end()};
}

} // namespace wallet::bip39
