import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  WORKSPACE_BUNDLE_MAX_BYTES,
  buildWorkspaceBundle,
  mergeWorkspaceImport,
  parseWorkspaceBundle,
} from './workspaceBundle.ts'

test('buildWorkspaceBundle strips transient results, errors, and secret keys', () => {
  const bundle = buildWorkspaceBundle({
    tabs: [
      {
        id: 't1',
        title: 'Sales by Brand',
        mdx: 'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales]',
        lastExecutedMdx: 'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales]',
        result: { columns: [{ name: 'Brand' }], rows: [['A']], rowCount: 1, executionTimeMs: 5 },
        error: 'stale error',
        running: true,
        cancelled: false,
        executedAt: 1700000000000,
      },
    ],
    activeTabId: 't1',
    savedQueries: [
      {
        id: 'sq1',
        name: 'Top Brands',
        mdx: 'SELECT {[Measures].[Store Sales]} ON COLUMNS FROM [Sales]',
        database: 'foodmart',
        pinned: true,
        createdAt: 1700000000000,
        updatedAt: 1700000000100,
      },
    ],
    exportedAt: '2026-12-13T03:00:00.000Z',
  })

  assert.equal(bundle.version, 1)
  assert.equal(bundle.app, 'OLAP Reaver')
  assert.equal(bundle.tabs.length, 1)
  assert.equal('result' in bundle.tabs[0], false)
  assert.equal('error' in bundle.tabs[0], false)
  assert.equal('running' in bundle.tabs[0], false)
  assert.equal(bundle.savedQueries.length, 1)
  assert.equal(bundle.savedQueries[0].pinned, true)
})

test('parseWorkspaceBundle rejects malformed JSON and oversized payloads', () => {
  assert.throws(() => parseWorkspaceBundle('{bad json'), /Invalid workspace bundle JSON/)
  assert.throws(() => parseWorkspaceBundle('{"version": 99}'), /Unsupported workspace bundle version/)

  const huge = 'x'.repeat(WORKSPACE_BUNDLE_MAX_BYTES + 16)
  assert.throws(() => parseWorkspaceBundle(huge), /exceeds maximum/)
})

test('mergeWorkspaceImport deduplicates identical tabs and saved queries cleanly', () => {
  const parsed = parseWorkspaceBundle(
    JSON.stringify({
      version: 1,
      app: 'OLAP Reaver',
      exportedAt: '2026-12-13T03:00:00.000Z',
      activeTabId: 'imp-1',
      tabs: [
        { id: 'imp-1', title: 'Existing Query', mdx: 'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales]' },
        { id: 'imp-2', title: 'New Imported Query', mdx: 'SELECT {[Measures].[Store Sales]} ON COLUMNS FROM [Sales]' },
      ],
      savedQueries: [
        { id: 's1', name: 'Existing Saved', mdx: 'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales]', database: 'foodmart', pinned: false },
        { id: 's2', name: 'New Saved', mdx: 'SELECT {[Measures].[Profit]} ON COLUMNS FROM [Sales]', database: 'foodmart', pinned: true },
      ],
    }),
  )

  const merged = mergeWorkspaceImport({
    existingTabs: [
      { id: 'local-1', title: 'Existing Query', mdx: 'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales]' },
    ],
    existingSaved: [
      { id: 'local-s1', name: 'Existing Saved', mdx: 'SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales]', database: 'foodmart', pinned: false, createdAt: 1, updatedAt: 1 },
    ],
    imported: parsed,
  })

  assert.equal(merged.addedTabs.length, 1)
  assert.equal(merged.addedTabs[0].title, 'New Imported Query')
  assert.equal(merged.addedSavedQueries.length, 1)
  assert.equal(merged.addedSavedQueries[0].name, 'New Saved')
})
