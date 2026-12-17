# Browser Pivot & Exports

OLAP Reaver's **Browser Pivot** (`/query?mode=pivot` or `Ctrl+K` → `Pivot Builder`) provides an interactive 4-zone slice-and-dice matrix directly inside Desktop Studio — sharing the exact same governed `rolap-ir` execution and RLS guarantees as Excel and Power BI.

## Building a Pivot View

1. Drag dimensions and hierarchy levels into **Rows**, **Columns**, and **Filters**, and drop numeric or calculated measures into **Values**.
2. Inspect aggregated cross-tab results with non-additive safety indicators (`tabular-nums`, server governor caps displayed transparently when triggered).
3. Double-click or invoke **Cell Drillthrough** to execute a governed `DRILLTHROUGH MAXROWS` query returning the underlying fact rows filtered by that exact cell coordinate.

## Supported Export Formats

| Format | Audience | Security Invariant |
|---|---|---|
| **`.xlsx`** | Analysts sharing offline Excel snapshots | Exports materialized pivot values cleanly without credentials |
| **`.csv`** | Python / R / Pandas / BI scripts | Writes true column names from `result.columns` with formula escaping (`src/lib/csv.ts`) |
| **`.json`** | Web services, jq, and API pipelines | Serializes typed column-keyed records over the active filtered result rows (`src/lib/queryExport.ts`) |
| **`.parquet`** | DuckDB, Polars, Arrow, and lakehouse notebooks | Writes schema-typed Apache Parquet v1 (`PAR1`) columnar binaries locally in-memory |
| **`.odc`** | Live Excel PivotTable refresh (`Provider=MSOLAP.8`) | Embeds target URL + catalog/cube only — **never** passwords |
| **`.pbids`** | Power BI Desktop onboarding (Arrow Flight SQL `:8815` or PG-wire `:5433`) | Pre-binds server host & catalog with DirectQuery hint |
| **`.pq`** | Power Query M script | Reusable M connection snippet with documented auth notes |
| **`.olap-workspace.json`** | Team query tab portability | Imports/exports saved queries & console tabs cleanly |
