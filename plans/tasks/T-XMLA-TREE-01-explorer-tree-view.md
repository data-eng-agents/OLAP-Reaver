# T-XMLA-TREE-01 — Reusable XMLA Explorer Tree View Component

- **Status:** `[~]` In progress
- **Owner area:** `crates/rolap-desktop/apps/desktop` (`src/lib/xmlaExplorer.ts`, `src/components/xmla/XmlaExplorerTree.vue`, `src/components/xmla/XmlaExplorer.vue`)
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`docs/adr/ADR-0022-central-event-dispatcher.md`](../../docs/adr/ADR-0022-central-event-dispatcher.md)

## Goal
Extract and elevate the XMLA metadata tree into a standalone, reusable, keyboard-accessible `XmlaExplorerTree.vue` component for browsing OLAP catalogs, cubes, measure folders/measures, and dimensions/hierarchies/levels, while enriching the paired `XmlaExplorer.vue` inspector and event wiring.

## Scope / Out of Scope
- **In scope:**
  - Pure tree flattening, ancestor path breadcrumb helpers, `DBSCHEMA_CATALOGS` optional enrichment, and WAI-ARIA keyboard navigation engine (`flattenXmlaVisibleRows`, `findXmlaNodeById`, `findXmlaNodePath`, `getNextXmlaTreeKeyAction`, `countXmlaCatalogStats`) in `src/lib/xmlaExplorer.ts`.
  - Standalone reusable `<XmlaExplorerTree>` component (`src/components/xmla/XmlaExplorerTree.vue`) featuring:
    - Live text search + `All | Measures | Dimensions` segmented filter + `Expand all / Collapse all` + optional hidden-measures toggle.
    - Full WAI-ARIA `role="tree"` / `role="treeitem"` semantics (`aria-level`, `aria-setsize`, `aria-posinset`, `aria-expanded`, `aria-selected`, roving `tabindex`) and full keyboard navigation (`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `Home`, `End`, `Enter`).
    - Distinct semantic icons for Catalogs, Cubes, Sections, Display Folders, Regular/Calculated Measures, Regular/Time Dimensions, Hierarchies, and Levels.
    - Hover/focus quick actions (`Copy Ref`, `Query` MDX) without visual pill clutter.
  - Refactored `XmlaExplorer.vue` composing `<XmlaExplorerTree>` with clickable inspector breadcrumbs, a dedicated Catalog Summary inspector table, `DBSCHEMA_CATALOGS` support, and `emitWorkspaceEvent` dispatch (`xmla:discovered`, `explorer:insert-snippet`).
- **Out of scope:**
  - Server-side XMLA rowset protocol changes (`crates/rolap-xmla`) or lazy per-member value pagination (`MDSCHEMA_MEMBERS`).

## Stage 1 — UI/UX Design
- **Shell & Viewport Budget (`1440×900` / `900×640`):**

```text
+-----------------------------------------------------------------------------+
| Header (44 px) · Breadcrumb: XMLA Studio > XMLA Explorer > sales.yaml       |
+-----------------------------------------------------------------------------+
| [Auto | Live XMLA | Workspace Schema]  Endpoint MDSCHEMA_* · 2 cubes · ...  |
|                                               [Hidden Off] [Refresh]        |
+----------------------------------+------------------------------------------+
| [Search cubes, measures, dims ]  | Catalog › Sales › Measures › Unit Sales  |
| [All | Measures | Dimensions]    | [Measures].[Unit Sales]  [Copy Ref] [Run]|
+----------------------------------+------------------------------------------+
| v [DB] FoodMart        2 cubes   | Unique Name: [Measures].[Unit Sales]     |
|   v [Cube] Sales       12M · 5D  | Aggregator:  sum                         |
|     v Measures             12    | Fact Column: qty                         |
|       v [Folder] Volume     4    |                                          |
|         # Unit Sales      sum    | MDX Query Preview:                       |
|     v Dimensions            5    |   SELECT {[Measures].[Unit Sales]} ...   |
|       > [Dim] Product     3 lvl  |                                          |
+----------------------------------+------------------------------------------+
| Status bar (26 px)                                                          |
+-----------------------------------------------------------------------------+
```

- **≤3-Click Happy Path + Smart Defaults:** Opens expanded to the first catalog, cube, and sections with the first cube pre-selected; 1 click inspects any object or 1 click launches its starter query in the MDX Console.
- **6-State Matrix:**
  - **Default:** Displays full hierarchical OLAP tree with instant search, filter tabs, keyboard navigation, and live node inspector.
  - **Empty / Not Applicable:** Empty state when no catalogs/cubes are loaded, plus distinct `"No matching items"` state with a one-click filter reset when search/kind filters return 0 rows.
  - **Loading + Cancel (`Esc`):** Pulse skeleton placeholder matching tree row geometry (`<= 2 px` delta); `Refresh` disabled while in-flight.
  - **Degraded / Capped:** When Live XMLA `xmla_discover` fails or times out in `Auto` mode, displays non-blocking fallback strip (`Live XMLA endpoint unreachable — showing workspace semantic schemas`) with direct `/connections` link.
  - **Error (`Fault`):** Destructive alert card inside the tree viewport with exact error message and `Retry` button.
  - **Community Locked:** Available in all editions (no commercial gate).
- **Keyboard & Engineer Hand-offs:** Roving `tabindex`, `ArrowUp`/`ArrowDown` row focus movement, `ArrowRight` expand/enter child, `ArrowLeft` collapse/jump to parent, `Home`/`End` bounds, `Enter` activate/open query, one-click `Copy Ref`, `Copy MDX`, `Pivot Builder`, and `Query in MDX Console`.
- **Design-System Check:** Strict semantic tokens only (`bg-surface`, `bg-surface-2`, `bg-selection`, `text-fg-secondary`, `text-fg-tertiary`, `border-border`, `text-primary`) verified by `tokens-hardcoded.test.ts` (`T-UNIT-04`); `tabular-nums` on all counts and cardinalities.

## Stage 2 — Database & Persistence Design
- **Explicit "No DB tables or config schema changes" declaration:** Tree browsing reads live XMLA `Discover` responses or schema YAML metadata via existing `xmla_discover` / `list_schema_files` / `get_cube_graph` commands. Tree expansion/filter state is ephemeral UI state and requires no `TursoSink`, `PostgresSink`, `OlapAssist.yaml`, or `localStorage` persistence.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch
- **Frontend `OlapEventType` (`src/lib/events.ts::emitWorkspaceEvent`):**
  - Emit `xmla:discovered` (`requestType: 'MDSCHEMA_CUBES' | 'WORKSPACE_SCHEMA'`, `rowCount`, `elapsedMs`) after catalog loads.
  - Emit `explorer:insert-snippet` (`snippet`, `cube`, `kind`) when copying a node reference/MDX preview or launching a node query in MDX Console.
- **Noise control:** Search keystrokes and expand/collapse toggles are local view state and do not emit audit events.

## Stage 4 — Test Design
- **Unit / Pure-Logic (`src/lib/xmlaExplorer.test.ts` via `node --test`):**
  - `flattenXmlaVisibleRows` depth, `parentId`, `setSize`, `posInSet`, and `forceExpand` search mode.
  - `getNextXmlaTreeKeyAction` across `ArrowDown`, `ArrowUp`, `ArrowRight` (collapsed -> expand, expanded -> first child), `ArrowLeft` (expanded -> collapse, leaf/collapsed -> parent), `Home`, `End`, and `Enter`.
  - `findXmlaNodePath` ancestor breadcrumb chain resolution.
  - `DBSCHEMA_CATALOGS` description parsing & `countXmlaCatalogStats`.
- **Semantic Token & Build Gates:**
  - `tokens-hardcoded.test.ts` (`T-UNIT-04`) passes with zero violations on `XmlaExplorerTree.vue` and `XmlaExplorer.vue`.
  - `npm test --workspace=@rolap/desktop`, `compile_applet`, and `lint_applet` pass cleanly.

## Acceptance Criteria & Risks
- **Verification commands:** `npm test --workspace=@rolap/desktop`, `npm run typecheck --workspace=@rolap/desktop`, `npm run build --workspace=@rolap/desktop`.
- **Risks & mitigations:**
  - *Risk:* Changing DOM structure in `XmlaExplorer.vue` breaks Playwright `data-testid` selectors (`xmla-explorer`, `xmla-tree-node-*`, `xmla-explorer-search`, `xmla-inspector-panel`, `xmla-open-in-query`). *Mitigation:* Preserve every existing `data-testid` verbatim across `XmlaExplorerTree.vue` and `XmlaExplorer.vue`.
