/**
 * Pure window calculation for virtualized query result rendering (`T-GRID-VIRTUAL-01`).
 *
 * Keeps default DOM/sort work bounded to `DEFAULT_RESULT_RENDER_LIMIT` (500) while
 * permitting instant expansion to the full virtualized slice when requested.
 * Dependency-free so `node --test` executes natively.
 */

export const DEFAULT_RESULT_RENDER_LIMIT = 500

export interface ResultsWindowState<T> {
  visibleRows: T[]
  totalRows: number
  limit: number
  hiddenRowCount: number
  isCapped: boolean
  isExpandedBeyondCap: boolean
}

export function computeResultsWindow<T>(
  rows: readonly T[],
  options: { showAllRows?: boolean; limit?: number } = {},
): ResultsWindowState<T> {
  const rawLimit = options.limit ?? DEFAULT_RESULT_RENDER_LIMIT
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : DEFAULT_RESULT_RENDER_LIMIT
  const totalRows = Array.isArray(rows) ? rows.length : 0

  if (totalRows === 0) {
    return {
      visibleRows: [],
      totalRows: 0,
      limit,
      hiddenRowCount: 0,
      isCapped: false,
      isExpandedBeyondCap: false,
    }
  }

  const showAll = Boolean(options.showAllRows)
  if (totalRows <= limit) {
    return {
      visibleRows: rows.slice(),
      totalRows,
      limit,
      hiddenRowCount: 0,
      isCapped: false,
      isExpandedBeyondCap: false,
    }
  }

  if (showAll) {
    return {
      visibleRows: rows.slice(),
      totalRows,
      limit,
      hiddenRowCount: 0,
      isCapped: false,
      isExpandedBeyondCap: true,
    }
  }

  return {
    visibleRows: rows.slice(0, limit),
    totalRows,
    limit,
    hiddenRowCount: totalRows - limit,
    isCapped: true,
    isExpandedBeyondCap: false,
  }
}
