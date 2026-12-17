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
  computeMdxReplaceRange,
  escapeMdxBracket,
  extractActiveCubeFromMdx,
  extractWithDeclarations,
  formatCubeMdx,
  formatDimensionLevelMdx,
  formatMdx,
  formatMeasureMdx,
  getMdxHoverMarkdown,
  getMdxSignatureHelp,
  parseServerMdxErrors,
  registerMdxLanguage,
  setMdxDiagnosticsForUri,
  clearMdxDiagnosticsForUri,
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

const SECOND_CUBE: CubeMeta = {
  name: 'Warehouse',
  datasource: 'clickhouse_prod',
  fact_table: 'rolap_wh.fact_inventory',
  measures: [
    { name: 'Units Ordered', column: 'ordered_qty', aggregation: 'sum' },
    { name: 'Warehouse Profit', column: 'wh_profit', aggregation: 'sum' },
  ],
  dimensions: [
    {
      name: 'Warehouse',
      table: 'rolap_wh.dim_warehouse',
      hierarchies: [
        {
          name: 'Warehouse',
          levels: [{ name: 'Region', column: 'region' }],
        },
      ],
    },
  ],
}

test('computeMdxReplaceRange prevents duplicate brackets or dots for partial tokens', () => {
  const measureLine = 'SELECT {[Measures].[Un'
  const measureSpan = computeMdxReplaceRange(
    measureLine,
    measureLine.length - 1,
    measureLine.length + 1,
    '[Unit Sales]',
  )
  assert.equal(measureSpan.startColumn, measureLine.lastIndexOf('[') + 1)
  assert.equal(measureSpan.endColumn, measureLine.length + 1)

  const fromLine = 'FROM [Sal'
  const fromSpan = computeMdxReplaceRange(
    fromLine,
    7,
    fromLine.length + 1,
    '[Sales]',
  )
  assert.equal(fromSpan.startColumn, fromLine.indexOf('[') + 1)

  const dotPropLine = '[Product].[Brand].Mem'
  const dotSpan = computeMdxReplaceRange(
    dotPropLine,
    dotPropLine.indexOf('Mem') + 1,
    dotPropLine.length + 1,
    '.Members',
  )
  assert.equal(dotSpan.startColumn, dotPropLine.lastIndexOf('.') + 1)
})

