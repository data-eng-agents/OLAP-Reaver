# Analytical Engines & SQL Dialects

Every Relational IR plan (`RelPlan`) lowers cleanly through `crates/rolap-sql` according to target `Dialect` and `rolap-connector::Capabilities`:

## Supported Dialects

| Dialect Enum | Backend Target | Identifier Quoting & Key Features |
|---|---|---|
| `ClickHouse` | ClickHouse Cloud / OSS | Backtick quoting, native Arrow / HTTP, `toStartOf*` time functions, optional `FINAL` (`final_required`) |
| `StarRocks` | StarRocks | Backtick quoting, MySQL wire + Arrow Flight SQL |
| `Doris` | Apache Doris | Backtick quoting, MySQL wire + Arrow Flight |
| `DuckDb` | DuckDB v2 / Iceberg REST | Double-quote identifiers, `DATE_TRUNC` time parts, CI corpus & Lakehouse Path B |
| `Postgres` | PostgreSQL / Citus | Double-quote identifiers, `DATE_TRUNC`, external ADBC / Flight SQL |
| `Snowflake` | Snowflake Cloud | Double-quote identifiers, `DATE_TRUNC`, warehouse/role parameters via ADBC |
| `BigQuery` | Google BigQuery | Backtick quoting, standard SQL `DATE_TRUNC(..., YEAR/MONTH)` |
| `Databricks` | Databricks SQL | Backtick quoting, Unity Catalog 3-part paths, Flight SQL / ADBC |
| `Trino` | Trino / Presto | Double-quote identifiers, `DATE_TRUNC`, ANSI grouping extensions |

Capability-aware lowering inspects `Capabilities` before emitting semi-additive windows, grouping sets, or engine-specific count distinct functions.
