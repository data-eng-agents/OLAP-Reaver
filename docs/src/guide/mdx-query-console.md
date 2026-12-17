# MDX Query Console & Autocomplete

Desktop Studio's **Query Console** (`/query`) embeds an IDE-grade Monaco MDX editor paired with a virtualized results grid, diagnostics panel, and workspace tab sync.

## Intelligent Syntax Highlighting

The custom Monarch tokenizer (`olap-mdx-light` and `olap-mdx-dark` WCAG AA themes) differentiates:

- **MDX Clauses:** `WITH`, `MEMBER`, `SET`, `SELECT`, `DRILLTHROUGH`, `MAXROWS`, `FROM`, `WHERE`, `ON`, `HAVING`, `CELL`, `DIMENSION`, `PROPERTIES`
- **Axis & Modifier Keywords:** `COLUMNS`, `ROWS`, `PAGES`, `CHAPTERS`, `SECTIONS`, `NON EMPTY`, `ASC`, `DESC`, `BASC`, `BDESC`, `ALL`, `INCLUDEEMPTY`, `EXCLUDEEMPTY`
- **Intrinsic & Member Properties (`keyword.property`):** `FORMAT_STRING`, `SOLVE_ORDER`, `VISIBLE`, `PARENT_UNIQUE_NAME`, `MEMBER_CAPTION`, `FORMATTED_VALUE`, `VALUE`
- **Measures & Cube Targets:** `[Measures].[Unit Sales]`, multi-part `FROM [Catalog].[Cube]` targets, and `[Dimension].[Hierarchy].[Level]` paths

## Schema-Aware Autocomplete & Hovers

1. **Cube Scoping:** Once `FROM [Cube]` appears in the query, completion suggestions and hover metadata prioritize measures and hierarchies from that active cube.
2. **Multi-Segment Bracket Chains:** Typing `[Measures].`, `[Product].`, or `[OrderDate].[Calendar].` suggests valid child measures, levels, and member properties without duplicating `[` or `.` delimiters.
3. **Contextual Clauses & Slicers:**
   - Typing `[` at root expression position surfaces `[Measures]`, active cube dimensions, and query-scoped `WITH SET` aliases.
   - Inside `WHERE `, slicer scoping offers cube dimensions and measures plus tuple wrappers.
   - Inside `CELL PROPERTIES ` or `DIMENSION PROPERTIES `, completions list valid intrinsic OLAP attributes.
   - After an axis expression (`}` or `)` before `FROM`), completions suggest `ON COLUMNS`, `ON ROWS`, `HAVING`, and `DIMENSION PROPERTIES`.
4. **Parameter Signature Help & Hovers:** Opening `(` triggers live parameter hints for 36+ MDX functions (`TopCount`, `ParallelPeriod`, `Order`, `IIf`, `Filter`, etc.); hovering over cubes, measures, `[Dimension]`, `[Dim].[Hierarchy]`, levels, or MDX functions shows metadata cards.

## Live Syntax & Semantic Validation

`validateMdxSyntax` checks unmatched delimiters, invalid clause ordering (`WHERE` before `FROM`), function arity, duplicate/skipped axes, and unknown cubes/measures/dimensions/levels against the active schema, emitting Monaco wavy underlines and single-click nearest-match **Quick Fixes**.

## Results Grid, Cancellation & Workspace Persistence

- Execute queries with **`Ctrl+Enter`**; cancel long-running queries with **`Esc`** (invokes server cancellation via `cancel_running_query` + request-ID tracking).
- Default grid renders cleanly with ARIA table roles and supports expanding beyond the initial 500-row cap (`Show all rows (virtualized)`).
- Export the active (or filtered) query result set cleanly via the results toolbar **Export** dropdown into **CSV** (`.csv`), **JSON** (`.json`), or binary **Apache Parquet** (`.parquet`) alongside `Copy CSV` / `Copy JSON` clipboard shortcuts.
- Tabs and saved queries sync into `OlapAssist.yaml` (`get_workspace` / `save_workspace`) and support portable `.olap-workspace.json` export/import.
