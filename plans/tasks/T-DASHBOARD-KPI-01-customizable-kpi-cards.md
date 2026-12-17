# T-DASHBOARD-KPI-01 — Customizable Real-Time OLAP KPI Summary Cards

- **Status:** `[~]` In progress
- **Owner area:** `crates/rolap-desktop/apps/desktop` (`src/lib/dashboardKpis.ts`, `src/lib/dashboardKpis.test.ts`, `src/components/dashboard/DashboardKpiBar.vue`, `src/pages/Index.vue`)
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`docs/adr/ADR-0019-centralized-log-and-audit-manager.md`](../../docs/adr/ADR-0019-centralized-log-and-audit-manager.md), [`docs/adr/ADR-0022-central-event-dispatcher.md`](../../docs/adr/ADR-0022-central-event-dispatcher.md)

## Goal
Place customizable, real-time KPI metric summary cards at the top of the workspace dashboard (`Index.vue`) so operators and analysts can monitor live OLAP cache hit ratios (overall and L0–L3 tiers), active in-flight query counts, latency, and throughput, and personalize which cards appear, their order, and alert thresholds.

## Scope / Out of Scope
- **In scope:**
  - Pure TypeScript KPI catalog, telemetry computer, and `localStorage` persistence (`olapreaver.dashboard_kpis.v1` with corrupt-payload recovery and `Reset to defaults`) in `src/lib/dashboardKpis.ts`.
  - Real-time metric derivation from `get_audit_summary`, `get_cache_stats` (L0 schemas, L1 members, L2 plans, L3 results), `list_active_queries`, and `get_server_info`, with live polling toggle (`Live 5s` / `Paused`, paused automatically while offline or `document.hidden === true`) and inline active query cancellation affordance when `queries.manage` capability is enabled.
  - Inline **Customize KPIs** panel in `DashboardKpiBar.vue` allowing users to show/hide metrics, reorder visible cards left/right, configure `cacheHitTargetPct` (default `70%`) and `activeQueryWarnThreshold` (default `5`), choose compact/standard card density, and reset to defaults.
  - Zero collision with `e2e/journeys/dashboard.spec.ts` (`J1` `tileValue` locators on `Connection`, `Databases`, `Active DB`).
- **Out of scope:**
  - Adding new backend telemetry endpoints or database tables (all telemetry uses existing `/logs/summary`, `/cache/stats`, and `/queries/active` routes).

## Stage 1 — UI/UX Design
- **Shell & Viewport Budget (`1440×900` / `900×640`):**

```text
+-------------------------------------------------------------------------+
| OLAP Telemetry  [Live 5s] [Refresh] [Customize]                         |
+----------------+----------------+----------------+----------------------+
| Cache Hit Ratio| Active Queries | L3 Result Cache| Avg Query Latency    |
| 70.0%  Target  | 0      Idle    | 50.0%          | 8 ms                 |
| 7 hits · 3 miss| 0 running · ok | 1 ent · 512 B  | 2 total · 1 ok · 1 err
+----------------+----------------+----------------+----------------------+
| [Studio Hero + Cube Dropzone below...]                                  |
```

- **≤3-Click Happy Path + Smart Defaults:**
  - Immediately displays the 4 core telemetry cards (`Cache Hit Ratio`, `Active Queries`, `L3 Result Cache`, `Avg Query Latency`) with zero configuration required.
  - Clicking **Customize** -> toggling a metric checkbox or adjusting threshold -> clicking **Done** saves instantaneously (≤3 clicks).
- **6-State Matrix:**
  - **Default (Connected):** Live telemetry values with `tabular-nums`, L0–L3 tier micro-bar for Cache Hit Ratio, and threshold status with explicit icon + text (`Above target`, `Below target`, `Nominal`, `Elevated`).
  - **Empty / Unselected:** If the user hides all KPI cards, renders an inline empty state with a single **Restore Default Cards** button.
  - **Loading:** Initial load renders non-layout-shifting skeleton bars matching card typography; subsequent live polls refresh values in place without blanking the cards.
  - **Degraded / Offline / Preview:** When disconnected or in browser preview (`!serverInfo?.connected`), clearly displays `Offline` / `Preview` status and `—` metrics (zero fabricated numbers) and pauses background polling.
  - **Error:** Failed telemetry or query-cancel requests report through standard command error wrappers (`invoke`) and pause retries on unreachable server.
  - **Community Locked:** Core telemetry cards and customization are unlocked in all editions.
- **Keyboard & Engineer Hand-offs:** Keyboard-accessible toggle buttons (`aria-pressed`, `aria-expanded`), `Esc` closes the Customize panel, and clicking **Active Queries** or **View in Logs** navigates straight to `/logs?tab=queries`.
- **Design-System Check:** Semantic tokens only (`bg-surface`, `bg-surface-2`, `border-border`, `text-foreground`, `text-fg-secondary`, `text-fg-tertiary`, `text-primary`, `text-success`, `text-warning`, `text-destructive`, `--chart-1..4`), `tabular-nums` on every counter/ratio, single-elevation flat surfaces, zero decorative pulsing dots or static pill sandwiches.

## Stage 2 — Database & Persistence Design
- **Explicit "No DB tables or server config schema changes" declaration:** KPI layout preferences (`visibleIds`, `order`, `cacheHitTargetPct`, `activeQueryWarnThreshold`, `livePolling`, `density`) are persisted in client `localStorage` (`olapreaver.dashboard_kpis.v1`) with versioned validation and corrupt-JSON recovery. Zero credentials or PII are stored.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch
- Customizing KPI cards, toggling live polling, or resetting defaults emits `emitWorkspaceEvent('workspace:state-changed', { scope: 'dashboard-kpis', key, next }, { source: 'dashboard' })`.

## Stage 4 — Test Design
- **Unit (`src/lib/dashboardKpis.test.ts`):**
  - Default KPI catalog & visible order (`cache_hit_ratio`, `active_queries`, `l3_result_cache`, `avg_latency`).
  - Corrupt `localStorage` payload recovery, deduplication, unknown-ID filtering, and bounds clamping (`cacheHitTargetPct` 1–100, `activeQueryWarnThreshold` 1–500).
  - Real-time metric computation across connected, zero-lookup, high-concurrency warning, below-target cache hit, and offline/preview states, plus L0–L3 tier breakdown & byte formatting.
  - Toggle visibility, move left/right reordering, and reset-to-defaults helpers.
- **E2E Compatibility:** Preserves `e2e/journeys/dashboard.spec.ts` `J1.1`–`J1.3` exact label/value selectors (`Connection`, `Databases`, `Active DB`) and `tokens-hardcoded.test.ts` (`T-UNIT-04`).

## Acceptance Criteria & Risks
- **Verification:** `npm run lint --workspace=@rolap/desktop` (`vue-tsc`), `npm test --workspace=@rolap/desktop` (`289/289` including `dashboardKpis.test.ts` and `tokens-hardcoded.test.ts`), `vite build`, and live Chromium inspection of `/` (`DashboardKpiBar.vue`, Customize threshold/reordering, persistence reload) all passed cleanly; full Windows host `playwright.config.ts` run remains under `Pre-Tag Host Gates`.
- **Risk & Mitigation:** Adding `<p>Label</p><p>Value</p>` pairs in `Index.vue` could collide with Playwright's `tileValue(page, label)` locator in `dashboard.spec.ts`. Mitigation: Use distinct KPI titles (`Cache Hit Ratio`, `Active Queries`, `L3 Result Cache`, `Avg Query Latency`, `Query Success Rate`, `Semantic Footprint`) and `<dt>`/`<dd>` markup inside KPI cards.
