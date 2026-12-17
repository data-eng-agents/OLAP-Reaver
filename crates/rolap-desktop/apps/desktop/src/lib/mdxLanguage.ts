/**
 * Pure MDX language helpers, snippet builders, syntax formatter/linter,
 * semantic autocompletion, and hover metadata specifications. Kept dependency-
 * free of `@/` aliases so `node --test` executes natively, while
 * `QueryEditor.vue` binds it to Monaco.
 */

export interface CubeLevelMeta {
  name: string
  column?: string | null
  time_part?: string | null
}

export interface CubeHierarchyMeta {
  name: string
  levels: CubeLevelMeta[]
}

export interface CubeBridgeJoinMeta {
  bridge_table: string
  bridge_fact_column: string
  bridge_dim_column: string
  dim_column: string
  weight_column?: string | null
}

export interface CubeAggregateTableMeta {
  table: string
  grain_dimensions: string[]
  measures: string[]
  measure_columns?: Record<string, string>
}

export interface CubeDimensionMeta {
  name: string
  table?: string | null
  ref?: string | null
  parent_dimension?: string | null
  is_calendar?: boolean
  py_day_column?: string | null
  join?: { fact_column?: string; dim_column?: string; relationship?: string } | null
  bridge?: CubeBridgeJoinMeta | null
  hierarchies: CubeHierarchyMeta[]
}

export interface CubeMeasureMeta {
  name: string
  column?: string | null
  aggregation?: string | null
  expression?: string | null
  format_string?: string | null
  folder?: string | null
  hidden?: boolean
  offset?: string | null
  offset_key?: string | null
  exclude_dimensions?: string[]
  semi_additive?: string | null
}

export interface CubeMeta {
  name: string
  description?: string | null
  datasource?: string | null
  fact_table?: string | null
  grain?: string | null
  final_required?: boolean
  aggregate_tables?: CubeAggregateTableMeta[]
  source_file?: string | null
  measures: CubeMeasureMeta[]
  dimensions: CubeDimensionMeta[]
}

export const MDX_CLAUSE_KEYWORDS = [
  'WITH',
  'MEMBER',
  'SET',
  'SELECT',
  'DRILLTHROUGH',
  'MAXROWS',
  'FROM',
  'WHERE',
  'ON',
  'AS',
  'DIMENSION',
  'CELL',
  'PROPERTIES',
  'HAVING',
] as const

export const MDX_AXIS_KEYWORDS = [
  'COLUMNS',
  'ROWS',
  'PAGES',
  'CHAPTERS',
  'SECTIONS',
  'AXIS',
  'NON',
  'EMPTY',
  'ASC',
  'DESC',
  'BASC',
  'BDESC',
  'FORMAT_STRING',
  'SOLVE_ORDER',
  'VISIBLE',
  'INCLUDEEMPTY',
  'EXCLUDEEMPTY',
  'ALL',
] as const

export const MDX_OPERATOR_KEYWORDS = [
  'AND',
  'OR',
  'NOT',
  'XOR',
  'IS',
  'NULL',
  'TRUE',
  'FALSE',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'CAST',
  'MATCHES',
] as const

export const MDX_KEYWORDS = [
  ...MDX_CLAUSE_KEYWORDS,
  ...MDX_AXIS_KEYWORDS,
  ...MDX_OPERATOR_KEYWORDS,
] as const

export const MDX_VALID_AXIS_NAMES = new Set([
  'COLUMNS',
  'ROWS',
  'PAGES',
  'CHAPTERS',
  'SECTIONS',
  '0',
  '1',
  '2',
  '3',
  '4',
])

export const MDX_MEMBER_PROPERTIES = [
  'Members',
  'AllMembers',
  'Children',
  'CurrentMember',
  'PrevMember',
  'NextMember',
  'Parent',
  'FirstChild',
  'LastChild',
  'FirstSibling',
  'LastSibling',
  'DefaultMember',
  'DataMember',
  'Level',
  'Hierarchy',
  'Dimension',
  'UniqueName',
  'Name',
  'Caption',
  'Properties',
  'MemberValue',
] as const

export const MDX_CELL_PROPERTIES = [
  'VALUE',
  'FORMATTED_VALUE',
  'FORMAT_STRING',
  'CELL_ORDINAL',
  'LANGUAGE',
  'BACK_COLOR',
  'FORE_COLOR',
  'FONT_FLAGS',
  'FONT_NAME',
  'FONT_SIZE',
] as const

export const MDX_DIMENSION_PROPERTIES = [
  'PARENT_UNIQUE_NAME',
  'MEMBER_CAPTION',
  'MEMBER_UNIQUE_NAME',
  'LEVEL_NUMBER',
  'LEVEL_UNIQUE_NAME',
  'CHILDREN_CARDINALITY',
  'KEY0',
  'MEMBER_NAME',
  'MEMBER_TYPE',
] as const

export const MDX_PROPERTY_KEYWORDS = Array.from(
  new Set([
    'FORMAT_STRING',
    'SOLVE_ORDER',
    'VISIBLE',
    ...MDX_CELL_PROPERTIES,
    ...MDX_DIMENSION_PROPERTIES,
  ]),
)

export const MDX_FUNCTIONS = [
  { name: 'CrossJoin', snippet: 'CrossJoin(${1:set1}, ${2:set2})', detail: 'Cartesian product of two sets' },
  { name: 'NonEmptyCrossJoin', snippet: 'NonEmptyCrossJoin(${1:set1}, ${2:set2})', detail: 'Cross join omitting empty cells' },
  { name: 'Filter', snippet: 'Filter(${1:set}, ${2:predicate})', detail: 'Filter set by comparison predicate' },
  { name: 'Order', snippet: 'Order(${1:set}, ${2:measure}, ${3:DESC})', detail: 'Sort tuples by measure' },
  { name: 'TopCount', snippet: 'TopCount(${1:set}, ${2:10}, ${3:measure})', detail: 'Return top N tuples by measure' },
  { name: 'BottomCount', snippet: 'BottomCount(${1:set}, ${2:10}, ${3:measure})', detail: 'Return bottom N tuples by measure' },
  { name: 'TopPercent', snippet: 'TopPercent(${1:set}, ${2:80}, ${3:measure})', detail: 'Top elements contributing N percent of total' },
  { name: 'BottomPercent', snippet: 'BottomPercent(${1:set}, ${2:20}, ${3:measure})', detail: 'Bottom elements contributing N percent of total' },
  { name: 'DrilldownLevel', snippet: 'DrilldownLevel(${1:set})', detail: 'Drill one level below each member' },
  { name: 'DrilldownMember', snippet: 'DrilldownMember(${1:set1}, ${2:set2})', detail: 'Drill members present in second set' },
  { name: 'DrillupLevel', snippet: 'DrillupLevel(${1:set})', detail: 'Drill up one level from members' },
  { name: 'Hierarchize', snippet: 'Hierarchize(${1:set})', detail: 'Order members hierarchically' },
  { name: 'AddCalculatedMembers', snippet: 'AddCalculatedMembers(${1:set})', detail: 'Include calculated members' },
  { name: 'StripCalculatedMembers', snippet: 'StripCalculatedMembers(${1:set})', detail: 'Remove calculated members from a set' },
  { name: 'NonEmpty', snippet: 'NonEmpty(${1:set}, ${2:measure})', detail: 'Filter out empty cells' },
  { name: 'Ytd', snippet: 'Ytd(${1:[Time].[Calendar].CurrentMember})', detail: 'Year-to-date sibling member set' },
  { name: 'Qtd', snippet: 'Qtd(${1:[Time].[Calendar].CurrentMember})', detail: 'Quarter-to-date sibling member set' },
  { name: 'Mtd', snippet: 'Mtd(${1:[Time].[Calendar].CurrentMember})', detail: 'Month-to-date sibling member set' },
  { name: 'Wtd', snippet: 'Wtd(${1:[Time].[Calendar].CurrentMember})', detail: 'Week-to-date sibling member set' },
  { name: 'PeriodsToDate', snippet: 'PeriodsToDate(${1:[Time].[Calendar].[Year]}, ${2:[Time].[Calendar].CurrentMember})', detail: 'Periods from start of level to member' },
  { name: 'ParallelPeriod', snippet: 'ParallelPeriod(${1:[Time].[Calendar].[Year]}, ${2:1}, ${3:[Time].[Calendar].CurrentMember})', detail: 'Prior period member at same relative position' },
  { name: 'LastPeriods', snippet: 'LastPeriods(${1:12}, ${2:[Time].[Calendar].CurrentMember})', detail: 'Set of N consecutive periods ending at member' },
  { name: 'OpeningPeriod', snippet: 'OpeningPeriod(${1:level}, ${2:member})', detail: 'First descendant member at level' },
  { name: 'ClosingPeriod', snippet: 'ClosingPeriod(${1:level}, ${2:member})', detail: 'Last descendant member at level' },
  { name: 'Descendants', snippet: 'Descendants(${1:member}, ${2:level})', detail: 'Descendants at a target level' },
  { name: 'Ancestors', snippet: 'Ancestors(${1:member}, ${2:level})', detail: 'Ancestors of a member at a level' },
  { name: 'Union', snippet: 'Union(${1:set1}, ${2:set2})', detail: 'Union of two MDX sets' },
  { name: 'Except', snippet: 'Except(${1:set1}, ${2:set2})', detail: 'Set difference (set1 minus set2)' },
  { name: 'Intersect', snippet: 'Intersect(${1:set1}, ${2:set2})', detail: 'Intersection of two MDX sets' },
  { name: 'Generate', snippet: 'Generate(${1:set1}, ${2:set_expr})', detail: 'Evaluate a set expression for each tuple in a set' },
  { name: 'Subset', snippet: 'Subset(${1:set}, ${2:0}, ${3:25})', detail: 'Return a slice of tuples from a set' },
  { name: 'Head', snippet: 'Head(${1:set}, ${2:10})', detail: 'First N tuples from a set' },
  { name: 'Tail', snippet: 'Tail(${1:set}, ${2:10})', detail: 'Last N tuples from a set' },
  { name: 'Aggregate', snippet: 'Aggregate(${1:set}, ${2:measure})', detail: 'Aggregate numeric expression over a set' },
  { name: 'Sum', snippet: 'Sum(${1:set}, ${2:numeric_expr})', detail: 'Sum numeric expression over a set' },
  { name: 'Avg', snippet: 'Avg(${1:set}, ${2:numeric_expr})', detail: 'Average numeric expression over a set' },
  { name: 'Min', snippet: 'Min(${1:set}, ${2:numeric_expr})', detail: 'Minimum numeric expression over a set' },
  { name: 'Max', snippet: 'Max(${1:set}, ${2:numeric_expr})', detail: 'Maximum numeric expression over a set' },
  { name: 'Count', snippet: 'Count(${1:set})', detail: 'Number of tuples or cells in a set' },
  { name: 'DistinctCount', snippet: 'DistinctCount(${1:set})', detail: 'Distinct count over a set' },
  { name: 'Rank', snippet: 'Rank(${1:tuple}, ${2:set}, ${3:numeric_expr})', detail: '1-based rank of a tuple inside a set' },
  { name: 'Exists', snippet: 'Exists(${1:set1}, ${2:set2})', detail: 'Tuples in set1 matching coordinates in set2' },
  { name: 'Existing', snippet: 'Existing ${1:set}', detail: 'Evaluate set within current evaluation context' },
  { name: 'StrToMember', snippet: 'StrToMember(${1:"[Product].[All]"})', detail: 'Convert MDX unique name string to member' },
  { name: 'StrToSet', snippet: 'StrToSet(${1:"{[Product].[Brand].Members}"})', detail: 'Convert MDX set string to set' },
  { name: 'IIf', snippet: 'IIf(${1:condition}, ${2:true_expr}, ${3:false_expr})', detail: 'Conditional scalar expression' },
  { name: 'IsEmpty', snippet: 'IsEmpty(${1:expr})', detail: 'True when tuple cell value is null' },
  { name: 'CoalesceEmpty', snippet: 'CoalesceEmpty(${1:expr}, ${2:0})', detail: 'Replace empty numeric cell with fallback' },
] as const

export interface MdxSnippetTemplate {
  id: string
  label: string
  description: string
  mdx: string
}

export const MDX_SNIPPETS: MdxSnippetTemplate[] = [
  {
    id: 'with-member',
    label: 'Calculated Member (WITH)',
    description: 'Define an ad-hoc ratio or variance measure in query scope',
    mdx: `WITH\n  MEMBER [Measures].[Custom Ratio] AS '[Measures].[Unit Sales] / 100', FORMAT_STRING = '0.00%'\nSELECT\n  {[Measures].[Unit Sales], [Measures].[Custom Ratio]} ON COLUMNS,\n  NON EMPTY {[Product].[Brand].Members} ON ROWS\nFROM [Sales]`,
  },
  {
    id: 'top-count',
    label: 'Top 10 Ranking',
    description: 'Rank top 10 members by measure using TopCount',
    mdx: `SELECT\n  {[Measures].[Unit Sales]} ON COLUMNS,\n  NON EMPTY TopCount({[Product].[Brand].Members}, 10, [Measures].[Unit Sales]) ON ROWS\nFROM [Sales]`,
  },
  {
    id: 'filter-predicate',
    label: 'Filtered Tuple Set',
    description: 'Push numeric threshold filter down via Filter()',
    mdx: `SELECT\n  {[Measures].[Unit Sales], [Measures].[Store Sales]} ON COLUMNS,\n  NON EMPTY Filter({[Product].[Brand].Members}, [Measures].[Unit Sales] > 100) ON ROWS\nFROM [Sales]`,
  },
  {
    id: 'crossjoin-2d',
    label: 'CrossJoin Matrix',
    description: 'Nest two hierarchy levels on rows with NON EMPTY',
    mdx: `SELECT\n  {[Measures].[Unit Sales]} ON COLUMNS,\n  NON EMPTY CrossJoin({[Product].[Brand].Members}, {[Time].[Year].Members}) ON ROWS\nFROM [Sales]`,
  },
  {
    id: 'drillthrough',
    label: 'Governed DRILLTHROUGH',
    description: 'Inspect underlying fact rows bounded by MAXROWS',
    mdx: `DRILLTHROUGH MAXROWS 250\nSELECT\n  {[Measures].[Unit Sales]} ON COLUMNS\nFROM [Sales]`,
  },
]

