import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DASHBOARD_KPI_CATALOG,
  DASHBOARD_KPI_STORAGE_KEY,
  computeDashboardKpiCards,
  defaultDashboardKpiPrefs,
  formatBytes,
  loadDashboardKpiPrefs,
  moveKpiMetric,
  resetDashboardKpiPrefs,
  saveDashboardKpiPrefs,
  toggleKpiMetric,
  type StorageLike,
} from './dashboardKpis.ts'
import type { ActiveQuery, AuditSummarySnapshot, CacheStatsWire } from './auditManager.ts'

function makeMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v)
    },
    removeItem: (k) => {
      map.delete(k)
    },
  }
}

const SAMPLE_CACHE: CacheStatsWire = {
  l0_schemas: { entries: 4, weighted_bytes: 2048, hits: 12, misses: 1, hit_rate: 0.923 },
  l1_members: { entries: 18, weighted_bytes: 8192, hits: 40, misses: 10, hit_rate: 0.8 },
  l2_plans: { entries: 9, weighted_bytes: 4096, hits: 15, misses: 5, hit_rate: 0.75 },
  l3_results: { entries: 6, weighted_bytes: 32768, hits: 18, misses: 6, hit_rate: 0.75 },
  total_hits: 85,
  total_misses: 22,
  overall_hit_rate: 85 / 107,
}

const SAMPLE_AUDIT: AuditSummarySnapshot = {
  totalQueries: 20,
  successfulQueries: 19,
  failedQueries: 1,
  totalEvents: 40,
  errorEvents: 1,
  avgQueryDurationMs: 42,
  activeQueries: 2,
  cacheHitRate: 79.4,
  cacheEntries: 37,
  cacheWeightedBytes: 47104,
}

const SAMPLE_ACTIVE: ActiveQuery[] = [
  {
    requestId: 'req-1',
    cube: 'Sales',
    backend: 'clickhouse',
    mdxPreview: 'SELECT {[Measures].[Unit Sales]} ON 0 FROM [Sales]',
    userId: 'analyst',
    startedAt: '2026-12-17T01:00:00Z',
    elapsedMs: 1450,
    status: 'running',
  },
  {
    requestId: 'req-2',
    cube: 'Inventory',
    backend: 'clickhouse',
    mdxPreview: 'SELECT {[Measures].[Warehouse Cost]} ON 0 FROM [Inventory]',
    userId: 'analyst',
    startedAt: '2026-12-17T01:00:01Z',
    elapsedMs: 320,
    status: 'running',
  },
]

test('defaultDashboardKpiPrefs returns 4 core KPI cards and full 6-card order', () => {
  const prefs = defaultDashboardKpiPrefs()
  assert.deepEqual(prefs.visibleIds, [
    'cache_hit_ratio',
    'active_queries',
    'l3_result_cache',
    'avg_latency',
  ])
  assert.equal(prefs.order.length, DASHBOARD_KPI_CATALOG.length)
  assert.equal(prefs.cacheHitTargetPct, 70)
  assert.equal(prefs.activeQueryWarnThreshold, 5)
  assert.equal(prefs.livePolling, true)
})

test('loadDashboardKpiPrefs recovers cleanly from corrupt JSON and clamps out-of-range thresholds', () => {
  const corrupt = makeMemoryStorage({ [DASHBOARD_KPI_STORAGE_KEY]: '{not-valid-json' })
  assert.deepEqual(loadDashboardKpiPrefs(corrupt), defaultDashboardKpiPrefs())

  const dirty = makeMemoryStorage({
    [DASHBOARD_KPI_STORAGE_KEY]: JSON.stringify({
      visibleIds: ['active_queries', 'nonexistent', 'active_queries'],
      order: ['avg_latency', 'unknown'],
      cacheHitTargetPct: 999,
      activeQueryWarnThreshold: 0,
      livePolling: false,
      density: 'standard',
    }),
  })
  const loaded = loadDashboardKpiPrefs(dirty)
  assert.deepEqual(loaded.visibleIds, ['active_queries'])
  assert.equal(loaded.order[0], 'avg_latency')
  assert.equal(loaded.order.length, DASHBOARD_KPI_CATALOG.length)
  assert.equal(loaded.cacheHitTargetPct, 100)
  assert.equal(loaded.activeQueryWarnThreshold, 1)
  assert.equal(loaded.livePolling, false)
  assert.equal(loaded.density, 'standard')
})

