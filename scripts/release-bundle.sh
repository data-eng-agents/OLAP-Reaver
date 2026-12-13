#!/usr/bin/env bash
set -euo pipefail

# Build and package OLAP Reaver release bundles on Linux / macOS.
# Usage:
#   ./scripts/release-bundle.sh [--version v0.1.0] [--target <rust-triple>] [--skip-server] [--skip-web] [--with-tauri]

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${VERSION:-v0.1.0}"
TARGET="${TARGET:-}"
BUILD_SERVER=1
BUILD_WEB=1
BUILD_TAURI=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --version) VERSION="$2"; shift 2 ;;
    --target) TARGET="$2"; shift 2 ;;
    --skip-server) BUILD_SERVER=0; shift ;;
    --skip-web) BUILD_WEB=0; shift ;;
    --with-tauri) BUILD_TAURI=1; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

OUT_DIR="${REPO_ROOT}/dist/release"
mkdir -p "${OUT_DIR}"

if [[ -z "${TARGET}" ]]; then
  if command -v rustc >/dev/null 2>&1; then
    TARGET="$(rustc -vV | awk '/^host:/ { print $2 }')"
  else
    TARGET="$(uname -m)-$(uname -s | tr '[:upper:]' '[:lower:]')"
  fi
fi

if [[ "${BUILD_SERVER}" -eq 1 ]]; then
  if ! command -v cargo >/dev/null 2>&1; then
    echo "cargo is required to build server binaries (pass --skip-server for web-only bundle)." >&2
    exit 1
  fi
  (
    cd "${REPO_ROOT}"
    cargo build --release --target "${TARGET}" -p rolap-server --features postgres
    cargo build --release --target "${TARGET}" -p rolap-cli --bin rolap
    cargo build --release --target "${TARGET}" -p rolap-mcp --bin rolap-mcp-stdio

    PKG="olap-reaver-server-${VERSION}-${TARGET}"
    STAGE="${OUT_DIR}/${PKG}"
    rm -rf "${STAGE}"
    mkdir -p "${STAGE}/bin" "${STAGE}/packaging" "${STAGE}/schemas/examples" "${STAGE}/docs"
    cp "target/${TARGET}/release/rolap-server" "${STAGE}/bin/"
    cp "target/${TARGET}/release/rolap" "${STAGE}/bin/"
    cp "target/${TARGET}/release/rolap-mcp-stdio" "${STAGE}/bin/"
    cp packaging/rolap.toml.example packaging/rolap-server.service "${STAGE}/packaging/"
    cp schemas/examples/*.yaml "${STAGE}/schemas/examples/"
    cp docs/DEPLOYMENT.md docs/CLI.md docs/LICENSING.md "${STAGE}/docs/"
    cp LICENSE "${STAGE}/"
    tar -C "${OUT_DIR}" -czf "${OUT_DIR}/${PKG}.tar.gz" "${PKG}"
    rm -rf "${STAGE}"
  )
fi

if [[ "${BUILD_WEB}" -eq 1 ]]; then
  (
    cd "${REPO_ROOT}/crates/rolap-desktop/apps/desktop"
    npm ci
    npm test
    npm run typecheck
    npm run build
  )
  PKG="olap-reaver-dashboard-web-${VERSION}"
  STAGE="${OUT_DIR}/${PKG}"
  rm -rf "${STAGE}"
  mkdir -p "${STAGE}/dist"
  cp -r "${REPO_ROOT}/crates/rolap-desktop/apps/desktop/dist/." "${STAGE}/dist/"
  cp "${REPO_ROOT}/docker/nginx.dashboard.conf" "${STAGE}/nginx.conf"
  cp "${REPO_ROOT}/LICENSE" "${STAGE}/"
  tar -C "${OUT_DIR}" -czf "${OUT_DIR}/${PKG}.tar.gz" "${PKG}"
  rm -rf "${STAGE}"
fi

if [[ "${BUILD_TAURI}" -eq 1 ]]; then
  (
    cd "${REPO_ROOT}/crates/rolap-desktop"
    npx --prefix apps/desktop tauri build --target "${TARGET}"
  )
  mkdir -p "${OUT_DIR}/desktop-${TARGET}"
  find "${REPO_ROOT}/target/${TARGET}/release/bundle" -maxdepth 3 -type f \
    \( -name '*.deb' -o -name '*.rpm' -o -name '*.AppImage' -o -name '*.dmg' -o -name '*.app.tar.gz' -o -name '*.sig' \) \
    -exec cp {} "${OUT_DIR}/desktop-${TARGET}/" \;
fi

(
  cd "${OUT_DIR}"
  if command -v sha256sum >/dev/null 2>&1; then
    find . -maxdepth 2 -type f ! -name 'SHA256SUMS.txt' | sort | xargs sha256sum > SHA256SUMS.txt
  elif command -v shasum >/dev/null 2>&1; then
    find . -maxdepth 2 -type f ! -name 'SHA256SUMS.txt' | sort | xargs shasum -a 256 > SHA256SUMS.txt
  fi
)

echo "Release bundles written to ${OUT_DIR}"
