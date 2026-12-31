# Changelog & Releases

See `CHANGELOG.md` and `docs/RELEASE-AUDIT.md` in the repository root for complete release notes and pre-release checklists.

## Current Release Highlights (`v0.1.0` Track)

- **MDX Query Console:** Multi-state Monarch syntax highlighting (`olap-mdx-light` / `olap-mdx-dark`, `keyword.property`, `FROM [Catalog].[Cube]`), active-cube autocomplete, `CELL`/`DIMENSION PROPERTIES` and `WHERE` slicer completions, parameter signature hints, rich hovers, and Quick Fix diagnostics.
- **XMLA Studio:** Keyboard-accessible `XmlaExplorerTree`, Tabular Level 3 probe panel, multi-profile **Endpoints & Strings** registry with automatic secret stripping, Cube Graph visualizer, Flight SQL latency diagnostics, and `.odc`/`.pbids`/`.pq` onboarding downloads.
- **Multi-Engine Analytical Connectors:** Native ClickHouse, StarRocks, Doris, DuckDB v2 Iceberg REST, plus external ADBC / Arrow Flight SQL adapters and PostgreSQL, Snowflake, BigQuery, Databricks, and Trino SQL dialects.
- **Unified Docs Portal:** Searchable `mdBook` portal integrated with workspace `rustdoc` API documentation (`scripts/build-docs.*`), governed by the **Mandatory 7-Stage Feature Delivery Flow** (including Stage 5 Edition/Pricing/Landing/Docs checks).
- **Dashboard Telemetry, Exports & Desktop Hygiene:** Customizable real-time OLAP KPI cards (`DashboardKpiBar.vue`) aligned with canonical `rolap_cache::CacheStatsSnapshot` & `InFlightQuery` payloads; Query Console export dropdown (CSV, `BigInt`-safe JSON, lossless signed `INT64` Apache Parquet); removed unused `lucide-vue-next`; bumped `monaco-editor` to `0.58.0`; and split non-landing routes plus Monaco/VueFlow/TanStack vendor chunks in Vite.
