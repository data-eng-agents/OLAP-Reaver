# T-QUERY-CANCEL-01 — Query Console True Server-Side Query Cancellation

- **Status:** `[~]` Implemented & unit-tested (awaiting host Playwright `J7.3` + live `cargo` run)
- **Owner area:** `apps/desktop/src/pages/Query.vue`, `src/lib/queryCancel.ts`, `src/lib/queryCancel.test.ts`, `src/lib/events.types.ts`
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`docs/adr/0022-central-event-dispatcher-and-log-correlation.md`](../../docs/adr/0022-central-event-dispatcher-and-log-correlation.md), [`docs/adr/0019-centralized-log-and-audit-manager.md`](../../docs/adr/0019-centralized-log-and-audit-manager.md)

## Goal

When an analyst clicks **Cancel** (or presses `Esc` during execution) in the Query Console, immediately detach the UI tab **and** best-effort cancel the matching in-flight query on `rolap-server` (`list_active_queries` → `cancel_running_query`) so long-running ClickHouse / StarRocks / Doris / DuckDB queries are aborted rather than running to completion on the warehouse.

## Scope / Out of Scope

- **In scope:**
  - Pure MDX cube extractor (`extractMdxCubeName`) and active-query matcher (`pickActiveRequestForMdx`) in `src/lib/queryCancel.ts`.
  - Non-blocking server cancellation dispatch in `Query.vue::cancelQuery()` using existing `list_active_queries` and `cancel_running_query` Tauri commands, preserving instant UI cancellation (`J7.3` compatibility).
  - `Esc` shortcut while `activeTab?.running && consoleMode === 'console'`.
  - Richer `query:cancelled` telemetry (`requestId`, `serverCancelled`, `reason`) via `emitWorkspaceEvent`.
- **Out of scope:**
  - Changing the Rust `execute_mdx` return signature or modifying `crates/rolap-desktop/src/*.rs` (already exposes `list_active_queries` and `cancel_running_query` via P0.3).

## Stage 1 — UI/UX Design

### Shell & Viewport Budget (`1440×900` / `900×640`)

Fits inside the existing Query Console toolbar and result pane with **zero** extra bars, ribbons, or height growth:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Header (44px) · Tabs + Server Status                                    │
├──────────┬──────────┬───────────────────────────────────────────────────┤
│ Queries  │ Cube     │ [MDX|Pivot] [Run] [Cancel (Esc)] [Format] ...     │
│ Rail     │ Explorer ├───────────────────────────────────────────────────┤
│          │          │ Monaco MDX Editor                                 │
│          │          ├───────────────────────────────────────────────────┤
│          │          │ Running query…   /   Query cancelled (Run again)  │
└──────────┴──────────┴───────────────────────────────────────────────────┘
│ Status bar (26px) · Running… / Cancelled · Server Status · round trip   │
└─────────────────────────────────────────────────────────────────────────┘
```

### ≤3-Click Happy Path + Smart Defaults

- **1-click / 1-key:** While a query is running, click **Cancel** (or press `Esc` anywhere in the Query Console) to abort both the UI tab and the matching active query on the server.
- Zero configuration required; matches cube from `FROM [Cube]` automatically.

### 6-State Matrix

- **Default (idle):** Cancel button hidden; `Run` button enabled.
- **Empty / Not Applicable:** Cancelling when no active server query matches (`server` offline or already finished before lookup) cleanly completes local UI cancellation without throwing an error toast.
- **Loading + Cancel (`Esc`):** Toolbar renders **Cancel** button (`title="Cancel running query (Esc)"`), footer accent line pulses, and clicking Cancel / pressing `Esc` transitions immediately to Cancelled.
- **Honest Degraded / Capped:** If Tauri IPC is unavailable (Browser Preview) or multiple ambiguous server queries are running with no unique match, local late-result discard still works cleanly and `query:cancelled` records `serverCancelled: false`.
- **Error (`Fault`):** Server `cancel_running_query` failures are caught non-fatally (logged cleanly without breaking local UI responsiveness) so the tab returns to interactive `Run again` state.
- **Community Locked:** N/A — core query execution & cancellation are always free (`ADR-0025`).

### Keyboard & Engineer Outputs

- `Esc` while `activeTab?.running && consoleMode === 'console'` invokes `cancelQuery()` (when no modal/snippet popover is open).
- Cancelled pane offers one-click **Run again** (`J7.3`).

### Design-System Check

- Uses existing semantic Tailwind tokens (`border-input`, `hover:bg-accent`, `text-destructive`, `bg-warning`, `bg-primary/60`), preserving `T-UNIT-04` (`tokens-hardcoded.test.ts`).

## Stage 2 — Database & Persistence Design

- **Control-Plane Metadata DB & Local Storage:** **No new DB tables or config schema changes.** Server cancellation reuses existing `InFlightRegistry` and `system_events` (`EventType::QueryCancelled` in `rolap-audit`), and client tab state continues using the existing `olapassist_query_workspace` `localStorage` store without changing `tabSignature`.
- **Privacy & RLS:** `pickActiveRequestForMdx` compares only normalized cube identifiers (`FROM [Cube]`) against metadata (`request_id`, `cube`, `elapsed_ms`), never persists cell data, and respects existing server auth on `/queries/{request_id}/cancel`.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch

- **Frontend (`src/lib/events.ts`):** Emits:
  - `query:started` (`{ tabId, cube }`) on MDX execution start.
  - `query:cancelled` (`{ tabId, requestId, serverCancelled, reason }`) when Cancel / `Esc` triggers, mirrored to `clientEventDispatcher` and bridged to `app.log.*` cleanly.
- **Backend (`crates/rolap-audit`):** `POST /queries/{request_id}/cancel` (`cancel_running_query`) dispatches `EventType::QueryCancelled` through `EventDispatcher::dispatch_and_persist`.
- **Redaction:** Only safe IDs (`tabId`, `requestId`, cube name) are included in event payloads; no raw MDX filters with literal secrets or cell data.

## Stage 4 — Test Design

1. **Unit (`src/lib/queryCancel.test.ts` via `node --test`):**
   - `extractMdxCubeName`: extracts bracketed `[Sales]`, unbracketed `Sales`, nested `[FoodMart].[Sales]`, comments/whitespace, and returns `null` when absent.
   - `pickActiveRequestForMdx`: picks unique active request, prefers matching cube ordered by smallest `elapsedMs` (most recently started from this client), returns `null` on empty/corrupt lists or ambiguous multi-cube runs when cube doesn't match.
2. **Event & Audit Dispatch (`src/lib/events.test.ts` / unit assertions):**
   - Assert `query:started` and `query:cancelled` sanitize/forward payloads through `emitWorkspaceEvent`.
3. **Token & Typecheck (`npm test`, `compile_applet`, `lint_applet`):**
   - `tokens-hardcoded.test.ts` passes cleanly; `vue-tsc -b` + `vite build` pass.
4. **End-to-End (`e2e/journeys/query-console.spec.ts` `J7.3`):**
   - Preserves existing `Cancel` → `"late results were discarded"` → `"Run again"` Playwright assertions (`J7.3`).

## Acceptance Criteria & Risks

- **Acceptance:** `npm test` (all specs + `queryCancel.test.ts`), `compile_applet` (`vite build`), `lint_applet` (`vue-tsc`) green; `Task-List.md` updated in same commit.
- **Risk:** If two users concurrently run queries on the same cube and cancel from `Query.vue` before client request-ID correlation is added to `execute_mdx`, choosing lowest `elapsedMs` prefers the newest matching query. Mitigated by documenting future exact client `x-rolap-request-id` correlation as an incremental backend enhancement.
