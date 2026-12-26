/**
 * Pure domain model, telemetry calculators, and preference persistence for
 * the customizable Dashboard OLAP Telemetry KPI bar (`Index.vue`).
 *
 * Kept dependency-free (no `@/` imports, safe without `window`) so both
 * Vite/Vue and `node --test` execute the exact same logic.
 */

import {
  normalizeCacheStats,
  type ActiveQuery,
  type AuditSummarySnapshot,
  type CacheStatsWire,
  type NormalizedCacheStats,
} from './auditManager.ts'

export const DASHBOARD_KPI_STORAGE_KEY = 'olapreaver.dashboard_kpis.v1'
export const DASHBOARD_KPI_SCHEMA_VERSION = 1

export type DashboardKpiId =
  | 'cache_hit_ratio'
  | 'active_queries'
  | 'l3_result_cache'
  | 'avg_latency'
  | 'query_success_rate'
  | 'semantic_footprint'

export type KpiDensity = 'compact' | 'standard'

export type KpiStatusTone = 'ok' | 'warn' | 'error' | 'idle'

export interface DashboardKpiDefinition {
  id: DashboardKpiId
  label: string
  description: string
  defaultVisible: boolean
}

export const DASHBOARD_KPI_CATALOG: readonly DashboardKpiDefinition[] = [
  {
    id: 'cache_hit_ratio',
    label: 'Cache Hit Ratio',
    description: 'Overall OLAP cache hit percentage across L0 schema through L3 result tiers.',
    defaultVisible: true,
  },
  {
    id: 'active_queries',
    label: 'Active Queries',
    description: 'Real-time count and max elapsed duration of currently running MDX/XMLA queries.',
    defaultVisible: true,
  },
  {
    id: 'l3_result_cache',
    label: 'L3 Result Cache',
    description: 'Hit efficiency, cached entries, and weighted memory size for L3 query results.',
    defaultVisible: true,
  },
  {
    id: 'avg_latency',
    label: 'Avg Query Latency',
    description: 'Mean execution duration in milliseconds across audited queries.',
    defaultVisible: true,
  },
  {
    id: 'query_success_rate',
    label: 'Query Success Rate',
    description: 'Percentage of audited queries completing without error, cancellation, or governor rejection.',
    defaultVisible: false,
  },
  {
    id: 'semantic_footprint',
    label: 'Semantic Footprint',
    description: 'Loaded cubes, configured databases, and total L0–L3 cache memory footprint.',
    defaultVisible: false,
  },
] as const

const VALID_KPI_IDS = new Set<DashboardKpiId>(DASHBOARD_KPI_CATALOG.map((d) => d.id))

