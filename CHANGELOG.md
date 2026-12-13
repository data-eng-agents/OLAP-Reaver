# Changelog

All notable changes to **OLAP Reaver** (`rolap-server`, `rolap`, `rolap-mcp-stdio`, and the `OLAP Reaver` Desktop & Web Dashboard) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.1.0] - 2026-12-13 (Pre-Release Closeout — Pending Host Rust/E2E Gate)

### Server Engine & Protocol Stack (`rolap-server`, `rolap-xmla`, `rolap-dax`, `rolap-ir`, `rolap-sql`)
- **XMLA & Excel PivotTable Parity:** Full MSOLAP handshake, `MDDataSet` Execute, governed `DRILLTHROUGH [MAXROWS N]`, `DISCOVER_CSDL_METADATA`, `TMSCHEMA_*` Level 3 tabular rowsets, `[MC-BINXML]` codec, and `rolap-dax` (`SUMMARIZECOLUMNS`, `TOTALYTD`/`TOTALQTD`/`TOTALMTD`, `CALCULATETABLE`, `TREATAS`, `TOPN`, `FILTER`).
- **OLAP IR & SQL Compiler:** Single canonical `OlapIr` + `RelNode` lowering pipeline (`ADR-0001` fail-closed outermost RLS), CTE DAGs, multi-hop snowflake joins, `YTD`/`ParallelPeriod`, declarative shorthands (`folder`, `hidden`, `offset`/`offset_key`, `exclude_dimensions`, `semi_additive`, `semi_additive_order_by`), and dialects for ClickHouse, Apache Doris, StarRocks, DuckDB, PostgreSQL/Redshift, Snowflake, Google BigQuery, Databricks SQL, and Trino/Presto (`ADR-0002`, `ADR-0016`, `ADR-0021`).
- **Universal Warehouse Connectivity (`rolap-connector`):** Dynamic external ADBC driver connector (`AdbcExternalConnector` via `adbc_driver_manager`) and native gRPC Arrow Flight SQL client (`FlightSqlClientConnector`), paired with OS Keychain / `env:` cloud auth modes (`key_pair`, `oauth_m2m`, `pat`, `service_account`).
- **Arrow Flight SQL (`rolap-flight`):** DirectQuery gRPC listener (`:8815`) with `GetCatalogs`, `GetDbSchemas`, `GetTables`, `GetSqlInfo`, `CommandStatementQuery`, `DoGet`, `/flight/diagnostics`, `/flight/probe`, and Power BI `.mez` custom connector (`scripts/build-powerbi-mez.ps1`).
- **PG-Wire v3 (`rolap-pgwire`) & Governed MCP (`rolap-mcp`, `rolap-mcp-stdio`):** PostgreSQL extended-query endpoint with `bind_policy()`, TLS `SSLRequest`, SCRAM-SHA-256 auth, metadata-only `Describe`, and JSON-RPC 2.0 MCP tools (`list_cubes`, `describe_cube`, `query_cube`, `drillthrough_cube`).
- **Security, Caching, Audit & Licensing:** OIDC/JWKS (`RS256`/`ES256`) + HS256 JWT + Basic Auth `UserPrincipal` resolution, Moka L0–L3 caching (`rolap-cache`) partitioned by RLS scope, `EventDispatcher` + `CentralAuditManager` (`TursoSink`/`PostgresSink`), durable task engine (`/tasks/*`), `ROLAP_OTEL_ENDPOINT` OTLP span export, and Ed25519 offline `.lic` licensing (`ADR-0025`).

### OLAP Reaver Desktop & Web Dashboard (`crates/rolap-desktop` & `apps/desktop`)
- **Analytical Workbench & Visual Cube Designer:** Vue 3 + Tailwind v4 workbench with `VueFlow` bidirectional YAML cube designer, `/onboarding`, `/connections/new` wizard, `/cubes/new` SQL-to-Cube AST importer, Browser Pivot Matrix + `.xlsx`/`.odc`/`.pbids` exports, and `/lakehouse` Iceberg maintenance console.
- **Query Console & Advanced MDX Diagnostics (`T-MDX-LINT-01`, `T-QUERY-CANCEL-01`, `T-GRID-VIRTUAL-01`):** Monaco MDX highlighting, clause ordering, 35-function arity checking, Levenshtein Quick Fixes (`Ctrl+.`), wavy underline decorations, `F8` jump-to-error, `Esc` server-side query cancellation, and opt-in virtualized results grid expansion past 500 rows.
- **Tabular XMLA Endpoint & Flight SQL Diagnostics (`T-XMLA-CONFIG-01`):** Interactive XMLA tabular semantic model configuration panel, `TMSCHEMA_*`/`DISCOVER_CSDL_METADATA` probing, and Arrow Flight SQL latency diagnostic panel.
- **Secrets & Packaging:** OS keychain credential references (`ADR-0014`) + `env:VAR` indirection, full desktop icon suite (`.ico`, `.icns`, `.png`), and `.github/workflows/release.yml` + `docker/Dockerfile.{server,dashboard}` + `scripts/release-bundle.{sh,ps1}`.

### CLI (`rolap`)
- Implemented full operational subcommand tree (`rolap init`, `start`, `stop`, `status`, `migrate`, `datasource add|list|test`, `license activate|request|import|status`, `cube list|show|validate`, `query`, `explain`, `doctor`) with strict `env:`/`keychain:` secret indirection and `--output json` support.

### Multi-Target Distribution
- **Server & CLI:** Linux (`x86_64`, `aarch64`), Windows (`x86_64-pc-windows-msvc`), macOS (`aarch64`, `x86_64`), and multi-arch OCI container (`docker/Dockerfile.server`).
- **Dashboard:** Tauri installers (`.msi`, `-setup.exe`, `.AppImage`, `.deb`, `.rpm`, `.dmg`) and standalone SPA (`docker/Dockerfile.dashboard`).

> **Note:** Final release tagging (`v0.1.0`) requires executing the Rust workspace verification suite (`scripts/cargo.ps1` / CI workflow `.github/workflows/ci.yml`) and Playwright E2E suite on a full host environment (`docs/RELEASE-AUDIT.md` §4).
