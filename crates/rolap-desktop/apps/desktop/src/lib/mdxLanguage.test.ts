import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MDX_AXIS_KEYWORDS,
  MDX_CLAUSE_KEYWORDS,
  MDX_OPERATOR_KEYWORDS,
  MDX_SNIPPETS,
  buildContextualCompletionItems,
  buildSemanticCompletionItems,
  buildStarterMdxForCube,
  escapeMdxBracket,
  formatCubeMdx,
  formatDimensionLevelMdx,
  formatMdx,
  formatMeasureMdx,
  getMdxHoverMarkdown,
  parseServerMdxErrors,
  validateMdxSyntax,
  type CubeMeta,
} from './mdxLanguage.ts'

const SAMPLE_CUBE: CubeMeta = {
  name: 'Sales',
  datasource: 'starrocks_prod',
  fact_table: 'rolap_sales.fact_orders',
  measures: [
    { name: 'Unit Sales', column: 'qty', aggregation: 'sum' },
    { name: 'Net Margin', aggregation: 'calculated', expression: '[Measures].[Revenue] - [Measures].[Cost]' },
  ],
  dimensions: [
    {
      name: 'Product',
      table: 'rolap_sales.dim_product',
      join: { fact_column: 'product_id', dim_column: 'id', relationship: 'many_to_one' },
      hierarchies: [
        {
          name: 'Product',
          levels: [{ name: 'Brand', column: 'brand' }],
        },
        {
          name: 'CategoryTree',
          levels: [{ name: 'Category', column: 'category' }],
        },
      ],
    },
    {
      name: 'OrderDate',
      table: null,
      join: null,
      hierarchies: [
        {
          name: 'Calendar',
          levels: [{ name: 'Year', column: 'order_ts', time_part: 'year' }],
        },
      ],
    },
  ],
}

test('MDX bracket formatting escapes closing brackets cleanly', () => {
  assert.equal(escapeMdxBracket('Sales'), '[Sales]')
  assert.equal(escapeMdxBracket('A]B'), '[A]]B]')
  assert.equal(formatMeasureMdx('Unit Sales'), '[Measures].[Unit Sales]')
  assert.equal(formatCubeMdx('Sales'), '[Sales]')
})

test('formatDimensionLevelMdx omits redundant hierarchy name when identical to dimension', () => {
  assert.equal(
    formatDimensionLevelMdx('Product', 'Product', 'Brand'),
    '[Product].[Brand].Members',
  )
  assert.equal(
    formatDimensionLevelMdx('Product', 'CategoryTree', 'Category'),
    '[Product].[CategoryTree].[Category].Members',
  )
})

test('buildStarterMdxForCube produces runnable SELECT using first measures and first level', () => {
  const mdx = buildStarterMdxForCube(SAMPLE_CUBE)
  assert.match(mdx, /SELECT/)
  assert.match(mdx, /\{\[Measures\]\.\[Unit Sales\], \[Measures\]\.\[Net Margin\]\} ON COLUMNS/)
  assert.match(mdx, /NON EMPTY \{\[Product\]\.\[Brand\]\.Members\} ON ROWS/)
  assert.match(mdx, /FROM \[Sales\]/)
})

test('buildSemanticCompletionItems exposes keywords, functions, cubes, measures, and levels', () => {
  const items = buildSemanticCompletionItems([SAMPLE_CUBE])
  const labels = items.map((i) => i.label)
  assert.ok(labels.includes('SELECT'))
  assert.ok(labels.includes('CrossJoin'))
  assert.ok(labels.includes('DistinctCount'))
  assert.ok(labels.includes('[Sales]'))
  assert.ok(labels.includes('[Measures].[Unit Sales]'))
  assert.ok(labels.includes('[Measures].[Net Margin]'))
  assert.ok(labels.includes('[Product].[Brand].Members'))
  assert.ok(labels.includes('[OrderDate].[Calendar].[Year].Members'))
  assert.ok(MDX_CLAUSE_KEYWORDS.includes('DRILLTHROUGH'))
  assert.ok(MDX_AXIS_KEYWORDS.includes('COLUMNS'))
  assert.ok(MDX_OPERATOR_KEYWORDS.includes('CASE'))
})

