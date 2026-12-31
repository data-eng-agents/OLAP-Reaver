# Individual Task Specs (`plans/tasks/`)

Per [`AGENTS.md`](../../AGENTS.md) (§ *Task list and plan/spec rule* & § *Mandatory 7-Stage Feature Delivery Flow*), every individual feature or major task must have a spec here **before implementation begins** and be linked from [`Task-List.md`](../../Task-List.md).

```text
[1. UI/UX Design] ──▶ [2. DB & Persistence Design] ──▶ [3. Central Event Center & Audit Log]
                                                                          │
  [5. Pricing, Edition, Landing & Docs Check] ◀──── [4. Test Design] ◀────┘
                      │
                      ▼
  [6. PLAN/SPEC in plans/tasks/] ──▶ [7. Implementation, Copy/Pricing Sync & Verification]
```

- Active specs live at `plans/tasks/<TASK-ID>-<slug>.md`.
- Completed specs move to `plans/tasks/archive/<TASK-ID>-<slug>.md` (never delete them; update links in `AGENTS.md`, `docs/ARCHITECTURE.md`, `README.md`, and `Task-List.md`).

---

## Spec Template (`plans/tasks/<TASK-ID>-<slug>.md`)

```markdown
# <TASK-ID> — <Short Title>

- **Status:** `[ ]` Not started | `[~]` In progress | `[x]` Done
- **Owner area:** `<crate / page / component>`
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`docs/adr/...`](../../docs/adr/)

## Goal
What user problem or architectural requirement this solves.

## Scope / Out of Scope
- **In scope:** ...
- **Out of scope:** ...

## Stage 1 — UI/UX Design
- **Shell & Viewport Budget (`1440×900` / `900×640`):** ASCII wireframe fitting the shell (44 px header + 32 px trail + 26 px status bar).
- **≤3-Click Happy Path + Smart Defaults:** Entry points (`Ctrl+K`, route tab, toolbar, Explorer) and immediate zero-config behavior.
- **6-State Matrix:**
  - Default: ...
  - Empty / Not Applicable: ...
  - Loading + Cancel (`Esc`): ...
  - Degraded / Capped: ...
  - Error (`Fault`): ...
  - Community Locked (if Pro/Enterprise): ...
- **Keyboard & Engineer Hand-offs:** Shortcuts, focus return, copy/export outputs.
- **Design-System Check:** Semantic tokens only (`tokens-hardcoded.test.ts`), light/dark WCAG AA contrast, `tabular-nums`, flat surfaces.

## Stage 2 — Database & Persistence Design
- `crates/rolap-audit` (`TursoSink` / `PostgresSink` DDL, indexes, retention) OR explicit `"No new DB tables or config schema changes"` rationale.
- `OlapAssist.yaml` / OS keychain / browser `localStorage` fallback key & schema.
- Privacy, secret redaction, and `ADR-0001` RLS invariants.

## Stage 3 — Central Event Center & Audit Log Dispatch
- Frontend `OlapEventType` events (`src/lib/events.ts::emitWorkspaceEvent`) & `ClientEventDispatcher`.
- Backend `EventDispatcher::dispatch_and_persist` (`SystemEvent` / `query_log`).
- Redaction & noise control.

## Stage 4 — Test Design
- Unit / pure logic (`node --test`, Rust `#[cfg(test)]`)
- Event & audit dispatch assertions
- UI, semantic token (`T-UNIT-04`), & accessibility checks
- Playwright / compatibility corpus journeys

## Stage 5 — Pricing, Edition, Landing & Docs Check
- **Edition & Free/Paid Gate:** `Community` | `Pro` | `Enterprise` (+ Rust `Feature` enum if gated); confirm core local reading & all safety/redaction controls remain Free.
- **Pricing & Plans Sync:** Exact changes (or `"No pricing/plan change"`) for `plans/10`, `planMatrix.ts`, `PlansMatrixPage.vue` (repo path: `src/pages/Plans.vue`), and `docs/book/src/licensing/editions.md` (repo path: `docs/src/operations/licensing.md`).
- **Landing Page & `README.md` Impact (Honesty-Gated):** Updates to `LandingPage.vue` (repo path: `src/pages/Index.vue`), `README.md`, and `shared/file-formats.json` — apply only when the runtime feature actually ships.
- **Docs Sync Map:** Exact `docs/book/src/` / `docs/src/` chapters, keyboard shortcuts, error codes (`Fault`), and `changelog.md` updates for Stage 7.