export interface DashboardKpiPrefs {
  version: number
  visibleIds: DashboardKpiId[]
  order: DashboardKpiId[]
  cacheHitTargetPct: number
  activeQueryWarnThreshold: number
  livePolling: boolean
  density: KpiDensity
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

export interface KpiTierBreakdownItem {
  key: 'L0' | 'L1' | 'L2' | 'L3'
  label: string
  hitRatePct: number | null
  hits: number
  misses: number
  entries: number
}

export interface DashboardKpiCard {
  id: DashboardKpiId
  label: string
  value: string
  unit?: string
  subtitle: string
  detail?: string
  status: KpiStatusTone
  statusLabel: string
  ratioPct?: number | null
  targetPct?: number
  tierBreakdown?: KpiTierBreakdownItem[]
  routeTo?: { path: string; query?: Record<string, string> }
}

export interface ComputeDashboardKpisInput {
  connected: boolean
  isPreviewMode?: boolean
  cacheStats: CacheStatsWire | null
  auditSummary: AuditSummarySnapshot | null
  activeQueries: ActiveQuery[]
  cubeCount: number
  databaseCount: number
  prefs: DashboardKpiPrefs
}

export function defaultDashboardKpiPrefs(): DashboardKpiPrefs {
  return {
    version: DASHBOARD_KPI_SCHEMA_VERSION,
    visibleIds: DASHBOARD_KPI_CATALOG.filter((d) => d.defaultVisible).map((d) => d.id),
    order: DASHBOARD_KPI_CATALOG.map((d) => d.id),
    cacheHitTargetPct: 70,
    activeQueryWarnThreshold: 5,
    livePolling: true,
    density: 'compact',
  }
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  const rounded = Math.round(value)
  return Math.min(max, Math.max(min, rounded))
}

function normalizeIdList(raw: unknown): DashboardKpiId[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<DashboardKpiId>()
  const out: DashboardKpiId[] = []
  for (const item of raw) {
    if (typeof item === 'string' && VALID_KPI_IDS.has(item as DashboardKpiId)) {
      const id = item as DashboardKpiId
      if (!seen.has(id)) {
        seen.add(id)
        out.push(id)
      }
    }
  }
  return out
}

export function sanitizeDashboardKpiPrefs(raw: unknown): DashboardKpiPrefs {
  const defaults = defaultDashboardKpiPrefs()
  if (!raw || typeof raw !== 'object') return defaults
  const obj = raw as Record<string, unknown>

  // Preserve explicitly empty array when caller deliberately hid all KPIs
  const hasVisibleArray = Array.isArray(obj.visibleIds)
  const sanitizedVisible = hasVisibleArray
    ? normalizeIdList(obj.visibleIds)
    : defaults.visibleIds

  const rawOrder = normalizeIdList(obj.order)
  const orderSet = new Set(rawOrder)
  const fullOrder: DashboardKpiId[] = [
    ...rawOrder,
    ...defaults.order.filter((id) => !orderSet.has(id)),
  ]

  return {
    version: DASHBOARD_KPI_SCHEMA_VERSION,
    visibleIds: sanitizedVisible,
    order: fullOrder,
    cacheHitTargetPct: clampInt(obj.cacheHitTargetPct, defaults.cacheHitTargetPct, 1, 100),
    activeQueryWarnThreshold: clampInt(
      obj.activeQueryWarnThreshold,
      defaults.activeQueryWarnThreshold,
      1,
      500,
    ),
    livePolling: typeof obj.livePolling === 'boolean' ? obj.livePolling : defaults.livePolling,
    density: obj.density === 'standard' || obj.density === 'compact' ? obj.density : defaults.density,
  }
}

function resolveStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) return explicit
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? (globalThis.localStorage as StorageLike)
      : null
  } catch {
    return null
  }
}

export function loadDashboardKpiPrefs(storage?: StorageLike | null): DashboardKpiPrefs {
  const store = resolveStorage(storage)
  if (!store) return defaultDashboardKpiPrefs()
  try {
    const raw = store.getItem(DASHBOARD_KPI_STORAGE_KEY)
    if (!raw) return defaultDashboardKpiPrefs()
    return sanitizeDashboardKpiPrefs(JSON.parse(raw))
  } catch {
    return defaultDashboardKpiPrefs()
  }
}

export function saveDashboardKpiPrefs(
  prefs: DashboardKpiPrefs,
  storage?: StorageLike | null,
): DashboardKpiPrefs {
  const clean = sanitizeDashboardKpiPrefs(prefs)
  const store = resolveStorage(storage)
  if (store) {
    try {
      store.setItem(DASHBOARD_KPI_STORAGE_KEY, JSON.stringify(clean))
    } catch {
      // Ignore storage quota / security errors cleanly.
    }
  }
  return clean
}

export function resetDashboardKpiPrefs(storage?: StorageLike | null): DashboardKpiPrefs {
  const defaults = defaultDashboardKpiPrefs()
  saveDashboardKpiPrefs(defaults, storage)
  return defaults
}

export function toggleKpiMetric(
  prefs: DashboardKpiPrefs,
  id: DashboardKpiId,
): DashboardKpiPrefs {
  const clean = sanitizeDashboardKpiPrefs(prefs)
  const exists = clean.visibleIds.includes(id)
  const nextVisible = exists
    ? clean.visibleIds.filter((v) => v !== id)
    : [...clean.visibleIds, id]
  return {
    ...clean,
    visibleIds: nextVisible,
  }
}