export interface SemanticCompletionItem {
  label: string
  insertText: string
  detail: string
  kind: 'keyword' | 'function' | 'cube' | 'measure' | 'level'
}

export interface MdxQuickFix {
  title: string
  replacement: string
  startLine: number
  startCol: number
  endLine: number
  endCol: number
}

export interface MdxDiagnostic {
  severity: 'error' | 'warning'
  message: string
  startLine: number
  startCol: number
  endLine: number
  endCol: number
  source?: 'syntax' | 'semantic' | 'server'
  code?: string
  quickFix?: MdxQuickFix
}

export function escapeMdxBracket(raw: string): string {
  return `[${raw.replace(/\]/g, ']]')}]`
}

export function formatMeasureMdx(measureName: string): string {
  return `[Measures].${escapeMdxBracket(measureName)}`
}

export function formatDimensionLevelMdx(
  dimensionName: string,
  hierarchyName: string | undefined,
  levelName: string,
): string {
  const dim = escapeMdxBracket(dimensionName)
  const level = escapeMdxBracket(levelName)
  if (
    hierarchyName &&
    hierarchyName.trim() !== '' &&
    hierarchyName.trim().toLowerCase() !== dimensionName.trim().toLowerCase()
  ) {
    return `${dim}.${escapeMdxBracket(hierarchyName)}.${level}.Members`
  }
  return `${dim}.${level}.Members`
}

export function formatCubeMdx(cubeName: string): string {
  return escapeMdxBracket(cubeName)
}

/** Generate a runnable starter MDX statement from a semantic cube definition. */
export function buildStarterMdxForCube(cube: CubeMeta): string {
  const measures = (cube.measures ?? [])
    .filter((m) => !m.hidden)
    .slice(0, 2)
    .map((m) => formatMeasureMdx(m.name))
  const fallbackMeasures =
    measures.length > 0 ? measures : (cube.measures ?? []).slice(0, 2).map((m) => formatMeasureMdx(m.name))
  const colExpr = fallbackMeasures.length > 0 ? `{${fallbackMeasures.join(', ')}}` : '{}'

  const firstDim = cube.dimensions?.[0]
  const firstHier = firstDim?.hierarchies?.[0]
  const firstLevel = firstHier?.levels?.[0]

  const cubeRef = formatCubeMdx(cube.name)
  if (firstDim && firstLevel) {
    const rowExpr = formatDimensionLevelMdx(firstDim.name, firstHier?.name, firstLevel.name)
    return [
      'SELECT',
      `  ${colExpr} ON COLUMNS,`,
      `  NON EMPTY {${rowExpr}} ON ROWS`,
      `FROM ${cubeRef}`,
    ].join('\n')
  }

  return ['SELECT', `  ${colExpr} ON COLUMNS`, `FROM ${cubeRef}`].join('\n')
}

export interface MdxWithDeclarations {
  measures: string[]
  sets: string[]
}

export interface MdxSignatureInfo {
  functionName: string
  label: string
  documentation: string
  parameters: Array<{ label: string }>
  activeParameter: number
}

/**
 * Scan an MDX document for query-scoped `WITH MEMBER [Measures].[X]` and
 * `WITH SET [Name]` declarations so autocomplete exposes user-defined symbols.
 */
export function extractWithDeclarations(mdx: string): MdxWithDeclarations {
  if (!mdx.trim()) return { measures: [], sets: [] }
  const { tokens } = lexMdx(mdx)
  const sig = tokens.filter((t) => t.type !== 'ws' && t.type !== 'comment')
  const measures: string[] = []
  const sets: string[] = []
  const seenM = new Set<string>()
  const seenS = new Set<string>()

  for (let i = 0; i < sig.length; i++) {
    const t = sig[i]
    if (t.type !== 'word') continue
    if (t.upper === 'SELECT' || t.upper === 'FROM') break
    if (t.upper === 'MEMBER') {
      if (
        sig[i + 1]?.type === 'bracket' &&
        unquoteBracket(sig[i + 1].value).toLowerCase() === 'measures' &&
        sig[i + 2]?.value === '.' &&
        sig[i + 3]?.type === 'bracket'
      ) {
        const name = unquoteBracket(sig[i + 3].value)
        const key = name.toLowerCase()
        if (name && !seenM.has(key)) {
          seenM.add(key)
          measures.push(name)
        }
      }
    } else if (t.upper === 'SET') {
      if (sig[i + 1]?.type === 'bracket') {
        const name = unquoteBracket(sig[i + 1].value)
        const key = name.toLowerCase()
        if (name && !seenS.has(key)) {
          seenS.add(key)
          sets.push(name)
        }
      }
    }
  }

  return { measures, sets }
}

/**
 * Resolve the cube referenced by `FROM [Cube]` (including innermost `FROM [Cube]`
 * in subselects) so semantic completions stay scoped to the active cube.
 */
export function extractActiveCubeFromMdx(mdx: string, cubes: CubeMeta[]): CubeMeta | null {
  if (!mdx.trim() || cubes.length === 0) return null
  const { tokens } = lexMdx(mdx)
  const sig = tokens.filter((t) => t.type !== 'ws' && t.type !== 'comment')

  for (let i = sig.length - 1; i >= 0; i--) {
    const t = sig[i]
    if (t.type === 'word' && t.upper === 'FROM') {
      const next = sig[i + 1]
      if (next && (next.type === 'bracket' || next.type === 'word')) {
        const raw = next.type === 'bracket' ? unquoteBracket(next.value) : next.value
        const matched = cubes.find((c) => c.name.toLowerCase() === raw.toLowerCase())
        if (matched) return matched
      }
    }
  }
  return null
}

/**
 * Compute the Monaco 1-based column replacement range so partial bracketed
 * tokens (`[Measures].[Un`, `FROM [Sal`) or dotted properties (`.Mem`) never
 * produce duplicate `[[` or `..` delimiters upon insertion.
 */
export function computeMdxReplaceRange(
  linePrefix: string,
  wordStartCol: number,
  cursorCol: number,
  insertText: string,
): { startColumn: number; endColumn: number } {
  const safeCursor = Math.max(1, cursorCol)
  const safeWordStart = Math.max(1, Math.min(wordStartCol, safeCursor))

  if (insertText.startsWith('[')) {
    const openBracket = linePrefix.match(/\[(?:[^\]]|\]\])*$/)
    if (openBracket && typeof openBracket.index === 'number') {
      return {
        startColumn: openBracket.index + 1,
        endColumn: safeCursor,
      }
    }
    return {
      startColumn: safeWordStart,
      endColumn: safeCursor,
    }
  }

  if (insertText.startsWith('.')) {
    const trailingDot = linePrefix.match(/\.[a-zA-Z_]*$/)
    if (trailingDot && typeof trailingDot.index === 'number') {
      return {
        startColumn: trailingDot.index + 1,
        endColumn: safeCursor,
      }
    }
  }

  return {
    startColumn: safeWordStart,
    endColumn: safeCursor,
  }
}

/**
 * Compute active MDX function signature and 0-based active argument index at
 * the end of `textBeforeCursor`, respecting strings, brackets, and nested calls.
 */
export function getMdxSignatureHelp(textBeforeCursor: string): MdxSignatureInfo | null {
  if (!textBeforeCursor) return null
  const fnDescMap = new Map<string, string>(
    MDX_FUNCTIONS.map((f) => [f.name.toUpperCase(), f.detail]),
  )

  type CallFrame = { fnName: string | null; commas: number; braceDepth: number }
  const stack: CallFrame[] = []
  let i = 0

  while (i < textBeforeCursor.length) {
    const ch = textBeforeCursor[i]
    const next = textBeforeCursor[i + 1]

    // Skip comments
    if ((ch === '-' && next === '-') || (ch === '/' && next === '/')) {
      while (i < textBeforeCursor.length && textBeforeCursor[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < textBeforeCursor.length && !(textBeforeCursor[i] === '*' && textBeforeCursor[i + 1] === '/')) {
        i += 1
      }
      i += 2
      continue
    }
    // Skip strings
    if (ch === "'" || ch === '"') {
      const quote = ch
      i += 1
      while (i < textBeforeCursor.length) {
        if (textBeforeCursor[i] === quote) {
          if (textBeforeCursor[i + 1] === quote) {
            i += 2
            continue
          }
          i += 1
          break
        }
        i += 1
      }
      continue
    }
    // Skip bracket identifiers `[...]`
    if (ch === '[') {
      i += 1
      while (i < textBeforeCursor.length) {
        if (textBeforeCursor[i] === ']' && textBeforeCursor[i + 1] === ']') {
          i += 2
          continue
        }
        if (textBeforeCursor[i] === ']') {
          i += 1
          break
        }
        if (textBeforeCursor[i] === '\n') break
        i += 1
      }
      continue
    }

    if (ch === '(') {
      // Look backwards over optional whitespace for function identifier
      let back = i - 1
      while (back >= 0 && /\s/.test(textBeforeCursor[back])) back -= 1
      let identStart = back
      while (identStart >= 0 && /[a-zA-Z0-9_]/.test(textBeforeCursor[identStart])) {
        identStart -= 1
      }
      const ident = textBeforeCursor.slice(identStart + 1, back + 1)
      const prevChar = identStart >= 0 ? textBeforeCursor[identStart] : ''
      const isValidFn = ident.length > 0 && prevChar !== '.' && prevChar !== ']'
      stack.push({
        fnName: isValidFn ? ident : null,
        commas: 0,
        braceDepth: 0,
      })
      i += 1
      continue
    }

    if (ch === ')') {
      if (stack.length > 0) stack.pop()
      i += 1
      continue
    }

    const top = stack[stack.length - 1]
    if (top) {
      if (ch === '{') top.braceDepth += 1
      else if (ch === '}') top.braceDepth = Math.max(0, top.braceDepth - 1)
      else if (ch === ',' && top.braceDepth === 0) top.commas += 1
    }
    i += 1
  }

  for (let idx = stack.length - 1; idx >= 0; idx--) {
    const frame = stack[idx]
    if (!frame.fnName) continue
    const upper = frame.fnName.toUpperCase()
    const arity = MDX_FUNCTION_ARITY[upper]
    const fnSpec = MDX_FUNCTIONS.find((f) => f.name.toUpperCase() === upper)
    const label = arity?.label ?? fnSpec?.snippet.replace(/\$\{\d+:([^}]+)\}/g, '$1')
    if (!label) continue

    const openIdx = label.indexOf('(')
    const closeIdx = label.lastIndexOf(')')
    const inner = openIdx >= 0 && closeIdx > openIdx ? label.slice(openIdx + 1, closeIdx) : ''
    const params = inner
      ? inner
          .split(',')
          .map((p) => p.replace(/^[\s[\]]+|[\s[\]]+$/g, '').trim())
          .filter(Boolean)
          .map((p) => ({ label: p }))
      : []

    const canonicalName = FUNCTION_CASE_MAP.get(upper) ?? fnSpec?.name ?? frame.fnName
    const activeParameter =
      params.length > 0 ? Math.min(frame.commas, params.length - 1) : 0

    return {
      functionName: canonicalName,
      label,
      documentation: fnDescMap.get(upper) ?? 'MDX function',
      parameters: params,
      activeParameter,
    }
  }

  return null
}

/** Gather autocomplete entries for Monaco from active semantic cubes. */
export function buildSemanticCompletionItems(
  cubes: CubeMeta[],
  options: { includeHidden?: boolean; withDeclarations?: MdxWithDeclarations } = {},
): SemanticCompletionItem[] {
  const includeHidden = options.includeHidden === true
  const items: SemanticCompletionItem[] = []
  const seen = new Set<string>()

  const pushUnique = (item: SemanticCompletionItem) => {
    const key = `${item.kind}:${item.insertText}`
    if (seen.has(key)) return
    seen.add(key)
    items.push(item)
  }

  for (const mName of options.withDeclarations?.measures ?? []) {
    const ref = formatMeasureMdx(mName)
    pushUnique({
      label: ref,
      insertText: ref,
      detail: 'Query-scoped WITH MEMBER',
      kind: 'measure',
    })
  }

  for (const sName of options.withDeclarations?.sets ?? []) {
    const ref = escapeMdxBracket(sName)
    pushUnique({
      label: ref,
      insertText: ref,
      detail: 'Query-scoped WITH SET',
      kind: 'level',
    })
  }

  for (const kw of MDX_KEYWORDS) {
    pushUnique({
      label: kw,
      insertText: kw,
      detail: 'MDX keyword',
      kind: 'keyword',
    })
  }

  for (const fn of MDX_FUNCTIONS) {
    pushUnique({
      label: fn.name,
      insertText: fn.snippet,
      detail: fn.detail,
      kind: 'function',
    })
  }

  for (const prop of MDX_MEMBER_PROPERTIES) {
    pushUnique({
      label: `.${prop}`,
      insertText: `.${prop}`,
      detail: 'MDX member / set property',
      kind: 'keyword',
    })
  }

  for (const cube of cubes) {
    pushUnique({
      label: formatCubeMdx(cube.name),
      insertText: formatCubeMdx(cube.name),
      detail: cube.fact_table ? `Cube · ${cube.fact_table}` : 'Cube',
      kind: 'cube',
    })

    for (const measure of cube.measures ?? []) {
      if (measure.hidden && !includeHidden) continue
      const ref = formatMeasureMdx(measure.name)
      const agg = measure.aggregation ? `${measure.aggregation}` : 'measure'
      const col = measure.column ? ` · ${measure.column}` : ''
      const folder = measure.folder ? ` · ${measure.folder}` : ''
      pushUnique({
        label: ref,
        insertText: ref,
        detail: `${cube.name} · ${agg}${col}${folder}`,
        kind: 'measure',
      })
    }

    for (const dim of cube.dimensions ?? []) {
      for (const hier of dim.hierarchies ?? []) {
        for (const level of hier.levels ?? []) {
          const ref = formatDimensionLevelMdx(dim.name, hier.name, level.name)
          const part = level.time_part ? ` (${level.time_part})` : ''
          pushUnique({
            label: ref,
            insertText: ref,
            detail: `${cube.name} · ${dim.name}${part}`,
            kind: 'level',
          })
        }
      }
    }
  }

  return items
}

