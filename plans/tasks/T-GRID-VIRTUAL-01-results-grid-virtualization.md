# T-GRID-VIRTUAL-01 — Results Grid Virtualized Expansion Beyond 500 Rows

- **Status:** `[~]` In progress (desktop slice & UI toggle implementing first; E2E verification on host)
- **Owner area:** `crates/rolap-desktop/apps/desktop` (`pages/Query.vue`, `lib/resultsWindow.ts`)
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md) §3.5, [`ADR-0022`](../../docs/adr/0022-central-event-dispatcher-and-log-correlation.md)

## Goal

Keep the Query Console results grid fast and honest for large MDX results: enforce the default 500-row initial display window (preserving `J7.4` expectations) while allowing analysts to expand the full in-memory result set on demand using the existing `@tanstack/vue-virtual` row virtualizer (~17 DOM rows regardless of total row count), plus optional `Cap to 500 rows` collapse.

## Scope / Out of Scope

- **In scope:**
  - Pure `lib/resultsWindow.ts` (`computeResultsWindow`, `DEFAULT_RESULT_RENDER_LIMIT = 500`) + unit tests.
  - Slicing `table` row model honestly when capped vs expanded (`showAllRows` toggle per active tab change resets cleanly).
  - Compact toggle button next to the 500-row truncation notice (`Show all N rows (virtualized)` / `Cap to 500 rows`) using semantic tokens only.
- **Out of scope:**
  - Server-side cursor / SQL `OFFSET` pagination protocol changes on `/xmla`.

## Stage 1 — UI/UX Design

- **Shell & Viewport Budget (`1440×900` / `900×640`):** Fits inside the existing 28 px results footer bar inside `Query.vue` with zero extra height added to the grid viewport:
  ```text
  ┌─────────────────────────────────────────────────────────────────────────┐
  │ [Virtual Table Rows: 500 or all N rows, 30px pitch, ~17 DOM nodes]      │
  ├─────────────────────────────────────────────────────────────────────────┤
  │ Showing first 500 of 640 rows — download CSV for the full result. [Show all 640 rows] │
  ├─────────────────────────────────────────────────────────────────────────┤
  │ 640 rows (showing first 500, 140 more)                            40ms  │
  └─────────────────────────────────────────────────────────────────────────┘
  ```
- **≤3-Click Happy Path + Smart Defaults:** Zero-config default matches existing 500-row cap (`J7.4`); 1 click switches to virtualized full-result scrolling.
- **6-State Matrix:**
  - Default (≤500 filtered rows): All rows visible, no truncation notice.
  - Capped (`>500` rows, `showAllRows = false`): Renders first 500 filtered rows cleanly + displays `Showing first 500 of N rows` + `Show all N rows` button.
  - Expanded (`>500` rows, `showAllRows = true`): Renders full filtered array through `@tanstack/vue-virtual`, displays `Showing all N virtualized rows` + `Cap to 500 rows` button.
  - Empty / Filtered-to-0: Standard empty filter feedback; hides cap notice cleanly.
  - Error / Cancelled / Loading: Handled upstream by `Query.vue` states.
  - Community Locked: N/A (core query engine feature per `ADR-0025`).
- **Keyboard & Engineer Hand-offs:** Standard focusable `<button>` with accessible label; `Copy CSV` / `Download CSV` continue exporting 100% of filtered/full rows regardless of cap state.
- **Design-System Check:** Semantic tokens (`text-primary`, `text-muted-foreground`, `border-border`), `tabular-nums`, `T-UNIT-04` clean.

## Stage 2 — Database & Persistence Design

**No new DB tables or config schema changes.** Render cap preference (`showAllRows`) is ephemeral per result inspection in memory and resets when switching query tabs or executing a new statement so unexpectedly huge multi-million-row reloads don't freeze sort initialization automatically.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch

- Emits `workspace:state-changed` (`scope: 'query-results-grid'`, `key: 'render-cap-toggled'`, `next: { showAllRows, totalRows }`) via `emitWorkspaceEvent(...)` when the analyst expands or re-caps rows.
- Zero row payload data is logged or included in events.

## Stage 4 — Test Design

- `lib/resultsWindow.test.ts`: Test exact slicing at `<= 500`, `> 500` capped, `> 500` expanded, empty arrays, invalid limits, and status label counts.
- Preserve Playwright `J7.4` (`Showing first 500 of 640 rows`) and `T-PERF-01..04` DOM node count assertions (`< 60` rows in DOM).

## Acceptance Criteria & Risks

- Verified in container (2026-12-13): `npm test --workspace=@rolap/desktop` (`resultsWindow.test.ts` + `T-UNIT-04`), `compile_applet`, and `lint_applet` pass cleanly.
- Verified on host (pending): `playwright.no-webserver.config.ts` (`J7`, `performance.spec.ts`).
