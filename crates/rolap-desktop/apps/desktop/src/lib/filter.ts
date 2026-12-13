/**
 * Pure filter model for the Filter Builder.
 *
 * Draft vs applied: the user edits a `draft` filter; `apply()` promotes it to
 * the `applied` set (exactly one request); `cancel()` discards the draft.
 * Operators depend on the column kind (per-kind operator matrix).
 *
 * Framework-free, unit-tested under node:test.
 */
export type FilterKind = 'text' | 'numeric' | 'temporal' | 'boolean'

export type FilterOp =
  | 'eq'
  | 'ne'
  | 'gt'
  | 'lt'
  | 'gte'
  | 'lte'
  | 'between'
  | 'contains'
  | 'startsWith'
  | 'endsWith'
  | 'in'
  | 'isNull'
  | 'isNotNull'

export interface Filter {
  id: string
  column: string
  kind: FilterKind
  op: FilterOp
  /** Serialized value (e.g. "2026-11-06" or "10,20" for between/in). */
  value: string
  /** Whether this filter is currently applied to the query. */
  applied: boolean
}

export interface FilterState {
  applied: Filter[]
  draft: Filter | null
}

/** Per-kind operator matrix. */
const OPERATORS: Record<FilterKind, FilterOp[]> = {
  text: ['eq', 'ne', 'contains', 'startsWith', 'endsWith', 'in', 'isNull', 'isNotNull'],
  numeric: ['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'between', 'in', 'isNull', 'isNotNull'],
  temporal: ['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'between', 'in', 'isNull', 'isNotNull'],
  boolean: ['eq', 'ne', 'isNull', 'isNotNull'],
}

export function operatorsFor(kind: FilterKind): FilterOp[] {
  return [...OPERATORS[kind]]
}

/** Whether an operator requires a value (isNull/isNotNull do not). */
export function opRequiresValue(op: FilterOp): boolean {
  return op !== 'isNull' && op !== 'isNotNull'
}

/** Whether an operator takes two values (between/in). */
export function opTakesTwoValues(op: FilterOp): boolean {
  return op === 'between' || op === 'in'
}

/** Human label for an operator (used in UI and chips). */
export function opLabel(op: FilterOp): string {
  const labels: Record<FilterOp, string> = {
    eq: 'equals', ne: 'does not equal', gt: 'greater than', lt: 'less than',
    gte: 'greater than or equal', lte: 'less than or equal',
    between: 'between', contains: 'contains', startsWith: 'starts with',
    endsWith: 'ends with', in: 'in', isNull: 'is null', isNotNull: 'is not null',
  }
  return labels[op]
}

/** Create a fresh draft filter for a column. */
export function newDraft(
  id: string,
  column: string,
  kind: FilterKind,
): Filter {
  const ops = operatorsFor(kind)
  return {
    id,
    column,
    kind,
    op: ops[0],
    value: '',
    applied: false,
  }
}

/** Validate a draft filter; returns messages (empty = valid). */
export function validate(f: Filter): string[] {
  const msgs: string[] = []
  if (!f.column) msgs.push('Column is required')
  if (opRequiresValue(f.op)) {
    const v = (f.value ?? '').trim()
    if (v === '') msgs.push(`Value is required for ${opLabel(f.op)}`)
    else if (f.op === 'between') {
      const parts = v.split(',').map((s) => s.trim()).filter(Boolean)
      if (parts.length !== 2) msgs.push('Between needs two values separated by a comma')
    } else if (f.op === 'in') {
      const parts = v.split(',').map((s) => s.trim()).filter(Boolean)
      if (parts.length === 0) msgs.push('In needs at least one value')
    }
  }
  return msgs
}

/** Whether a draft differs from empty (has a column and a usable op/value). */
export function hasDraft(f: Filter | null | undefined): boolean {
  return !!f && !!f.column
}

/** Apply the draft: promote to applied, clear draft. Returns new state. */
export function apply(state: FilterState): FilterState {
  const draft = state.draft
  if (!draft) return state
  if (validate(draft).length > 0) return state // invalid drafts cannot be applied
  const next = {
    ...state,
    draft: null,
    applied: [...state.applied, { ...draft, applied: true, id: draft.id || crypto.randomUUID() }],
  }
  return next
}

/** Cancel: discard the draft, restoring to the applied set (no-op on applied). */
export function cancel(state: FilterState): FilterState {
  return { ...state, draft: null }
}

/** Remove an applied filter by id. */
export function removeFilter(state: FilterState, id: string): FilterState {
  return {
    ...state,
    applied: state.applied.filter((f) => f.id !== id),
  }
}

/** Start editing a new filter (sets draft). */
export function startDraft(state: FilterState, f: Filter): FilterState {
  return { ...state, draft: { ...f, applied: false } }
}

/** Update the draft's field. */
export function updateDraft(
  state: FilterState,
  patch: Partial<Filter>,
): FilterState {
  if (!state.draft) return state
  return { ...state, draft: { ...state.draft, ...patch } }
}

function escapeMdxString(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function escapeMdxMemberName(val: string): string {
  return val.replace(/\]/g, ']]')
}

/**
 * Formats a filter column name (`Dimension.Level` or `Measures.Unit Sales`)
 * into a bracketed MDX reference (`[Dimension].[Level]` or `[Measures].[Unit Sales]`).
 */
export function toMdxHierarchyRef(column: string): string {
  const trimmed = column.trim()
  if (!trimmed) return '[Dimension].[Level]'
  if (trimmed.startsWith('[')) return trimmed
  const parts = trimmed
    .split('.')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length === 0) return '[Dimension].[Level]'
  return parts.map((p) => `[${escapeMdxMemberName(p)}]`).join('.')
}

export interface MdxFilterCompilation {
  mdx: string
  slicerCount: number
  rowFilterCount: number
  unmappedCount: number
}

/**
 * Translates applied Filter Builder rules into a runnable MDX query with
 * `WHERE (...)` slicer sets and/or `Filter(<set>, <expr>)` row predicates.
 */
export function filtersToMdxQuery(options: {
  cube: string
  measure: string
  rowAxisRef?: string
  filters: Filter[]
}): MdxFilterCompilation {
  const cube = options.cube.trim() || 'Sales'
  const measure = options.measure.trim() || 'Unit Sales'
  const rowAxisRef = options.rowAxisRef?.trim()

  const slicerTerms: string[] = []
  const rowPredicates: string[] = []
  const unmappedComments: string[] = []
  let filterTargetRef = rowAxisRef || ''

  for (const f of options.filters) {
    const colRef = toMdxHierarchyRef(f.column)
    const isMeasureCol = f.column.trim().toLowerCase().startsWith('measures.')
    if (!isMeasureCol && !filterTargetRef) {
      filterTargetRef = colRef
    }
    const rawVal = (f.value ?? '').trim()

    if (isMeasureCol) {
      const mExpr = colRef
      if (f.kind === 'numeric' || !Number.isNaN(Number(rawVal))) {
        if (f.op === 'eq' && rawVal !== '') rowPredicates.push(`${mExpr} = ${Number(rawVal)}`)
        else if (f.op === 'ne' && rawVal !== '') rowPredicates.push(`${mExpr} <> ${Number(rawVal)}`)
        else if (f.op === 'gt' && rawVal !== '') rowPredicates.push(`${mExpr} > ${Number(rawVal)}`)
        else if (f.op === 'lt' && rawVal !== '') rowPredicates.push(`${mExpr} < ${Number(rawVal)}`)
        else if (f.op === 'gte' && rawVal !== '') rowPredicates.push(`${mExpr} >= ${Number(rawVal)}`)
        else if (f.op === 'lte' && rawVal !== '') rowPredicates.push(`${mExpr} <= ${Number(rawVal)}`)
        else if (f.op === 'between') {
          const [lo, hi] = rawVal.split(',').map((s) => s.trim())
          if (lo && hi) rowPredicates.push(`(${mExpr} >= ${Number(lo)} AND ${mExpr} <= ${Number(hi)})`)
          else unmappedComments.push(`-- Filter note: ${f.column} ${opLabel(f.op)} ${f.value}`)
        } else if (f.op === 'isNull') rowPredicates.push(`IsEmpty(${mExpr})`)
        else if (f.op === 'isNotNull') rowPredicates.push(`NOT IsEmpty(${mExpr})`)
        else unmappedComments.push(`-- Filter note: ${f.column} ${opLabel(f.op)} ${f.value}`)
      } else {
        unmappedComments.push(`-- Filter note: ${f.column} ${opLabel(f.op)} ${f.value}`)
      }
      continue
    }

    // Dimension / level filter
    const targetMember = `${colRef}.CurrentMember.Name`
    switch (f.op) {
      case 'eq':
        if (rawVal) {
          slicerTerms.push(`${colRef}.[${escapeMdxMemberName(rawVal)}]`)
        }
        break
      case 'in': {
        const items = rawVal
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
        if (items.length === 1) {
          slicerTerms.push(`${colRef}.[${escapeMdxMemberName(items[0])}]`)
        } else if (items.length > 1) {
          slicerTerms.push(
            `{${items.map((v) => `${colRef}.[${escapeMdxMemberName(v)}]`).join(', ')}}`,
          )
        }
        break
      }
      case 'ne':
        if (rawVal) {
          rowPredicates.push(`${targetMember} <> "${escapeMdxString(rawVal)}"`)
        }
        break
      case 'contains':
        if (rawVal) {
          rowPredicates.push(`InStr(1, ${targetMember}, "${escapeMdxString(rawVal)}") > 0`)
        }
        break
      case 'startsWith':
        if (rawVal) {
          rowPredicates.push(
            `Left(${targetMember}, ${rawVal.length}) = "${escapeMdxString(rawVal)}"`,
          )
        }
        break
      case 'endsWith':
        if (rawVal) {
          rowPredicates.push(
            `Right(${targetMember}, ${rawVal.length}) = "${escapeMdxString(rawVal)}"`,
          )
        }
        break
      case 'gt':
      case 'lt':
      case 'gte':
      case 'lte': {
        const sym = f.op === 'gt' ? '>' : f.op === 'lt' ? '<' : f.op === 'gte' ? '>=' : '<='
        const cmpVal =
          f.kind === 'numeric' && rawVal !== '' && Number.isFinite(Number(rawVal))
            ? String(Number(rawVal))
            : `"${escapeMdxString(rawVal)}"`
        rowPredicates.push(`${targetMember} ${sym} ${cmpVal}`)
        break
      }
      case 'between': {
        const [lo, hi] = rawVal.split(',').map((s) => s.trim())
        if (lo && hi) {
          const isNum =
            f.kind === 'numeric' && Number.isFinite(Number(lo)) && Number.isFinite(Number(hi))
          const loExpr = isNum ? String(Number(lo)) : `"${escapeMdxString(lo)}"`
          const hiExpr = isNum ? String(Number(hi)) : `"${escapeMdxString(hi)}"`
          rowPredicates.push(`(${targetMember} >= ${loExpr} AND ${targetMember} <= ${hiExpr})`)
        } else {
          unmappedComments.push(`-- Filter note: ${f.column} ${opLabel(f.op)} ${f.value}`)
        }
        break
      }
      case 'isNull':
        rowPredicates.push(`IsEmpty(${colRef}.CurrentMember)`)
        break
      case 'isNotNull':
        rowPredicates.push(`NOT IsEmpty(${colRef}.CurrentMember)`)
        break
      default:
        unmappedComments.push(`-- Filter note: ${f.column} ${opLabel(f.op)} ${f.value}`)
    }
  }

  let rowsClause = ''
  if (rowPredicates.length > 0 && filterTargetRef) {
    rowsClause = `,\n  Filter(\n    {${filterTargetRef}.Members},\n    ${rowPredicates.join(' AND ')}\n  ) ON ROWS`
  } else if (rowAxisRef) {
    rowsClause = `,\n  {${rowAxisRef}.Members} ON ROWS`
  }

  const whereClause =
    slicerTerms.length === 1
      ? `\nWHERE (${slicerTerms[0]})`
      : slicerTerms.length > 1
        ? `\nWHERE (${slicerTerms.join(', ')})`
        : ''

  const header = unmappedComments.length > 0 ? `${unmappedComments.join('\n')}\n` : ''
  const mdx = `${header}SELECT\n  {[Measures].[${escapeMdxMemberName(measure)}]} ON COLUMNS${rowsClause}\nFROM [${escapeMdxMemberName(cube)}]${whereClause}`

  return {
    mdx,
    slicerCount: slicerTerms.length,
    rowFilterCount: rowPredicates.length,
    unmappedCount: unmappedComments.length,
  }
}
