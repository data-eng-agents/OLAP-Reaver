# Analytical Database Readiness Audit

**Date:** 2026-12-13  
**Scope:** End-to-end assessment of whether **OLAP Reaver** (`rolap-server` + `rolap-connector` + `rolap-sql` + `rolap-semantic` + `rolap-desktop`) is ready to serve **all analytical databases**.  
**Verdict:** **NO — Production-focused on 4 engine families (ClickHouse, StarRocks, Apache Doris, DuckDB/Iceberg Lakehouse); NOT yet ready for universal / all analytical databases.**

---

## 1. Executive Summary

OLAP Reaver implements a clean, single-IR semantic compilation architecture (`rolap-mdx`/`rolap-dax`/`rolap-pgwire`/`rolap-mcp` → `rolap-ir` + `ADR-0001` RLS → `rolap-sql` → `DatabaseConnector`). However, **SQL dialect compilation, connector execution, semantic metadata registration, and desktop UI configuration are all gated behind closed 4-dialect enums**:

- **ClickHouse** — Primary production target (native Arrow protocol pool, full SQL pushdown, materialized-view rewrites, `ARRAY JOIN`, `KILL QUERY`).
- **StarRocks** — Implemented HTTP SQL connector + MySQL-family SQL dialect (`:8030` JSON/NDJSON → exact Arrow `Decimal128`/`Date32`/`Timestamp`, `KILL QUERY`, MV rewrite flag). Host Rust compilation/runtime CI verification pending.
- **Apache Doris** — Implemented HTTP SQL connector + MySQL-family SQL dialect (`:8030` JSON → exact Arrow types, `KILL QUERY`, no MV rewrite / no `ARRAY JOIN`). Host Rust verification pending.
- **DuckDB v2 + Lakehouse (Iceberg REST / Delta / Parquet S3 / DuckLake)** — Implemented `DuckDbPool` via bundled `duckdb` + ADBC manager, plus Iceberg maintenance console (`ADR-0016` Path B federation; explicitly gated as CI/test + Lakehouse federation target per `ADR-0002` / `ADR-0021`).

Every other major cloud data warehouse, distributed query engine, or analytical database is **currently unsupported at compile time and connection setup**.

---

## 2. Engine-by-Engine Verification Matrix (Grounded in Code)

