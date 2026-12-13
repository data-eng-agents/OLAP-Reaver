# OLAP Reaver — Release Readiness Audit & Multi-Target Release Matrix

**Audit Date:** 2026-12-12  
**Workspace Version:** `0.1.0` (`Cargo.toml`, `crates/rolap-desktop/tauri.conf.json`, `crates/rolap-desktop/apps/desktop/package.json`)  
**Product Branding:** `OLAP Reaver` (desktop & web dashboard), `rolap-server` + `rolap` + `rolap-mcp-stdio` (server & CLI targets)

---

## 1. Executive Release Verdict

| Track | Readiness Status | Summary |
|---|---|---|
| **Desktop & Web Frontend (`OLAP Reaver` Vue 3 SPA)** | **Conditional Go (Frontend Verified / Host Rust & E2E Pending)** | All 16 routes, landing workbench, visual designer, MDX/Pivot console, XMLA/Flight SQL explorer, logs, lakehouse console, and `UJ-GAP-1..6` fixes are implemented. Container verification passes unit tests (`npm test`), TypeScript (`vue-tsc`), and production Vite build. Tauri native bundling & Playwright E2E await Windows/macOS/Linux host or CI runners. |
| **Server Engine & Protocol Stack (`rolap-server`)** | **Conditional Go (Code Complete / Host `cargo` Verification Required)** | XMLA, DAX, MDX/IR/SQL (`ClickHouse`, `Doris`, `StarRocks`, `DuckDB`), Arrow Flight SQL, PG-Wire v3, MCP, OIDC/JWKS + fail-closed `ADR-0001` RLS, Moka L0–L3 cache, Turso/Postgres audit + durable tasks, and Ed25519 licensing are wired. Because this build container lacks `cargo`/`rustc`, the workspace Rust gate (`fmt`, `clippy`, `cargo test --workspace`) MUST run cleanly in CI (`.github/workflows/ci.yml`) or on the Windows MSVC host (`scripts/cargo.ps1`) before cutting a tag. |
| **CLI (`rolap`)** | **Conditional Go (Code Complete / Host `cargo` Verification Required)** | `init`, `start`, `stop`, `status`, `migrate`, `datasource add\|list\|test`, `license activate\|import\|request\|status`, `cube list\|show\|validate`, `explain`, `query`, and `doctor` are implemented in `crates/rolap-cli/src/main.rs` with secret-ref enforcement (`env:`/`keychain:`) and JSON output. Host `cargo test -p rolap-cli` required before tagging `v0.1.0`. |
| **Multi-Target Release Packaging** | **Ready** | Multi-platform Tauri icons (`32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.ico`, `icon.icns`), `.github/workflows/release.yml`, `docker/Dockerfile.server`, `docker/Dockerfile.dashboard`, `scripts/release-bundle.sh`, and `scripts/release-bundle.ps1` are in place. |

---

## 2. Feature & Component Audit

