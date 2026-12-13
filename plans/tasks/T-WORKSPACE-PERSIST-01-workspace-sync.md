# T-WORKSPACE-PERSIST-01 — Query Workspace Snapshot Export/Import & Config Sync

- **Status:** `[~]` Track A + Track B code complete (frontend verified in container; Rust `get_workspace`/`save_workspace` awaiting Windows MSVC host `cargo test`)
- **Owner area:** `crates/rolap-desktop` (`src/{config.rs,lib.rs,commands/mod.rs}`, `apps/desktop/src/{lib/workspaceBundle.ts,stores/queryTabs.ts,pages/Query.vue}`)
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`ADR-0014`](../../docs/adr/0014-os-keychain-for-server-credentials.md), [`ADR-0022`](../../docs/adr/0022-central-event-dispatcher-and-log-correlation.md)

## Goal

Enable OLAP Reaver users to back up, share, and restore their Query Console workspace (query tabs, saved queries, pins, active tab selection — strictly without heavy result rows or credentials), both immediately via secret-free `.olap-workspace.json` export/import in the Query Console and (on host Rust completion) via `get_workspace` / `save_workspace` commands persisted in `OlapAssist.yaml`.

## Scope / Out of Scope

- **In scope (Track A — Frontend Bundle Export/Import, Immediate):**
  - Pure `lib/workspaceBundle.ts` (`buildWorkspaceBundle`, `parseWorkspaceBundle`, `mergeWorkspaceImport`) + unit tests.
  - Compact Export / Import Workspace controls in `Query.vue` right rail (`Saved` / `History` pane) allowing JSON download and file upload merge/replace cleanly without touching `J7.1..J7.9`.
- **In scope (Track B — Tauri Config Sync, Host Rust):**
  - `get_workspace` / `save_workspace` commands in `crates/rolap-desktop/src/commands/mod.rs` persisting tabs & saved queries into `OlapAssist.yaml`.
- **Out of scope:**
  - Exporting cached query cell payloads, passwords, API keys, or server tokens.

## Stage 1 — UI/UX Design

- **Shell & Viewport Budget:** Fits inside the existing 288 px (`w-72`) right rail header toolbar (`Export` / `Import` icon buttons alongside Save/Clear) with zero layout height growth:
  ```text
  ┌──────────────────────────┐
  │ [History] [Saved (3)] ⬇ ⬆ + │
  └──────────────────────────┘
  ```
- **≤3-Click Happy Path + Smart Defaults:** 1 click on Download icon saves `olap-reaver-workspace-<date>.json`; 1 click on Upload icon opens native file picker and safely merges imported tabs & saved queries (skipping exact duplicates).
- **6-State Matrix:**
  - Default: Export/Import icon buttons visible in right rail header.
  - Empty: Exporting an empty workspace still emits a valid v1 schema envelope (`tabs: []`, `savedQueries: []`).
  - Loading: FileReader async read during import (<1 MiB guard).
  - Degraded: Malformed/truncated JSON or unsupported fields gracefully surface non-destructive inline toast error without wiping existing workspace tabs.
  - Error: Rejects oversized (>2 MiB) or corrupt JSON payloads (`workspace:import-failed` via `app:error`).
  - Community Locked: N/A (`ADR-0025`).
- **Keyboard & Engineer Hand-offs:** Standard accessible button titles; exports clean indented JSON containing `{ version: 1, app: 'OLAP Reaver', exportedAt, tabs, savedQueries, activeTabId }` (zero `result` rows, zero credentials).
- **Design-System Check:** Semantic tokens only (`T-UNIT-04` clean).

## Stage 2 — Database & Persistence Design

- **Track A:** No new Turso/Postgres DB tables. Local state continues in `olapassist_query_workspace` (`localStorage`) + portable JSON files.
- **Track B (Host Rust):** Adds non-secret optional `[workspace]` section (`tabs`, `saved_queries`, `active_tab_id`) in `crates/rolap-desktop/src/config.rs` (`AssistConfig`), strictly forbidding passwords/tokens/results.
- **Privacy Invariant:** `buildWorkspaceBundle` strips `result`, `error`, `running`, `cancelled`, and runs `redactStringSecrets` if accidental URL/password patterns appear, while keeping legitimate MDX text intact unless credential keys are present.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch

- Emits `workspace:state-changed` (`scope: 'query-workspace'`, `key: 'exported' | 'imported'`) on export/merge via `emitWorkspaceEvent`.
- Emits `app:error` on corrupt/oversized bundle upload.

## Stage 4 — Test Design

- `lib/workspaceBundle.test.ts`: Round-trip export/parse, stripping transient `result` rows & execution flags, corrupt JSON rejection, duplicate saved query deduplication on merge, size cap enforcement, and secret-key sanitization.
- Preserve `queryTabs.test.ts` and Playwright `J7.6`–`J7.8` assertions (`No saved queries yet. Use Save to keep one.`, `No history yet`).

## Acceptance Criteria & Risks

- Track A verified in container (`npm test --workspace=@rolap/desktop`, `compile_applet`, `lint_applet`).
- Track B (`AssistConfig::workspace`, `get_workspace`, `save_workspace` registered in `lib.rs`, plus `stores/queryTabs.ts` hydration & debounced sync) implemented; run `scripts/cargo.ps1 test -p rolap-desktop` on Windows MSVC host.
