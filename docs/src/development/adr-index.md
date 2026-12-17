# Architecture Decision Records (ADRs)

All architectural choices with non-obvious trade-offs live under `docs/adr/` (`docs/adr/template.md`). Adding a new core dependency, storage technology, crate boundary, or reversing a previous decision requires an ADR in the same PR.

| ADR | Topic |
|---|---|
| **ADR-0001** | Security predicate injection in `rolap-ir` before Relational IR lowering |
| **ADR-0002** | DuckDB scoped to CI/test compatibility backend (`Path B` covers Lakehouse Iceberg REST) |
| **ADR-0003** | Turso/libSQL default control-plane database with Postgres HA sink parity |
| **ADR-0004 / ADR-0005** | Live `test-workspace/` compatibility harness & logical test-cluster consolidation |
| **ADR-0006 – ADR-0009** | Tauri 2 desktop shell, public `/xmla` query plane, Vue 3 stack, Rust `MDDataSet` parsing |
| **ADR-0010** | Native ClickHouse client uses `127.0.0.1` instead of `localhost` to avoid Windows `::1` stalls |
| **ADR-0011 – ADR-0015** | Authenticated HTTP control & data planes, remote bind/TLS policy, OS Keychain credentials, leaf SHA-256 pinning |
| **ADR-0016 – ADR-0021** | Hybrid Iceberg REST federation, multi-catalog datasource registry, Power BI Tabular / Flight SQL, centralized audit manager, bidirectional visual designer, StarRocks maintenance |
| **ADR-0022** | Central Event Dispatcher (`EventDispatcher` + `eventDispatcher.ts`) with log/trace correlation |
| **ADR-0023** | Declarative OLAP shorthands (`folder`, `offset`, `exclude_dimensions`, `semi_additive`) & `DRILLTHROUGH` in `rolap-ir` |
| **ADR-0024** | Governed MCP (`/mcp` + stdio), PostgreSQL wire v3 (`rolap-pgwire`), and Browser Pivot |
| **ADR-0025** | Apache-2.0 core with offline Ed25519 enterprise entitlement gates |
