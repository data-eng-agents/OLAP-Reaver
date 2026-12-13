import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  DEFAULT_RESULT_RENDER_LIMIT,
  computeResultsWindow,
} from './resultsWindow.ts'

test('computeResultsWindow keeps all rows when count <= limit', () => {
  const rows = [['A', 1], ['B', 2], ['C', 3]]
  const win = computeResultsWindow(rows, { showAllRows: false })
  assert.equal(DEFAULT_RESULT_RENDER_LIMIT, 500)
  assert.equal(win.visibleRows.length, 3)
  assert.equal(win.totalRows, 3)
  assert.equal(win.hiddenRowCount, 0)
  assert.equal(win.isCapped, false)
  assert.equal(win.isExpandedBeyondCap, false)
})

test('computeResultsWindow caps at 500 rows by default when exceeded', () => {
  const rows = Array.from({ length: 640 }, (_, i) => [`Brand ${i}`, i])
  const win = computeResultsWindow(rows, { showAllRows: false })
  assert.equal(win.visibleRows.length, 500)
  assert.equal(win.visibleRows[0][0], 'Brand 0')
  assert.equal(win.visibleRows[499][0], 'Brand 499')
  assert.equal(win.totalRows, 640)
  assert.equal(win.hiddenRowCount, 140)
  assert.equal(win.isCapped, true)
  assert.equal(win.isExpandedBeyondCap, false)
})

test('computeResultsWindow unlocks full virtualized array when showAllRows is true', () => {
  const rows = Array.from({ length: 640 }, (_, i) => [`Brand ${i}`, i])
  const win = computeResultsWindow(rows, { showAllRows: true })
  assert.equal(win.visibleRows.length, 640)
  assert.equal(win.visibleRows[639][0], 'Brand 639')
  assert.equal(win.hiddenRowCount, 0)
  assert.equal(win.isCapped, false)
  assert.equal(win.isExpandedBeyondCap, true)
})

test('computeResultsWindow handles empty rows and custom limits safely', () => {
  const emptyWin = computeResultsWindow([], { showAllRows: true, limit: 10 })
  assert.equal(emptyWin.visibleRows.length, 0)
  assert.equal(emptyWin.isCapped, false)
  assert.equal(emptyWin.isExpandedBeyondCap, false)

  const customCap = computeResultsWindow([1, 2, 3, 4, 5], { showAllRows: false, limit: 2 })
  assert.deepEqual(customCap.visibleRows, [1, 2])
  assert.equal(customCap.hiddenRowCount, 3)
  assert.equal(customCap.isCapped, true)
})
