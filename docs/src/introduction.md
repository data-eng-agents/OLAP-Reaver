# OLAP Reaver Documentation

**OLAP Reaver** (`OlapAssist` / `rolap-server`) is a Rust-native Relational OLAP (ROLAP) semantic engine and BI protocol server. It lets Excel PivotTables (MSOLAP XMLA), Power BI (Tabular / DAX / `.pbids` / `.pq`), SQL BI tools (PostgreSQL wire v3), Browser Pivot users, and governed AI agents (MCP) query modern columnar warehouses and lakehouses live — without ETL cube extracts.

```text
Excel XMLA · Power BI · Browser Pivot · PG-Wire SQL · MCP Agent
                         │
                         ▼
   OLAP Reaver (rolap-semantic → rolap-ir + RLS → rolap-governor)
                         │
      ┌──────────────────┼──────────────────┐
      ▼                  ▼                  ▼
  Columnar           Lakehouse           External ADBC /
(ClickHouse,      (DuckDB v2 +         Arrow Flight SQL &
 StarRocks,        Iceberg REST)      Warehouse Dialects
 Apache Doris)                        (Postgres, Snowflake,
                                       BigQuery, Databricks, Trino)
```

## How This Documentation Is Organized

| Section | Best For | Start Here |
|---|---|---|
| **Getting Started** | First local server + Desktop Studio run in under 5 minutes | [Quick Start](getting-started/quick-start.md) |
| **User Guide** | Connecting analytical engines, writing Cube YAML, using the MDX Console & XMLA Endpoints | [MDX Query Console](guide/mdx-query-console.md) |
| **Operations & Governance** | Production TLS, systemd/Windows services, RBAC/RLS security, audit logs, licensing | [Deployment Guide](operations/deployment.md) |
| **Reference** | CLI commands, MDX functions & shorthands, XMLA rowset specs, SQL dialects, Rust API (`rustdoc`) | [CLI Reference](reference/cli.md) |
| **Development** | Compatibility corpus, 25 ADRs, doc-update rules, release process | [Documentation Workflow](development/docs-workflow.md) |

> **Combined HTML + API Portal:** Running `scripts/build-docs.ps1` (or `./scripts/build-docs.sh`) builds both this searchable `mdBook` guide into `target/book/` and the full workspace `cargo doc` (`rustdoc`) crate documentation under `target/book/api/`.
