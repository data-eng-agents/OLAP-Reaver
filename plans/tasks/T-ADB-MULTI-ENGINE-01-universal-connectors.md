# T-ADB-MULTI-ENGINE-01 — Universal Analytical Database Connectors & Dialect Expansion

- **Status:** `[~]` In progress (`T-ADB-01`..`T-ADB-03` code & desktop unit tests implemented; host `cargo test` & `T-ADB-04` harness parity pending)
- **Owner area:** `crates/rolap-connector`, `crates/rolap-sql`, `crates/rolap-semantic`, `crates/rolap-server`, `crates/rolap-license`, `crates/rolap-cli`, `crates/rolap-desktop`
- **Normative specs / ADRs:** [`docs/ANALYTICAL-DATABASES-AUDIT.md`](../../docs/ANALYTICAL-DATABASES-AUDIT.md), [`ADR-0001`](../../docs/adr/0001-olap-ir-as-architectural-center.md), [`ADR-0014`](../../docs/adr/0014-os-keychain-for-server-credentials.md), [`ADR-0016`](../../docs/adr/0016-duckdb-hybrid-lakehouse-federation.md), [`ADR-0017`](../../docs/adr/0017-multi-catalog-datasource-registry.md)

## Goal

Close the architectural gaps identified in [`docs/ANALYTICAL-DATABASES-AUDIT.md`](../../docs/ANALYTICAL-DATABASES-AUDIT.md) so OLAP Reaver can serve major cloud data warehouses and distributed SQL engines (PostgreSQL/Redshift/Greenplum, Snowflake, Google BigQuery, Databricks SQL/Spark, Trino/Presto) in addition to its existing 4 engine families (ClickHouse, StarRocks, Apache Doris, DuckDB+Iceberg).

## Scope / Out of Scope

- **In scope:**
  - `T-ADB-01` **Generic External ADBC & Flight SQL Client Connector (`rolap-connector`):** Implemented `AdbcExternalConnector` (`adbc_driver_manager` dynamic driver loading via `tokio::task::spawn_blocking`) and `FlightSqlClientConnector` (`arrow-flight` `FlightSqlServiceClient` over `tonic`) implementing `DatabaseConnector` + `capabilities_for_dialect`.
  - `T-ADB-02` **Dialect Expansion (`rolap-sql`):** Extended `Dialect` & `warehouses::render_agg_in_ctes` with `Postgres`, `Snowflake`, `BigQuery`, `Databricks`, and `Trino` (`"presto"` alias), handling identifier quoting (`` `...` `` vs `"..."`), 3-part catalog paths, `RelTimePart`, `DateAdd`, `CountDistinct` exact vs approximate, semi-additive windows, and null-safe joins (`IS NOT DISTINCT FROM` vs `<=>`).
  - `T-ADB-03` **Extensible DatasourceKind, Server Routing, CLI & Desktop Auth Profiles (`rolap-semantic`, `rolap-server`, `rolap-license`, `rolap-cli`, `rolap-desktop`):** Extended `DatasourceKind` (`Postgres`, `Snowflake`, `BigQuery`, `Databricks`, `Trino`, `FlightSql`, `Adbc`), wired `pipeline::build_connector_for` & `primary_connector_for`, extended `rolap-license` entitlements, CLI `explain`/`validate`/`datasource add`, `AssistConfig::validate` (`FORBIDDEN_OPTION_SECRET_KEYS` blocking `private_key_pem`, `oauth_client_secret`, `pat_token`, `service_account_json`), `DB_TYPES`, `templatePresetFor`, and `ConnectionWizard.vue`.
  - `T-ADB-04` **Cross-Engine Dialect & Harness Parity (`rolap-test-harness`):** Parameterized live conformance suite across newly added external drivers on host CI.
- **Out of scope:** Legacy proprietary OLAP binary protocols (Oracle Essbase/BAPI) or DML writes (`ADR-0001` read-only BI governance).

## Stage 1 — UI/UX Design

Extends `ConnectionWizard.vue` Step 1 engine grid and `Connections.vue` card badges with cloud warehouse presets (`postgres`, `snowflake`, `bigquery`, `databricks`, `trino`, `flight_sql`, `adbc`) rendered dynamically using `DB_TYPES` / semantic tokens (`T-UNIT-04` clean), plus conditional ADBC / Flight SQL / `auth_mode` fields in Step 2 Advanced Options.

## Stage 2 — Database & Persistence Design

- **No new control-plane SQL tables.** Reuses `DatasourceConfig` in `rolap.toml` (`[[datasources]]`) and `AssistConfig::databases` in `OlapAssist.yaml`.
- All new secret credentials (`private_key_pem`, `oauth_client_secret`, `pat_token`, `service_account_json`) are explicitly rejected if placed inline in `options` (`AssistConfig::validate` & `BLOCKED_SECRET_OPTION_KEYS`) and MUST store via `ADR-0014` OS Keychain (`db:<name>`) or `env:VAR_NAME`.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch

- All new `DatabaseConnector::execute_with_id` paths preserve `/* rolap_request_id=<uuid> */` comment tagging (where `supports_query_comment_tags` holds) and flow exclusively through `QueryRunner` + `EventDispatcher::dispatch_and_persist` (`query_log`, `ConnectionProbed`, `ADR-0001` RLS).

## Stage 4 — Test Design

- `rolap-sql` dialect unit & `sqlparser` validation test (`analytical_cloud_warehouse_dialects_compile_full_olap_plans`) covering `AggExpr`, `RelTimePart`, `DateAdd`, `JoinKind::LeftNullSafe`, and 3-part identifier quoting for `Postgres`, `Snowflake`, `BigQuery`, `Databricks`, and `Trino`.
- `rolap-connector` unit tests for `FlightSqlClientConnector` (`normalizes_grpc_and_bare_flight_endpoints`, `unreachable_flight_endpoint_fails_closed`) and `AdbcExternalConnector` (`empty_endpoint_or_driver_is_rejected`, `missing_shared_driver_fails_closed`).
- `rolap-server` pipeline test (`build_connector_for_supports_cloud_warehouses_and_flight_sql`) & `rolap-desktop` `config::tests::cloud_warehouse_and_universal_backends_validate_and_block_raw_secrets`.
- Desktop `connectionPresets.test.ts` & `wizardFlows.test.ts` validating zero-secret storage invariants for all 12 engines & presets.

## Acceptance Criteria & Risks

- Host Rust verification:
  - `powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 test -p rolap-connector -p rolap-sql -p rolap-semantic -p rolap-license -p rolap-cli -p rolap-server -p rolap-desktop`
- Desktop frontend verification: `npm test --workspace=@rolap/desktop`, `npm run lint --workspace=@rolap/desktop`, `npm run build --workspace=@rolap/desktop`.
- **Risk:** Dynamic shared-library ADBC driver loading requires the operator or installer to provide driver shared libraries (`.so`/`.dll`) on host; document/consider dedicated ADR if packaging bundles ADBC binaries in MSI/DEB installers.

