# Editions & Licensing

OLAP Reaver uses an Apache-2.0 core with offline-verifiable Ed25519 entitlement tokens (`rolap-license`, `ADR-0025`).

## Core vs. Enterprise Matrix

| Capability | Community (Apache 2.0) | Team / Enterprise (Signed Token) |
|---|---|---|
| Core MDX / XMLA Engine (`rolap-xmla`, `rolap-mdx`, `rolap-ir`) | Included | Included |
| Native ClickHouse, StarRocks, Apache Doris Connectors | Included | Included |
| Browser Pivot & `.xlsx` / `.odc` / `.csv` / `.pbids` Exports | Included | Included |
| Single-Node Deployment & Turso/libSQL Control Plane | Included | Included |
| External ADBC & Flight SQL Cloud Dialects (Snowflake, BigQuery, Databricks, Trino, Postgres) | Gated | Included |
| PostgreSQL HA Audit Sink (`PostgresSink`) & Advanced RBAC/SSO | Gated | Included |

> **Hard Invariant (`AGENTS.md`):** The core query path never performs license checks at query execution time. Paid-tier gates exist strictly at enterprise feature/connector entry points.

## Managing Licenses via CLI

```bash
rolap license status
rolap license activate --key <token-or-file>
rolap license import <license-bundle.json>
```
