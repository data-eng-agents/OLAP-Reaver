# T-MDX-COMPLETION-01 — MDX Code Completion, Signature Help & Syntax Highlighting

- **Status:** `[~]` In progress
- **Owner area:** `crates/rolap-desktop/apps/desktop` (`src/lib/mdxLanguage.ts`, `src/components/QueryEditor.vue`, `src/monaco.e2e-stub.ts`, `src/pages/Query.vue`)
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`docs/adr/ADR-0022-central-event-dispatcher.md`](../../docs/adr/ADR-0022-central-event-dispatcher.md)

## Goal
Elevate the Query Console MDX editor from basic token coloring and flat completion to IDE-grade context-aware code completion, parameter signature help, and semantic-aware Monarch syntax highlighting while preserving zero-dependency pure TypeScript testability (`node --test`) and the deterministic E2E Monaco stub.

## Scope / Out of Scope
- **In scope:**
  - Multi-state Monarch MDX highlighting: clauses (`WITH`/`MEMBER`/`SET`/`SELECT`/`DRILLTHROUGH`/`FROM`/`WHERE`/`ON`/`HAVING`), axes (`COLUMNS`/`ROWS`/`PAGES`/`CHAPTERS`/`SECTIONS`/`NON EMPTY`), MDX functions (48 built-ins), operators (`AND`/`OR`/`NOT`/`CASE`/`WHEN`/`THEN`/`ELSE`/`END`/`<>`/`<=`/`>=`/`:=`/`::`), cube targets after `FROM`, measures (`[Measures].[...]`), multi-segment `[Dim].[Hier].[Level]` chains, `.Members`/`.Children`/`.CurrentMember` properties, comments, strings, and numeric/scientific literals across WCAG AA `olap-mdx-light` and `olap-mdx-dark` themes.
  - Pure context-aware completion engine (`buildContextualCompletionItems`, `computeMdxReplaceRange`, `extractActiveCubeFromMdx`, `extractWithDeclarations`, `getMdxSignatureHelp`):
    - Scope completions to the active `FROM [Cube]` when present in the document.
    - Fix bracket-chain parsing (`[Dim].[Hier].` and `[Dim].[Hier].[Level].`) so multi-segment prefixes resolve `.Members`/`.AllMembers`/`.CurrentMember` and child levels rather than failing on the last segment.
    - Fix partial-bracket replacement range (`[Measures].[Uni`, `FROM [Sal`, `[Product].[Bra`) so accepted completions never produce `[[Unit Sales]`.
    - Surface query-scoped `WITH MEMBER [Measures].[...]` and `WITH SET [...]` symbols in completions.
    - Argument-context completions: `Order(..., ASC|DESC|BASC|BDESC)`, `Count(..., INCLUDEEMPTY|EXCLUDEEMPTY)`, `Union`/`Except`/`Intersect` (`ALL`), `DRILLTHROUGH MAXROWS`, `ON COLUMNS|ROWS|...`, `FORMAT_STRING =` / `SOLVE_ORDER =` / `VISIBLE =` inside `WITH MEMBER`, `CELL PROPERTIES` (`VALUE`, `FORMATTED_VALUE`, `FORMAT_STRING`, `LANGUAGE`, `BACK_COLOR`, `FORE_COLOR`, `FONT_FLAGS`, `FONT_NAME`, `FONT_SIZE`), `DIMENSION PROPERTIES` (`PARENT_UNIQUE_NAME`, `MEMBER_CAPTION`, `MEMBER_UNIQUE_NAME`, `LEVEL_NUMBER`, `CHILDREN_CARDINALITY`, `KEY0`), axis transitions after `}`/`)` before `FROM`, root `[Measures]` / `[Dimension]` suggestions after `[`, and slicer scoping inside `WHERE (...)`.
    - Schema-aware hover cards (`getMdxHoverMarkdown`) for measures, dimensions (`[Dimension]`), hierarchies (`[Dimension].[Hierarchy]`), levels (`[Dimension].[Hierarchy].[Level]`), `WITH` local declarations, and built-in MDX functions (`MDX_FUNCTIONS` / `MDX_FUNCTION_ARITY`).
    - Monarch syntax refinements: `keyword.property` styling in `olap-mdx-light` / `olap-mdx-dark` and `@fromTarget` support for multi-part `FROM [Catalog].[Cube]` identifiers.
    - Monaco `registerSignatureHelpProvider` powered by `MDX_FUNCTION_ARITY` and `MDX_FUNCTIONS` with active parameter highlighting.
  - Monaco editor configuration in `QueryEditor.vue` (`quickSuggestions`, `suggestOnTriggerCharacters`, `tabCompletion`, `snippetSuggestions`, `parameterHints`, `autoClosingBrackets`, `language` prop watcher, `triggerAutocomplete()`), optional toolbar `Autocomplete` / `Ctrl+Space` hint or invocation in `Query.vue`, and matching `monaco.e2e-stub.ts` surface (`registerSignatureHelpProvider`, `trigger`, `setModelLanguage`).
