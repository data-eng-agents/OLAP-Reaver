# T-QUERY-EXPORT-MENU-01 — MDX Query Results Export Dropdown (CSV, JSON, Parquet)

- **Status:** `[~]` In progress
- **Owner area:** `crates/rolap-desktop/apps/desktop` (`src/lib/queryExport.ts`, `src/lib/queryExport.test.ts`, `src/lib/events.types.ts`, `src/pages/Query.vue`)
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`docs/adr/ADR-0022-central-event-dispatcher.md`](../../docs/adr/ADR-0022-central-event-dispatcher.md)

## Goal
Add a compact **Export** dropdown menu to the MDX query results toolbar in `Query.vue` so analysts and engineers can download query results cleanly as **CSV** (`.csv`), **JSON** (`.json`), or **Apache Parquet** (`.parquet`) directly from the active result set, while keeping existing `Copy JSON` and `Copy CSV` (`J7.5`) shortcuts intact.

## Scope / Out of Scope
- **In scope:**
  - Dependency-free pure TypeScript exporter module `src/lib/queryExport.ts` supporting:
    - `buildCsv` (formula-injection safe RFC-4180 CSV via `csv.ts`).
    - `buildJsonExport` (pretty JSON array of typed records mapping each `{ name }` column to row cell values, handling `null`/`undefined`).
    - `buildParquetBytes` (Apache Parquet v1 binary `PAR1 ... PAR1` encoder using Thrift Compact Protocol `FileMetaData` + `PageHeader`, RLE definition levels, and `PLAIN`-encoded `INT64`, `DOUBLE`, `BOOLEAN`, and `BYTE_ARRAY` UTF-8 columns).
  - Compact **Export** dropdown menu in `Query.vue`'s 32px results toolbar with `Esc`/outside-click dismissal, filtered row count indicator, and `pivot:exported` event emission (`csv` | `json` | `parquet`).
- **Out of scope:**
  - Streaming multi-GB server-side Parquet file writing (handled separately on server export routes if needed).
  - Altering existing `Copy CSV` / `Copy JSON` button semantics or `J7.5` assertions.

## Stage 1 — UI/UX Design
- **Shell & Viewport Budget (`1440×900` / `900×640`):**

```text
+-------------------------------------------------------------------------+
| Results | [Filter rows...] [Filter] [Explain] [SQL] {Copy} [Export v]   |
+-------------------------------------------------------------------------+
                                                      | Download CSV  .csv|
                                                      | Download JSON .json
                                                      | Download Parquet  |
                                                      | 120 rows · active |
                                                      +-------------------+
```

- **≤3-Click Happy Path + Smart Defaults:** Click **Export** in the results toolbar -> pick **CSV**, **JSON**, or **Parquet** (2 clicks total; exports active filtered rows when search/filters are applied, or all rows by default).
- **6-State Matrix:**
  - **Default:** Enabled **Export** trigger (`Download` + `ChevronDown`) beside `Copy JSON` and `Copy CSV`.
  - **Empty / No Result:** Trigger is `disabled` when `!activeTab?.result`; zero rows inside an executed result still produce valid header-only CSV, `[]` JSON, or 0-row schema-valid Parquet (`PAR1` header + footer).
  - **Loading / Running:** Disabled while query is executing or no result exists.
  - **Degraded / Capped:** When row rendering is capped at 500 rows (`J7.4`) or filters are active, the menu clarifies the exact exported row count (`N rows` or `N filtered rows`) and exports all matching rows in memory, not just the visible virtualized slice.
  - **Error:** Any serialization failure emits `app:error` and renders a clear remediation toast without closing the active query tab.
  - **Community Locked:** Client-side query result exports are unlocked across all editions (`AGENTS.md` query-path rule).
- **Keyboard & Engineer Hand-offs:** `Esc` closes the menu and returns focus to the trigger button; `ArrowDown`/`ArrowUp` moves between menu items cleanly.
- **Design-System Check:** Semantic tokens only (`bg-popover`, `text-popover-foreground`, `border-border`, `hover:bg-accent`), `tabular-nums` for row counts, zero static pill badges.

## Stage 2 — Database & Persistence Design
- **Explicit "No DB tables or config schema changes" declaration:** Client-side serialization operates strictly on in-memory `QueryResult` columns/rows and writes transient `Blob` downloads to disk without persisting query rows into `OlapAssist.yaml`, Turso/Postgres, or `localStorage`.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch
- Every download dispatches `emitWorkspaceEvent('pivot:exported', { cube, format: 'csv' | 'json' | 'parquet', rowCount }, { source: 'query' })`.
- Errors during export dispatch `app:error` cleanly with zero cell value dumps in log metadata.

## Stage 4 — Test Design
- **Unit (`src/lib/queryExport.test.ts`):**
  - CSV delegation preserves column headers and formula-injection escaping (`=`, `+`, `-`, `@`).
  - JSON serialization preserves column order, numeric/boolean types, nulls, and filtered subsets.
  - Binary Apache Parquet encoder starts/ends with `PAR1`, writes valid little-endian footer length, encodes schema types (`INT64`, `DOUBLE`, `BOOLEAN`, `BYTE_ARRAY` UTF-8) + RLE definition levels for nulls + `PLAIN` values verified by an independent Thrift Compact Protocol round-trip decoder in the test suite, plus 0-row empty table edge case.
- **Design Token & Build Gates:** `tokens-hardcoded.test.ts` (`T-UNIT-04`), `npm test --workspace=@rolap/desktop`, and `npm run lint`.

## Acceptance Criteria & Risks
- **Verification:** `npm run lint --workspace=@rolap/desktop` (`vue-tsc`), `npm test --workspace=@rolap/desktop` (`289/289` including `queryExport.test.ts` Thrift Compact Protocol Parquet round-trip and `tokens-hardcoded.test.ts`), `vite build`, and live Chromium verification of `/#/query` (`results-export-trigger`, dropdown menu, `.parquet` download) passed cleanly; full Windows host `playwright.config.ts` run remains under `Pre-Tag Host Gates`.
- **Risk & Mitigation:** Hand-rolled Thrift Compact Protocol encoding errors could produce unreadable Parquet files. Mitigation: Pair `buildParquetBytes` with a strict Apache Parquet Thrift Compact Protocol decoder inside `queryExport.test.ts` that validates every field ID, zigzag/varint, schema element, column chunk offset, data page size, definition levels, and decoded cell value.