test('buildContextualCompletionItems supports multi-segment chains, FROM scoping, WITH symbols, and arg flags', () => {
  const hierChain = buildContextualCompletionItems([SAMPLE_CUBE], '[Product].[CategoryTree].')
  assert.ok(hierChain.some((i) => i.insertText === '[Category].Members'))
  assert.ok(hierChain.some((i) => i.insertText === 'CurrentMember'))

  const levelChain = buildContextualCompletionItems([SAMPLE_CUBE], '[Product].[Brand].')
  assert.ok(levelChain.some((i) => i.insertText === 'Members'))
  assert.ok(levelChain.some((i) => i.insertText === 'AllMembers'))
  assert.ok(!levelChain.some((i) => i.insertText === '[Brand].Members'))

  const multiLevelChain = buildContextualCompletionItems([SAMPLE_CUBE], '[OrderDate].[Calendar].[Year].')
  assert.ok(multiLevelChain.some((i) => i.insertText === 'Members'))
  assert.ok(multiLevelChain.some((i) => i.insertText === 'CurrentMember'))

  const scopedMdx = [
    'WITH',
    '  MEMBER [Measures].[Custom Ratio] AS [Measures].[Units Ordered] / 2',
    '  SET [TopRegions] AS {[Warehouse].[Region].Members}',
    'SELECT {[Measures].',
    'FROM [Warehouse]',
  ].join('\n')
  const activeCube = extractActiveCubeFromMdx(scopedMdx, [SAMPLE_CUBE, SECOND_CUBE])
  assert.equal(activeCube?.name, 'Warehouse')
  const withDecl = extractWithDeclarations(scopedMdx)
  assert.deepEqual(withDecl, { measures: ['Custom Ratio'], sets: ['TopRegions'] })

  const scopedMeasures = buildContextualCompletionItems(
    [SAMPLE_CUBE, SECOND_CUBE],
    'SELECT {[Measures].',
    { fullText: scopedMdx },
  )
  assert.ok(scopedMeasures.some((i) => i.insertText === '[Custom Ratio]'))
  assert.ok(scopedMeasures.some((i) => i.insertText === '[Units Ordered]'))
  assert.ok(!scopedMeasures.some((i) => i.insertText === '[Unit Sales]'))

  const generalScoped = buildContextualCompletionItems([SAMPLE_CUBE, SECOND_CUBE], 'SELECT ', {
    fullText: scopedMdx,
  })
  assert.ok(generalScoped.some((i) => i.insertText === '[TopRegions]'))

  const orderFlags = buildContextualCompletionItems(
    [SAMPLE_CUBE],
    'Order({[Product].[Brand].Members}, [Measures].[Unit Sales], ',
  )
  assert.deepEqual(
    orderFlags.map((i) => i.label),
    ['DESC', 'ASC', 'BDESC', 'BASC'],
  )

  const countFlags = buildContextualCompletionItems(
    [SAMPLE_CUBE],
    'Count({[Product].[Brand].Members}, ',
  )
  assert.deepEqual(
    countFlags.map((i) => i.label),
    ['INCLUDEEMPTY', 'EXCLUDEEMPTY'],
  )

  const drillItems = buildContextualCompletionItems([SAMPLE_CUBE], 'DRILLTHROUGH ')
  assert.ok(drillItems.some((i) => i.label === 'MAXROWS'))

  const withProps = buildContextualCompletionItems(
    [SAMPLE_CUBE],
    'WITH MEMBER [Measures].[X] AS 1, ',
  )
  assert.ok(withProps.some((i) => i.label === 'FORMAT_STRING'))
})

test('getMdxSignatureHelp tracks active MDX function and nested argument index', () => {
  const sig0 = getMdxSignatureHelp('SELECT TopCount(')
  assert.equal(sig0?.functionName, 'TopCount')
  assert.equal(sig0?.activeParameter, 0)
  assert.equal(sig0?.parameters.length, 3)

  // Commas inside {[A], [B]} set literal must NOT increment function argument index
  const sigSetComma = getMdxSignatureHelp('SELECT TopCount({[Product].[Brand].Members, [Time].[Year].Members}')
  assert.equal(sigSetComma?.functionName, 'TopCount')
  assert.equal(sigSetComma?.activeParameter, 0)

  const sig2 = getMdxSignatureHelp('SELECT TopCount({[Product].[Brand].Members}, 10, ')
  assert.equal(sig2?.functionName, 'TopCount')
  assert.equal(sig2?.activeParameter, 2)

  // Nested function resolves innermost active call
  const nested = getMdxSignatureHelp('SELECT Filter(TopCount({[Product].[Brand].Members}, ')
  assert.equal(nested?.functionName, 'TopCount')
  assert.equal(nested?.activeParameter, 1)

  // Ignore strings/brackets with commas or parens
  const withBracketComma = getMdxSignatureHelp('SELECT IIf([Measures].[Unit, (Sales)] > 1, "yes, no", ')
  assert.equal(withBracketComma?.functionName, 'IIf')
  assert.equal(withBracketComma?.activeParameter, 2)
})