- **Out of scope:**
  - Server-side LSP process over XMLA or background WebWorker grammar engine.
  - Live database member-value autocomplete (`[Product].[Brand].[Acme]`) requiring remote member enumeration roundtrips per keystroke.

## Stage 1 — UI/UX Design
- **Shell & Viewport Budget (`1440×900` / `900×640`):**

```text
+-----------------------------------------------------------------------+
| Header (44 px) · Breadcrumb: Query Console > Sales Query > Ready      |
+-----------+-----------------------------------------------------------+
| Queries   | [Run] [Format] [Snippets] [Save] [Explorer]               |
| Tabs      +-----------------------------------------------------------+
|           | SELECT {[Measures].[Uni|]} ON COLUMNS,                    |
|           |   +--------------------------------------------------+    |
|           |   | [Measures].[Unit Sales]      Sales · sum · qty   |    |
|           |   | [Measures].[Net Margin]      Sales · calculated  |    |
|           |   +--------------------------------------------------+    |
|           | FROM [Sales]                                              |
|           +-----------------------------------------------------------+
|           | ✓ MDX valid · Ctrl+Space Suggest · Ctrl+Enter Run · Ln 1  |
+-----------+-----------------------------------------------------------+
| Status bar (26 px)                                                    |
+-----------------------------------------------------------------------+
```

- **≤3-Click Happy Path + Smart Defaults:** Typing `[`, `.`, `(`, or whitespace in the Query Console opens Monaco's contextual popup / signature help automatically without opening any modal or wizard; `Ctrl+Space` triggers completion anywhere on demand.
- **6-State Matrix:**
  - **Default:** Loaded `semanticCubes` scope completion & hover to the `FROM [Cube]` cube plus keywords, MDX functions, and `WITH` symbols.
  - **Empty / Not Applicable:** No schema cubes loaded → still provides all MDX keywords, axis names, member properties, `WITH` local symbols, and 48 function snippets + signature help; `plaintext`/non-MDX models skip MDX markers cleanly.
  - **Loading + Cancel (`Esc`):** Completion & signature providers compute synchronously in `<2 ms` in-memory; `Esc` closes any open Monaco suggest/parameter popup without interfering with query cancellation unless no popup is active and a query is running.
  - **Degraded / Capped:** Stubbed E2E Monaco mode (`OLAP_E2E_MONACO=stub`) preserves full component compatibility via `?.`-guarded optional Monaco APIs and updated `monaco.e2e-stub.ts`.
  - **Error (`Fault`):** Provider guards missing/malformed cursor ranges safely without throwing into `unhandledrejection`; syntax/semantic errors continue flowing into Monaco markers and the Problems drawer.
  - **Community Locked:** Available in all editions (no paid gate; core Query Console capability).
- **Keyboard & Engineer Hand-offs:** `Ctrl+Space` triggers suggest, `Tab` / `Enter` accepts completion (`tabCompletion: 'on'`), `(` / `,` updates active parameter signature hints, `Esc` dismisses widgets.
- **Design-System Check:** Vue templates & status text use existing semantic Tailwind tokens only (`T-UNIT-04` `tokens-hardcoded.test.ts` compliant); `olap-mdx-light` and `olap-mdx-dark` Monaco themes preserve WCAG AA contrast in both themes.