/**
 * Context-aware MDX completions driven by cursor line prefix (and optional full
 * query text for `FROM [Cube]` scoping & `WITH MEMBER`/`WITH SET` symbols):
 * - After `[Measures].` -> prioritize cube + `WITH MEMBER` measures
 * - After `[Dimension].` / `[Dim].[Hier].` / `[Dim].[Level].` -> resolve child levels or member properties
 * - After `FROM ` -> suggest all loaded cubes
 * - After `ON ` -> suggest axis targets (`COLUMNS`, `ROWS`, ..., `AXIS(0)`)
 * - Inside `Order` / `Count` / `Union` / `Except` / `Intersect` optional flags -> suggest flag keywords
 * - Inside `DRILLTHROUGH ` -> suggest `MAXROWS` / `SELECT`
 */
export function buildContextualCompletionItems(
  cubes: CubeMeta[],
  linePrefix: string,
  options: { includeHidden?: boolean; fullText?: string; textBeforeCursor?: string } = {},
): SemanticCompletionItem[] {
  const includeHidden = options.includeHidden === true
  const trimmed = linePrefix.trimEnd()
  const withDecl = options.fullText ? extractWithDeclarations(options.fullText) : { measures: [], sets: [] }
  const activeCube = options.fullText ? extractActiveCubeFromMdx(options.fullText, cubes) : null
  const scopedCubes = activeCube ? [activeCube] : cubes

  // Context 1: multi-segment bracket chain ending in `.` (+ optional partial `[Name` or `Prop`)
  const chainMatch = trimmed.match(
    /((?:\[(?:[^\]]|\]\])+\]\s*\.\s*)+)(\[(?:[^\]]|\]\])*|[a-zA-Z_]\w*)?$/,
  )
  if (chainMatch && chainMatch[1]) {
    const segments = Array.from(chainMatch[1].matchAll(/\[((?:[^\]]|\]\])*)\]/g)).map((m) =>
      m[1].replace(/\]\]/g, ']'),
    )
    const headLower = (segments[0] ?? '').toLowerCase()

    // `[Measures].` or `[Measures].[partial`
    if (segments.length === 1 && headLower === 'measures') {
      const out: SemanticCompletionItem[] = []
      const seen = new Set<string>()
      for (const mName of withDecl.measures) {
        const bracket = escapeMdxBracket(mName)
        if (seen.has(bracket)) continue
        seen.add(bracket)
        out.push({
          label: `[Measures].${bracket}`,
          insertText: bracket,
          detail: 'Query-scoped WITH MEMBER',
          kind: 'measure',
        })
      }
      for (const cube of scopedCubes) {
        for (const m of cube.measures ?? []) {
          if (m.hidden && !includeHidden) continue
          const bracket = escapeMdxBracket(m.name)
          if (seen.has(bracket)) continue
          seen.add(bracket)
          out.push({
            label: `[Measures].${bracket}`,
            insertText: bracket,
            detail: `${cube.name} · ${m.aggregation ?? 'measure'}${m.column ? ` (${m.column})` : ''}`,
            kind: 'measure',
          })
        }
      }
      if (out.length > 0) return out
    }

    // `[Dim].`, `[Dim].[Hier].`, or `[Dim].[Hier].[Level].`
    if (segments.length >= 1 && headLower !== 'measures') {
      const out: SemanticCompletionItem[] = []
      const seen = new Set<string>()
      const pushOut = (item: SemanticCompletionItem) => {
        const k = `${item.kind}:${item.insertText}`
        if (seen.has(k)) return
        seen.add(k)
        out.push(item)
      }

      if (segments.length === 1) {
        for (const cube of scopedCubes) {
          const dim = cube.dimensions.find((d) => d.name.toLowerCase() === headLower)
          if (!dim) continue
          for (const hier of dim.hierarchies ?? []) {
            for (const lvl of hier.levels ?? []) {
              const isSameHier = hier.name.toLowerCase() === dim.name.toLowerCase()
              const tail = isSameHier
                ? `${escapeMdxBracket(lvl.name)}.Members`
                : `${escapeMdxBracket(hier.name)}.${escapeMdxBracket(lvl.name)}.Members`
              pushOut({
                label: `[${dim.name}].${tail}`,
                insertText: tail,
                detail: `${cube.name} · ${hier.name}${lvl.column ? ` (${lvl.column})` : ''}`,
                kind: 'level',
              })
            }
          }
        }
      } else if (segments.length === 2) {
        const secondLower = segments[1].toLowerCase()
        for (const cube of scopedCubes) {
          const dim = cube.dimensions.find((d) => d.name.toLowerCase() === headLower)
          if (!dim) continue
          const matchedHier = (dim.hierarchies ?? []).find(
            (h) => h.name.toLowerCase() === secondLower,
          )
          const matchesLevelOnly = (dim.hierarchies ?? []).some((h) =>
            h.levels.some((l) => l.name.toLowerCase() === secondLower),
          )
          if (matchedHier && !matchesLevelOnly) {
            for (const lvl of matchedHier.levels ?? []) {
              const tail = `${escapeMdxBracket(lvl.name)}.Members`
              pushOut({
                label: `[${dim.name}].[${matchedHier.name}].${tail}`,
                insertText: tail,
                detail: `${cube.name} · ${matchedHier.name}${lvl.column ? ` (${lvl.column})` : ''}`,
                kind: 'level',
              })
            }
          }
        }
      }

      for (const prop of MDX_MEMBER_PROPERTIES) {
        pushOut({
          label: prop,
          insertText: prop,
          detail: 'MDX member / set property',
          kind: 'keyword',
        })
      }
      if (out.length > 0) return out
    }
  }

  // Context 2: after `FROM`
  if (/\bFROM\s+(?:\[(?:[^\]]|\]\])*|[a-zA-Z_][\w]*)?$/i.test(linePrefix)) {
    const cubeItems: SemanticCompletionItem[] = cubes.map((cube) => ({
      label: formatCubeMdx(cube.name),
      insertText: formatCubeMdx(cube.name),
      detail: cube.fact_table ? `Cube · ${cube.fact_table}` : 'Cube',
      kind: 'cube',
    }))
    if (cubeItems.length > 0) return cubeItems
  }

  // Context 3: after `ON`
  if (/\bON\s+[a-zA-Z]*$/i.test(linePrefix)) {
    return (['COLUMNS', 'ROWS', 'PAGES', 'CHAPTERS', 'SECTIONS', 'AXIS(0)', 'AXIS(1)'] as const).map(
      (axis) => ({
        label: axis,
        insertText: axis,
        detail: 'MDX query axis target',
        kind: 'keyword',
      }),
    )
  }

  // Context 4: after `DRILLTHROUGH `
  if (/\bDRILLTHROUGH\s+[a-zA-Z]*$/i.test(linePrefix)) {
    return [
      { label: 'MAXROWS', insertText: 'MAXROWS ${1:250}\nSELECT ', detail: 'Bound drillthrough row count', kind: 'keyword' },
      { label: 'SELECT', insertText: 'SELECT ', detail: 'Drillthrough inner SELECT clause', kind: 'keyword' },
    ]
  }

  // Context 4b: CELL PROPERTIES / DIMENSION PROPERTIES clause attributes
  const beforeCursor = options.textBeforeCursor ?? linePrefix
  if (/\bCELL\s+PROPERTIES\s+(?:[a-zA-Z0-9_]+\s*,\s*)*[a-zA-Z0-9_]*$/i.test(beforeCursor)) {
    return MDX_CELL_PROPERTIES.map((prop) => ({
      label: prop,
      insertText: prop,
      detail: 'MDX intrinsic cell property',
      kind: 'keyword' as const,
    }))
  }
  if (/\bDIMENSION\s+PROPERTIES\s+(?:[a-zA-Z0-9_]+\s*,\s*)*[a-zA-Z0-9_]*$/i.test(beforeCursor)) {
    return MDX_DIMENSION_PROPERTIES.map((prop) => ({
      label: prop,
      insertText: prop,
      detail: 'MDX intrinsic dimension member property',
      kind: 'keyword' as const,
    }))
  }

  // Context 5: WITH MEMBER trailing property list (FORMAT_STRING / SOLVE_ORDER / VISIBLE)
  if (/\bWITH\b[\s\S]*\bMEMBER\b[\s\S]*\bAS\b[\s\S]*,\s*[a-zA-Z_]*$/i.test(linePrefix)) {
    return [
      { label: 'FORMAT_STRING', insertText: "FORMAT_STRING = '#,##0.00'", detail: 'Cell display format mask', kind: 'keyword' },
      { label: 'SOLVE_ORDER', insertText: 'SOLVE_ORDER = 1', detail: 'Calculated member evaluation precedence', kind: 'keyword' },
      { label: 'VISIBLE', insertText: 'VISIBLE = 1', detail: 'Calculated member metadata visibility', kind: 'keyword' },
    ]
  }

  // Context 6: Function-argument flag completions (`Order`, `Count`, `Union`/`Except`/`Intersect`)
  const sig = getMdxSignatureHelp(beforeCursor)
  if (sig) {
    const fnUpper = sig.functionName.toUpperCase()
    if (fnUpper === 'ORDER' && sig.activeParameter === 2) {
      return (['DESC', 'ASC', 'BDESC', 'BASC'] as const).map((flag) => ({
        label: flag,
        insertText: flag,
        detail: `Order direction (${flag.startsWith('B') ? 'break hierarchy' : 'preserve hierarchy'})`,
        kind: 'keyword',
      }))
    }
    if (fnUpper === 'COUNT' && sig.activeParameter === 1) {
      return (['INCLUDEEMPTY', 'EXCLUDEEMPTY'] as const).map((flag) => ({
        label: flag,
        insertText: flag,
        detail: 'Count empty-cell handling flag',
        kind: 'keyword',
      }))
    }
    if (
      (fnUpper === 'UNION' || fnUpper === 'EXCEPT' || fnUpper === 'INTERSECT' || fnUpper === 'GENERATE') &&
      sig.activeParameter === 2
    ) {
      return [
        { label: 'ALL', insertText: 'ALL', detail: 'Retain duplicate tuples in set result', kind: 'keyword' },
      ]
    }
  }

  // Context 7: After axis set `}` or `)` inside SELECT (before `ON` / `FROM` / `WHERE`)
  if (
    /(?:[})])\s+[a-zA-Z]*$/.test(linePrefix) &&
    !/\bON\s+[a-zA-Z]*$/i.test(linePrefix) &&
    !/\b(?:FROM|WHERE)\b/i.test(beforeCursor)
  ) {
    return [
      { label: 'ON COLUMNS', insertText: 'ON COLUMNS', detail: 'Bind expression to axis 0 (columns)', kind: 'keyword' },
      { label: 'ON ROWS', insertText: 'ON ROWS', detail: 'Bind expression to axis 1 (rows)', kind: 'keyword' },
      { label: 'HAVING', insertText: 'HAVING ', detail: 'Filter non-empty axis tuples', kind: 'keyword' },
      { label: 'DIMENSION PROPERTIES', insertText: 'DIMENSION PROPERTIES ', detail: 'Request intrinsic member properties', kind: 'keyword' },
      ...buildSemanticCompletionItems(scopedCubes, {
        includeHidden,
        withDeclarations: withDecl,
      }),
    ]
  }

  // Context 8: Inside `WHERE` slicer clause (scope to active cube dimensions/measures + tuple wrapper)
  if (/\bWHERE\b(?![\s\S]*\bCELL\b)/i.test(beforeCursor)) {
    if (/\bWHERE\s*$/i.test(linePrefix)) {
      const slicerItems: SemanticCompletionItem[] = [
        { label: '( ... )', insertText: '(${1:[Measures].[Unit Sales]})', detail: 'Tuple slicer expression', kind: 'keyword' },
      ]
      for (const cube of scopedCubes) {
        for (const dim of cube.dimensions ?? []) {
          const firstHier = dim.hierarchies?.[0]
          const firstLvl = firstHier?.levels?.[0]
          if (firstLvl) {
            const ref = formatDimensionLevelMdx(dim.name, firstHier?.name, firstLvl.name).replace(/\.Members$/, '')
            slicerItems.push({
              label: ref,
              insertText: ref,
              detail: `${cube.name} · Slicer dimension (${dim.name})`,
              kind: 'level',
            })
          }
        }
        for (const m of cube.measures ?? []) {
          if (m.hidden && !includeHidden) continue
          const mRef = formatMeasureMdx(m.name)
          slicerItems.push({
            label: mRef,
            insertText: mRef,
            detail: `${cube.name} · Slicer measure`,
            kind: 'measure',
          })
        }
      }
      if (slicerItems.length > 1) return slicerItems
    }
  }

  // Context 9: Opening `[` at root identifier position (suggest `[Measures]`, `[Dimension]`, WITH sets)
  if (/(?:^|[\s{(,])\[(?:[^\].\]]|\]\])*$/.test(linePrefix)) {
    const roots: SemanticCompletionItem[] = [
      { label: '[Measures]', insertText: '[Measures]', detail: 'Cube measures hierarchy', kind: 'measure' },
    ]
    const seen = new Set<string>(['[Measures]'])
    for (const sName of withDecl.sets) {
      const b = escapeMdxBracket(sName)
      if (seen.has(b)) continue
      seen.add(b)
      roots.push({ label: b, insertText: b, detail: 'Query-scoped WITH SET', kind: 'level' })
    }
    for (const cube of scopedCubes) {
      for (const dim of cube.dimensions ?? []) {
        const b = escapeMdxBracket(dim.name)
        if (seen.has(b)) continue
        seen.add(b)
        roots.push({
          label: b,
          insertText: b,
          detail: `${cube.name} · Dimension (${dim.hierarchies.length} ${dim.hierarchies.length === 1 ? 'hierarchy' : 'hierarchies'})`,
          kind: 'level',
        })
      }
    }
    if (roots.length > 1) return roots
  }

  return buildSemanticCompletionItems(scopedCubes, {
    includeHidden,
    withDeclarations: withDecl,
  })
}