### 2.1 Core Server & Protocol Targets
| Component | Key Capabilities Audited | Known Gaps / Release Notes |
|---|---|---|
| **`rolap-server` (`run`, `check-config`, `init`, `service`)** | Bind policy (`ADR-0013` refusing non-loopback cleartext), TLS (`rustls`), Linux `systemd` unit (`packaging/rolap-server.service`), Windows SCM service dispatcher + `install-windows-service.ps1`, `/healthz`, `/server/info` capability negotiation. | Must run `cargo test --workspace --features postgres` via CI or `scripts/cargo.ps1`. |
| **XMLA & DAX (`rolap-xmla`, `rolap-dax`)** | 25 XMLA Discover rowsets (`TMSCHEMA_*`, `DISCOVER_CSDL_METADATA`), `MDDataSet` Execute, governed `DRILLTHROUGH`, `[MC-BINXML]` codec, DAX `SUMMARIZECOLUMNS`/`TOTALYTD`/`CALCULATETABLE` → `OlapIr`. | Requires live eMondrian compatibility run (`rolap-test-harness`) in host/Docker stack. |
| **Arrow Flight SQL (`rolap-flight`)** | `:8815` DirectQuery listener (`GetCatalogs`, `GetDbSchemas`, `GetTables`, `GetSqlInfo`, `CommandStatementQuery`, `DoGet`), `/flight/diagnostics`, `/flight/probe`, Power BI `.mez` connector (`scripts/build-powerbi-mez.ps1`). | Power BI `.mez` requires Microsoft Power BI Desktop Custom Connectors trust settings on client hosts. |
| **PG-Wire v3 (`rolap-pgwire`)** | `ROLAP_PGWIRE_BIND` policy check, TLS `SSLRequest` (`'S'`), SCRAM-SHA-256 auth, metadata-only `Describe`, `$1..$n` prepared portals, `QueryRunner` + `ADR-0001` RLS. | Cross-column `OR`, `LIKE`/`ILIKE`, and unsupported SQL range expressions fail closed with explicit diagnostics. |
| **Governed MCP (`rolap-mcp`, `rolap-mcp-stdio`)** | HTTP `/mcp` JSON-RPC 2.0 + stdio binary; `list_cubes`, `describe_cube`, `query_cube`, `drillthrough_cube` routed through `QueryRunner` + `EventDispatcher`. | Ready to bundle alongside server binary. |
| **Connectors & Lakehouse (`rolap-connector`, `rolap-sql`)** | Bounded ClickHouse pool + `KILL QUERY`, pooled Doris/StarRocks HTTP SQL with exact `Decimal128`/`Date32`/`Timestamp`, DuckDB v2 pool + Iceberg REST maintenance endpoints. | DuckDB remains test/federation path (`ADR-0002`, `ADR-0016`, `ADR-0021`). |
| **Security, RLS & Licensing (`auth.rs`, `oidc.rs`, `rolap-license`)** | Fail-closed `UserPrincipal` RLS in `rolap-ir` (`ADR-0001`), OIDC/JWKS RS256/ES256 verification, OS keychain (`keyring` 4), Ed25519 `.lic` (`OLAP1`) + trial ledger (`TursoSink`/`PostgresSink`), free ClickHouse guarantee (`ADR-0025`). | Set `ROLAP_LICENSE_KEY_SECRET` and `ROLAP_LICENSE_PUBLIC_KEY` via release CI secrets before publishing commercial signed keys. |
| **CLI (`rolap` in `crates/rolap-cli`)** | `init`, `start`/`stop`, `status`, `migrate`, `datasource add\|list\|test`, `license activate\|import\|request\|status`, `cube list/show/validate` (`--mdx-dir`, JSON output), `explain`, `query`, `doctor`. | Zero `"not yet implemented"` stubs remain; requires `cargo test -p rolap-cli` run on Windows MSVC host or CI runner. |

### 2.2 OLAP Reaver Dashboard (`crates/rolap-desktop` & `apps/desktop`)
| Area | Audit Result | Fixes Applied During Release Audit |
|---|---|---|
| **Branding & Icons** | Clean | Renamed app metadata to `OLAP Reaver` (`tauri.conf.json`, deep-link scheme `olap-reaver`, `Cargo.toml` repo URL, `fault.rs`, PowerShell capture scripts). Generated full 5-file icon set in `crates/rolap-desktop/icons/` (`32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.ico`, `icon.icns`). |
| **Landing, Onboarding & Nav** | Verified | Workbench hero (`Index.vue`), `/onboarding`, `/connections/new`, `/cubes/new`, `/plans`, Header live server status badge + popover (`HeaderServerStatus.vue`), Ctrl+K command palette deep links (`UJ-GAP-6`). |
| **Schema, Explorer & Filter** | Verified | `Schema.vue` wizard query watcher (`UJ-GAP-1`), `CubeExplorer` decoupled from `Query.vue` metadata load (`UJ-GAP-5`), `Filter.vue` emitting valid MDX `WHERE`/slicer/`Filter()` expressions (`UJ-GAP-2`), `Profile.vue` on-page `SchemaPicker` (`UJ-GAP-4`). |
| **Query, Pivot & XMLA/Flight** | Verified | `Query.vue` reactive `route.query` sync + `setConsoleMode` (`UJ-GAP-1`), `Xmla.vue` reactive tab sync + dynamic active catalog across `.odc`/`.pbids`/M/PG-Wire (`UJ-GAP-3`), Arrow Flight SQL diagnostic panel, `status-bar.vue` context language badge (`UJ-GAP-5`). |
| **Tauri WebView CSP** | Caution | `crates/rolap-desktop/tauri.conf.json` keeps `"csp": null` so Monaco workers/styles load safely without runtime breakage. Verify tightened WebView CSP before strict enterprise store distribution. |

---

## 3. Multi-Target Release Matrix

