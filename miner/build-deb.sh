#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
OUTPUT_DIR=${1:-"$SCRIPT_DIR/dist"}
VERSION=$(sed -n 's/^const version = "\(.*\)"$/\1/p' "$SCRIPT_DIR/main.go")
[ -n "$VERSION" ] || { echo "version not found in main.go" >&2; exit 1; }
STAGING=$(mktemp -d "${TMPDIR:-/tmp}/bi3lyx-miner-package.XXXXXX")
trap 'rm -rf -- "$STAGING"' EXIT
trap 'exit 1' HUP INT TERM

mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR=$(CDPATH= cd -- "$OUTPUT_DIR" && pwd)

if ! command -v go >/dev/null 2>&1; then
    echo "Go 1.23 or newer is required." >&2
    exit 1
fi
if ! command -v dpkg-deb >/dev/null 2>&1; then
    echo "dpkg-deb is required to build the Debian package." >&2
    exit 1
fi

mkdir -p "$OUTPUT_DIR" \
    "$STAGING/DEBIAN" \
    "$STAGING/usr/bin" \
    "$STAGING/usr/share/applications" \
    "$STAGING/usr/share/doc/bi3lyx-miner"

cd "$SCRIPT_DIR"
CGO_ENABLED=1 GOOS=linux GOARCH=amd64 go build -trimpath -buildvcs=false -ldflags="-s -w -buildid=" \
    -o "$STAGING/usr/bin/bi3lyx-miner" .
install -m 0755 bi3lyx-miner-gui "$STAGING/usr/bin/bi3lyx-miner-gui"
install -m 0644 bi3lyx-miner.desktop "$STAGING/usr/share/applications/bi3lyx-miner.desktop"
install -m 0644 README.md "$STAGING/usr/share/doc/bi3lyx-miner/README.md"
{ cat ../core/COPYING; printf '\n\n'; cat yespower/LICENSE; } >"$STAGING/usr/share/doc/bi3lyx-miner/copyright"
chmod 0644 "$STAGING/usr/share/doc/bi3lyx-miner/copyright"

cat >"$STAGING/DEBIAN/control" <<EOF
Package: bi3lyx-miner
Version: $VERSION
Section: net
Priority: optional
Architecture: amd64
Maintainer: BI3LYX <bi3lyx@proton.me>
Depends: libc6 (>= 2.34), python3 (>= 3.9), python3-tk
Description: Experimental BI3LYX Mainnet CPU miner
 Manual-start solo miner for a local BI3LYX Core node (1.3.0 or newer).
 Mines SHA-256d before block 1800 and yespower from block 1800.
 Waits by itself while Core is stopped, syncing or without peers.
 Verify the package with SHA256SUMS.miner and its GPG signature.
 This is not an official or stable release.
EOF

OUTPUT="$OUTPUT_DIR/bi3lyx-miner_${VERSION}_amd64.deb"
dpkg-deb --build --root-owner-group "$STAGING" "$OUTPUT"
PACKAGE_NAME=$(basename -- "$OUTPUT")
(cd "$OUTPUT_DIR" && sha256sum "$PACKAGE_NAME") | tee "$OUTPUT.sha256"