interface MdxLexToken {
  type: 'comment' | 'bracket' | 'string' | 'word' | 'number' | 'punct' | 'op' | 'ws'
  value: string
  upper: string
  line: number
  col: number
}

const KEYWORD_SET = new Set<string>(MDX_KEYWORDS)
const FUNCTION_CASE_MAP = new Map<string, string>(
  MDX_FUNCTIONS.map((f) => [f.name.toUpperCase(), f.name]),
)

function unquoteBracket(raw: string): string {
  return raw.slice(1, -1).replace(/\]\]/g, ']')
}

function lexMdx(input: string): {
  tokens: MdxLexToken[]
  diagnostics: MdxDiagnostic[]
} {
  const tokens: MdxLexToken[] = []
  const diagnostics: MdxDiagnostic[] = []
  let i = 0
  let line = 1
  let col = 1

  const advance = (ch: string) => {
    if (ch === '\n') {
      line += 1
      col = 1
    } else {
      col += 1
    }
  }

  while (i < input.length) {
    const ch = input[i]
    const next = input[i + 1]

    if (/\s/.test(ch)) {
      const startLine = line
      const startCol = col
      let ws = ''
      while (i < input.length && /\s/.test(input[i])) {
        ws += input[i]
        advance(input[i])
        i += 1
      }
      tokens.push({ type: 'ws', value: ws, upper: ws, line: startLine, col: startCol })
      continue
    }

    // Line comments -- or //
    if ((ch === '-' && next === '-') || (ch === '/' && next === '/')) {
      const startLine = line
      const startCol = col
      let text = ''
      while (i < input.length && input[i] !== '\n') {
        text += input[i]
        advance(input[i])
        i += 1
      }
      tokens.push({ type: 'comment', value: text, upper: text, line: startLine, col: startCol })
      continue
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      const startLine = line
      const startCol = col
      let text = '/*'
      advance('/')
      advance('*')
      i += 2
      let closed = false
      while (i < input.length) {
        if (input[i] === '*' && input[i + 1] === '/') {
          text += '*/'
          advance('*')
          advance('/')
          i += 2
          closed = true
          break
        }
        text += input[i]
        advance(input[i])
        i += 1
      }
      if (!closed) {
        diagnostics.push({
          severity: 'error',
          source: 'syntax',
          code: 'UNCLOSED_COMMENT',
          message: 'Unclosed block comment /* ... */',
          startLine,
          startCol,
          endLine: line,
          endCol: col,
        })
      }
      tokens.push({ type: 'comment', value: text, upper: text, line: startLine, col: startCol })
      continue
    }

    // Bracketed identifier [Measures].[Unit Sales] (handles escaped ]])
    if (ch === '[') {
      const startLine = line
      const startCol = col
      let text = '['
      advance('[')
      i += 1
      let closed = false
      while (i < input.length) {
        const cur = input[i]
        if (cur === '\n' || cur === '[') {
          break
        }
        if (cur === ']' && input[i + 1] === ']') {
          text += ']]'
          advance(']')
          advance(']')
          i += 2
          continue
        }
        text += cur
        advance(cur)
        i += 1
        if (cur === ']') {
          closed = true
          break
        }
      }
      if (!closed) {
        diagnostics.push({
          severity: 'error',
          source: 'syntax',
          code: 'UNCLOSED_BRACKET',
          message: `Unclosed MDX bracket identifier starting at line ${startLine}:${startCol}`,
          startLine,
          startCol,
          endLine: line,
          endCol: col,
        })
      } else if (text === '[]') {
        diagnostics.push({
          severity: 'error',
          source: 'syntax',
          code: 'EMPTY_BRACKET',
          message: 'Empty bracket identifier [] is not valid MDX',
          startLine,
          startCol,
          endLine: line,
          endCol: col,
        })
      }
      tokens.push({ type: 'bracket', value: text, upper: text.toUpperCase(), line: startLine, col: startCol })
      continue
    }

    // Stray closing bracket
    if (ch === ']') {
      const startLine = line
      const startCol = col
      advance(']')
      i += 1
      diagnostics.push({
        severity: 'error',
        source: 'syntax',
        code: 'STRAY_BRACKET',
        message: 'Unexpected closing bracket ]',
        startLine,
        startCol,
        endLine: line,
        endCol: col,
      })
      tokens.push({ type: 'punct', value: ']', upper: ']', line: startLine, col: startCol })
      continue
    }

    // String literals '...' or "..."
    if (ch === "'" || ch === '"') {
      const quote = ch
      const startLine = line
      const startCol = col
      let text = quote
      advance(quote)
      i += 1
      let closed = false
      while (i < input.length) {
        const cur = input[i]
        if (cur === quote && input[i + 1] === quote) {
          text += cur + cur
          advance(cur)
          advance(cur)
          i += 2
          continue
        }
        text += cur
        advance(cur)
        i += 1
        if (cur === quote) {
          closed = true
          break
        }
      }
      if (!closed) {
        diagnostics.push({
          severity: 'error',
          source: 'syntax',
          code: 'UNCLOSED_STRING',
          message: `Unclosed string literal (${quote})`,
          startLine,
          startCol,
          endLine: line,
          endCol: col,
        })
      }
      tokens.push({ type: 'string', value: text, upper: text, line: startLine, col: startCol })
      continue
    }

    // Numeric literal (supports scientific notation 1.5e-3)
    if (/\d/.test(ch)) {
      const startLine = line
      const startCol = col
      let num = ''
      while (i < input.length && /[\d.]/.test(input[i])) {
        num += input[i]
        advance(input[i])
        i += 1
      }
      if (i < input.length && (input[i] === 'e' || input[i] === 'E')) {
        num += input[i]
        advance(input[i])
        i += 1
        if (i < input.length && (input[i] === '+' || input[i] === '-')) {
          num += input[i]
          advance(input[i])
          i += 1
        }
        while (i < input.length && /\d/.test(input[i])) {
          num += input[i]
          advance(input[i])
          i += 1
        }
      }
      tokens.push({ type: 'number', value: num, upper: num, line: startLine, col: startCol })
      continue
    }

    // Identifier / keyword
    if (/[a-zA-Z_]/.test(ch)) {
      const startLine = line
      const startCol = col
      let word = ''
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        word += input[i]
        advance(input[i])
        i += 1
      }
      tokens.push({ type: 'word', value: word, upper: word.toUpperCase(), line: startLine, col: startCol })
      continue
    }

    // Multi-char operators: <>, <=, >=, :=, ::
    if (
      (ch === '<' && (next === '>' || next === '=')) ||
      (ch === '>' && next === '=') ||
      (ch === ':' && (next === '=' || next === ':'))
    ) {
      const startLine = line
      const startCol = col
      const op = ch + next
      advance(ch)
      advance(next)
      i += 2
      tokens.push({ type: 'op', value: op, upper: op, line: startLine, col: startCol })
      continue
    }

    if ('{}(),.;:'.includes(ch)) {
      const startLine = line
      const startCol = col
      advance(ch)
      i += 1
      tokens.push({ type: 'punct', value: ch, upper: ch, line: startLine, col: startCol })
      continue
    }

    const startLine = line
    const startCol = col
    advance(ch)
    i += 1
    tokens.push({ type: 'op', value: ch, upper: ch, line: startLine, col: startCol })
  }

  return { tokens, diagnostics }
}

/**
 * Deterministic MDX formatter for the Query Console toolbar (`Format MDX` / Ctrl+Shift+F).
 * Uppercases canonical MDX keywords, normalizes whitespace, and indents SELECT axes.
 */
export function formatMdx(mdx: string): string {
  if (!mdx.trim()) return mdx
  const { tokens } = lexMdx(mdx)
  const sig = tokens.filter((t) => t.type !== 'ws')
  if (sig.length === 0) return ''

  const out: string[] = []
  let braceDepth = 0
  let parenDepth = 0
  let inSelectAxes = false

  const emitNewline = (indentSpaces = 0) => {
    while (out.length > 0 && out[out.length - 1] === ' ') out.pop()
    if (out.length > 0 && !out[out.length - 1].endsWith('\n')) {
      out.push('\n')
    }
    if (indentSpaces > 0) out.push(' '.repeat(indentSpaces))
  }

  const pushSpace = () => {
    if (out.length === 0) return
    const last = out[out.length - 1]
    if (/\s$/.test(last) || last === '(' || last === '{' || last === '.') return
    out.push(' ')
  }

  for (let idx = 0; idx < sig.length; idx++) {
    const t = sig[idx]
    const prev = sig[idx - 1]
    const next = sig[idx + 1]

    if (t.type === 'comment') {
      if (prev && prev.line === t.line) pushSpace()
      else if (prev) emitNewline(inSelectAxes && parenDepth === 0 ? 2 : 0)
      out.push(t.value)
      emitNewline(inSelectAxes && parenDepth === 0 ? 2 : 0)
      continue
    }

    if (t.type === 'punct') {
      if (t.value === '{') {
        if (prev && prev.type !== 'punct') pushSpace()
        out.push('{')
        braceDepth += 1
        continue
      }
      if (t.value === '}') {
        braceDepth = Math.max(0, braceDepth - 1)
        out.push('}')
        continue
      }
      if (t.value === '(') {
        if (
          prev &&
          (prev.type !== 'word' || KEYWORD_SET.has(prev.upper)) &&
          prev.value !== '(' &&
          prev.value !== '.'
        ) {
          pushSpace()
        }
        out.push('(')
        parenDepth += 1
        continue
      }
      if (t.value === ')') {
        parenDepth = Math.max(0, parenDepth - 1)
        out.push(')')
        continue
      }
      if (t.value === '.') {
        out.push('.')
        continue
      }
      if (t.value === ',') {
        out.push(',')
        if (inSelectAxes && parenDepth === 0 && braceDepth === 0) {
          emitNewline(2)
        } else {
          out.push(' ')
        }
        continue
      }
      out.push(t.value)
      continue
    }

    // Clause breaks at depth 0
    if (parenDepth === 0 && braceDepth === 0 && t.type === 'word') {
      if (t.upper === 'WITH') {
        emitNewline(0)
        out.push('WITH')
        inSelectAxes = false
        continue
      }
      if (t.upper === 'MEMBER' || t.upper === 'SET') {
        emitNewline(2)
        out.push(t.upper)
        continue
      }
      if (t.upper === 'DRILLTHROUGH') {
        emitNewline(0)
        out.push('DRILLTHROUGH')
        inSelectAxes = false
        continue
      }
      if (t.upper === 'SELECT') {
        emitNewline(0)
        out.push('SELECT')
        inSelectAxes = true
        emitNewline(2)
        continue
      }
      if (t.upper === 'FROM') {
        inSelectAxes = false
        emitNewline(0)
        out.push('FROM')
        continue
      }
      if (t.upper === 'WHERE') {
        inSelectAxes = false
        emitNewline(0)
        out.push('WHERE')
        continue
      }
    }

    pushSpace()

    if (t.type === 'word') {
      if (prev?.value === '.') {
        const matchProp = MDX_MEMBER_PROPERTIES.find((p) => p.toUpperCase() === t.upper)
        out.push(matchProp ?? t.value)
      } else if (next?.value === '(' && FUNCTION_CASE_MAP.has(t.upper)) {
        out.push(FUNCTION_CASE_MAP.get(t.upper)!)
      } else if (KEYWORD_SET.has(t.upper)) {
        out.push(t.upper)
      } else {
        out.push(t.value)
      }
    } else {
      out.push(t.value)
    }
  }

  return out
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const MDX_FUNCTION_ARITY: Record<string, { min: number; max: number; label: string }> = {
  FILTER: { min: 2, max: 2, label: 'Filter(set, predicate)' },
  TOPCOUNT: { min: 2, max: 3, label: 'TopCount(set, count [, measure])' },
  BOTTOMCOUNT: { min: 2, max: 3, label: 'BottomCount(set, count [, measure])' },
  TOPPERCENT: { min: 3, max: 3, label: 'TopPercent(set, percentage, measure)' },
  BOTTOMPERCENT: { min: 3, max: 3, label: 'BottomPercent(set, percentage, measure)' },
  ORDER: { min: 2, max: 3, label: 'Order(set, expr [, ASC|DESC|BASC|BDESC])' },
  CROSSJOIN: { min: 2, max: 99, label: 'CrossJoin(set1, set2, ...)' },
  NONEMPTYCROSSJOIN: { min: 2, max: 99, label: 'NonEmptyCrossJoin(set1, set2, ...)' },
  NONEMPTY: { min: 1, max: 2, label: 'NonEmpty(set [, set2])' },
  YTD: { min: 0, max: 1, label: 'Ytd([member])' },
  QTD: { min: 0, max: 1, label: 'Qtd([member])' },
  MTD: { min: 0, max: 1, label: 'Mtd([member])' },
  WTD: { min: 0, max: 1, label: 'Wtd([member])' },
  PERIODSTODATE: { min: 0, max: 2, label: 'PeriodsToDate([level [, member]])' },
  PARALLELPERIOD: { min: 0, max: 3, label: 'ParallelPeriod([level [, index [, member]]])' },
  LASTPERIODS: { min: 1, max: 2, label: 'LastPeriods(index [, member])' },
  SUBSET: { min: 2, max: 3, label: 'Subset(set, start [, count])' },
  HEAD: { min: 1, max: 2, label: 'Head(set [, count])' },
  TAIL: { min: 1, max: 2, label: 'Tail(set [, count])' },
  IIF: { min: 3, max: 3, label: 'IIf(condition, true_expr, false_expr)' },
  ISEMPTY: { min: 1, max: 1, label: 'IsEmpty(expr)' },
  COALESCEEMPTY: { min: 2, max: 99, label: 'CoalesceEmpty(expr1, expr2, ...)' },
  DISTINCTCOUNT: { min: 1, max: 1, label: 'DistinctCount(set)' },
  COUNT: { min: 1, max: 2, label: 'Count(set [, INCLUDEEMPTY|EXCLUDEEMPTY])' },
  AGGREGATE: { min: 1, max: 2, label: 'Aggregate(set [, numeric_expr])' },
  SUM: { min: 1, max: 2, label: 'Sum(set [, numeric_expr])' },
  AVG: { min: 1, max: 2, label: 'Avg(set [, numeric_expr])' },
  MIN: { min: 1, max: 2, label: 'Min(set [, numeric_expr])' },
  MAX: { min: 1, max: 2, label: 'Max(set [, numeric_expr])' },
  RANK: { min: 2, max: 3, label: 'Rank(tuple, set [, numeric_expr])' },
  EXCEPT: { min: 2, max: 3, label: 'Except(set1, set2 [, ALL])' },
  INTERSECT: { min: 2, max: 3, label: 'Intersect(set1, set2 [, ALL])' },
  UNION: { min: 2, max: 99, label: 'Union(set1, set2, ...)' },
  DRILLDOWNLEVEL: { min: 1, max: 3, label: 'DrilldownLevel(set [, level [, index]])' },
  DRILLUPLEVEL: { min: 1, max: 2, label: 'DrillupLevel(set [, level])' },
  GENERATE: { min: 2, max: 3, label: 'Generate(set1, set_expr [, ALL])' },
}

const AXIS_INDEX_TO_NAME: Record<number, string> = {
  0: 'COLUMNS',
  1: 'ROWS',
  2: 'PAGES',
  3: 'CHAPTERS',
  4: 'SECTIONS',
}

const AXIS_NAME_TO_INDEX: Record<string, number> = {
  COLUMNS: 0,
  ROWS: 1,
  PAGES: 2,
  CHAPTERS: 3,
  SECTIONS: 4,
}

function levenshtein(a: string, b: string): number {
  const al = a.length
  const bl = b.length
  if (al === 0) return bl
  if (bl === 0) return al
  const dp: number[] = Array.from({ length: bl + 1 }, (_, i) => i)
  for (let i = 1; i <= al; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= bl; j++) {
      const tmp = dp[j]
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
      prev = tmp
    }
  }
  return dp[bl]
}

