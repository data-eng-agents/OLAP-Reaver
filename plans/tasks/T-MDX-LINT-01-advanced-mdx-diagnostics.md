# `T-MDX-LINT-01` — Advanced MDX Syntax Validation & Error Underlining

- **Status:** `[~]` In progress
- **Owner area:** `crates/rolap-desktop/apps/desktop/src/lib/mdxLanguage.ts`, `components/QueryEditor.vue`, `pages/Query.vue`
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`docs/TESTING.md`](../../docs/TESTING.md)

## Goal
Provide deep client-side MDX syntax validation, clause-order checks, function arity validation, schema-aware nearest-match Quick Fix suggestions, and crisp Monaco wavy error/warning underlining (plus clickable problems drawer & keyboard navigation) inside the Query Console editor.

## Scope / Out of Scope
- **In scope:**
  - Clause structure & ordering validation (`WITH` before `SELECT`, `SELECT` before `FROM`, `FROM` before `WHERE`, no duplicate top-level `SELECT`/`FROM`/`WHERE`, `HAVING` / axis presence, contiguous `ON COLUMNS`/`ON ROWS`/`ON AXIS(n)` validation).
  - Operator, bracket, string, and expression validation (`..` chains, consecutive binary operators, empty axis expressions, unclosed delimiters with accurate end-column underline spans).
  - Function arity checks for core MDX functions (`Filter`, `TopCount`, `BottomCount`, `Order`, `CrossJoin`, `IIf`, `Subset`, `ParallelPeriod`, `CoalesceEmpty`, etc.) with zero false positives across `test-workspace/tests/mdx/**/*.mdx`.
  - Nearest-match `quickFix` suggestions (`Levenshtein`) for `UNKNOWN_CUBE`, `UNKNOWN_MEASURE`, `UNKNOWN_DIMENSION`, `UNKNOWN_LEVEL`, and `UNKNOWN_HIERARCHY_LEVEL`.
  - Explicit Monaco `renderValidationDecorations: 'on'`, accessible theme squiggle colors (`editorError.foreground` / `editorWarning.foreground`), marker `code`, and `registerCodeActionProvider` Quick Fix wiring in `QueryEditor.vue` + diagnostic quick-fix / next-error navigation in `Query.vue`.
- **Out of Scope:** Replacing server-side `rolap-mdx` parser or executing queries during linting.

## Stage 1 — UI/UX Design
- **Shell & Viewport Budget (`1440×900` / `900×640`):**
  Fits cleanly inside the Query Console editor split with the existing 24 px diagnostics status strip + collapsible 128 px problems drawer:
  ```text
  +----------------------------------------------------------------------+
  | [MDX Console | Pivot Builder]  [Run] [Format] [Snippets] ...         |
  +----------------------------------------------------------------------+
  |  1 | SELECT                                                          |
  |  2 |   {[Measures].[Unti Sales]} ON COLUMNS,                         |
  |    |    ~~~~~~~~~~~~~~~~~~~~~~~~   (warning wavy underline + bulb)   |
  |  3 |   NON EMPTY TopCount({[Product].[Brand].Members}) ON ROWS       |
  |    |             ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~ (error)       |
  |  4 | FROM [Sales]                                                    |
  +----------------------------------------------------------------------+
  | [x] 1 error · 1 warning   L3:13 · TopCount() expects 2–3 args  Ln3:13|
  +----------------------------------------------------------------------+
  | [x] ERROR [FN_ARITY] TopCount() expects 2–3 args    Ln 3:13  [Next]  |
  | [!] WARN  [UNKNOWN_MEASURE] ...  [Fix: [Measures].[Unit Sales]] L2:4 |
  +----------------------------------------------------------------------+
  ```
- **≤3-Click Happy Path + Smart Defaults:** Zero setup — live debounced validation (180 ms) runs automatically while typing and immediately on tab switch/format/execute failure. Hovering or pressing `Ctrl+.` offers one-click Quick Fix.
- **6-State Matrix:**
  - *Default (valid)*: `MDX syntax valid · Ctrl+Enter Run · Ctrl+Shift+F Format` in status strip, zero markers.
  - *Empty editor*: No diagnostics emitted.
  - *Loading / Parsing*: Synchronous O(N) lexer/scanner (<2 ms typical), no blocking spinner.
  - *Degraded / No semantic cubes loaded*: Syntax/clause/arity rules continue operating; schema checks stay silent without false positives.
  - *Error / Warning*: Red/amber Monaco squiggle markers + ruler ticks + status strip count + collapsible drawer with `[Fix: ...]` and line-jump button.
  - *Community Locked*: N/A (core Query Console capability, never gated per `ADR-0025`).
- **Keyboard & Engineer Hand-offs:** Click status bar or press `F8` to jump to next underlined issue; click `[Fix: ...]` or Monaco lightbulb (`Ctrl+.`) to apply suggested identifier; click diagnostic row to reveal & focus exact `line:col`.
- **Design-System Check:** Uses `--destructive` / `--warning` / `--success` / `--surface` semantic tokens in Vue templates (`T-UNIT-04` clean), WCAG AA theme foregrounds inside `olap-mdx-light` / `olap-mdx-dark`, and `tabular-nums` line:col coordinates.

## Stage 2 — Database & Persistence Design
- **Explicit "No DB Change" Declaration:** No new SQLite/Turso tables, `OlapAssist.yaml` fields, or `localStorage` keys required — diagnostics derive deterministically from active tab MDX + loaded `CubeMeta[]` + latest server error.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch
- No noisy typing telemetry (per Stage 3 noise-control rule). Existing `query:started` / `query:executed` / `query:failed` / `query:cancelled` audit events continue untouched. Optional `quickfix` actions edit the editor buffer directly via Monaco `executeEdits`.

## Stage 4 — Test Design
- **Unit tests (`mdxLanguage.test.ts`):**
  - Syntax/structural cases: `WITH_AFTER_SELECT`, `CLAUSE_ORDER` (`WHERE` before `FROM`, `FROM` before `SELECT`), `DUPLICATE_SELECT`/`DUPLICATE_FROM`/`DUPLICATE_WHERE` (while permitting valid subselect `FROM (SELECT ...)`), `MISSING_AXES`, `EMPTY_AXIS_EXPR`, `INVALID_AXIS_INDEX`, `SKIPPED_AXIS_GAP`, `SLICER_WITH_AXIS`, `EMPTY_WHERE`, `CONSECUTIVE_OPERATOR`, `DOUBLE_DOT`.
  - Arity checks: valid vs too-few vs too-many arguments for `TopCount`, `Filter`, `IIf`, `CrossJoin`, `Subset`, `Order`.
  - Semantic Quick Fix suggestions: typo `[Measures].[Unti Sales]` suggests `[Measures].[Unit Sales]` with exact `quickFix.replacement` & range.
  - Corpus zero-false-positive check across every `.mdx` fixture in `test-workspace/tests/mdx/**/*.mdx` (`node --test`).
- **Token & Typecheck (`npm test`, `vue-tsc`, `vite build`).**

## Acceptance Criteria & Risks
- Verification: `npm test --workspace=@rolap/desktop`, `npm run typecheck --workspace=@rolap/desktop`, `npm run build --workspace=@rolap/desktop`.
- Risk: False positives on niche MDX idioms (e.g. unary `-` / `+` numbers, `DIMENSION PROPERTIES`, `CELL PROPERTIES`, subselects). Mitigation: validate explicitly against all 20+ queries in `test-workspace/tests/mdx/`.