Automated via `.github/workflows/release.yml` (tags `v*` or manual `workflow_dispatch`) and local helpers `scripts/release-bundle.sh` / `scripts/release-bundle.ps1`:

### 3.1 Server & CLI Targets (`rolap-server`, `rolap`, `rolap-mcp-stdio`)
| Target Triple | Runner / Tooling | Artifact Format & Included Assets |
|---|---|---|
| `x86_64-unknown-linux-gnu` | `ubuntu-22.04` | `olap-reaver-server-<ver>-x86_64-unknown-linux-gnu.tar.gz` (`bin/`, `packaging/rolap-server.service`, `packaging/rolap.toml.example`, `schemas/examples/`, `docs/`) |
| `aarch64-unknown-linux-gnu` | `ubuntu-22.04-arm` | `olap-reaver-server-<ver>-aarch64-unknown-linux-gnu.tar.gz` |
| `x86_64-pc-windows-msvc` | `windows-latest` / `scripts/release-bundle.ps1` | `olap-reaver-server-<ver>-x86_64-pc-windows-msvc.zip` (`bin/*.exe`, `install-windows-service.ps1`, `packaging/powerbi/bin/OlapAssist.mez`, `schemas/examples/`, `docs/`) |
| `aarch64-apple-darwin` | `macos-latest` | `olap-reaver-server-<ver>-aarch64-apple-darwin.tar.gz` |
| `x86_64-apple-darwin` | `macos-latest` | `olap-reaver-server-<ver>-x86_64-apple-darwin.tar.gz` |
| Multi-arch OCI Container | `docker/Dockerfile.server` (`linux/amd64,linux/arm64`) | `ghcr.io/<owner>/olap-reaver-server:<ver>` (remember `ROLAP_TLS_CERT` + `ROLAP_TLS_KEY` when binding non-loopback `0.0.0.0:8081` per `ADR-0013`) |

### 3.2 Dashboard Targets (`OLAP Reaver` Desktop + Web)
| Platform / Target | Runner / Tooling | Artifact Format & Notes |
|---|---|---|
| Windows `x86_64-pc-windows-msvc` | `windows-latest` / `tauri build` | `.msi` installer + NSIS `-setup.exe` |
| Linux `x86_64-unknown-linux-gnu` | `ubuntu-22.04` / `tauri build` | `.AppImage`, `.deb`, `.rpm` |
| Linux `aarch64-unknown-linux-gnu` | `ubuntu-22.04-arm` / `tauri build` | `.AppImage`, `.deb` |
| macOS `aarch64-apple-darwin` & `x86_64-apple-darwin` | `macos-latest` / `tauri build` | `.dmg`, `.app.tar.gz` (optional Apple notarization secrets supported) |
| Standalone Web SPA | `vite build` + `docker/Dockerfile.dashboard` | `olap-reaver-dashboard-web-<ver>.tar.gz` + multi-arch `ghcr.io/<owner>/olap-reaver-dashboard:<ver>` (browser preview UI; OS keychain & local file IPC require Desktop installer) |

All release artifacts are consolidated with `SHA256SUMS.txt`.

---

## 4. Pre-Tag Release Blockers (Must Run Before Publishing `v*`)

1. **Rust Workspace Gate (CI / Windows Host):**
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 fmt --all -- --check
   powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 clippy --workspace --all-targets -- -D warnings
   powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 test --workspace --exclude rolap-test-harness
   powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 test -p rolap-server --features postgres
   ```
2. **Playwright E2E Suite (Host):**
   ```bash
   cd crates/rolap-desktop/apps/desktop
   npm run build
   npx vite preview --outDir dist --port 1421 --strictPort --host 127.0.0.1
   npx playwright test --config playwright.no-webserver.config.ts
   ```
3. **Optional Release Signing & Commercial Secrets (GitHub Repository Secrets):**
   - Desktop macOS/Tauri signing: `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`, `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
   - Commercial license builds: `ROLAP_LICENSE_KEY_SECRET`, `ROLAP_LICENSE_PUBLIC_KEY`.
4. **CLI Host Verification (`T-CLI-SCOPE-01`):** Run `powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 test -p rolap-cli` and `clippy -p rolap-cli --all-targets -- -D warnings` on Windows host or CI to confirm the newly wired `init`/`start`/`stop`/`status`/`migrate`/`datasource`/`license` commands compile and pass tests.