function findClosestCandidate(needle: string, candidates: string[]): string | null {
  const target = needle.trim().toLowerCase()
  if (!target || candidates.length === 0) return null
  let best: string | null = null
  let bestDist = Infinity
  for (const cand of candidates) {
    const dist = levenshtein(target, cand.toLowerCase())
    if (dist < bestDist) {
      bestDist = dist
      best = cand
    }
  }
  if (!best) return null
  const threshold = Math.max(2, Math.floor(Math.max(target.length, best.length) / 2))
  return bestDist <= threshold ? best : null
}

/**
 * Client-side syntax and semantic pre-flight checker for MDX statements,
 * producing Monaco markers + diagnostics list items + actionable Quick Fixes.
 */
export function validateMdxSyntax(mdx: string, cubes: CubeMeta[] = []): MdxDiagnostic[] {
  if (!mdx.trim()) return []
  const { tokens, diagnostics } = lexMdx(mdx)
  const sig = tokens.filter((t) => t.type !== 'ws' && t.type !== 'comment')
  if (sig.length === 0) return diagnostics

  // 1. Delimiter matching for {} and (), double dots, consecutive operators, empty set / trailing comma checks
  const stack: Array<{ ch: '{' | '('; line: number; col: number }> = []
  const STRICT_BINARY_OPS = new Set(['*', '/', '=', '<', '>', '<=', '>=', '<>', ':='])
  for (let i = 0; i < sig.length; i++) {
    const t = sig[i]
    const prev = sig[i - 1]
    const next = sig[i + 1]

    if (t.type === 'punct' && t.value === '.' && next?.type === 'punct' && next.value === '.') {
      diagnostics.push({
        severity: 'error',
        source: 'syntax',
        code: 'DOUBLE_DOT',
        message: "Unexpected '..' in MDX identifier path",
        startLine: t.line,
        startCol: t.col,
        endLine: next.line,
        endCol: next.col + 1,
        quickFix: {
          title: "Replace '..' with '.'",
          replacement: '.',
          startLine: t.line,
          startCol: t.col,
          endLine: next.line,
          endCol: next.col + 1,
        },
      })
    }

    if (t.type === 'op' && prev?.type === 'op' && STRICT_BINARY_OPS.has(t.value)) {
      diagnostics.push({
        severity: 'error',
        source: 'syntax',
        code: 'CONSECUTIVE_OPERATOR',
        message: `Unexpected consecutive operator '${prev.value} ${t.value}'`,
        startLine: prev.line,
        startCol: prev.col,
        endLine: t.line,
        endCol: t.col + t.value.length,
      })
    }

    if (t.type !== 'punct') continue

    if (t.value === ',' && next) {
      if (
        next.value === '}' ||
        next.value === ')' ||
        (next.type === 'word' &&
          (next.upper === 'FROM' || next.upper === 'WHERE' || next.upper === 'ON'))
      ) {
        diagnostics.push({
          severity: 'error',
          source: 'syntax',
          code: 'TRAILING_COMMA',
          message: `Trailing comma before '${next.value}'`,
          startLine: t.line,
          startCol: t.col,
          endLine: t.line,
          endCol: t.col + 1,
        })
      }
    }

    if (t.value === '{' || t.value === '(') {
      if (t.value === '{' && next?.value === '}') {
        diagnostics.push({
          severity: 'warning',
          source: 'syntax',
          code: 'EMPTY_SET',
          message: 'Empty set `{}` contains no tuples or members',
          startLine: t.line,
          startCol: t.col,
          endLine: next.line,
          endCol: next.col + 1,
        })
      }
      stack.push({ ch: t.value, line: t.line, col: t.col })
    } else if (t.value === '}' || t.value === ')') {
      const expected = t.value === '}' ? '{' : '('
      const top = stack[stack.length - 1]
      if (!top || top.ch !== expected) {
        diagnostics.push({
          severity: 'error',
          source: 'syntax',
          code: 'UNEXPECTED_DELIMITER',
          message: `Unexpected closing delimiter '${t.value}'`,
          startLine: t.line,
          startCol: t.col,
          endLine: t.line,
          endCol: t.col + 1,
        })
      } else {
        stack.pop()
      }
    }
  }
  for (const unclosed of stack) {
    diagnostics.push({
      severity: 'error',
      source: 'syntax',
      code: 'UNCLOSED_DELIMITER',
      message: `Unclosed '${unclosed.ch}' opened at line ${unclosed.line}:${unclosed.col}`,
      startLine: unclosed.line,
      startCol: unclosed.col,
      endLine: unclosed.line,
      endCol: unclosed.col + 1,
    })
  }

  // 2. Top-level clause structure & function arity
  const first = sig[0]
  if (
    first.type !== 'word' ||
    (first.upper !== 'SELECT' && first.upper !== 'WITH' && first.upper !== 'DRILLTHROUGH')
  ) {
    diagnostics.push({
      severity: 'error',
      source: 'syntax',
      code: 'INVALID_START',
      message: `MDX statements must start with WITH, SELECT, or DRILLTHROUGH (found '${first.value}')`,
      startLine: first.line,
      startCol: first.col,
      endLine: first.line,
      endCol: first.col + first.value.length,
    })
  }

  let depth = 0
  let withIdx: number | null = null
  let selectIdx: number | null = null
  let fromIdx: number | null = null
  let whereIdx: number | null = null
  let hasDrillthrough = false
  let fromToken: MdxLexToken | null = null
  const axesSeen = new Map<string, MdxLexToken>()
  const withDeclaredMeasures = new Set<string>()
  const withDeclaredSets = new Set<string>()

  for (let i = 0; i < sig.length; i++) {
    const t = sig[i]

    // Function arity checks at any depth
    if (
      t.type === 'word' &&
      sig[i + 1]?.type === 'punct' &&
      sig[i + 1].value === '(' &&
      MDX_FUNCTION_ARITY[t.upper]
    ) {
      const spec = MDX_FUNCTION_ARITY[t.upper]
      let pDepth = 0
      let bDepth = 0
      let hasInnerToken = false
      let commas = 0
      let closeTok: MdxLexToken | null = null
      for (let k = i + 1; k < sig.length; k++) {
        const cur = sig[k]
        if (cur.type === 'punct') {
          if (cur.value === '(') pDepth += 1
          else if (cur.value === ')') {
            pDepth -= 1
            if (pDepth === 0) {
              closeTok = cur
              break
            }
          } else if (cur.value === '{') bDepth += 1
          else if (cur.value === '}') bDepth = Math.max(0, bDepth - 1)
          else if (cur.value === ',' && pDepth === 1 && bDepth === 0) {
            commas += 1
            continue
          }
        }
        if (k > i + 1) hasInnerToken = true
      }
      if (closeTok) {
        const argCount = hasInnerToken ? commas + 1 : 0
        if (argCount < spec.min || argCount > spec.max) {
          const canonical = FUNCTION_CASE_MAP.get(t.upper) ?? t.value
          const rangeText = spec.min === spec.max ? `${spec.min}` : `${spec.min}–${spec.max}`
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'FUNCTION_ARITY',
            message: `${canonical}() expects ${rangeText} argument${spec.max === 1 ? '' : 's'} (${spec.label}), found ${argCount}`,
            startLine: t.line,
            startCol: t.col,
            endLine: closeTok.line,
            endCol: closeTok.col + 1,
          })
        }
      }
    }

    if (t.type === 'punct' && (t.value === '(' || t.value === '{')) depth += 1
    if (t.type === 'punct' && (t.value === ')' || t.value === '}')) depth = Math.max(0, depth - 1)

    if (depth === 0 && t.type === 'word') {
      if (t.upper === 'DRILLTHROUGH') {
        hasDrillthrough = true
        if (sig[i + 1]?.type === 'word' && sig[i + 1].upper === 'MAXROWS') {
          const limitTok = sig[i + 2]
          const n = limitTok ? Number(limitTok.value) : NaN
          if (!limitTok || limitTok.type !== 'number' || !Number.isInteger(n) || n <= 0) {
            diagnostics.push({
              severity: 'error',
              source: 'syntax',
              code: 'INVALID_MAXROWS',
              message: 'DRILLTHROUGH MAXROWS requires a positive integer row cap',
              startLine: sig[i + 1].line,
              startCol: sig[i + 1].col,
              endLine: (limitTok ?? sig[i + 1]).line,
              endCol: (limitTok ?? sig[i + 1]).col + (limitTok ?? sig[i + 1]).value.length,
            })
          }
        }
      }

      if (t.upper === 'WITH') {
        if (selectIdx !== null) {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'WITH_AFTER_SELECT',
            message: 'WITH declarations must precede the SELECT clause',
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        } else if (withIdx === null) {
          withIdx = i
        }
      }

      if (t.upper === 'SELECT') {
        if (selectIdx === null) {
          selectIdx = i
        } else {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'DUPLICATE_SELECT',
            message: 'Duplicate top-level SELECT clause (wrap subqueries in parentheses)',
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        }
      }

      if (t.upper === 'FROM') {
        if (selectIdx === null && i > 0) {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'CLAUSE_ORDER',
            message: 'FROM clause must appear after SELECT',
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        }
        if (fromIdx === null) {
          fromIdx = i
          fromToken = t
        } else {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'DUPLICATE_FROM',
            message: 'Duplicate top-level FROM clause',
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        }
      }

      if (t.upper === 'WHERE') {
        if (fromIdx === null) {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'CLAUSE_ORDER',
            message: 'WHERE slicer clause must appear after FROM [Cube]',
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        }
        if (whereIdx === null) {
          whereIdx = i
          const next = sig[i + 1]
          if (!next || (next.type === 'word' && next.upper === 'CELL') || next.value === ';') {
            diagnostics.push({
              severity: 'error',
              source: 'syntax',
              code: 'EMPTY_WHERE',
              message: 'WHERE slicer clause is missing a member or tuple filter',
              startLine: t.line,
              startCol: t.col,
              endLine: t.line,
              endCol: t.col + t.value.length,
            })
          }
        } else {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'DUPLICATE_WHERE',
            message: 'Duplicate top-level WHERE clause',
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        }
      }

      if (t.upper === 'HAVING') {
        if (fromIdx !== null && i > fromIdx) {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'CLAUSE_ORDER',
            message: 'HAVING filter belongs inside an axis clause before FROM',
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        }
        const next = sig[i + 1]
        if (!next || (next.type === 'word' && (next.upper === 'ON' || next.upper === 'DIMENSION'))) {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'EMPTY_HAVING',
            message: 'HAVING is missing a boolean filter expression',
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        }
      }

      if (t.upper === 'CELL' && sig[i + 1]?.upper === 'PROPERTIES' && fromIdx === null) {
        diagnostics.push({
          severity: 'error',
          source: 'syntax',
          code: 'CLAUSE_ORDER',
          message: 'CELL PROPERTIES must appear after FROM [Cube]',
          startLine: t.line,
          startCol: t.col,
          endLine: sig[i + 1].line,
          endCol: sig[i + 1].col + sig[i + 1].value.length,
        })
      }

      // Validate WITH MEMBER / WITH SET definitions & collect declared names
      if (t.upper === 'MEMBER' || t.upper === 'SET') {
        const kind = t.upper
        let cursor = i + 1
        const nameParts: string[] = []
        while (cursor < sig.length) {
          const cur = sig[cursor]
          if (cur.type === 'word' && (cur.upper === 'AS' || cur.upper === 'SELECT' || cur.upper === 'MEMBER' || cur.upper === 'SET')) {
            break
          }
          if (cur.type === 'bracket' || cur.type === 'word') {
            nameParts.push(cur.type === 'bracket' ? unquoteBracket(cur.value) : cur.value)
          } else if (cur.value !== '.') {
            break
          }
          cursor += 1
        }
        const asTok = sig[cursor]
        if (!asTok || asTok.type !== 'word' || asTok.upper !== 'AS') {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'MISSING_WITH_AS',
            message: `Expected 'AS' after WITH ${kind} declaration`,
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        }
        if (nameParts.length === 0) {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'MISSING_WITH_NAME',
            message: `WITH ${kind} is missing a target name`,
            startLine: t.line,
            startCol: t.col,
            endLine: t.line,
            endCol: t.col + t.value.length,
          })
        } else if (kind === 'MEMBER' && nameParts[0].toLowerCase() === 'measures' && nameParts[1]) {
          const mLower = nameParts[1].toLowerCase()
          if (withDeclaredMeasures.has(mLower)) {
            diagnostics.push({
              severity: 'warning',
              source: 'syntax',
              code: 'DUPLICATE_WITH_MEMBER',
              message: `Duplicate WITH MEMBER '[Measures].[${nameParts[1]}]'`,
              startLine: t.line,
              startCol: t.col,
              endLine: t.line,
              endCol: t.col + t.value.length,
            })
          }
          withDeclaredMeasures.add(mLower)
        } else if (kind === 'SET') {
          withDeclaredSets.add(nameParts[nameParts.length - 1].toLowerCase())
        }
      }

      if (t.upper === 'ON' && sig[i + 1]) {
        if (whereIdx !== null) {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'SLICER_WITH_AXIS',
            message: 'WHERE slicer cannot include an ON axis specification',
            startLine: t.line,
            startCol: t.col,
            endLine: sig[i + 1].line,
            endCol: sig[i + 1].col + sig[i + 1].value.length,
          })
        }

        const prevSig = sig[i - 1]
        if (
          !prevSig ||
          (prevSig.type === 'punct' && prevSig.value === ',') ||
          (prevSig.type === 'word' && (prevSig.upper === 'SELECT' || prevSig.upper === 'EMPTY'))
        ) {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'EMPTY_AXIS_EXPR',
            message: `Missing set or tuple expression before ON ${sig[i + 1].value}`,
            startLine: t.line,
            startCol: t.col,
            endLine: sig[i + 1].line,
            endCol: sig[i + 1].col + sig[i + 1].value.length,
          })
        }

        const axisTok = sig[i + 1]
        const rawAxis = axisTok.upper
        let resolvedAxisName: string | null = null
        let endTok: MdxLexToken = axisTok

        if (rawAxis === 'AXIS') {
          const openP = sig[i + 2]
          const numTok = sig[i + 3]
          const closeP = sig[i + 4]
          if (
            openP?.value === '(' &&
            numTok?.type === 'number' &&
            closeP?.value === ')' &&
            AXIS_INDEX_TO_NAME[Number(numTok.value)]
          ) {
            resolvedAxisName = AXIS_INDEX_TO_NAME[Number(numTok.value)]
            endTok = closeP
          } else {
            const spanEnd = closeP?.value === ')' ? closeP : numTok ?? openP ?? axisTok
            diagnostics.push({
              severity: 'error',
              source: 'syntax',
              code: 'INVALID_AXIS_INDEX',
              message: 'AXIS(n) requires an integer axis index between 0 and 4',
              startLine: axisTok.line,
              startCol: axisTok.col,
              endLine: spanEnd.line,
              endCol: spanEnd.col + spanEnd.value.length,
            })
          }
        } else if (!MDX_VALID_AXIS_NAMES.has(rawAxis)) {
          diagnostics.push({
            severity: 'error',
            source: 'syntax',
            code: 'INVALID_AXIS',
            message: `Invalid axis target '${axisTok.value}' (expected COLUMNS, ROWS, PAGES, CHAPTERS, SECTIONS, or 0–4)`,
            startLine: axisTok.line,
            startCol: axisTok.col,
            endLine: axisTok.line,
            endCol: axisTok.col + axisTok.value.length,
          })
        } else {
          resolvedAxisName = AXIS_INDEX_TO_NAME[Number(rawAxis)] ?? rawAxis
        }

        if (resolvedAxisName) {
          if (axesSeen.has(resolvedAxisName)) {
            diagnostics.push({
              severity: 'error',
              source: 'syntax',
              code: 'DUPLICATE_AXIS',
              message: `Duplicate axis binding ON ${resolvedAxisName}`,
              startLine: axisTok.line,
              startCol: axisTok.col,
              endLine: endTok.line,
              endCol: endTok.col + endTok.value.length,
            })
          } else {
            axesSeen.set(resolvedAxisName, axisTok)
          }
        }
      }
    }
  }

  const hasSelect = selectIdx !== null
  if (hasDrillthrough && !hasSelect) {
    diagnostics.push({
      severity: 'error',
      source: 'syntax',
      code: 'DRILLTHROUGH_MISSING_SELECT',
      message: 'DRILLTHROUGH statement requires an inner SELECT ... FROM [Cube] query',
      startLine: first.line,
      startCol: first.col,
      endLine: first.line,
      endCol: first.col + first.value.length,
    })
  }

  if (hasSelect && axesSeen.size === 0 && fromToken) {
    diagnostics.push({
      severity: 'error',
      source: 'syntax',
      code: 'MISSING_AXES',
      message: 'SELECT query must bind at least one axis (e.g. ON COLUMNS)',
      startLine: sig[selectIdx!].line,
      startCol: sig[selectIdx!].col,
      endLine: sig[selectIdx!].line,
      endCol: sig[selectIdx!].col + sig[selectIdx!].value.length,
    })
  }

  if (hasSelect && !fromToken) {
    diagnostics.push({
      severity: 'error',
      source: 'syntax',
      code: 'MISSING_FROM',
      message: 'SELECT query is missing a FROM [Cube] clause',
      startLine: sig[selectIdx!].line,
      startCol: sig[selectIdx!].col,
      endLine: sig[selectIdx!].line,
      endCol: sig[selectIdx!].col + sig[selectIdx!].value.length,
    })
  } else if (fromToken) {
    const fIdx = sig.indexOf(fromToken)
    const cubeTok = sig[fIdx + 1]
    if (!cubeTok || (cubeTok.type !== 'bracket' && cubeTok.type !== 'word' && cubeTok.value !== '(')) {
      diagnostics.push({
        severity: 'error',
        source: 'syntax',
        code: 'MISSING_CUBE_AFTER_FROM',
        message: 'FROM clause is missing a target [Cube] identifier',
        startLine: fromToken.line,
        startCol: fromToken.col,
        endLine: fromToken.line,
        endCol: fromToken.col + fromToken.value.length,
      })
    }
  }

  if (axesSeen.has('ROWS') && !axesSeen.has('COLUMNS')) {
    const rowTok = axesSeen.get('ROWS')!
    diagnostics.push({
      severity: 'error',
      source: 'syntax',
      code: 'ROWS_WITHOUT_COLUMNS',
      message: 'ON ROWS cannot be used without ON COLUMNS in MDX queries',
      startLine: rowTok.line,
      startCol: rowTok.col,
      endLine: rowTok.line,
      endCol: rowTok.col + rowTok.value.length,
    })
  }

  // Contiguous axis check beyond COLUMNS/ROWS (e.g., PAGES without ROWS)
  for (const [axisName, axisTok] of axesSeen.entries()) {
    const idx = AXIS_NAME_TO_INDEX[axisName]
    if (idx >= 2) {
      const prevAxis = AXIS_INDEX_TO_NAME[idx - 1]
      if (!axesSeen.has(prevAxis)) {
        diagnostics.push({
          severity: 'error',
          source: 'syntax',
          code: 'SKIPPED_AXIS_GAP',
          message: `ON ${axisName} requires lower axis ON ${prevAxis} to be defined first`,
          startLine: axisTok.line,
          startCol: axisTok.col,
          endLine: axisTok.line,
          endCol: axisTok.col + axisTok.value.length,
        })
      }
    }
  }

  // 3. Semantic cube, measure, dimension & level verification + nearest-match Quick Fix when schema metadata is loaded
  if (cubes.length > 0 && fromToken) {
    const fIdx = sig.indexOf(fromToken)
    const cubeTok = sig[fIdx + 1]
    let targetCube: CubeMeta | undefined
    if (cubeTok && (cubeTok.type === 'bracket' || cubeTok.type === 'word')) {
      const rawCubeName =
        cubeTok.type === 'bracket' ? unquoteBracket(cubeTok.value) : cubeTok.value
      targetCube = cubes.find((c) => c.name.toLowerCase() === rawCubeName.toLowerCase())
      if (!targetCube) {
        const closestCube = findClosestCandidate(
          rawCubeName,
          cubes.map((c) => c.name),
        )
        diagnostics.push({
          severity: 'warning',
          source: 'semantic',
          code: 'UNKNOWN_CUBE',
          message: closestCube
            ? `Cube '${rawCubeName}' is not in currently loaded schemas — Did you mean '[${closestCube}]'?`
            : `Cube '${rawCubeName}' is not in currently loaded schemas (${cubes.map((c) => c.name).join(', ')})`,
          startLine: cubeTok.line,
          startCol: cubeTok.col,
          endLine: cubeTok.line,
          endCol: cubeTok.col + cubeTok.value.length,
          ...(closestCube
            ? {
                quickFix: {
                  title: `Replace with '[${closestCube}]'`,
                  replacement: escapeMdxBracket(closestCube),
                  startLine: cubeTok.line,
                  startCol: cubeTok.col,
                  endLine: cubeTok.line,
                  endCol: cubeTok.col + cubeTok.value.length,
                },
              }
            : {}),
        })
      }
    }

    if (targetCube) {
      const knownMeasures = new Set(targetCube.measures.map((m) => m.name.toLowerCase()))
      const allMeasureCandidates = [
        ...targetCube.measures.map((m) => m.name),
        ...Array.from(withDeclaredMeasures),
      ]
      const dimMap = new Map(targetCube.dimensions.map((d) => [d.name.toLowerCase(), d]))

      // Scan bracket chains `[A].[B]...` across the statement (skipping the cube name after FROM)
      let i = 0
      while (i < sig.length) {
        if (sig[i] === cubeTok) {
          i += 1
          continue
        }
        if (sig[i].type === 'bracket') {
          const chain: MdxLexToken[] = [sig[i]]
          let j = i
          while (j + 2 < sig.length && sig[j + 1].value === '.' && sig[j + 2].type === 'bracket') {
            chain.push(sig[j + 2])
            j += 2
          }

          const head = unquoteBracket(chain[0].value)
          const headLower = head.toLowerCase()

          if (headLower === 'measures') {
            if (chain.length >= 2) {
              const mTok = chain[1]
              const measureName = unquoteBracket(mTok.value)
              const mLower = measureName.toLowerCase()
              if (
                mLower !== 'measureslevel' &&
                !knownMeasures.has(mLower) &&
                !withDeclaredMeasures.has(mLower)
              ) {
                const closestMeasure = findClosestCandidate(measureName, allMeasureCandidates)
                diagnostics.push({
                  severity: 'warning',
                  source: 'semantic',
                  code: 'UNKNOWN_MEASURE',
                  message: closestMeasure
                    ? `Unknown measure '[Measures].[${measureName}]' on cube '${targetCube.name}' — Did you mean '[Measures].[${closestMeasure}]'?`
                    : `Unknown measure '[Measures].[${measureName}]' on cube '${targetCube.name}'`,
                  startLine: mTok.line,
                  startCol: mTok.col,
                  endLine: mTok.line,
                  endCol: mTok.col + mTok.value.length,
                  ...(closestMeasure
                    ? {
                        quickFix: {
                          title: `Replace with '${escapeMdxBracket(closestMeasure)}'`,
                          replacement: escapeMdxBracket(closestMeasure),
                          startLine: mTok.line,
                          startCol: mTok.col,
                          endLine: mTok.line,
                          endCol: mTok.col + mTok.value.length,
                        },
                      }
                    : {}),
                })
              }
            }
          } else if (chain.length === 1 && withDeclaredSets.has(headLower)) {
            // Query-scoped WITH SET alias: valid
          } else if (chain.length >= 2 || (chain.length === 1 && dimMap.size > 0 && !headLower.startsWith('all'))) {
            const dim = dimMap.get(headLower)
            if (!dim) {
              if (chain.length >= 2) {
                const closestDim = findClosestCandidate(
                  head,
                  targetCube.dimensions.map((d) => d.name),
                )
                diagnostics.push({
                  severity: 'warning',
                  source: 'semantic',
                  code: 'UNKNOWN_DIMENSION',
                  message: closestDim
                    ? `Unknown dimension '[${head}]' on cube '${targetCube.name}' — Did you mean '[${closestDim}]'?`
                    : `Unknown dimension '[${head}]' on cube '${targetCube.name}'`,
                  startLine: chain[0].line,
                  startCol: chain[0].col,
                  endLine: chain[0].line,
                  endCol: chain[0].col + chain[0].value.length,
                  ...(closestDim
                    ? {
                        quickFix: {
                          title: `Replace with '${escapeMdxBracket(closestDim)}'`,
                          replacement: escapeMdxBracket(closestDim),
                          startLine: chain[0].line,
                          startCol: chain[0].col,
                          endLine: chain[0].line,
                          endCol: chain[0].col + chain[0].value.length,
                        },
                      }
                    : {}),
                })
              }
            } else if (chain.length >= 2) {
              const second = unquoteBracket(chain[1].value)
              const secondLower = second.toLowerCase()
              const hiers = dim.hierarchies ?? []
              const matchedHier = hiers.find((h) => h.name.toLowerCase() === secondLower)

              if (chain.length === 2) {
                const matchesLevel = hiers.some((h) =>
                  h.levels.some((l) => l.name.toLowerCase() === secondLower),
                )
                const isAllMember = secondLower.startsWith('all') || secondLower === '(all)'
                const propWord =
                  sig[j + 1]?.value === '.' && sig[j + 2]?.type === 'word' ? sig[j + 2].upper : null
                const isMemberValueProp =
                  propWord !== null && propWord !== 'MEMBERS' && propWord !== 'ALLMEMBERS'
                if (!matchesLevel && !matchedHier && !isAllMember && !isMemberValueProp) {
                  const candidates = [
                    ...hiers.map((h) => h.name),
                    ...hiers.flatMap((h) => h.levels.map((l) => l.name)),
                  ]
                  const closestLvl = findClosestCandidate(second, candidates)
                  diagnostics.push({
                    severity: 'warning',
                    source: 'semantic',
                    code: 'UNKNOWN_LEVEL',
                    message: closestLvl
                      ? `Unknown level or hierarchy '[${dim.name}].[${second}]' on cube '${targetCube.name}' — Did you mean '[${closestLvl}]'?`
                      : `Unknown level or hierarchy '[${dim.name}].[${second}]' on cube '${targetCube.name}'`,
                    startLine: chain[1].line,
                    startCol: chain[1].col,
                    endLine: chain[1].line,
                    endCol: chain[1].col + chain[1].value.length,
                    ...(closestLvl
                      ? {
                          quickFix: {
                            title: `Replace with '${escapeMdxBracket(closestLvl)}'`,
                            replacement: escapeMdxBracket(closestLvl),
                            startLine: chain[1].line,
                            startCol: chain[1].col,
                            endLine: chain[1].line,
                            endCol: chain[1].col + chain[1].value.length,
                          },
                        }
                      : {}),
                  })
                }
              } else if (chain.length >= 3) {
                const third = unquoteBracket(chain[2].value)
                const thirdLower = third.toLowerCase()
                if (matchedHier) {
                  const hasLvl = matchedHier.levels.some((l) => l.name.toLowerCase() === thirdLower)
                  const isAll = thirdLower.startsWith('all') || thirdLower === '(all)'
                  const secondIsLevel = matchedHier.levels.some(
                    (l) => l.name.toLowerCase() === secondLower,
                  )
                  if (!hasLvl && !isAll && !secondIsLevel) {
                    const closestLvl = findClosestCandidate(
                      third,
                      matchedHier.levels.map((l) => l.name),
                    )
                    diagnostics.push({
                      severity: 'warning',
                      source: 'semantic',
                      code: 'UNKNOWN_HIERARCHY_LEVEL',
                      message: closestLvl
                        ? `Unknown level '[${third}]' in hierarchy '[${dim.name}].[${matchedHier.name}]' — Did you mean '[${closestLvl}]'?`
                        : `Unknown level '[${third}]' in hierarchy '[${dim.name}].[${matchedHier.name}]'`,
                      startLine: chain[2].line,
                      startCol: chain[2].col,
                      endLine: chain[2].line,
                      endCol: chain[2].col + chain[2].value.length,
                      ...(closestLvl
                        ? {
                            quickFix: {
                              title: `Replace with '${escapeMdxBracket(closestLvl)}'`,
                              replacement: escapeMdxBracket(closestLvl),
                              startLine: chain[2].line,
                              startCol: chain[2].col,
                              endLine: chain[2].line,
                              endCol: chain[2].col + chain[2].value.length,
                            },
                          }
                        : {}),
                    })
                  }
                }
              }
            }
          }

          i = j + 1
          continue
        }
        i += 1
      }
    }
  }

  return diagnostics
}

