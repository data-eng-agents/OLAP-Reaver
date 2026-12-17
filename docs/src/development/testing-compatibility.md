# Testing & Compatibility Corpus

OLAP Reaver follows a strict **corpus-driven** and **test-first** discipline (`AGENTS.md` § Test-first):

## 1. Compatibility Test Cluster (`test-workspace/`)

New MDX grammar and XMLA protocol behavior require corpus fixtures in `test-workspace/tests/mdx/` validated against the eMondrian oracle, ClickHouse, and DuckDB:

```powershell
# Bring up compatibility containers
docker compose -f test-workspace/docker-compose.test.yml up -d emondrian foodmart-db clickhouse

# Run compatibility harness
powershell -ExecutionPolicy Bypass -File scripts/test-harness.ps1

# Compare all served XMLA rowsets against eMondrian oracle
powershell -ExecutionPolicy Bypass -File test-workspace/scripts/rowset-diff.ps1
```

## 2. Desktop Studio Verification Gates

Inside `crates/rolap-desktop/apps/desktop`:

```bash
npm test              # Pure TypeScript unit & design-token tests (node --test)
npm run typecheck     # vue-tsc --noEmit
npm run build         # Vite production bundle
```

For end-to-end UI verification, serve the built bundle on `127.0.0.1:1421` and run Playwright journeys via `playwright.no-webserver.config.ts`.

## 3. Full Windows Verification Gate

```powershell
powershell -ExecutionPolicy Bypass -File scripts/verify.ps1
```

This checks `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, workspace Rust tests, desktop unit tests, `vue-tsc`, Vite build, and Playwright.
