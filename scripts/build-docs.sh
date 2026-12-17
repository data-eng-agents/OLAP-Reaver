#!/usr/bin/env bash
# Build the unified OLAP Reaver documentation portal (mdBook + cargo doc / rustdoc).
# Outputs static HTML to target/book/ with crate API docs mounted at target/book/api/.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

if command -v node >/dev/null 2>&1; then
  echo "[docs] Checking docs structure and links..."
  node scripts/check-docs.mjs
fi

if ! command -v mdbook >/dev/null 2>&1; then
  echo "error: mdbook not found. Install with: cargo install mdbook --locked" >&2
  exit 1
fi

echo "[docs] Building mdBook into target/book..."
mdbook build docs

if [[ "${SKIP_RUSTDOC:-0}" != "1" ]]; then
  echo "[docs] Building workspace rustdoc API documentation..."
  cargo doc --workspace --no-deps --exclude rolap-test-harness
  rm -rf target/book/api
  cp -R target/doc target/book/api
  echo "[docs] Copied rustdoc output to target/book/api/"
fi

echo "[docs] Documentation ready at $REPO_ROOT/target/book/index.html"