/**
 * Parse backend XMLA / MDX execution error strings into editor diagnostics so
 * runtime parser/governor errors highlight directly in Monaco and the console.
 */
export function parseServerMdxErrors(errorText: string | null | undefined, mdx: string): MdxDiagnostic[] {
  const msg = (errorText ?? '').trim()
  if (!msg || !mdx.trim()) return []

  const lines = mdx.split(/\r?\n/)
  const clampLine = (n: number) => Math.max(1, Math.min(lines.length, n))
  const clampCol = (ln: number, c: number) => {
    const lineLen = (lines[ln - 1] ?? '').length
    return Math.max(1, Math.min(lineLen + 1, c))
  }

  // 1. Explicit `line X, col(umn) Y` or `line X:Y` or `@ X:Y`
  const lineColMatch =
    msg.match(/\bline\s+(\d+)\s*[,:\s]\s*(?:col(?:umn)?\s*)?(\d+)/i) ||
    msg.match(/@\s*(\d+):(\d+)/)
  if (lineColMatch) {
    const ln = clampLine(Number(lineColMatch[1]))
    const col = clampCol(ln, Number(lineColMatch[2]))
    const lineLen = Math.max(col + 1, (lines[ln - 1] ?? '').length + 1)
    return [
      {
        severity: 'error',
        source: 'server',
        code: 'SERVER_MDX_ERROR',
        message: msg,
        startLine: ln,
        startCol: col,
        endLine: ln,
        endCol: Math.min(lineLen, col + 16),
      },
    ]
  }

  // 2. Explicit `line X` without column
  const lineOnlyMatch = msg.match(/\bline\s+(\d+)\b/i)
  if (lineOnlyMatch) {
    const ln = clampLine(Number(lineOnlyMatch[1]))
    const text = lines[ln - 1] ?? ''
    const firstNonSpace = Math.max(1, text.search(/\S/) + 1)
    return [
      {
        severity: 'error',
        source: 'server',
        code: 'SERVER_MDX_ERROR',
        message: msg,
        startLine: ln,
        startCol: firstNonSpace,
        endLine: ln,
        endCol: Math.max(firstNonSpace + 1, text.length + 1),
      },
    ]
  }

  // 3. Locate quoted/bracketed identifier mentioned in error message inside the MDX text
  const refMatches = Array.from(msg.matchAll(/\[[^\]]+\](?:\.\[[^\]]+\])*|'([^']+)'|"([^"]+)"/g))
  for (const m of refMatches) {
    const needle = m[1] || m[2] || m[0]
    if (!needle || needle.length < 2) continue
    for (let idx = 0; idx < lines.length; idx++) {
      const pos = lines[idx].toLowerCase().indexOf(needle.toLowerCase())
      if (pos !== -1) {
        return [
          {
            severity: 'error',
            source: 'server',
            code: 'SERVER_MDX_ERROR',
            message: msg,
            startLine: idx + 1,
            startCol: pos + 1,
            endLine: idx + 1,
            endCol: pos + 1 + needle.length,
          },
        ]
      }
    }
  }

  // Fallback: attach to line 1 of statement
  const firstLineLen = Math.max(2, (lines[0] ?? '').length + 1)
  return [
    {
      severity: 'error',
      source: 'server',
      code: 'SERVER_MDX_ERROR',
      message: msg,
      startLine: 1,
      startCol: 1,
      endLine: 1,
      endCol: firstLineLen,
    },
  ]
}