export function moveKpiMetric(
  prefs: DashboardKpiPrefs,
  id: DashboardKpiId,
  direction: 'left' | 'right',
): DashboardKpiPrefs {
  const clean = sanitizeDashboardKpiPrefs(prefs)
  const idx = clean.order.indexOf(id)
  if (idx === -1) return clean
  const targetIdx = direction === 'left' ? idx - 1 : idx + 1
  if (targetIdx < 0 || targetIdx >= clean.order.length) return clean
  const nextOrder = [...clean.order]
  const [item] = nextOrder.splice(idx, 1)
  nextOrder.splice(targetIdx, 0, item)
  return {
    ...clean,
    order: nextOrder,
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx++
  }
  const formatted = val >= 10 || idx === 0 ? Math.round(val).toString() : val.toFixed(1)
  return `${formatted} ${units[idx]}`
}

function buildTierBreakdown(cache: NormalizedCacheStats | null): KpiTierBreakdownItem[] | undefined {
  if (!cache) return undefined
  return [
    {
      key: 'L0',
      label: 'Schemas',
      hitRatePct: cache.l0Schema.hitRatePct,
      hits: cache.l0Schema.hits,
      misses: cache.l0Schema.misses,
      entries: cache.l0Schema.entries,
    },
    {
      key: 'L1',
      label: 'Members',
      hitRatePct: cache.l1Members.hitRatePct,
      hits: cache.l1Members.hits,
      misses: cache.l1Members.misses,
      entries: cache.l1Members.entries,
    },
    {
      key: 'L2',
      label: 'Plans',
      hitRatePct: cache.l2Plans.hitRatePct,
      hits: cache.l2Plans.hits,
      misses: cache.l2Plans.misses,
      entries: cache.l2Plans.entries,
    },
    {
      key: 'L3',
      label: 'Results',
      hitRatePct: cache.l3Results.hitRatePct,
      hits: cache.l3Results.hits,
      misses: cache.l3Results.misses,
      entries: cache.l3Results.entries,
    },
  ]
}