test('buildContextualCompletionItems narrows completions based on line prefix', () => {
  const measureCtx = buildContextualCompletionItems([SAMPLE_CUBE], 'SELECT {[Measures].')
  assert.ok(measureCtx.every((i) => i.kind === 'measure'))
  assert.ok(measureCtx.some((i) => i.insertText === '[Unit Sales]'))

  const dimCtx = buildContextualCompletionItems([SAMPLE_CUBE], 'NON EMPTY {[Product].')
  assert.ok(dimCtx.some((i) => i.insertText === '[Brand].Members'))
  assert.ok(dimCtx.some((i) => i.insertText === 'CurrentMember'))

  const fromCtx = buildContextualCompletionItems([SAMPLE_CUBE], 'FROM [')
  assert.equal(fromCtx.length, 1)
  assert.equal(fromCtx[0].insertText, '[Sales]')

  const onCtx = buildContextualCompletionItems([SAMPLE_CUBE], 'SELECT {[Measures].[Unit Sales]} ON ')
  assert.ok(onCtx.some((i) => i.label === 'COLUMNS'))
  assert.ok(onCtx.some((i) => i.label === 'ROWS'))
})

test('formatMdx uppercases keywords and indents SELECT axes while preserving bracket identifiers', () => {
  const formatted = formatMdx(
    'select {[Measures].[Unit Sales]} on columns, non empty topcount({[Product].[Brand].members}, 10, [Measures].[Unit Sales]) on rows from [Sales] where ([OrderDate].[Calendar].[Year].[2025])',
  )
  assert.equal(
    formatted,
    [
      'SELECT',
      '  {[Measures].[Unit Sales]} ON COLUMNS,',
      '  NON EMPTY TopCount({[Product].[Brand].Members}, 10, [Measures].[Unit Sales]) ON ROWS',
      'FROM [Sales]',
      'WHERE ([OrderDate].[Calendar].[Year].[2025])',
    ].join('\n'),
  )
})

test('validateMdxSyntax reports syntax, delimiter, WITH, axis, dimension, and level diagnostics', () => {
  const ok = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS, {[Product].[Brand].Members} ON ROWS FROM [Sales]',
    [SAMPLE_CUBE],
  )
  assert.equal(ok.length, 0)

  const unclosed = validateMdxSyntax('SELECT {[Measures].[Unit Sales} ON COLUMNS FROM [Sales]')
  assert.ok(unclosed.some((d) => d.severity === 'error' && /Unclosed MDX bracket/i.test(d.message)))

  const noFrom = validateMdxSyntax('SELECT {[Measures].[Unit Sales]} ON COLUMNS')
  assert.ok(noFrom.some((d) => d.severity === 'error' && /missing a FROM/i.test(d.message)))

  const trailingComma = validateMdxSyntax('SELECT {[Measures].[Unit Sales],} ON COLUMNS FROM [Sales]')
  assert.ok(trailingComma.some((d) => d.code === 'TRAILING_COMMA'))

  const badAxis = validateMdxSyntax('SELECT {[Measures].[Unit Sales]} ON BOGUS FROM [Sales]')
  assert.ok(badAxis.some((d) => d.code === 'INVALID_AXIS'))

  const badWith = validateMdxSyntax(
    'WITH MEMBER [Measures].[Ratio] [Measures].[Unit Sales] SELECT {[Measures].[Ratio]} ON COLUMNS FROM [Sales]',
  )
  assert.ok(badWith.some((d) => d.code === 'MISSING_WITH_AS'))

  const badMaxrows = validateMdxSyntax('DRILLTHROUGH MAXROWS 0 SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales]')
  assert.ok(badMaxrows.some((d) => d.code === 'INVALID_MAXROWS'))

  const unknownDimAndLevel = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS, {[GhostDim].[Missing].Members} ON ROWS FROM [Sales]',
    [SAMPLE_CUBE],
  )
  assert.ok(unknownDimAndLevel.some((d) => d.code === 'UNKNOWN_DIMENSION'))

  const unknownLvl = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS, {[Product].[MissingLevel].Members} ON ROWS FROM [Sales]',
    [SAMPLE_CUBE],
  )
  assert.ok(unknownLvl.some((d) => d.code === 'UNKNOWN_LEVEL'))

  const unknownMeasure = validateMdxSyntax(
    'WITH MEMBER [Measures].[TempRatio] AS 1 SELECT {[Measures].[TempRatio], [Measures].[Ghost]} ON COLUMNS FROM [Sales]',
    [SAMPLE_CUBE],
  )
  assert.equal(unknownMeasure.length, 1)
  assert.equal(unknownMeasure[0].severity, 'warning')
  assert.match(unknownMeasure[0].message, /\[Measures\]\.\[Ghost\]/)
})

