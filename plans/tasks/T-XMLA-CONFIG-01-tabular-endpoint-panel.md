# T-XMLA-CONFIG-01 — XMLA Tabular Endpoint Configuration Panel

- **Status:** `[~]` In progress
- **Owner area:** `crates/rolap-desktop/apps/desktop` (`Xmla.vue`, `components/xmla/TabularEndpointConfigPanel.vue`, `lib/xmla/tabular-endpoint.ts`, `command-menu-panel.vue`)
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`ADR-0018`](../../docs/adr/0018-power-bi-tabular-and-flight-sql.md), [`ADR-0014`](../../docs/adr/0014-os-keychain-for-server-credentials.md), [`ADR-0022`](../../docs/adr/0022-central-event-dispatcher-and-log-correlation.md)

## Goal

Provide an interactive, persistent XMLA Endpoint Configuration Panel in OLAP Reaver so data engineers and BI architects can configure the target `/xmla` endpoint, authentication mode, server profile, active tabular catalog/semantic model, and compatibility mode (`Tabular Level 3 · TMSCHEMA + DAX` vs `Multidimensional · MDSCHEMA + MDX`), probe live Level 3 tabular discovery (`TMSCHEMA_MODELS`, `DISCOVER_CSDL_METADATA`, `MDSCHEMA_CUBES`), and copy credential-free tabular connection strings or export `.odc` / `.pbids` / `.pq` artifacts without disturbing the existing Excel-only settings panel (`J14`) or Discover default tab (`J2`).

## Scope / Out of Scope

- **In scope:**
  - Pure TypeScript URL normalization, credential-free Tabular MSOLAP/ADOMD.NET connection string builder, XML parser for `TMSCHEMA_MODELS` / `MDSCHEMA_CUBES` / `DISCOVER_CSDL_METADATA` / `MDSCHEMA_CATALOGS`, and `localStorage` corrupt-safe profile persistence (`lib/xmla/tabular-endpoint.ts`).
  - Interactive `TabularEndpointConfigPanel.vue` mounted inside `Xmla.vue` under tab `endpoint` (`Tabular Endpoint`, `/xmla?tab=endpoint`) plus `Ctrl+K` quick-jump entry.
  - Live `Save & Test Tabular Connection` flow (`set_server_settings` in Tauri runtime + structured browser fallback, `get_server_info` `"xmla.tabular"` capability check, and `xmla_discover` probes).
  - Read-only discovered Tabular semantic models table (`tabular-nums` compatibility level, table/cube count, CSDL entity count) with one-click deep links into `XMLA Explorer` and `Query Console` DAX/MDX starters.
- **Out of scope:**
  - Modifying `ExcelConnectionPanel.vue` or its `J14` assertions in `Settings.vue`.
  - Changing the default initial tab (`'discover'`) of `/xmla` (`J2.1–J2.3`).
  - Editing `.rs` server/Tauri files (reuses existing `get_server_settings`, `set_server_settings`, `get_server_info`, and `xmla_discover` IPC commands).
  - Persisting plaintext passwords, bearer tokens, or secrets in `localStorage`, `.odc`, `.pbids`, `.pq`, or copied connection strings.

## Stage 1 — UI/UX Design

### Shell & Viewport Budget (`1440×900` & `900×640`)