test('toggleKpiMetric, moveKpiMetric, saveDashboardKpiPrefs, and resetDashboardKpiPrefs behave deterministically', () => {
  const store = makeMemoryStorage()
  let prefs = defaultDashboardKpiPrefs()

  // Preserve intentional empty state (user unchecked all cards)
  for (const id of [...prefs.visibleIds]) {
    prefs = toggleKpiMetric(prefs, id)
  }
  assert.deepEqual(prefs.visibleIds, [])
  saveDashboardKpiPrefs(prefs, store)
  assert.deepEqual(loadDashboardKpiPrefs(store).visibleIds, [])

  // Add back & reorder
  prefs = toggleKpiMetric(prefs, 'query_success_rate')
  prefs = moveKpiMetric(prefs, 'query_success_rate', 'left')
  const prevIdx = defaultDashboardKpiPrefs().order.indexOf('query_success_rate')
  assert.equal(prefs.order.indexOf('query_success_rate'), prevIdx - 1)

  const reset = resetDashboardKpiPrefs(store)
  assert.deepEqual(reset, defaultDashboardKpiPrefs())
  assert.deepEqual(loadDashboardKpiPrefs(store), defaultDashboardKpiPrefs())
})

test('computeDashboardKpiCards calculates connected cache hit ratios, L0-L3 breakdown, and active query counts', () => {
  const prefs = {
    ...defaultDashboardKpiPrefs(),
    visibleIds: DASHBOARD_KPI_CATALOG.map((d) => d.id),
  }

  const cards = computeDashboardKpiCards({
    connected: true,
    cacheStats: SAMPLE_CACHE,
    auditSummary: SAMPLE_AUDIT,
    activeQueries: SAMPLE_ACTIVE,
    cubeCount: 3,
    databaseCount: 2,
    prefs,
  })

  assert.equal(cards.length, 6)

  const cacheCard = cards.find((c) => c.id === 'cache_hit_ratio')!
  assert.equal(cacheCard.value, '79.4')
  assert.equal(cacheCard.unit, '%')
  assert.equal(cacheCard.status, 'ok')
  assert.equal(cacheCard.statusLabel, 'Above target')
  assert.equal(cacheCard.tierBreakdown?.length, 4)
  assert.equal(cacheCard.tierBreakdown?.[0].key, 'L0')
  assert.equal(cacheCard.tierBreakdown?.[3].hitRatePct, 75)

  const activeCard = cards.find((c) => c.id === 'active_queries')!
  assert.equal(activeCard.value, '2')
  assert.equal(activeCard.status, 'ok')
  assert.equal(activeCard.statusLabel, 'Running')
  assert.match(activeCard.subtitle, /Sales \+1 · max 1450 ms/)

  const l3Card = cards.find((c) => c.id === 'l3_result_cache')!
  assert.equal(l3Card.value, '75.0')
  assert.equal(l3Card.unit, '%')
  assert.match(l3Card.subtitle, /6 entries · 32 KB/)

  const latencyCard = cards.find((c) => c.id === 'avg_latency')!
  assert.equal(latencyCard.value, '42')
  assert.equal(latencyCard.unit, 'ms')
  assert.equal(latencyCard.status, 'ok')

  const successCard = cards.find((c) => c.id === 'query_success_rate')!
  assert.equal(successCard.value, '95.0')
  assert.equal(successCard.status, 'warn')

  const footprintCard = cards.find((c) => c.id === 'semantic_footprint')!
  assert.equal(footprintCard.value, '3')
  assert.equal(footprintCard.unit, 'cubes')
  assert.match(footprintCard.subtitle, /2 DBs · 37 cached · 46 KB/)
})

