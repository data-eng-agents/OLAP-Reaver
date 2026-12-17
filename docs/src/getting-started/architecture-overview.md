# Architecture Overview

OLAP Reaver enforces a strict single-pipeline architecture where every query protocol compiles into one governed Intermediate Representation (**`rolap-ir`**) before generating database-specific SQL.

```text
  +-------------+   +-------------+   +---------------+   +--------------+
  | XMLA / SOAP |   | Browser     |   | PG-Wire SQL   |   | MCP JSON-RPC |
  | MDX / DAX   |   | Pivot / PQ  |   | (psql / BI)   |   | /mcp & stdio |
  +------+------+   +------+------+   +-------+-------+   +------+-------+
         |                 |                  |                  |
         +-----------------+--------+---------+------------------+
                                    |
                                    ▼
                        +-----------------------+
                        |   rolap-semantic      |  (YAML Cubes, Shorthands, Roles)
                        +-----------+-----------+
                                    |
                                    ▼
                        +-----------------------+
                        |      rolap-ir         |  (OLAP IR -> RLS Injection -> RelIR)
                        +-----------+-----------+
                                    |
             +----------------------+----------------------+
             ▼                                             ▼
  +---------------------+                       +---------------------+
  |   rolap-governor    |                       |    rolap-cache      |
  | (timeouts/max-rows) |                       | (L0-L3 role-scoped) |
  +----------+----------+                       +---------------------+
             |
             ▼
  +---------------------+     +-------------------------+
  |     rolap-sql       | ──▶ |    rolap-connector      |
  | (Engine Dialects)   |     | (Native/HTTP/ADBC/Grpc) |
  +---------------------+     +-------------------------+
```

## Workspace Crates

| Crate | Layer | Responsibility |
|---|---|---|
| `rolap-semantic` | Model | YAML loader, cubes, dimensions, hierarchies, calculated measures, `offset` / `semi_additive` shorthands, RBAC roles |
| `rolap-mdx` | Parser | `logos` + `chumsky` lexer/parser for MDX & `DRILLTHROUGH` statements into AST |
| `rolap-ir` | Core IR | OLAP IR lowering, **mandatory RLS predicate injection before SQL generation (ADR-0001)**, relational plan algebra |
| `rolap-sql` | Compiler | RelIR compilation into ClickHouse, StarRocks, Doris, DuckDB, PostgreSQL, Snowflake, BigQuery, Databricks, and Trino SQL |
| `rolap-connector` | Execution | `DatabaseConnector` trait implementations, connection pools, Arrow Flight SQL & external ADBC connectors |
| `rolap-xmla` | Protocol | SOAP/XMLA `/xmla` router, byte-shape eMondrian-compatible `Discover` rowsets, `Execute` (`MDDataSet`), and Tabular `TMSCHEMA_*`/`CSDL` probes |
| `rolap-governor` | Safety | Cancellation tokens, concurrency limits, query timeout enforcement, row cardinality caps |
| `rolap-cache` | Cache | Multi-tier Moka cache keyed by role/security principal (`ADR-0001` / `ADR-0004`) |
| `rolap-audit` | Telemetry | `EventDispatcher` (ring buffer + SSE broadcast) and `CentralAuditManager` (`TursoSink` default, `PostgresSink` HA) |
| `rolap-mcp` | Agents | Governed Model Context Protocol endpoints (`list_cubes`, `describe_cube`, `query_cube`, `drillthrough_cube`) |
| `rolap-pgwire` | SQL Wire | PostgreSQL wire v3 listener exposing semantic cubes as governed SQL relations (`ADR-0024`) |
| `rolap-license` | Entitlement | Offline Ed25519 signed token verification (`ADR-0025`) |
| `rolap-cli` | CLI | Operational binary (`init`, `start`, `stop`, `status`, `migrate`, `datasource`, `license`) |
| `rolap-server` | Server | Composition root wiring XMLA, control plane HTTP, TLS policy, MCP, and PG-wire |
| `rolap-desktop` | Studio | Tauri 2 + Vue 3 desktop IDE and server management console |
