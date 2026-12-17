# Rust API Reference (`rustdoc`)

OLAP Reaver generates full API documentation across all workspace library crates using **`cargo doc` / `rustdoc`**.

## Generating & Browsing Local API Docs

Run the unified documentation script to generate both `mdBook` and `rustdoc`, placing the API docs at `target/book/api/`:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-docs.ps1
```

```bash
./scripts/build-docs.sh
```

Then open:

- Combined portal API entry: **[`api/rolap_ir/index.html`](../api/rolap_ir/index.html)** *(after building with `scripts/build-docs.*`)*
- Or generate standalone API docs via Cargo:

```bash
cargo doc --workspace --no-deps --exclude rolap-test-harness --open
```

## Core Workspace API Modules

| Crate Module (`rustdoc`) | Primary Responsibility |
|---|---|
| `rolap_semantic` | YAML schema structures, cubes, dimensions, hierarchies, shorthands, RBAC rules |
| `rolap_mdx` | MDX lexer, AST types, and `chumsky` parser entrypoints |
| `rolap_ir` | `OlapQuery`, RLS predicate injection (`ADR-0001`), shorthand lowering, `RelPlan` |
| `rolap_sql` | Multi-dialect SQL code generator & parameterized bindings |
| `rolap_connector` | `DatabaseConnector` trait, ClickHouse/StarRocks/Doris/DuckDB/ADBC/Flight SQL adapters |
| `rolap_xmla` | SOAP envelopes, `Discover` rowsets, `Execute` cellset encoder, Tabular probes |
| `rolap_governor` | Governance budgets, query cancellation handles, row limits |
| `rolap_audit` | `EventDispatcher`, `CentralAuditManager`, `TursoSink`, `PostgresSink` |
| `rolap_mcp` | Governed MCP tool handlers and JSON-RPC router |
| `rolap_pgwire` | PostgreSQL wire protocol v3 listener |
| `rolap_license` | Ed25519 signature verification and feature gates |
