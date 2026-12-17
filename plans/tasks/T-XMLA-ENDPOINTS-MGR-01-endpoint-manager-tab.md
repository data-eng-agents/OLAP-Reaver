# T-XMLA-ENDPOINTS-MGR-01 — XMLA Endpoints & Connection Strings Management Tab

- **Status:** `[~]` In progress
- **Owner area:** `crates/rolap-desktop/apps/desktop` (`src/lib/xmla/endpointManager.ts`, `src/lib/xmla/endpointManager.test.ts`, `src/components/xmla/XmlaEndpointsManagerPanel.vue`, `src/pages/Xmla.vue`, `src/components/command-menu-panel.vue`)
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`docs/adr/ADR-0022-central-event-dispatcher.md`](../../docs/adr/ADR-0022-central-event-dispatcher.md), [`plans/tasks/T-XMLA-CONFIG-01-tabular-endpoint-panel.md`](T-XMLA-CONFIG-01-tabular-endpoint-panel.md)

## Goal
Provide users with a dedicated **Endpoints & Strings** management tab inside the `/xmla` workspace so BI engineers can maintain multiple named XMLA endpoint profiles, paste/import existing MSOLAP / ADOMD.NET / HTTP connection strings (with automatic credential stripping), probe live discovery latency, apply an endpoint to the active desktop target, and copy or export secret-free client connection strings across Excel, Power BI, SSMS/DAX Studio, ADOMD.NET, and `curl`.

## Scope / Out of Scope
- **In scope:**
  - Pure TypeScript library `src/lib/xmla/endpointManager.ts` (zero `@/` path aliases for `node --test`) managing `XmlaEndpointProfile` records, `localStorage` persistence (`olapreaver.xmla_endpoints.v1`) with corrupt-payload recovery and `25`-profile cap, connection string importer/parser (`parseXmlaConnectionString`) with automatic secret redaction, and multi-format connection string formatter (`formatConnectionStringsForProfile`).
  - Standalone Vue panel `src/components/xmla/XmlaEndpointsManagerPanel.vue` rendered on `/xmla?tab=endpoints` (`Endpoints & Strings`) without changing the existing `/xmla` default `'discover'` tab or `'endpoint'` (`Tabular Endpoint`) compatibility contract.
  - `Ctrl+K` quick-jump entry in `src/components/command-menu-panel.vue`.
- **Out of scope:**
  - Modifying `crates/rolap-desktop/src/config.rs` schema or persisting plaintext passwords in YAML/localStorage (secrets must remain exclusively in OS Keychain / `credentials.rs`).
  - Replacing the Settings page `ExcelConnectionPanel.vue` or the existing `TabularEndpointConfigPanel.vue`.

## Stage 1 — UI/UX Design
- **Shell & Viewport Budget (`1440×900` / `900×640`):**

```text
+-----------------------------------------------------------------------+
| Header (44 px) · XMLA / Endpoints & Strings                           |
+-----------------------------------------------------------------------+
| Tabs: [Discover] [Explorer] [Tabular Endpoint] [Endpoints & Strings]  |
+----------------------+------------------------------------------------+
| Profiles (260 px)    | Paste / Import Connection String Bar + [Parse] |
| [Search...] [+ New]  +------------------------------------------------+
| > Local Dev (Active) | Profile Details Form (Name, URL, Catalog,      |
|   Staging Tabular    | Preset, Compatibility Mode, User Header, Note) |
|   Prod ReadOnly      | [Test Endpoint] [Apply Active] [Cancel (Esc)]  |
|                      +------------------------------------------------+
| [Dup] [Delete]       | Connection Strings & Client Hand-offs          |
|                      | MSOLAP Tabular [Copy] | Excel MSOLAP [Copy]    |
|                      | ADOMD.NET      [Copy] | SOAP URL     [Copy]    |
|                      | curl DISCOVER_DATASOURCES [Copy] | [.odc]      |
+----------------------+------------------------------------------------+
| Status bar (26 px)                                                    |
+-----------------------------------------------------------------------+
```

- **≤3-Click Happy Path + Smart Defaults:**
  - Ships pre-seeded with the active local endpoint (`http://127.0.0.1:8081/xmla`, Tabular `1103`) so all formatted strings and probe actions work on first visit with zero setup.
  - Opening `/xmla?tab=endpoints` (1 click from XMLA tabs or `Ctrl+K` → `XMLA Endpoints & Connection Strings`) lets users test, duplicate, or copy any connection string in 1 click.