## Stage 2 — Database & Persistence Design
- **Explicit "No DB tables or config schema changes" declaration:** Autocomplete suggestions, signature hints, and Monarch syntax rules derive dynamically from in-memory `semanticCubes` (`get_cube_graph`) and static MDX language grammars (`mdxLanguage.ts`). Persisting transient popup state or per-keystroke AST tokens to `TursoSink`, `PostgresSink`, `OlapAssist.yaml`, or `localStorage` is unnecessary and out of scope.
- **Privacy / Secrets:** Only semantic cube/dimension/measure metadata and query editor identifiers are read; zero credentials or raw query result rows enter completion items.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch
- **Frontend `OlapEventType` & `ClientEventDispatcher`:** Keystroke-level completion and tokenizer invocations intentionally avoid emitting `emitWorkspaceEvent` noise (per `AGENTS.md` noise-control rule). Existing `query:executed`, `query:failed`, `explorer:insert-snippet`, and formatting actions remain unchanged on `src/lib/events.ts`.
- **Backend:** No backend IPC changes.

## Stage 4 — Test Design
- **Unit / Pure-Logic (`src/lib/mdxLanguage.test.ts` via `node --test`):**
  - Partial bracket replacement (`computeMdxReplaceRange`) prevents `[[Unit Sales]` or `[[Sales]` duplication across `[Measures].[Un`, `FROM [Sal`, and `[Product].[Bra`.
  - Multi-segment chain parsing (`[Product].[CategoryTree].`, `[Product].[Brand].`, `[OrderDate].[Calendar].[Year].`) distinguishes dimension vs hierarchy vs level completion targets.
  - Active cube scoping (`FROM [SecondCube]`) prioritizes `[SecondCube]` measures/levels without leaking unrelated cube fields ahead of the active cube.
  - `WITH MEMBER` and `WITH SET` local symbols appear inside completions (`[Measures].[Custom Ratio]`, `[TopBrands]`).
  - Argument contexts (`Order(..., DESC)`, `Count(..., INCLUDEEMPTY)`, `DRILLTHROUGH MAXROWS`, `WITH MEMBER ... FORMAT_STRING =`).
  - Signature help (`getMdxSignatureHelp`) resolves function signature label and active parameter index (`0`, `1`, `2`) respecting nested `{}`/`()` and bracketed identifiers.
  - Monarch grammar & theme registration test (`registerMdxLanguage` with mock Monaco API captures `setMonarchTokensProvider`, `defineTheme('olap-mdx-light')`, `defineTheme('olap-mdx-dark')`, `registerCompletionItemProvider`, `registerSignatureHelpProvider`, `registerHoverProvider`, `registerCodeActionProvider`).
- **Semantic Token & Accessibility Check:** `tokens-hardcoded.test.ts` (`T-UNIT-04`) stays green with zero hardcoded colors in Vue files.
- **Desktop Gate:** `npm test --workspace=@rolap/desktop`, `compile_applet`, and `lint_applet` pass cleanly.

## Acceptance Criteria & Risks
- **Verification commands:**
  - `npm test --workspace=@rolap/desktop`
  - `npm run typecheck --workspace=@rolap/desktop`
  - `npm run build --workspace=@rolap/desktop`
- **Risks & mitigations:**
  - *Risk:* `monaco.ts` selective imports might miss suggest widget or parameter hints contributions. *Mitigation:* Verified `monaco.ts` already imports `parameterHints`, `snippetController2`, `suggestController`, `suggestInlineCompletions`, and `hoverContribution`; verify `vite build` output cleanly.
  - *Risk:* `monaco.e2e-stub.ts` lacks `registerSignatureHelpProvider` or `setModelLanguage`. *Mitigation:* Add both methods to `monaco.e2e-stub.ts` and optional-chain in `mdxLanguage.ts` / `QueryEditor.vue`.