test('parseServerMdxErrors maps explicit line/col or token references back to MDX source positions', () => {
  const sampleMdx = [
    'SELECT',
    '  {[Measures].[UnknownMetric]} ON COLUMNS,',
    '  {[Product].[Brand].Members} ON ROWS',
    'FROM [Sales]',
  ].join('\n')

  const byLineCol = parseServerMdxErrors('MDX parse error at line 3, col 5: unexpected token', sampleMdx)
  assert.equal(byLineCol.length, 1)
  assert.equal(byLineCol[0].source, 'server')
  assert.equal(byLineCol[0].startLine, 3)
  assert.equal(byLineCol[0].startCol, 5)

  const byRef = parseServerMdxErrors("Unknown measure '[Measures].[UnknownMetric]' in cube Sales", sampleMdx)
  assert.equal(byRef.length, 1)
  assert.equal(byRef[0].startLine, 2)
  assert.ok(byRef[0].startCol > 1)
})

test('getMdxHoverMarkdown resolves measure, cube, and dimension level details', () => {
  const line = 'SELECT {[Measures].[Unit Sales]} ON COLUMNS, {[Product].[Brand].Members} ON ROWS FROM [Sales]'
  const mHover = getMdxHoverMarkdown(line, line.indexOf('Unit Sales') + 2, [SAMPLE_CUBE])
  assert.ok(mHover?.includes('SUM(qty)'))

  const dHover = getMdxHoverMarkdown(line, line.indexOf('Brand') + 2, [SAMPLE_CUBE])
  assert.ok(dHover?.includes('product_id = id'))

  const cHover = getMdxHoverMarkdown(line, line.indexOf('[Sales]') + 2, [SAMPLE_CUBE])
  assert.ok(cHover?.includes('rolap_sales.fact_orders'))
  assert.ok(MDX_SNIPPETS.length >= 4)
})

import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

test('validateMdxSyntax catches advanced clause ordering, duplicate clauses, gaps, operators, and ON AXIS(n)', () => {
  const fromBeforeSelect = validateMdxSyntax('FROM [Sales] SELECT {[Measures].[Unit Sales]} ON COLUMNS')
  assert.ok(fromBeforeSelect.some((d) => d.code === 'CLAUSE_ORDER' || d.code === 'INVALID_START'))

  const withAfterSelect = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales] WITH MEMBER [Measures].[X] AS 1',
  )
  assert.ok(withAfterSelect.some((d) => d.code === 'WITH_AFTER_SELECT'))

  const whereBeforeFrom = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS WHERE ([Time].[1997]) FROM [Sales]',
  )
  assert.ok(whereBeforeFrom.some((d) => d.code === 'CLAUSE_ORDER'))

  const dupSelect = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS SELECT {[Product].[Brand].Members} ON ROWS FROM [Sales]',
  )
  assert.ok(dupSelect.some((d) => d.code === 'DUPLICATE_SELECT'))

  // Subselects inside FROM (...) must remain valid with zero errors
  const validSubselect = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM (SELECT {[Product].[Brand].Members} ON COLUMNS FROM [Sales])',
  )
  assert.equal(validSubselect.length, 0)

  const missingAxes = validateMdxSyntax('SELECT FROM [Sales]')
  assert.ok(missingAxes.some((d) => d.code === 'MISSING_AXES'))

  const emptyAxis = validateMdxSyntax('SELECT NON EMPTY ON COLUMNS FROM [Sales]')
  assert.ok(emptyAxis.some((d) => d.code === 'EMPTY_AXIS_EXPR'))

  const emptyWhere = validateMdxSyntax('SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales] WHERE')
  assert.ok(emptyWhere.some((d) => d.code === 'EMPTY_WHERE'))

  const badAxisIndex = validateMdxSyntax('SELECT {[Measures].[Unit Sales]} ON AXIS(9) FROM [Sales]')
  assert.ok(badAxisIndex.some((d) => d.code === 'INVALID_AXIS_INDEX'))

  const validAxisIndex = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON AXIS(0), {[Product].[Brand].Members} ON AXIS(1) FROM [Sales]',
    [SAMPLE_CUBE],
  )
  assert.equal(validAxisIndex.length, 0)

  const skippedAxis = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS, {[Product].[Brand].Members} ON PAGES FROM [Sales]',
  )
  assert.ok(skippedAxis.some((d) => d.code === 'SKIPPED_AXIS_GAP'))

  const doubleDot = validateMdxSyntax('SELECT {[Measures]..[Unit Sales]} ON COLUMNS FROM [Sales]')
  assert.ok(doubleDot.some((d) => d.code === 'DOUBLE_DOT' && d.quickFix?.replacement === '.'))

  const consecOp = validateMdxSyntax(
    'WITH MEMBER [Measures].[Bad] AS [Measures].[Unit Sales] * / 2 SELECT {[Measures].[Bad]} ON COLUMNS FROM [Sales]',
  )
  assert.ok(consecOp.some((d) => d.code === 'CONSECUTIVE_OPERATOR'))
})

