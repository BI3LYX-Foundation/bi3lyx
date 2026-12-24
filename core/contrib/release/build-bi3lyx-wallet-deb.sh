#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
SOURCE_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)
BUILD_DIR=${BUILD_DIR:-"$SOURCE_DIR/build-bi3lyx-wallet-qt"}
OUTPUT_DIR=${1:-/tmp/bi3lyx-wallet-release}
VERSION=${VERSION:-1.3.2}
STAGING=$(mktemp -d "${TMPDIR:-/tmp}/bi3lyx-wallet-package.XXXXXX")
trap 'rm -rf -- "$STAGING"' EXIT
trap 'exit 1' HUP INT TERM

SOURCE_COMMIT=$(git -C "$SOURCE_DIR" rev-parse --verify HEAD)
SOURCE_BRANCH=$(git -C "$SOURCE_DIR" branch --show-current)
if [ -z "$SOURCE_BRANCH" ]; then
    SOURCE_BRANCH=detached
fi
if [ -n "$(git -C "$SOURCE_DIR" status --porcelain --untracked-files=all)" ]; then
    SOURCE_TREE_STATE=dirty
else
    SOURCE_TREE_STATE=clean
fi

if [ "$(dpkg-architecture -qDEB_HOST_ARCH)" != "amd64" ]; then
    echo "This package script currently supports amd64 only." >&2
    exit 1
fi
if [ ! -x "$BUILD_DIR/bin/bi3lyx-qt" ]; then
    echo "Build the bitcoin-qt CMake target before packaging." >&2
    exit 1
fi
if ! command -v dpkg-deb >/dev/null 2>&1; then
    echo "dpkg-deb is required to build the Debian package." >&2
    exit 1
fi

mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR=$(CDPATH= cd -- "$OUTPUT_DIR" && pwd)
mkdir -p "$STAGING/DEBIAN" "$STAGING/usr/share/applications" \
    "$STAGING/usr/share/doc/bi3lyx-wallet"

DESTDIR="$STAGING" cmake --install "$BUILD_DIR" \
    --prefix /usr --component bitcoin-qt --strip
install -m 0644 "$SCRIPT_DIR/bi3lyx-wallet.desktop" \
    "$STAGING/usr/share/applications/bi3lyx-wallet.desktop"
for size in 16 32 64 128 256; do
    install -D -m 0644 "$SOURCE_DIR/share/pixmaps/bitcoin$size.png" \
        "$STAGING/usr/share/icons/hicolor/${size}x$size/apps/bi3lyx.png"
done
install -m 0644 "$SOURCE_DIR/COPYING" \
    "$STAGING/usr/share/doc/bi3lyx-wallet/copyright"
install -m 0644 "$SOURCE_DIR/doc/bi3lyx-wallet.md" \
    "$STAGING/usr/share/doc/bi3lyx-wallet/README.md"
cat >"$STAGING/usr/share/doc/bi3lyx-wallet/BUILD-INFO" <<EOF
Source commit: $SOURCE_COMMIT
Source branch: $SOURCE_BRANCH
Source working tree: $SOURCE_TREE_STATE
EOF

cat >"$STAGING/DEBIAN/control" <<EOF
Package: bi3lyx-core-qt
Version: $VERSION
Section: net
Priority: optional
Architecture: amd64
Maintainer: BI3LYX <bi3lyx@proton.me>
Homepage: https://bi3lyx.com
Depends: libc6 (>= 2.38), libgcc-s1, libstdc++6 (>= 13), libfontconfig1, libfreetype6, libssl3t64 | libssl3, zlib1g, libzstd1
Description: BI3LYX Core full-node wallet
 Qt desktop wallet and validating full node for BI3LYX.
 Built with Qt from depends (static); verify the package with SHA256SUMS
 and its GPG signature before installing.
EOF

OUTPUT="$OUTPUT_DIR/bi3lyx-core-qt_${VERSION}_amd64.deb"
dpkg-deb --build --root-owner-group "$STAGING" "$OUTPUT"
PACKAGE_NAME=$(basename -- "$OUTPUT")
PACKAGE_SHA256=$(sha256sum "$OUTPUT" | awk '{print $1}')
printf '%s  %s\n' "$PACKAGE_SHA256" "$PACKAGE_NAME" | tee "$OUTPUT.sha256"
cat >"$OUTPUT.buildinfo" <<EOF
Package: $PACKAGE_NAME
SHA256: $PACKAGE_SHA256
Source commit: $SOURCE_COMMIT
Source branch: $SOURCE_BRANCH
Source working tree: $SOURCE_TREE_STATE
Build time (UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ)
EOF
