# MDX Language & Functions

The MDX parser (`rolap-mdx`) and Query Console language service (`mdxLanguage.ts`) support the corpus-verified MDX subset (`test-workspace/tests/mdx/`).

## Statement Structure

```mdx
WITH
  MEMBER [Measures].[Custom Margin] AS '[Measures].[Store Sales] - [Measures].[Store Cost]',
    FORMAT_STRING = '$#,##0.00',
    SOLVE_ORDER = 1
  SET [TopBrands] AS TopCount({[Product].[Brand].Members}, 10, [Measures].[Unit Sales])
SELECT
  {[Measures].[Unit Sales], [Measures].[Custom Margin]} ON COLUMNS,
  NON EMPTY [TopBrands]
  DIMENSION PROPERTIES PARENT_UNIQUE_NAME, MEMBER_CAPTION ON ROWS
FROM [Sales]
WHERE ([OrderDate].[Calendar].[Year].[2025])
CELL PROPERTIES VALUE, FORMATTED_VALUE, FORMAT_STRING
```

Also supported:

- Indexed axes `ON AXIS(0)` .. `ON AXIS(4)` (`0` = `COLUMNS`, `1` = `ROWS`, `2` = `PAGES`, `3` = `CHAPTERS`, `4` = `SECTIONS`)
- Subselects inside `FROM (SELECT ... FROM [Sales])`
- `DRILLTHROUGH [MAXROWS N] SELECT ... FROM [Cube]`

## Supported MDX Functions

| Category | Functions |
|---|---|
| **Sets & CrossJoin** | `CrossJoin`, `NonEmptyCrossJoin`, `NonEmpty`, `Union`, `Except`, `Intersect`, `Generate`, `Exists`, `Existing`, `Hierarchize`, `AddCalculatedMembers`, `StripCalculatedMembers` |
| **Filtering, Ranking & Slicing** | `Filter`, `Order` (`ASC`/`DESC`/`BASC`/`BDESC`), `TopCount`, `BottomCount`, `TopPercent`, `BottomPercent`, `Subset`, `Head`, `Tail`, `Rank` |
| **Drill Navigation** | `DrilldownLevel`, `DrilldownMember`, `DrillupLevel`, `Descendants`, `Ancestors` |
| **Time Intelligence** | `Ytd`, `Qtd`, `Mtd`, `Wtd`, `PeriodsToDate`, `ParallelPeriod`, `LastPeriods`, `OpeningPeriod`, `ClosingPeriod` |
| **Aggregation & Scalar** | `Aggregate`, `Sum`, `Avg`, `Min`, `Max`, `Count` (`INCLUDEEMPTY`/`EXCLUDEEMPTY`), `DistinctCount`, `IIf`, `IsEmpty`, `CoalesceEmpty`, `StrToMember`, `StrToSet` |
