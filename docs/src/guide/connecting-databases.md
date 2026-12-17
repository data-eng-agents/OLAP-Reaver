# Connecting Analytical Databases

OLAP Reaver supports both native high-throughput columnar drivers (Path A / Lakehouse Path B) and universal **ADBC / Arrow Flight SQL** connectors + SQL dialects for enterprise cloud data warehouses (`T-ADB-MULTI-ENGINE-01`).

## Supported Analytical Engines

| Engine | Transport | SQL Dialect (`rolap-sql`) | Core / Enterprise |
|---|---|---|---|
| **ClickHouse** | Native Arrow / HTTP | `Dialect::ClickHouse` | Core (Apache 2.0) |
| **StarRocks** | MySQL Wire / Flight SQL | `Dialect::StarRocks` | Core (Apache 2.0) |
| **Apache Doris** | MySQL Wire / Arrow Flight | `Dialect::Doris` | Core (Apache 2.0) |
| **DuckDB v2 + Iceberg REST** | Embedded / Polaris / RustFS | `Dialect::DuckDb` | Lakehouse Path B |
| **PostgreSQL** | External ADBC / Flight SQL | `Dialect::Postgres` | Enterprise (`AdbcExternalConnector`) |
| **Snowflake** | External ADBC / Flight SQL | `Dialect::Snowflake` | Enterprise (`AdbcExternalConnector`) |
| **Google BigQuery** | External ADBC / Flight SQL | `Dialect::BigQuery` | Enterprise (`AdbcExternalConnector`) |
| **Databricks SQL** | External ADBC / Flight SQL | `Dialect::Databricks` | Enterprise (`FlightSqlClientConnector`) |
| **Trino / Presto** | External ADBC / Flight SQL | `Dialect::Trino` | Enterprise (`FlightSqlClientConnector`) |

## Adding a Connection in Desktop Studio

1. Navigate to **Connections** → **New Connection Wizard** (`/connections/new` via `Ctrl+K`).
2. Select your engine preset (native ClickHouse/StarRocks/Doris, Iceberg REST Lakehouse, or Enterprise ADBC / Arrow Flight SQL).
3. Enter host, port, database/catalog, and credential fields (credentials store in your OS Keychain, never plaintext YAML unless explicitly ticked per `ADR-0014`).
4. Click **Test Connection** to probe live connectivity before saving.

## Adding a Datasource via CLI

```bash
rolap datasource add analytics_wh \
  --kind clickhouse \
  --url "127.0.0.1:9000" \
  --database foodmart

rolap datasource list
rolap datasource test analytics_wh
```

> **Windows Tip (`ADR-0010`):** Always configure native ClickHouse endpoints as `127.0.0.1:9000` rather than `localhost:9000` on Windows to avoid IPv6 `::1` resolution stalls.