function computeSingleCard(
  id: DashboardKpiId,
  input: ComputeDashboardKpisInput,
): DashboardKpiCard {
  const def = DASHBOARD_KPI_CATALOG.find((d) => d.id === id)!
  const prefs = input.prefs

  if (!input.connected) {
    const idleLabel = input.isPreviewMode ? 'Preview' : 'Offline'
    return {
      id,
      label: def.label,
      value: '—',
      subtitle: input.isPreviewMode
        ? 'Desktop runtime or live server needed for metrics'
        : 'Control plane unreachable',
      status: 'idle',
      statusLabel: idleLabel,
    }
  }

  switch (id) {
    case 'cache_hit_ratio': {
      const cache = input.cacheStats ? normalizeCacheStats(input.cacheStats) : null
      const hits = cache?.totalHits ?? 0
      const misses = cache?.totalMisses ?? 0
      let hitRatePct: number | null = cache?.overallHitRatePct ?? null
      if (hitRatePct === null && input.auditSummary?.cacheHitRate !== null && input.auditSummary?.cacheHitRate !== undefined) {
        hitRatePct = input.auditSummary.cacheHitRate
      }

      const tierBreakdown = buildTierBreakdown(cache)

      if (hitRatePct === null) {
        return {
          id,
          label: def.label,
          value: '—',
          subtitle: '0 cache lookups recorded',
          detail: `Target ≥ ${prefs.cacheHitTargetPct}%`,
          status: 'idle',
          statusLabel: 'No lookups',
          ratioPct: null,
          targetPct: prefs.cacheHitTargetPct,
          tierBreakdown,
          routeTo: { path: '/logs', query: { tab: 'events' } },
        }
      }

      const target = prefs.cacheHitTargetPct
      const status: KpiStatusTone =
        hitRatePct >= target ? 'ok' : hitRatePct >= Math.max(0, target - 20) ? 'warn' : 'error'

      return {
        id,
        label: def.label,
        value: hitRatePct.toFixed(1),
        unit: '%',
        subtitle: cache
          ? `${hits.toLocaleString('en-US')} hits · ${misses.toLocaleString('en-US')} miss`
          : 'From audit summary',
        detail: `Target ≥ ${target}%`,
        status,
        statusLabel: hitRatePct >= target ? 'Above target' : 'Below target',
        ratioPct: hitRatePct,
        targetPct: target,
        tierBreakdown,
        routeTo: { path: '/logs', query: { tab: 'events' } },
      }
    }

    case 'active_queries': {
      const running = input.activeQueries
      const count =
        running.length > 0 ? running.length : (input.auditSummary?.activeQueries ?? 0)
      const longestMs = running.reduce((acc, q) => Math.max(acc, q.elapsedMs ?? 0), 0)
      const warnThreshold = prefs.activeQueryWarnThreshold
      const status: KpiStatusTone =
        count >= warnThreshold * 2
          ? 'error'
          : count >= warnThreshold
            ? 'warn'
            : count > 0
              ? 'ok'
              : 'idle'
      const statusLabel =
        count >= warnThreshold ? 'Elevated' : count > 0 ? 'Running' : 'Idle'

      let subtitle = `Alert threshold ≥ ${warnThreshold}`
      if (running.length > 0) {
        const lead = running[0].cube || 'Query'
        const extra = running.length > 1 ? ` +${running.length - 1}` : ''
        subtitle = `${lead}${extra} · max ${Math.round(longestMs)} ms`
      } else if (count > 0) {
        subtitle = `${count} active in flight`
      }

      return {
        id,
        label: def.label,
        value: String(count),
        subtitle,
        status,
        statusLabel,
        routeTo: { path: '/logs', query: { tab: 'queries' } },
      }
    }

    case 'l3_result_cache': {
      const normalized = input.cacheStats ? normalizeCacheStats(input.cacheStats) : null
      const hasL3 = Boolean(input.cacheStats?.l3_results)
      if (!normalized || !hasL3) {
        const entries = input.auditSummary?.cacheEntries ?? 0
        const bytes = formatBytes(input.auditSummary?.cacheWeightedBytes ?? 0)
        return {
          id,
          label: def.label,
          value: String(entries),
          unit: entries === 1 ? 'entry' : 'entries',
          subtitle: `Combined cache · ${bytes}`,
          status: entries > 0 ? 'ok' : 'idle',
          statusLabel: entries > 0 ? 'Active' : 'Empty',
          routeTo: { path: '/logs', query: { tab: 'events' } },
        }
      }

      const l3 = normalized.l3Results
      const l3Pct = l3.hitRatePct
      const bytes = formatBytes(l3.weightedBytes)
      const entries = l3.entries

      if (l3Pct === null) {
        return {
          id,
          label: def.label,
          value: String(entries),
          unit: entries === 1 ? 'entry' : 'entries',
          subtitle: `${bytes} stored · 0 hits yet`,
          status: entries > 0 ? 'ok' : 'idle',
          statusLabel: entries > 0 ? 'Primed' : 'Cold',
          routeTo: { path: '/logs', query: { tab: 'events' } },
        }
      }

      return {
        id,
        label: def.label,
        value: l3Pct.toFixed(1),
        unit: '%',
        subtitle: `${entries} ${entries === 1 ? 'entry' : 'entries'} · ${bytes}`,
        detail: `${l3.hits.toLocaleString('en-US')} hits · ${l3.misses.toLocaleString('en-US')} miss`,
        status: l3Pct >= prefs.cacheHitTargetPct ? 'ok' : 'warn',
        statusLabel: l3Pct >= prefs.cacheHitTargetPct ? 'Warm' : 'Warming',
        ratioPct: l3Pct,
        targetPct: prefs.cacheHitTargetPct,
        routeTo: { path: '/logs', query: { tab: 'events' } },
      }
    }

    case 'avg_latency': {
      const avgMs = input.auditSummary?.avgQueryDurationMs ?? null
      const total = input.auditSummary?.totalQueries ?? 0
      const okCount = input.auditSummary?.successfulQueries ?? 0
      const errCount = input.auditSummary?.failedQueries ?? 0

      if (avgMs === null) {
        return {
          id,
          label: def.label,
          value: '—',
          subtitle: total > 0 ? `${total} queries recorded` : 'No audited queries yet',
          status: 'idle',
          statusLabel: 'No samples',
          routeTo: { path: '/logs', query: { tab: 'queries' } },
        }
      }

      const status: KpiStatusTone = avgMs <= 500 ? 'ok' : avgMs <= 2000 ? 'warn' : 'error'
      const statusLabel = avgMs <= 500 ? 'Fast' : avgMs <= 2000 ? 'Moderate' : 'Slow'

      return {
        id,
        label: def.label,
        value: String(avgMs),
        unit: 'ms',
        subtitle: `${total.toLocaleString('en-US')} total · ${okCount} ok · ${errCount} err`,
        status,
        statusLabel,
        routeTo: { path: '/logs', query: { tab: 'queries' } },
      }
    }

    case 'query_success_rate': {
      const total = input.auditSummary?.totalQueries ?? 0
      const okCount = input.auditSummary?.successfulQueries ?? 0
      const errCount = input.auditSummary?.failedQueries ?? 0

      if (total === 0) {
        return {
          id,
          label: def.label,
          value: '—',
          subtitle: '0 queries executed',
          status: 'idle',
          statusLabel: 'No queries',
          routeTo: { path: '/logs', query: { tab: 'queries' } },
        }
      }

      const pct = Number(((okCount / total) * 100).toFixed(1))
      const status: KpiStatusTone = pct >= 98 ? 'ok' : pct >= 90 ? 'warn' : 'error'
      const statusLabel = pct >= 98 ? 'Healthy' : pct >= 90 ? 'Degraded' : 'Attention'

      return {
        id,
        label: def.label,
        value: pct.toFixed(1),
        unit: '%',
        subtitle: `${okCount} ok · ${errCount} failed/cancelled`,
        status,
        statusLabel,
        ratioPct: pct,
        routeTo: { path: '/logs', query: { tab: 'queries' } },
      }
    }

    case 'semantic_footprint': {
      const normalized = input.cacheStats ? normalizeCacheStats(input.cacheStats) : null
      const entries = normalized
        ? normalized.totalEntries
        : (input.auditSummary?.cacheEntries ?? 0)
      const weightedBytes = normalized
        ? normalized.totalWeightedBytes
        : (input.auditSummary?.cacheWeightedBytes ?? 0)

      return {
        id,
        label: def.label,
        value: String(input.cubeCount),
        unit: input.cubeCount === 1 ? 'cube' : 'cubes',
        subtitle: `${input.databaseCount} DBs · ${entries} cached · ${formatBytes(weightedBytes)}`,
        status: input.cubeCount > 0 ? 'ok' : 'warn',
        statusLabel: input.cubeCount > 0 ? 'Loaded' : 'No cubes',
        routeTo: { path: '/schema' },
      }
    }
  }
}

export function computeDashboardKpiCards(
  input: ComputeDashboardKpisInput,
): DashboardKpiCard[] {
  const cleanPrefs = sanitizeDashboardKpiPrefs(input.prefs)
  const visibleSet = new Set(cleanPrefs.visibleIds)
  const orderedVisible = cleanPrefs.order.filter((id) => visibleSet.has(id))
  const normalizedInput: ComputeDashboardKpisInput = { ...input, prefs: cleanPrefs }
  return orderedVisible.map((id) => computeSingleCard(id, normalizedInput))
}