/**
 * Resolve rich Markdown metadata for Monaco hover tooltips when cursor rests on
 * `[Measures].[X]`, `[Dim].[Level]`, `[Dim].[Hier]`, `[Dim]`, `[Cube]`, or an MDX function.
 */
export function getMdxHoverMarkdown(
  lineText: string,
  col1Based: number,
  cubes: CubeMeta[],
): string | null {
  if (!lineText) return null
  const idx = Math.max(0, Math.min(lineText.length - 1, col1Based - 1))

  // Match connected `[...].[...]` chains (preserving spaces inside brackets)
  const chainRe = /\[(?:[^\]]|\]\])*\](?:\s*\.\s*(?:\[(?:[^\]]|\]\])*\]|[a-zA-Z_]\w*))*/g
  let fragment = ''
  for (const m of lineText.matchAll(chainRe)) {
    const start = m.index ?? 0
    const end = start + m[0].length
    if (idx >= start && idx <= end) {
      fragment = m[0]
      break
    }
  }

  // Fallback: unbracketed MDX function / intrinsic property hover
  if (!fragment) {
    const wordRe = /[a-zA-Z_]\w*/g
    for (const m of lineText.matchAll(wordRe)) {
      const start = m.index ?? 0
      const end = start + m[0].length
      if (idx >= start && idx <= end) {
        const upper = m[0].toUpperCase()
        const fnSpec = MDX_FUNCTIONS.find((f) => f.name.toUpperCase() === upper)
        const arity = MDX_FUNCTION_ARITY[upper]
        if (fnSpec) {
          const sigLabel = arity?.label ?? fnSpec.snippet.replace(/\$\{\d+:([^}]+)\}/g, '$1')
          return [`**MDX Function:** \`${sigLabel}\``, fnSpec.detail].join('\n\n')
        }
        if ((MDX_MEMBER_PROPERTIES as readonly string[]).some((p) => p.toUpperCase() === upper)) {
          return `**MDX Property:** \`.${m[0]}\`\n\nNavigates member or set metadata on an OLAP axis.`
        }
        break
      }
    }
    return null
  }

  const segmentMatches = Array.from(lineText.matchAll(/\[((?:[^\]]|\]\])*)\]/g))
  const fragmentMatch = (() => {
    for (const m of lineText.matchAll(chainRe)) {
      const start = m.index ?? 0
      const end = start + m[0].length
      if (idx >= start && idx <= end) {
        return { text: m[0], start, end }
      }
    }
    return null
  })()

  const segEntries = fragmentMatch
    ? segmentMatches
        .filter((m) => {
          const s = m.index ?? 0
          return s >= fragmentMatch.start && s <= fragmentMatch.end
        })
        .map((m) => ({
          name: m[1].replace(/\]\]/g, ']'),
          start: m.index ?? 0,
          end: (m.index ?? 0) + m[0].length,
        }))
    : []

  const hoveredSegIdxRaw = segEntries.findIndex((s) => idx >= s.start && idx <= s.end)
  const hoveredSegIdx = hoveredSegIdxRaw >= 0 ? hoveredSegIdxRaw : segEntries.length - 1
  const segments = segEntries.map((s) => s.name)
  if (segments.length === 0) return null

  if (hoveredSegIdx === 0 && segments[0].toLowerCase() === 'measures') {
    return '**Measures Dimension** `[Measures]`\n\nContains numeric physical measures and query-scoped `WITH MEMBER` calculations.'
  }

  if (cubes.length === 0) return null

  // Case 1: Measure `[Measures].[Name]`
  if (segments[0].toLowerCase() === 'measures' && segments[1] && hoveredSegIdx >= 1) {
    const targetName = segments[1].toLowerCase()
    for (const cube of cubes) {
      const m = cube.measures.find((item) => item.name.toLowerCase() === targetName)
      if (!m) continue
      const details: string[] = [`**Measure:** \`[Measures].[${m.name}]\` (${cube.name})`]
      if (m.expression) details.push(`Expression: \`${m.expression}\``)
      else if (m.aggregation || m.column) {
        details.push(`Mapping: \`${(m.aggregation || 'sum').toUpperCase()}(${m.column || '?'})\``)
      }
      const meta: string[] = []
      if (m.folder) meta.push(`Folder: ${m.folder}`)
      if (m.format_string) meta.push(`Format: ${m.format_string}`)
      if (m.offset) meta.push(`Offset: ${m.offset}`)
      if (m.semi_additive) meta.push(`Semi-additive: ${m.semi_additive}`)
      if (m.hidden) meta.push('Hidden helper')
      if (meta.length > 0) details.push(meta.join(' · '))
      return details.join('\n\n')
    }
  }

  // Case 2: Cube `[Sales]` or hovered segment 0 Dimension `[Product]`
  if (hoveredSegIdx === 0) {
    const segLower = segments[0].toLowerCase()
    const cube = cubes.find((c) => c.name.toLowerCase() === segLower)
    if (cube) {
      const parts = [`**Cube:** \`[${cube.name}]\``]
      const meta: string[] = []
      if (cube.fact_table) meta.push(`Fact: \`${cube.fact_table}\``)
      if (cube.datasource) meta.push(`Datasource: \`${cube.datasource}\``)
      meta.push(`${cube.measures.length} measures · ${cube.dimensions.length} dimensions`)
      parts.push(meta.join(' · '))
      if (cube.grain) parts.push(`Grain: ${cube.grain}`)
      return parts.join('\n\n')
    }
    for (const c of cubes) {
      const dim = c.dimensions.find((d) => d.name.toLowerCase() === segLower)
      if (!dim) continue
      const lines = [`**Dimension:** \`[${dim.name}]\` (${c.name})`]
      const info: string[] = []
      if (dim.table) info.push(`Table: \`${dim.table}\``)
      else info.push('Degenerate on fact')
      if (dim.join?.fact_column && dim.join?.dim_column) {
        info.push(`Join: \`${dim.join.fact_column} = ${dim.join.dim_column}\``)
      }
      if (info.length > 0) lines.push(info.join(' · '))
      if (dim.hierarchies.length > 0) {
        const summary = dim.hierarchies
          .map((h) => `${h.name} (${h.levels.map((l) => l.name).join(' → ')})`)
          .join('; ')
        lines.push(`Hierarchies: ${summary}`)
      }
      return lines.join('\n\n')
    }
  }

  // Case 3: Hovered Hierarchy `[Dim].[Hier]` or Level `[Dim].[Level]` / `[Dim].[Hier].[Level]`
  const dimName = segments[0].toLowerCase()
  const activeTarget = (
    hoveredSegIdx === 1
      ? segments[1]
      : segments[Math.min(hoveredSegIdx, 2)] ?? segments[1] ?? ''
  ).toLowerCase()

  for (const cube of cubes) {
    const dim = cube.dimensions.find((d) => d.name.toLowerCase() === dimName)
    if (!dim) continue

    if (hoveredSegIdx === 1) {
      const hierMatch = dim.hierarchies.find((h) => h.name.toLowerCase() === activeTarget)
      const levelMatch = dim.hierarchies.some((h) =>
        h.levels.some((l) => l.name.toLowerCase() === activeTarget),
      )
      if (hierMatch && !levelMatch) {
        const levelsText = hierMatch.levels.map((l) => l.name).join(' → ') || 'No levels'
        return `**Hierarchy:** \`[${dim.name}].[${hierMatch.name}]\` (${cube.name})\n\nLevels: ${levelsText}`
      }
    }

    for (const hier of dim.hierarchies) {
      const lvl = hier.levels.find((l) => l.name.toLowerCase() === activeTarget)
      if (lvl) {
        const lines = [`**Level:** \`[${dim.name}].[${lvl.name}]\` (${cube.name})`]
        const info: string[] = []
        if (lvl.column) info.push(`Column: \`${lvl.column}\``)
        if (lvl.time_part) info.push(`Time part: \`${lvl.time_part}\``)
        if (dim.table) info.push(`Table: \`${dim.table}\``)
        else info.push('Degenerate on fact')
        if (dim.join?.fact_column && dim.join?.dim_column) {
          info.push(`Join: \`${dim.join.fact_column} = ${dim.join.dim_column}\``)
        }
        lines.push(info.join(' · '))
        return lines.join('\n\n')
      }
    }
  }

  return null
}