| Engine / Family | Execution Transport | SQL Dialect (`rolap-sql`) | Semantic `DatasourceKind` | Desktop UI (`DB_TYPES`) | Readiness Verdict |
|---|---|---|---|---|---|
| **ClickHouse** | `ClickHouseConnector` (`clickhouse-arrow` native `:9000` LIFO pool + timeouts) | `Dialect::ClickHouse` (`crates/rolap-sql/src/clickhouse.rs`) | `ClickHouse` | `clickhouse` (`9000`) | **Ready** (primary validated production backend) |
| **StarRocks** | `StarRocksConnector` (`http_sql.rs` HTTP `:8030` JSON/NDJSON → Arrow) | `Dialect::StarRocks` (`crates/rolap-sql/src/starrocks.rs`) | `StarRocks` | `starrocks` (`8030`) | **Code Implemented** (awaiting host Gate #4 live verify) |
| **Apache Doris** | `DorisConnector` (`http_sql.rs` HTTP `:8030` JSON → Arrow) | `Dialect::Doris` (`crates/rolap-sql/src/doris.rs`) | `Doris` | `doris` (`8030`) | **Code Implemented** (awaiting host Gate #4 live verify) |
| **DuckDB** | `DuckDBConnector` (bundled `duckdb` + `adbc_driver_manager` pool) | `Dialect::DuckDB` (`crates/rolap-sql/src/duckdb.rs`) | `DuckDB` | `duckdb` | **Implemented (Path B / CI)** (`ADR-0002` test/lakehouse only) |
| **Iceberg REST / Delta / Parquet S3 / DuckLake** | Routed through `DuckDBConnector` (`httpfs` / `iceberg` extensions) | `Dialect::DuckDB` | `IcebergRest`, `Delta`, `ParquetS3`, `DuckLake` | `iceberg_rest` (`8181`) | **Implemented (Path B)** (Delta/ParquetS3/DuckLake lack dedicated UI cards) |
| **PostgreSQL / Redshift / Greenplum / Citus / TimescaleDB** | None (note: Postgres is only a control-plane metadata/audit sink in `rolap-audit`, NOT a queryable warehouse `DatabaseConnector`) | **Missing** (`SqlError::UnknownBackend`) | **Missing** | **Missing** | **Not Ready** |
| **Snowflake** | None (no key-pair/OAuth/Arrow result-chunk/REST v2 connector) | **Missing** | **Missing** | **Missing** | **Not Ready** |
| **Google BigQuery** | None (no Storage Read API / BigQuery Jobs REST connector) | **Missing** | **Missing** | **Missing** | **Not Ready** |
| **Databricks SQL / Spark SQL** | None (no Thrift/CloudFetch/Unity Catalog SQL connector) | **Missing** | **Missing** | **Missing** | **Not Ready** |
| **Trino / Presto / Athena** | None (no Trino HTTP v1 client or AWS SigV4 Athena client) | **Missing** | **Missing** | **Missing** | **Not Ready** |
| **Microsoft Fabric / Synapse / SQL Server** | None (no TDS / Entra ID connector) | **Missing** | **Missing** | **Missing** | **Not Ready** |
| **Apache Druid / Apache Pinot** | None | **Missing** | **Missing** | **Missing** | **Not Ready** |
| **Oracle / Vertica / Firebolt** | None | **Missing** | **Missing** | **Missing** | **Not Ready** |

---

## 3. Architectural Blockers Preventing "All Analytical Databases" Support

1. **Closed 4-Dialect Compiler (`crates/rolap-sql/src/lib.rs:73-89`):**
   - `Dialect` only has variants `ClickHouse`, `DuckDB`, `Doris`, and `StarRocks`. Any other backend string fails immediately with `SqlError::UnknownBackend`.
   - Identifier quoting (`uses_backticks()`), `COUNT(DISTINCT ...)`, semi-additive `GROUP BY` / window functions, `DATE_TRUNC` / calendar extraction, null-safe joins (`<=>` vs `IS NOT DISTINCT FROM`), and `Offset` arithmetic must be added per new SQL dialect (ANSI/Postgres, Snowflake, BigQuery Standard SQL, Spark/Databricks SQL, T-SQL, Trino SQL).

2. **No Generic External ADBC / Flight SQL Client Driver Loader (`crates/rolap-connector/src/lib.rs`):**
   - While module docs describe an "ADBC-first" design, `adbc_driver_manager` is currently wired strictly for the embedded `DuckDbPool` (`duckdb.rs`). There is no dynamic ADBC shared-library driver manager (`adbc-driver-snowflake`, `adbc-driver-postgresql`, `adbc-driver-bigquery`, `adbc-driver-flightsql`) nor generic Arrow Flight SQL *client* connector (unlike `rolap-flight`, which is only an inbound *server* endpoint).

3. **Closed Semantic & Desktop Config Enums:**
   - `DatasourceKind` in `crates/rolap-semantic/src/registry.rs:22-32` rejects unknown datasource types at YAML deserialization.
   - `crates/rolap-desktop/src/config.rs` (`AssistConfig::validate`) and `crates/rolap-desktop/apps/desktop/src/lib/connectionPresets.ts` (`DB_TYPES`) restrict connections to `clickhouse`, `starrocks`, `doris`, `iceberg_rest`, and `duckdb`.

4. **Rigid Host/Port Connection Model for Cloud Warehouses:**
   - Cloud analytical warehouses require fields beyond `host:port` + `user:password`: Snowflake (`account`, `warehouse`, `role`, RSA `private_key`), BigQuery (`project_id`, `location`, GCP service-account/OAuth token), Databricks (`workspace_host`, `http_path`, PAT/OAuth M2M), Athena (`region`, `workgroup`, `s3_staging_dir`).

5. **Schema Introspection Diversity (`probe_database` / `L4` Validation):**
   - `crates/rolap-server/src/validate.rs` and `crates/rolap-desktop/src/commands/mod.rs` rely on ClickHouse/MySQL/DuckDB `information_schema` and quoting assumptions. Warehouse-specific catalog hierarchies (`database.schema.table` 3-part names in Snowflake/Postgres/Trino vs `project.dataset.table` in BigQuery) need normalized 3-part identifier resolution.

6. **Unverified Host Build Gate (`Gate #4`):**
   - Even for the 4 implemented engines (especially StarRocks, Doris, and DuckDB+Iceberg REST), Windows MSVC host Rust compilation (`scripts/cargo.ps1 test --workspace`) and live integration suites still need to pass before declaring multi-engine GA.

---

## 4. Recommended Path to Broader Analytical Database Coverage

1. **Phase A (Fastest Multi-Engine Unlock — ADBC Client + Generic Arrow Flight SQL Client):**
   - Implement an `AdbcGenericConnector` and `FlightSqlClientConnector` inside `rolap-connector` implementing `DatabaseConnector`, enabling zero-copy Arrow streaming from PostgreSQL, Snowflake, BigQuery, SQLite, and Flight SQL servers (Dremio, InfluxDB, Ballista, external DuckDB/Spark Flight endpoints) without building bespoke wire parsers.
2. **Phase B (ANSI/Cloud Dialect Expansion in `rolap-sql`):**
   - Generalize dialect traits (`DialectTraits`: quoting char, date truncation template, window/qualify syntax, null-safe join operator, `LIMIT/OFFSET` syntax) rather than copy-pasting 4 functions per dialect, and add `Postgres`, `Snowflake`, `BigQuery`, `Databricks`, and `Trino`.
3. **Phase C (Extensible Connection Profile Schema + UI Presets):**
   - Evolve `DatabaseConfig` / `DatasourceConfig` to support typed `auth_type` (`password`, `key_pair`, `oauth_client_credentials`, `service_account_json`, `pat`) via `ADR-0014` OS keychain and update `ConnectionWizard.vue` / `Connections.vue`.
4. **Phase D (Cross-Engine Parity Harness):**
   - Extend `crates/rolap-test-harness` with dialect snapshot goldens and live container/cloud conformance tests per dialect.