test('computeDashboardKpiCards flags below-target cache hits, elevated active queries, zero lookups, and offline states honestly', () => {
  const prefs = {
    ...defaultDashboardKpiPrefs(),
    cacheHitTargetPct: 90,
    activeQueryWarnThreshold: 2,
  }

  const alerted = computeDashboardKpiCards({
    connected: true,
    cacheStats: {
      ...SAMPLE_CACHE,
      total_hits: 5,
      total_misses: 15,
      overall_hit_rate: 0.25,
    },
    auditSummary: { ...SAMPLE_AUDIT, avgQueryDurationMs: 2500 },
    activeQueries: SAMPLE_ACTIVE,
    cubeCount: 1,
    databaseCount: 1,
    prefs,
  })

  assert.equal(alerted.find((c) => c.id === 'cache_hit_ratio')?.status, 'error')
  assert.equal(alerted.find((c) => c.id === 'cache_hit_ratio')?.statusLabel, 'Below target')
  assert.equal(alerted.find((c) => c.id === 'active_queries')?.status, 'warn')
  assert.equal(alerted.find((c) => c.id === 'active_queries')?.statusLabel, 'Elevated')
  assert.equal(alerted.find((c) => c.id === 'avg_latency')?.status, 'error')

  const zeroLookups = computeDashboardKpiCards({
    connected: true,
    cacheStats: {
      l0_schemas: { entries: 0, weighted_bytes: 0, hits: 0, misses: 0, hit_rate: 0 },
      l1_members: { entries: 0, weighted_bytes: 0, hits: 0, misses: 0, hit_rate: 0 },
      l2_plans: { entries: 0, weighted_bytes: 0, hits: 0, misses: 0, hit_rate: 0 },
      l3_results: { entries: 0, weighted_bytes: 0, hits: 0, misses: 0, hit_rate: 0 },
      total_hits: 0,
      total_misses: 0,
      overall_hit_rate: 0,
    },
    auditSummary: null,
    activeQueries: [],
    cubeCount: 0,
    databaseCount: 0,
    prefs: defaultDashboardKpiPrefs(),
  })
  assert.equal(zeroLookups.find((c) => c.id === 'cache_hit_ratio')?.value, '—')
  assert.equal(zeroLookups.find((c) => c.id === 'cache_hit_ratio')?.status, 'idle')

  const offline = computeDashboardKpiCards({
    connected: false,
    isPreviewMode: false,
    cacheStats: null,
    auditSummary: null,
    activeQueries: [],
    cubeCount: 0,
    databaseCount: 0,
    prefs: defaultDashboardKpiPrefs(),
  })
  assert.ok(offline.every((c) => c.value === '—' && c.statusLabel === 'Offline'))

  const preview = computeDashboardKpiCards({
    connected: false,
    isPreviewMode: true,
    cacheStats: null,
    auditSummary: null,
    activeQueries: [],
    cubeCount: 0,
    databaseCount: 0,
    prefs: defaultDashboardKpiPrefs(),
  })
  assert.ok(preview.every((c) => c.value === '—' && c.statusLabel === 'Preview'))
})

test('formatBytes formats byte sizes concisely', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(1536), '1.5 KB')
  assert.equal(formatBytes(15 * 1024 * 1024), '15 MB')
})

test('computeDashboardKpiCards handles real rolap-server CacheStatsSnapshot payload', () => {
  const cards = computeDashboardKpiCards({
    connected: true,
    cacheStats: {
      enabled: true,
      l0_schema: { entries: 2, hits: 6, misses: 2 },
      l1_members: { entries: 3, hits: 4, misses: 1 },
      l2_plans: { entries: 4, hits: 5, misses: 5 },
      l3_results: { entries: 1, hits: 10, misses: 2 },
      l3_weighted_bytes: 2048,
      l3_max_bytes: 67108864,
      invalidations: 1,
    },
    auditSummary: SAMPLE_AUDIT,
    activeQueries: [],
    cubeCount: 2,
    databaseCount: 1,
    prefs: {
      ...defaultDashboardKpiPrefs(),
      visibleIds: ['cache_hit_ratio', 'l3_result_cache', 'semantic_footprint'],
    },
  })
  const hitCard = cards.find((c) => c.id === 'cache_hit_ratio')!
  assert.equal(hitCard.value, '71.4')
  assert.equal(hitCard.status, 'ok')
  assert.equal(hitCard.tierBreakdown?.[0].hitRatePct, 75)
  const l3Card = cards.find((c) => c.id === 'l3_result_cache')!
  assert.equal(l3Card.value, '83.3')
  assert.match(l3Card.subtitle, /1 entry · 2\.0 KB/)
  const footprint = cards.find((c) => c.id === 'semantic_footprint')!
  assert.match(footprint.subtitle, /10 cached · 2\.0 KB/)
})
