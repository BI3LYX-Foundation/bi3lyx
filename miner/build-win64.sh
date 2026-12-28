#!/bin/sh
# Build the Windows (x86-64) miner zip: bi3lyx-miner-<version>-win64.zip
# Needs Go 1.23+, x86_64-w64-mingw32-gcc and -objdump (yespower is C) and python3.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
OUTPUT_DIR=${1:-"$SCRIPT_DIR/dist"}
VERSION=$(sed -n 's/^const version = "\(.*\)"$/\1/p' "$SCRIPT_DIR/main.go")
[ -n "$VERSION" ] || { echo "version not found in main.go" >&2; exit 1; }
NAME=bi3lyx-miner-$VERSION-win64
STAGING=$(mktemp -d "${TMPDIR:-/tmp}/bi3lyx-miner-win64.XXXXXX")
trap 'rm -rf -- "$STAGING"' EXIT
trap 'exit 1' HUP INT TERM

for tool in go x86_64-w64-mingw32-gcc x86_64-w64-mingw32-objdump python3; do
    if ! command -v "$tool" >/dev/null 2>&1; then
        echo "$tool is required to build the Windows zip." >&2
        exit 1
    fi
done

mkdir -p "$OUTPUT_DIR" "$STAGING/$NAME"
OUTPUT_DIR=$(CDPATH= cd -- "$OUTPUT_DIR" && pwd)

cd "$SCRIPT_DIR"
CGO_ENABLED=1 GOOS=windows GOARCH=amd64 CC=x86_64-w64-mingw32-gcc \
    go build -trimpath -buildvcs=false -ldflags="-s -w -buildid= -extldflags=-static" \
    -o "$STAGING/$NAME/bi3lyx-miner.exe" .
# The exe must run on a plain Windows: only system DLLs may be imported.
if x86_64-w64-mingw32-objdump -p "$STAGING/$NAME/bi3lyx-miner.exe" | grep 'DLL Name' |
    grep -viE 'KERNEL32|msvcrt|ADVAPI32|WS2_32|ntdll|bcrypt|USER32|WINMM|api-ms-win' >&2; then
    echo "bi3lyx-miner.exe needs a non-system DLL (above); link it statically." >&2
    exit 1
fi
install -m 0644 README-Windows.md start-miner.bat "$STAGING/$NAME/"
{ cat ../core/COPYING; printf '\n\n'; cat yespower/LICENSE; } >"$STAGING/$NAME/COPYING.txt"
# Windows text files use CRLF so Notepad shows them correctly everywhere.
sed -i 's/$/\r/' "$STAGING/$NAME/README-Windows.md" "$STAGING/$NAME/start-miner.bat" "$STAGING/$NAME/COPYING.txt"

# Fixed timestamps and order, so the same sources give the same zip.
python3 -I - "$STAGING" "$NAME" "$OUTPUT_DIR/$NAME.zip" <<'PY'
import os, sys, zipfile
staging, name, out = sys.argv[1:4]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for f in sorted(os.listdir(os.path.join(staging, name))):
        info = zipfile.ZipInfo(f"{name}/{f}", date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = (0o755 if f.endswith(".exe") else 0o644) << 16
        with open(os.path.join(staging, name, f), "rb") as src:
            z.writestr(info, src.read())
PY
(cd "$OUTPUT_DIR" && sha256sum "$NAME.zip" >"$NAME.zip.sha256")
echo "$OUTPUT_DIR/$NAME.zip"