test('validateMdxSyntax enforces MDX function arity and provides Quick Fix suggestions for typos', () => {
  const badTopCount = validateMdxSyntax(
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS, TopCount({[Product].[Brand].Members}) ON ROWS FROM [Sales]',
    [SAMPLE_CUBE],
  )
  assert.ok(badTopCount.some((d) => d.code === 'FUNCTION_ARITY' && /TopCount/i.test(d.message)))

  const badIif = validateMdxSyntax(
    'WITH MEMBER [Measures].[Flag] AS IIf([Measures].[Unit Sales] > 1, 1) SELECT {[Measures].[Flag]} ON COLUMNS FROM [Sales]',
    [SAMPLE_CUBE],
  )
  assert.ok(badIif.some((d) => d.code === 'FUNCTION_ARITY' && /IIf/i.test(d.message)))

  const measureTypo = validateMdxSyntax(
    'SELECT {[Measures].[Unti Sales]} ON COLUMNS FROM [Sales]',
    [SAMPLE_CUBE],
  )
  const diag = measureTypo.find((d) => d.code === 'UNKNOWN_MEASURE')
  assert.ok(diag)
  assert.match(diag.message, /Unit Sales/)
  assert.equal(diag.quickFix?.replacement, '[Unit Sales]')

  const cubeTypo = validateMdxSyntax('SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Saless]', [
    SAMPLE_CUBE,
  ])
  const cubeDiag = cubeTypo.find((d) => d.code === 'UNKNOWN_CUBE')
  assert.ok(cubeDiag)
  assert.equal(cubeDiag.quickFix?.replacement, '[Sales]')
})

test('validateMdxSyntax has zero false positives across the entire test-workspace MDX corpus', () => {
  const mdxCorpusRoot = fileURLToPath(new URL('../../../../../../test-workspace/tests/mdx', import.meta.url))
  const categories = readdirSync(mdxCorpusRoot, { withFileTypes: true }).filter((d) => d.isDirectory())
  let checkedCount = 0
  for (const dir of categories) {
    const dirPath = join(mdxCorpusRoot, dir.name)
    for (const file of readdirSync(dirPath)) {
      if (!file.endsWith('.mdx')) continue
      const content = readFileSync(join(dirPath, file), 'utf8')
      const diags = validateMdxSyntax(content)
      assert.equal(
        diags.length,
        0,
        `Unexpected diagnostics for ${dir.name}/${file}: ${JSON.stringify(diags)}`,
      )
      checkedCount += 1
    }
  }
  assert.ok(checkedCount >= 15, `Expected at least 15 MDX corpus fixtures, checked ${checkedCount}`)
})