Fits cleanly inside the existing calm 3-strip desktop shell (44 px top header bar, 32 px breadcrumb trail, 26 px bottom status bar) with zero extra chrome ribbons and a single flat `bg-card` elevation level:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ [OLAP Reaver]  [Dashboard][Connections][Schema][Query][XMLA*] ...   [Live●]  │ 44px
├──────────────────────────────────────────────────────────────────────────────┤
│ XMLA Studio  >  Tabular Endpoint  >  foodmart_cube.yaml                      │ 32px
├──────────────────────────────────────────────────────────────────────────────┤
│ XMLA Studio                                           [foodmart_cube.yaml ▼] │
│ [Discover][XMLA Explorer][Schema][Cube Graph][Flight][Tabular Endpoint*][BI] │
├───────────────────────────────────┬──────────────────────────────────────────┤
│ Endpoint & Auth Configuration     │ Live Tabular Probe & Client Artifacts    │
│ ┌───────────────────────────────┐ │ ┌──────────────────────────────────────┐ │
│ │ Server Profile [default    ▼] │ │ │ Capability: xmla.tabular · Ready     │ │
│ │ XMLA / Server URL [http://..] │ │ │ Tabular MSOLAP String (secret-free)  │ │
│ │ Compat Mode [Tabular L3 ▼]    │ │ │ [Provider=MSOLAP;Data Source=...][Cp]│ │
│ │ Catalog     [FoodMart   ▼]    │ │ │ XMLA Endpoint URL  [.../xmla]   [Cp] │ │
│ │ Auth Mode   [Basic Auth ▼]    │ │ ├──────────────────────────────────────┤ │
│ │ Username [rolap] Pass [•••••] │ │ │ Discovered Semantic Models (Tabular) │ │
│ │ EffectiveUser (opt) [       ] │ │ │ Model     Compat  Tables  CSDL       │ │
│ │ [Save & Test Tabular] [Reset] │ │ │ FoodMart  1600    6       14  [Run]  │ │
│ └───────────────────────────────┘ │ └──────────────────────────────────────┘ │
├───────────────────────────────────┴──────────────────────────────────────────┤
│ olap_reaver · ready                                          Tabular XMLA    │ 26px
└──────────────────────────────────────────────────────────────────────────────┘
```

At `900×640`, the 2-column grid collapses cleanly to 1 stacked column (`grid-cols-1 lg:grid-cols-12`) with scrollable page overflow and zero horizontal clipping.

### ≤3-Click Happy Path + Smart Defaults

- **Entry points:** `Ctrl+K` → `"XMLA Tabular Endpoint Config"` (`/xmla?tab=endpoint`), or clicking the `Tabular Endpoint` tab inside XMLA Studio (`/xmla`), or clicking `"Configure Endpoint"` from `XMLA Explorer` / `BI & Protocol Endpoints`.
- **Smart defaults:** Automatically hydrates `serverUrl` from `get_server_settings` (fallback `http://127.0.0.1:8081`), `catalog` from `get_server_info().catalogs` / active connection (`FoodMart`), and defaults `compatibilityMode` to `'tabular'` (XMLA Level 3 `TMSCHEMA_*` + DAX).

### 6-State Matrix

1. **Default:** Pre-populated endpoint form (`http://127.0.0.1:8081/xmla`, catalog dropdown, compatibility selector, secret-free MSOLAP string preview, and latest probed tabular models).
2. **Empty / Not Applicable:** Before the first live probe (or if zero models exist on server), renders an inline flat empty card (`"No tabular models probed yet — click Save & Test Tabular to discover TMSCHEMA_MODELS and CSDL metadata"`).
3. **Loading + Cancel (`Esc`):** Probe action shows inline spinner, disables duplicate submits, provides an explicit `Cancel` button (and `Esc` key listener) that aborts in-flight probe handling cleanly without overwriting form inputs.
4. **Degraded / Capped:** When server is reachable without the `"xmla.tabular"` capability (or running in browser preview without Tauri IPC), renders a single flat inline notice explaining Multidimensional fallback / browser preview mode while still generating valid XMLA endpoint URIs and connection strings.
5. **Error (`Fault`):** Validation or IPC/server failure renders an inline destructive-border remediation block (e.g., invalid URL scheme, HTTP 401 credentials mismatch, unreachable host) with concrete `How to fix` guidance — never clearing unsaved user input.
6. **Community Locked:** Server capability `"xmla.tabular"` & XMLA Level 3 discovery are core engine surfaces (un-gated per `ADR-0025`); no spurious paywall modal is injected.

### Keyboard & Engineer Hand-offs

- Form labels use semantic `for` / `id` bindings; `Enter` submits `Save & Test Tabular`; `Esc` cancels an active probe; copy actions announce via toast and inline `Check` icon (`Copied`).
- Engineer hand-offs: **Copy Tabular Connection String** (`Provider=MSOLAP;Data Source=.../xmla;Initial Catalog=...;Compatibility Mode=Tabular;Persist Security Info=False`), **Copy `/xmla` URL**, **Copy EffectiveUser Connection String** (only when non-empty), **Open in XMLA Explorer**, **Download `.odc` / `.pbids`**, and **Open Tabular DAX Starter in Query Console**.

### Design-System Check

- Strictly semantic Tailwind tokens (`bg-card`, `bg-surface`, `bg-surface-2`, `bg-muted`, `border-border`, `text-foreground`, `text-fg-secondary`, `text-fg-tertiary`, `text-muted-foreground`, `text-primary`, `text-success`, `text-warning`, `text-destructive`).
- Zero raw palette classes (`tokens-hardcoded.test.ts` `T-UNIT-04`).
- `tabular-nums` on compatibility levels, counts, and probe latency ms.

## Stage 2 — Database & Persistence Design

- **Database / Backend Config:** **"No new SQLite / Turso tables or config schema changes."** Server URL, active profile, and OS-keychain credentials reuse the existing `set_server_settings` / `get_server_settings` Tauri commands (`OlapAssist.yaml` + OS Keychain per `ADR-0014`).
- **Browser / Desktop UI Preferences Storage:** Uses versioned `localStorage` key `olapreaver.tabular_endpoint.v1` storing `{ serverUrl, catalog, compatibilityMode, authMode, username, effectiveUserName, profile }` strictly WITHOUT `password` or tokens. Corrupt JSON resets cleanly to defaults.
- **Privacy & Secret Invariants:** Password input is write-only in component memory (`ref('')`) and is only passed transiently to `set_server_settings` when non-empty. Copied MSOLAP connection strings explicitly enforce `Persist Security Info=False` and exclude passwords/secrets.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch

- Emits typed events onto canonical `workspaceEvents` (`src/lib/events.ts`, auto-bridged into `ClientEventDispatcher`):
  - `server:state-changed` after saving/testing endpoint connectivity (`connected`, `url`, `activeDb`, `backend`, `version`).
  - `xmla:discovered` for `TMSCHEMA_MODELS` / `DISCOVER_CSDL_METADATA` probes (`requestType`, `rowCount`, `elapsedMs`).
  - `connection:snippet-copied` when copying tabular connection string or `/xmla` URL (`kind: 'xmla'`, `target`).
  - `workspace:state-changed` on tabular config persistence/selection updates (`scope: 'xmla-tabular-endpoint'`).
  - `app:error` on IPC or validation failure with redacted secret strings via `events.ts`.
- Noise control: events emit on explicit user actions (Save/Test, Copy, Cancel), never per keystroke.

## Stage 4 — Test Design

1. **Unit / Pure Logic (`src/lib/xmla/tabular-endpoint.test.ts`, Node `--test`):**
   - Server URL normalization & `/xmla` endpoint derivation (handles trailing slash, existing `/xmla` suffix, rejects `ftp://`, blank URLs, and embedded `user:pass@` URL credentials).
   - `buildTabularConnectionString` produces valid MSOLAP string with `Initial Catalog=...`, `Compatibility Mode=Tabular` (or omits compat property when `multidimensional`), optional `EffectiveUserName=...`, `Persist Security Info=False`, and NEVER leaks any password/token.
   - `parseTabularDiscoveryXml` cleanly extracts `TMSCHEMA_MODELS` (`Name`, `CompatibilityLevel`, `Culture`), `DISCOVER_CSDL_METADATA` entity/measure counts, `MDSCHEMA_CUBES` fallback rows, and `MDSCHEMA_CATALOGS` lists; recovers cleanly from malformed/empty XML.
   - `loadTabularEndpointConfig` / `saveTabularEndpointConfig` handles corrupt `localStorage` JSON and strips forbidden secret keys if injected.
2. **Event & Token Guard Assertions:**
   - Assert `tabular-endpoint.ts` tests verify zero credential substrings in outputs, plus `tokens-hardcoded.test.ts` (`T-UNIT-04`) passes across all new `.vue`/`.ts` files.
3. **Component / Build / E2E Preservations:**
   - `vue-tsc -b` + Vite production build (`npm run build`).
   - Preserve existing Playwright contracts: `Xmla.vue` keeps `'discover'` as default initial tab (`J2.1–J2.3`) and `Settings.vue` keeps `ExcelConnectionPanel.vue` untouched (`J14.1–J14.4`).

## Acceptance Criteria & Risks

- **Verified in container (2026-12-13):**
  - `npm test --workspace=@rolap/desktop` passes (`254/254`, including 6 new tests in `tabular-endpoint.test.ts` and semantic-token guard `T-UNIT-04`).
  - `compile_applet` (`vue-tsc` + Vite production build) and `lint_applet` pass cleanly with zero warnings/errors.
- **Verify on Windows host (Gate #3 / #4):**
  - `playwright.no-webserver.config.ts` (`J2`, `J7`, `J14`) passes against built bundle.
- **Risks & Mitigations:**
  - *Risk:* Changing `Xmla.vue` default tab breaks `J2` or adding controls inside `Settings.vue` breaks `J14` `getByText` selectors. *Mitigation:* Keep `'discover'` default in `Xmla.vue` and host the panel at `/xmla?tab=endpoint` + `Ctrl+K` quick jump.