- **6-State Matrix:**
  - **Default:** Profile sidebar + editor form + secret-free generated connection strings (`tabular-nums` for latency/version).
  - **Empty / Not Applicable:** Search filter returning 0 profiles displays an inline empty state with a 1-click "Reset search" or "+ New Endpoint" CTA; at least one baseline profile is recreated if the user deletes all profiles or resets to defaults.
  - **Loading + Cancel (`Esc`):** Probing an endpoint (`xmla_discover`) or applying to active server (`set_server_settings`) disables submit buttons, shows an inline probing indicator and `[Cancel (Esc)]` button that aborts UI wait immediately.
  - **Degraded / Capped:** In browser preview mode (`!isTauri()`), probes explain that desktop runtime is required to bypass CORS/TLS checks while profile management, string parsing, and client string generation remain 100% functional; profiles list caps at 25 entries with explicit validation notice.
  - **Error (`Fault`):** Unreachable endpoint or invalid HTTP(S) URL displays structured remediation text inline (check server bind/TLS/port, start `rolap-server`) and logs via standard command wrapper.
  - **Community Locked:** Profile management and local/TLS endpoints are unlocked; optional note reminds users about TLS certificates for non-loopback targets.
- **Keyboard & Engineer Hand-offs:**
  - `Esc` cancels an in-flight probe or clears the paste-import banner; `Enter` inside the import box parses immediately.
  - One-click **Copy** on MSOLAP Tabular, Excel MSOLAP, ADOMD.NET, XMLA SOAP URL, and `curl` SOAP probe + **Download `.odc`**.
- **Design-System Check:** Semantic tokens only (`bg-card`, `bg-surface`, `bg-surface-2`, `bg-muted`, `border-border`, `text-foreground`, `text-fg-secondary`, `text-muted-foreground`, `text-primary`, `text-success`, `text-warning`, `text-destructive`) validated by `tokens-hardcoded.test.ts` (`T-UNIT-04`); `tabular-nums` on latency/counts; zero pulsing decorative dots.

## Stage 2 — Database & Persistence Design
- **Explicit "No DB tables or server config schema changes" declaration:** Endpoint profiles are client workspace presets persisted under `localStorage` key `olapreaver.xmla_endpoints.v1` with JSON version header, corrupt-payload fallback, and maximum `25` profiles. Applying a profile updates the existing server target via `set_server_settings` without altering `OlapAssist.yaml` schema.
- **Privacy & Secret Stripping:** `parseXmlaConnectionString` strips `Password=`, `PWD=`, `Token=`, `AccessToken=`, `Secret=`, and URL `user:password@host` credentials automatically, reporting stripped keys in a warning banner without ever saving secrets to `localStorage` or displaying them in formatted output strings (`Persist Security Info=False`).

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch
- All meaningful actions dispatch via `emitWorkspaceEvent(...)` in `src/lib/events.ts`:
  - `connection:saved` when adding, updating, importing, or applying an endpoint profile
  - `connection:removed` when deleting a profile
  - `connection:probed` with redacted target URL & latency/success boolean
  - `connection:snippet-copied` when copying MSOLAP / ADOMD / URL / `curl` strings
  - `pivot:exported` when downloading `.odc`
  - `workspace:state-changed` on active profile switch
- Redaction: Never emit full raw connection strings containing user input into telemetry; emit preset/format name and redacted host URL (`redactStringSecrets`).

## Stage 4 — Test Design
- **Unit (`src/lib/xmla/endpointManager.test.ts` via `node --test`):**
  - Default profile seeding and active selection fallback.
  - Corrupt `localStorage` recovery and `25`-profile cap enforcement.
  - CRUD + duplicate + active switch operations.
  - Connection string parsing (`MSOLAP`, `ADOMD.NET`, bare HTTP(S) URL, `Compatibility Mode=1103`, `Catalog`, `EffectiveUserName`) and strict stripping of `Password=`, `PWD=`, and `https://user:secret@host/xmla`.
  - Connection string output verification (`msolapTabular`, `msolapExcel`, `adomdNet`, `xmlaUrl`, `curlSoapProbe`) ensuring zero credential leakage and deterministic XMLA path normalization.
- **Design Token Gate (`T-UNIT-04`):** `tokens-hardcoded.test.ts` passes cleanly on all modified/created `.vue` files.
- **Desktop Build Gate:** `npm test --workspace=@rolap/desktop`, `compile_applet`, and `lint_applet` pass cleanly.

## Acceptance Criteria & Risks
- **Verification commands:** `npm test --workspace=@rolap/desktop`, `compile_applet`, `lint_applet`.
- **Risk & Mitigation:** Adding a tab to `Xmla.vue` must not alter the default `'discover'` tab or break Playwright E2E selectors for `'endpoint'` (`Tabular Endpoint`). Mitigation: Keep `'endpoint'` untouched and register `'endpoints'` (`Endpoints & Strings`) distinctly.