let mdxRegistered = false
let cubesProvider: () => CubeMeta[] = () => []
const diagnosticsByUri = new Map<string, MdxDiagnostic[]>()

export function setMdxDiagnosticsForUri(uri: string, items: MdxDiagnostic[]): void {
  diagnosticsByUri.set(uri, items)
}

export function clearMdxDiagnosticsForUri(uri: string): void {
  if (!uri) return
  diagnosticsByUri.delete(uri)
}

/**
 * Register the `mdx` Monarch grammar, bracket configuration, semantic themes,
 * contextual autocompletion, hover tooltips, and Quick Fix code actions once per Monaco runtime.
 */
export function registerMdxLanguage(
  monacoApi: typeof import('monaco-editor/editor/editor.api'),
  getCubes: () => CubeMeta[],
): void {
  cubesProvider = getCubes
  if (mdxRegistered) return
  mdxRegistered = true

  // Guard optional Monaco methods so lightweight E2E stubs don't throw.
  monacoApi.editor?.defineTheme?.('olap-mdx-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'keyword.clause', foreground: '1D4ED8', fontStyle: 'bold' },
      { token: 'keyword.axis', foreground: '4338CA', fontStyle: 'bold' },
      { token: 'keyword.operator', foreground: '6D28D9', fontStyle: 'bold' },
      { token: 'keyword.property', foreground: '0E7490', fontStyle: 'bold' },
      { token: 'keyword', foreground: '1D4ED8', fontStyle: 'bold' },
      { token: 'predefined', foreground: '0F766E', fontStyle: 'bold' },
      { token: 'variable.other.measure', foreground: '9A3412', fontStyle: 'bold' },
      { token: 'type.cube', foreground: '047857', fontStyle: 'bold' },
      { token: 'type.identifier', foreground: '7C2D12' },
      { token: 'attribute.name', foreground: '0369A1' },
      { token: 'number.float', foreground: 'B45309' },
      { token: 'number', foreground: 'B45309' },
      { token: 'string', foreground: '15803D' },
      { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
      { token: 'operator', foreground: '475569' },
      { token: 'delimiter.curly', foreground: '334155', fontStyle: 'bold' },
      { token: 'delimiter.parenthesis', foreground: '334155' },
    ],
    colors: {
      'editorError.foreground': '#B91C1C',
      'editorWarning.foreground': '#B45309',
      'editorInfo.foreground': '#1D4ED8',
    },
  })

  monacoApi.editor?.defineTheme?.('olap-mdx-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword.clause', foreground: '60A5FA', fontStyle: 'bold' },
      { token: 'keyword.axis', foreground: '818CF8', fontStyle: 'bold' },
      { token: 'keyword.operator', foreground: 'C084FC', fontStyle: 'bold' },
      { token: 'keyword.property', foreground: '22D3EE', fontStyle: 'bold' },
      { token: 'keyword', foreground: '60A5FA', fontStyle: 'bold' },
      { token: 'predefined', foreground: '2DD4BF', fontStyle: 'bold' },
      { token: 'variable.other.measure', foreground: 'FB923C', fontStyle: 'bold' },
      { token: 'type.cube', foreground: '34D399', fontStyle: 'bold' },
      { token: 'type.identifier', foreground: 'FDBA74' },
      { token: 'attribute.name', foreground: '38BDF8' },
      { token: 'number.float', foreground: 'FCD34D' },
      { token: 'number', foreground: 'FCD34D' },
      { token: 'string', foreground: '4ADE80' },
      { token: 'comment', foreground: '94A3B8', fontStyle: 'italic' },
      { token: 'operator', foreground: 'CBD5E1' },
      { token: 'delimiter.curly', foreground: 'E2E8F0', fontStyle: 'bold' },
      { token: 'delimiter.parenthesis', foreground: 'CBD5E1' },
    ],
    colors: {
      'editorError.foreground': '#F87171',
      'editorWarning.foreground': '#FBBF24',
      'editorInfo.foreground': '#60A5FA',
    },
  })

  monacoApi.languages?.register?.({ id: 'mdx' })

  monacoApi.languages?.setLanguageConfiguration?.('mdx', {
    comments: {
      lineComment: '--',
      blockComment: ['/*', '*/'],
    },
    brackets: [
      ['[', ']'],
      ['{', '}'],
      ['(', ')'],
    ],
    autoClosingPairs: [
      { open: '[', close: ']' },
      { open: '{', close: '}' },
      { open: '(', close: ')' },
      { open: "'", close: "'", notIn: ['string'] },
      { open: '"', close: '"', notIn: ['string'] },
    ],
    surroundingPairs: [
      { open: '[', close: ']' },
      { open: '{', close: '}' },
      { open: '(', close: ')' },
      { open: "'", close: "'" },
      { open: '"', close: '"' },
    ],
  })

  monacoApi.languages?.setMonarchTokensProvider?.('mdx', {
    ignoreCase: true,
    clauseKeywords: [...MDX_CLAUSE_KEYWORDS],
    axisKeywords: [...MDX_AXIS_KEYWORDS],
    operatorKeywords: [...MDX_OPERATOR_KEYWORDS],
    propertyKeywords: [...MDX_PROPERTY_KEYWORDS],
    functions: MDX_FUNCTIONS.map((f) => f.name.toUpperCase()),
    properties: MDX_MEMBER_PROPERTIES.map((p) => p.toUpperCase()),
    tokenizer: {
      root: [
        [/[ \t\r\n]+/, 'white'],
        [/--.*$/, 'comment'],
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [/\[Measures\]\s*\.\s*\[(?:[^\]]|\]\])*\]/, 'variable.other.measure'],
        [/\[Measures\]/, 'variable.other.measure'],
        [/\[(?:[^\]]|\]\])*\]/, 'type.identifier'],
        [/'([^']|'')*'/, 'string'],
        [/"([^"]|"")*"/, 'string'],
        [/\bFROM\b/, { token: 'keyword.clause', next: '@fromTarget' }],
        [/\d+\.\d+(?:[eE][+-]?\d+)?/, 'number.float'],
        [/\d+(?:[eE][+-]?\d+)?/, 'number'],
        [/\.[a-zA-Z_][\w]*/, 'attribute.name'],
        [
          /[a-zA-Z_][\w]*/,
          {
            cases: {
              '@propertyKeywords': 'keyword.property',
              '@clauseKeywords': 'keyword.clause',
              '@axisKeywords': 'keyword.axis',
              '@operatorKeywords': 'keyword.operator',
              '@functions': 'predefined',
              '@default': 'identifier',
            },
          },
        ],
        [/[{}]/, 'delimiter.curly'],
        [/[()]/, 'delimiter.parenthesis'],
        [/<>|[<>]=?|:=|::|[=+\-*/,.:]/, 'operator'],
      ],
      fromTarget: [
        [/[ \t\r\n]+/, 'white'],
        [/--.*$/, 'comment'],
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [/\(/, { token: 'delimiter.parenthesis', next: '@pop' }],
        [/\[(?:[^\]]|\]\])*\](?=\s*\.)/, 'type.cube'],
        [/\./, 'operator'],
        [/\[(?:[^\]]|\]\])*\]/, { token: 'type.cube', next: '@pop' }],
        [/[a-zA-Z_][\w]*/, { token: 'type.cube', next: '@pop' }],
        ['', '', '@pop'],
      ],
      comment: [
        [/[^/*]+/, 'comment'],
        [/\*\//, 'comment', '@pop'],
        [/[/*]/, 'comment'],
      ],
    },
  })

  monacoApi.languages?.registerCompletionItemProvider?.('mdx', {
    triggerCharacters: ['[', '.', ' ', ','],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position)
      const linePrefix = model.getLineContent(position.lineNumber).slice(0, position.column - 1)
      const fullText = model.getValue()
      const textBeforeCursor = model.getValueInRange({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: position.lineNumber,
        endColumn: position.column,
      })
      const specs = buildContextualCompletionItems(cubesProvider(), linePrefix, {
        fullText,
        textBeforeCursor,
      })

      const suggestions = specs.map((spec, idx) => {
        const span = computeMdxReplaceRange(
          linePrefix,
          word.startColumn,
          position.column,
          spec.insertText,
        )
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: span.startColumn,
          endColumn: span.endColumn,
        }
        const kind =
          spec.kind === 'keyword'
            ? monacoApi.languages.CompletionItemKind.Keyword
            : spec.kind === 'function'
              ? monacoApi.languages.CompletionItemKind.Function
              : spec.kind === 'measure'
                ? monacoApi.languages.CompletionItemKind.Value
                : spec.kind === 'level'
                  ? monacoApi.languages.CompletionItemKind.Field
                  : monacoApi.languages.CompletionItemKind.Struct

        const isSnippet =
          spec.kind === 'function' || spec.insertText.includes('${')

        return {
          label: spec.label,
          kind,
          detail: spec.detail,
          insertText: spec.insertText,
          sortText: String(idx).padStart(4, '0'),
          insertTextRules: isSnippet
            ? monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet
            : undefined,
          range,
        }
      })

      return { suggestions }
    },
  })

  monacoApi.languages?.registerSignatureHelpProvider?.('mdx', {
    signatureHelpTriggerCharacters: ['(', ','],
    signatureHelpRetriggerCharacters: [','],
    provideSignatureHelp(model, position) {
      const textBefore = model.getValueInRange({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: position.lineNumber,
        endColumn: position.column,
      })
      const sig = getMdxSignatureHelp(textBefore)
      if (!sig) return null
      return {
        value: {
          signatures: [
            {
              label: sig.label,
              documentation: sig.documentation,
              parameters: sig.parameters,
            },
          ],
          activeSignature: 0,
          activeParameter: sig.activeParameter,
        },
        dispose() {},
      }
    },
  })

  monacoApi.languages?.registerHoverProvider?.('mdx', {
    provideHover(model, position) {
      const lineText = model.getLineContent(position.lineNumber)
      const md = getMdxHoverMarkdown(lineText, position.column, cubesProvider())
      if (!md) return null
      return {
        contents: [{ value: md }],
      }
    },
  })

  monacoApi.languages?.registerCodeActionProvider?.('mdx', {
    provideCodeActions(model, range) {
      const key = model.uri?.toString?.() ?? ''
      const diags = diagnosticsByUri.get(key) ?? []
      const actions = diags
        .filter((d) => {
          if (!d.quickFix) return false
          return (
            d.endLine >= range.startLineNumber &&
            d.startLine <= range.endLineNumber &&
            d.endCol >= range.startColumn &&
            d.startCol <= range.endColumn
          )
        })
        .map((d) => ({
          title: d.quickFix!.title,
          kind: 'quickfix',
          isPreferred: true,
          edit: {
            edits: [
              {
                resource: model.uri,
                versionId:
                  (model as unknown as { getVersionId?: () => number }).getVersionId?.() ??
                  undefined,
                textEdit: {
                  range: {
                    startLineNumber: d.quickFix!.startLine,
                    startColumn: d.quickFix!.startCol,
                    endLineNumber: d.quickFix!.endLine,
                    endColumn: d.quickFix!.endCol,
                  },
                  text: d.quickFix!.replacement,
                },
              },
            ],
          },
        }))
      return { actions, dispose() {} }
    },
  })
}