## Stage 6 — Acceptance Criteria & Risks
- Exact verification commands and known risks/mitigations.
- Registered in `Task-List.md`.

## Stage 7 — Implementation, Copy/Pricing Sync & Verification Notes
- Summary of implemented changes, honesty-gated copy/docs sync performed, and executed verification output.
```

---

## Active & Archived Index

| Task ID | Spec | Status |
|---|---|---|
| `T-QUERY-CANCEL-01` | [`T-QUERY-CANCEL-01-server-query-cancel.md`](T-QUERY-CANCEL-01-server-query-cancel.md) | `[~]` |
| `T-XMLA-CONFIG-01` | [`T-XMLA-CONFIG-01-tabular-endpoint-panel.md`](T-XMLA-CONFIG-01-tabular-endpoint-panel.md) | `[~]` |
| `T-GRID-VIRTUAL-01` | [`T-GRID-VIRTUAL-01-results-grid-virtualization.md`](T-GRID-VIRTUAL-01-results-grid-virtualization.md) | `[~]` |
| `T-WORKSPACE-PERSIST-01` | [`T-WORKSPACE-PERSIST-01-workspace-sync.md`](T-WORKSPACE-PERSIST-01-workspace-sync.md) | `[~]` |
| `T-DBSCHEMA-COLS-01` | [`T-DBSCHEMA-COLS-01-oracle-columns-reconcile.md`](T-DBSCHEMA-COLS-01-oracle-columns-reconcile.md) | `[~]` |
| `T-CLI-SCOPE-01` | [`T-CLI-SCOPE-01-cli-subcommands.md`](T-CLI-SCOPE-01-cli-subcommands.md) | `[~]` |
| `T-ADB-MULTI-ENGINE-01` | [`T-ADB-MULTI-ENGINE-01-universal-connectors.md`](T-ADB-MULTI-ENGINE-01-universal-connectors.md) | `[~]` |
| `T-MDX-LINT-01` | [`T-MDX-LINT-01-advanced-mdx-diagnostics.md`](T-MDX-LINT-01-advanced-mdx-diagnostics.md) | `[~]` |
| `T-MDX-COMPLETION-01` | [`T-MDX-COMPLETION-01-autocomplete-highlighting.md`](T-MDX-COMPLETION-01-autocomplete-highlighting.md) | `[~]` |
| `T-XMLA-TREE-01` | [`T-XMLA-TREE-01-explorer-tree-view.md`](T-XMLA-TREE-01-explorer-tree-view.md) | `[~]` |
| `T-XMLA-ENDPOINTS-MGR-01` | [`T-XMLA-ENDPOINTS-MGR-01-endpoint-manager-tab.md`](T-XMLA-ENDPOINTS-MGR-01-endpoint-manager-tab.md) | `[~]` |
| `T-DOCS-MDBOOK-01` | [`T-DOCS-MDBOOK-01-rust-doc-generator.md`](T-DOCS-MDBOOK-01-rust-doc-generator.md) | `[~]` |
| `T-QUERY-EXPORT-MENU-01` | [`T-QUERY-EXPORT-MENU-01-results-export-dropdown.md`](T-QUERY-EXPORT-MENU-01-results-export-dropdown.md) | `[~]` |
| `T-DASHBOARD-KPI-01` | [`T-DASHBOARD-KPI-01-customizable-kpi-cards.md`](T-DASHBOARD-KPI-01-customizable-kpi-cards.md) | `[~]` |
| `T-DESKTOP-HYGIENE-01` | [`T-DESKTOP-HYGIENE-01-bundle-deps-cleanup.md`](T-DESKTOP-HYGIENE-01-bundle-deps-cleanup.md) | `[~]` |