test('registerMdxLanguage configures Monarch grammar, themes, completion, and signature help providers', () => {
  const themes: Record<string, { base: string; rules: Array<{ token: string; foreground?: string }> }> = {}
  const captured: {
    monarchDef: { tokenizer?: Record<string, unknown[]> } | null
    completionProvider: {
      triggerCharacters?: string[]
      provideCompletionItems: (model: any, pos: any) => { suggestions: any[] }
    } | null
    signatureProvider: {
      signatureHelpTriggerCharacters?: string[]
      provideSignatureHelp: (model: any, pos: any) => { value: any } | null
    } | null
  } = {
    monarchDef: null,
    completionProvider: null,
    signatureProvider: null,
  }

  const fakeMonaco = {
    CompletionItemKind: undefined,
    languages: {
      CompletionItemKind: { Keyword: 17, Function: 1, Value: 13, Field: 3, Struct: 22 },
      CompletionItemInsertTextRule: { InsertAsSnippet: 4 },
      register() {},
      setLanguageConfiguration() {},
      setMonarchTokensProvider(_id: string, def: any) {
        captured.monarchDef = def
      },
      registerCompletionItemProvider(_id: string, provider: any) {
        captured.completionProvider = provider
        return { dispose() {} }
      },
      registerSignatureHelpProvider(_id: string, provider: any) {
        captured.signatureProvider = provider
        return { dispose() {} }
      },
      registerHoverProvider() {
        return { dispose() {} }
      },
      registerCodeActionProvider() {
        return { dispose() {} }
      },
    },
    editor: {
      defineTheme(name: string, def: any) {
        themes[name] = def
      },
    },
  } as unknown as Parameters<typeof registerMdxLanguage>[0]

  registerMdxLanguage(fakeMonaco, () => [SAMPLE_CUBE])

  assert.ok(themes['olap-mdx-light']?.rules.some((r) => r.token === 'type.cube'))
  assert.ok(themes['olap-mdx-dark']?.rules.some((r) => r.token === 'type.cube'))
  assert.ok(themes['olap-mdx-light']?.rules.some((r) => r.token === 'variable.other.measure'))
  assert.ok(Array.isArray(captured.monarchDef?.tokenizer?.root))
  assert.ok(Array.isArray(captured.monarchDef?.tokenizer?.fromTarget))

  const rootRules = captured.monarchDef!.tokenizer!.root as Array<[unknown, unknown]>
  const bracketIdx = rootRules.findIndex((r) => String(r[0]).includes('\\[(?:'))
  const fromIdx = rootRules.findIndex((r) => String(r[0]).includes('\\bFROM\\b'))
  assert.ok(bracketIdx >= 0 && fromIdx > bracketIdx, 'Bracket rule must precede FROM rule so [From] stays an identifier')

  assert.ok(captured.completionProvider?.triggerCharacters?.includes('['))
  assert.ok(captured.completionProvider?.triggerCharacters?.includes('.'))
  assert.ok(captured.signatureProvider?.signatureHelpTriggerCharacters?.includes('('))

  const mockDoc = 'SELECT {[Measures].[Un'
  const compResult = captured.completionProvider!.provideCompletionItems(
    {
      getLineContent: () => mockDoc,
      getValue: () => `${mockDoc}]}\nFROM [Sales]`,
      getValueInRange: () => mockDoc,
      getWordUntilPosition: (p: { column: number }) => ({
        word: 'Un',
        startColumn: mockDoc.lastIndexOf('Un') + 1,
        endColumn: p.column,
      }),
    },
    { lineNumber: 1, column: mockDoc.length + 1 },
  )
  const unitItem = compResult.suggestions.find((s) => s.insertText === '[Unit Sales]')
  assert.ok(unitItem)
  assert.equal(unitItem.range.startColumn, mockDoc.lastIndexOf('[') + 1)

  const sigDoc = 'SELECT TopCount({[Product].[Brand].Members}, 10, '
  const sigResult = captured.signatureProvider!.provideSignatureHelp(
    {
      getValueInRange: () => sigDoc,
    },
    { lineNumber: 1, column: sigDoc.length + 1 },
  )
  assert.equal(sigResult?.value.activeParameter, 2)
  assert.match(sigResult?.value.signatures[0].label, /^TopCount\(/)

  // Diagnostics cache set + clear does not throw and keeps cleanup safe
  setMdxDiagnosticsForUri('inmemory://query/tab-1.mdx', [])
  clearMdxDiagnosticsForUri('inmemory://query/tab-1.mdx')
  clearMdxDiagnosticsForUri('')

  // Enhanced Monarch property highlighting + multi-part FROM [Catalog].[Cube] support
  assert.ok(themes['olap-mdx-light']?.rules.some((r) => r.token === 'keyword.property'))
  assert.ok(themes['olap-mdx-dark']?.rules.some((r) => r.token === 'keyword.property'))
  const fromRules = captured.monarchDef!.tokenizer!.fromTarget as Array<[unknown, unknown]>
  assert.ok(
    fromRules.some((r) => String(r[0]).includes('(?=\\s*\\.)')),
    'fromTarget should support catalog-prefixed [Catalog].[Cube] targets',
  )
})

test('buildContextualCompletionItems covers CELL/DIMENSION PROPERTIES, axis transition, WHERE slicer, and root brackets', () => {
  const cellProps = buildContextualCompletionItems(
    [SAMPLE_CUBE],
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales] CELL PROPERTIES ',
  )
  assert.ok(cellProps.some((i) => i.label === 'FORMATTED_VALUE'))
  assert.ok(cellProps.some((i) => i.label === 'FORMAT_STRING'))

  const dimProps = buildContextualCompletionItems(
    [SAMPLE_CUBE],
    'SELECT {[Product].[Brand].Members} DIMENSION PROPERTIES ',
  )
  assert.ok(dimProps.some((i) => i.label === 'MEMBER_CAPTION'))
  assert.ok(dimProps.some((i) => i.label === 'PARENT_UNIQUE_NAME'))

  const axisTransition = buildContextualCompletionItems(
    [SAMPLE_CUBE],
    'SELECT {[Measures].[Unit Sales]} ',
  )
  assert.equal(axisTransition[0]?.label, 'ON COLUMNS')
  assert.ok(axisTransition.some((i) => i.label === 'ON ROWS'))
  assert.ok(axisTransition.some((i) => i.label === 'DIMENSION PROPERTIES'))

  const whereSlicer = buildContextualCompletionItems(
    [SAMPLE_CUBE],
    'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales] WHERE ',
    { fullText: 'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales] WHERE ' },
  )
  assert.ok(whereSlicer.some((i) => i.insertText === '[Product].[Brand]'))
  assert.ok(whereSlicer.some((i) => i.insertText === '[OrderDate].[Calendar].[Year]'))

  const rootBrackets = buildContextualCompletionItems([SAMPLE_CUBE], 'SELECT {[')
  assert.ok(rootBrackets.some((i) => i.insertText === '[Measures]'))
  assert.ok(rootBrackets.some((i) => i.insertText === '[Product]'))
  assert.ok(rootBrackets.some((i) => i.insertText === '[OrderDate]'))
})

test('getMdxHoverMarkdown resolves MDX functions, [Dimension], and [Dim].[Hierarchy] chains', () => {
  const fnLine = 'SELECT {[Measures].[Unit Sales]} ON COLUMNS, TopCount({[Product].[Brand].Members}, 5) ON ROWS FROM [Sales]'
  const fnHover = getMdxHoverMarkdown(fnLine, fnLine.indexOf('TopCount') + 2, [])
  assert.ok(fnHover?.includes('TopCount(set, count [, measure])'))

  const dimOnly = 'SELECT {[Product]} ON ROWS FROM [Sales]'
  const dimHover = getMdxHoverMarkdown(dimOnly, dimOnly.indexOf('Product') + 2, [SAMPLE_CUBE])
  assert.ok(dimHover?.includes('**Dimension:** `[Product]`'))
  assert.ok(dimHover?.includes('CategoryTree'))

  const hierLine = 'SELECT {[Product].[CategoryTree].[Category].Members} ON ROWS FROM [Sales]'
  const hierHover = getMdxHoverMarkdown(hierLine, hierLine.indexOf('CategoryTree') + 2, [SAMPLE_CUBE])
  assert.ok(hierHover?.includes('**Hierarchy:** `[Product].[CategoryTree]`'))
})

