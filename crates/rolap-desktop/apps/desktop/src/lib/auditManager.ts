/**
 * Pure domain mappers & helpers for the Centralized Log & Audit Manager
 * (`/logs/events`, `/logs/summary`, `/queries/active`, `/cache/stats`).
 *
 * Kept dependency-free (no `@/` imports) so both Vite/Vue and `node --test`
 * execute the exact same functions.
 */

export type EventStatusName = 'ok' | 'warn' | 'error'

export interface SystemEventWire {
  event_id?: string
  id?: string
  event_type: string
  actor: string | null
  target: string | null
  status: EventStatusName | string
  detail: string | null
  request_id: string | null
  created_at: string
}

export interface SystemEventPageWire {
  entries: SystemEventWire[] | null
  total: number
  page: number
  page_size: number
  has_next: boolean
  has_prev: boolean
}

export interface SystemEvent {
  id: string
  eventType: string
  actor: string
  target: string
  status: string
  detail: string | null
  requestId: string | null
  createdAt: string
}

export interface SystemEventPage {
  entries: SystemEvent[]
  total: number
  page: number
  pageSize: number
  hasNext: boolean
  hasPrev: boolean
}

export interface TierStatsWire {
  entries: number
  hits: number
  misses: number
  /** Legacy/optional per-tier fields accepted for backward compatibility. */
  weighted_bytes?: number
  hit_rate?: number
}

/**
 * Matches `rolap_cache::CacheStatsSnapshot` emitted by `GET /cache/stats`
 * and embedded under `cache` in `GET /logs/summary`. Also accepts the older
 * pluralized `l0_schemas` / pre-summed fields during transition.
 */
export interface CacheStatsWire {
  enabled?: boolean
  l0_schema?: TierStatsWire
  l0_schemas?: TierStatsWire
  l1_members?: TierStatsWire
  l2_plans?: TierStatsWire
  l3_results?: TierStatsWire
  l3_weighted_bytes?: number
  l3_max_bytes?: number
  invalidations?: number
  total_hits?: number
  total_misses?: number
  overall_hit_rate?: number
}

export interface NormalizedCacheTier {
  entries: number
  hits: number
  misses: number
  weightedBytes: number
  hitRatePct: number | null
}

export interface NormalizedCacheStats {
  enabled: boolean
  l0Schema: NormalizedCacheTier
  l1Members: NormalizedCacheTier
  l2Plans: NormalizedCacheTier
  l3Results: NormalizedCacheTier
  totalEntries: number
  totalHits: number
  totalMisses: number
  overallHitRatePct: number | null
  totalWeightedBytes: number
  l3MaxBytes: number | null
  invalidations: number
}

export interface AuditSummaryWire {
  audit?: {
    total_queries?: number
    success_queries?: number
    error_queries?: number
    cancelled_queries?: number
    governor_rejected_queries?: number
    avg_duration_ms?: number | null
    total_events?: number
    error_events?: number
  }
  active_queries?: number
  cache?: Partial<CacheStatsWire>
}

export interface AuditSummarySnapshot {
  totalQueries: number
  successfulQueries: number
  failedQueries: number
  totalEvents: number
  errorEvents: number
  avgQueryDurationMs: number | null
  activeQueries: number
  cacheHitRate: number | null
  cacheEntries: number
  cacheWeightedBytes: number
}

export interface ActiveQueryWire {
  request_id: string
  cube: string
  backend?: string | null
  mdx_preview?: string | null
  user_id?: string | null
  started_at: string
  elapsed_ms: number
  status?: string
}

export interface ActiveQuery {
  requestId: string
  cube: string
  backend: string | null
  mdxPreview: string | null
  userId: string
  startedAt: string
  elapsedMs: number
  status: string
}

export interface RecentQueryCandidate {
  id: string
  requestId?: string
  cube: string
  mdx: string
  status: string
  durationMs: number | null
  rowCount: number | null
  startedAt: string
  source: 'server' | 'local'
}

export const EVENT_STATUS_OPTIONS: ReadonlyArray<{
  value: '' | EventStatusName
  label: string
}> = [
  { value: '', label: 'All statuses' },
  { value: 'ok', label: 'OK' },
  { value: 'warn', label: 'Warning' },
  { value: 'error', label: 'Error' },
]

export const EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: string
  label: string
}> = [
  { value: '', label: 'All event types' },
  { value: 'server_started', label: 'Server started' },
  { value: 'schema_reloaded', label: 'Schema reloaded' },
  { value: 'schema_validation_failed', label: 'Schema validation failed' },
  { value: 'query_cancelled', label: 'Query cancelled' },
  { value: 'cache_invalidated', label: 'Cache invalidated' },
  { value: 'drillthrough_executed', label: 'Drillthrough executed' },
  { value: 'pivot_report_shared', label: 'Pivot report shared' },
  { value: 'pivot_report_exported', label: 'Pivot report exported' },
  { value: 'sql_view_imported', label: 'SQL view imported' },
  { value: 'mcp_tool_called', label: 'MCP tool called' },
  { value: 'pg_wire_query_executed', label: 'PG-Wire query executed' },
  { value: 'lakehouse_maintenance', label: 'Lakehouse maintenance' },
  { value: 'connection_probed', label: 'Connection probed' },
  { value: 'task_queued', label: 'Task queued' },
  { value: 'task_completed', label: 'Task completed' },
  { value: 'task_failed', label: 'Task failed' },
  { value: 'task_cancelled', label: 'Task cancelled' },
  { value: 'task_recovered', label: 'Task recovered' },
  { value: 'audit_purged', label: 'Audit purged' },
]

export function eventStatusLabel(status: string): string {
  return (
    EVENT_STATUS_OPTIONS.find((opt) => opt.value === status)?.label ??
    status.replace(/_/g, ' ')
  )
}

export function eventTypeLabel(eventType: string): string {
  return eventType.replace(/_/g, ' ')
}

export function mapSystemEvent(w: SystemEventWire): SystemEvent {
  return {
    id: w.event_id ?? w.id ?? '',
    eventType: w.event_type ?? '',
    actor: w.actor ?? 'system',
    target: w.target ?? '',
    status: w.status ?? 'ok',
    detail: w.detail ?? null,
    requestId: w.request_id ?? null,
    createdAt: w.created_at ?? '',
  }
}

export function mapSystemEventPage(w: SystemEventPageWire): SystemEventPage {
  return {
    entries: (w.entries ?? []).map(mapSystemEvent),
    total: w.total ?? 0,
    page: w.page ?? 0,
    pageSize: w.page_size ?? 50,
    hasNext: w.has_next ?? false,
    hasPrev: w.has_prev ?? false,
  }
}

function normalizeTier(tier: TierStatsWire | undefined, weightedOverride?: number): NormalizedCacheTier {
  const entries = tier?.entries ?? 0
  const hits = tier?.hits ?? 0
  const misses = tier?.misses ?? 0
  const lookups = hits + misses
  const hitRatePct =
    lookups > 0
      ? Number(((hits / lookups) * 100).toFixed(1))
      : typeof tier?.hit_rate === 'number' && tier.hit_rate > 0
        ? Number((tier.hit_rate * 100).toFixed(1))
        : null
  const weightedBytes =
    typeof weightedOverride === 'number' && Number.isFinite(weightedOverride)
      ? weightedOverride
      : (tier?.weighted_bytes ?? 0)
  return { entries, hits, misses, weightedBytes, hitRatePct }
}

/**
 * Normalize either the canonical `rolap-server` `CacheStatsSnapshot`
 * (`l0_schema`, `l3_weighted_bytes`, `l3_max_bytes`, no pre-summed totals)
 * or the legacy pluralized shape (`l0_schemas`, per-tier `weighted_bytes`,
 * `total_hits`, `total_misses`, `overall_hit_rate`).
 */
export function normalizeCacheStats(raw?: Partial<CacheStatsWire> | null): NormalizedCacheStats {
  const cache = raw ?? {}
  const l0Schema = normalizeTier(cache.l0_schema ?? cache.l0_schemas)
  const l1Members = normalizeTier(cache.l1_members)
  const l2Plans = normalizeTier(cache.l2_plans)
  const l3Results = normalizeTier(
    cache.l3_results,
    typeof cache.l3_weighted_bytes === 'number' ? cache.l3_weighted_bytes : undefined,
  )

  const tiers = [l0Schema, l1Members, l2Plans, l3Results]
  const totalEntries = tiers.reduce((acc, t) => acc + t.entries, 0)
  const summedHits = tiers.reduce((acc, t) => acc + t.hits, 0)
  const summedMisses = tiers.reduce((acc, t) => acc + t.misses, 0)
  const totalHits = typeof cache.total_hits === 'number' ? cache.total_hits : summedHits
  const totalMisses = typeof cache.total_misses === 'number' ? cache.total_misses : summedMisses
  const totalLookups = totalHits + totalMisses
  const overallHitRatePct =
    totalLookups > 0
      ? Number(((totalHits / totalLookups) * 100).toFixed(1))
      : typeof cache.overall_hit_rate === 'number' && cache.overall_hit_rate > 0
        ? Number((cache.overall_hit_rate * 100).toFixed(1))
        : null

  const totalWeightedBytes = tiers.reduce((acc, t) => acc + t.weightedBytes, 0)

  return {
    enabled: cache.enabled ?? true,
    l0Schema,
    l1Members,
    l2Plans,
    l3Results,
    totalEntries,
    totalHits,
    totalMisses,
    overallHitRatePct,
    totalWeightedBytes,
    l3MaxBytes: typeof cache.l3_max_bytes === 'number' ? cache.l3_max_bytes : null,
    invalidations: cache.invalidations ?? 0,
  }
}

export function mapAuditSummary(w: AuditSummaryWire): AuditSummarySnapshot {
  const audit = w.audit ?? {}
  const cache = normalizeCacheStats(w.cache)

  return {
    totalQueries: audit.total_queries ?? 0,
    successfulQueries: audit.success_queries ?? 0,
    failedQueries:
      (audit.error_queries ?? 0) +
      (audit.cancelled_queries ?? 0) +
      (audit.governor_rejected_queries ?? 0),
    totalEvents: audit.total_events ?? 0,
    errorEvents: audit.error_events ?? 0,
    avgQueryDurationMs:
      typeof audit.avg_duration_ms === 'number'
        ? Math.round(audit.avg_duration_ms)
        : null,
    activeQueries: w.active_queries ?? 0,
    cacheHitRate: cache.overallHitRatePct,
    cacheEntries: cache.totalEntries,
    cacheWeightedBytes: cache.totalWeightedBytes,
  }
}

export function mapActiveQueries(wire: { active?: ActiveQueryWire[] | null }): ActiveQuery[] {
  return (wire.active ?? []).map((q) => ({
    requestId: q.request_id ?? '',
    cube: q.cube ?? '',
    backend: q.backend ?? null,
    mdxPreview: q.mdx_preview ?? null,
    userId: q.user_id ?? '',
    startedAt: q.started_at ?? '',
    elapsedMs: q.elapsed_ms ?? 0,
    status: q.status ?? 'running',
  }))
}

export function buildLogCorrelationRoute(
  requestId: string,
  options: { tab?: 'app' | 'queries' | 'events'; source?: 'server' | 'local' } = {},
) {
  const tab = options.tab ?? 'app'
  const query: Record<string, string> = {
    tab,
    search: requestId.trim(),
  }
  if (tab === 'app') {
    query.source = options.source ?? 'server'
  }
  return {
    path: '/logs',
    query,
  }
}

export function parseLogRouteQuery(query: Record<string, unknown>): {
  tab?: 'app' | 'queries' | 'events'
  source?: 'server' | 'local'
  search?: string
} {
  const rawTab = typeof query.tab === 'string' ? query.tab.trim().toLowerCase() : ''
  const rawSource = typeof query.source === 'string' ? query.source.trim().toLowerCase() : ''
  const rawSearch = typeof query.search === 'string' ? query.search.trim() : ''

  const tab =
    rawTab === 'app' || rawTab === 'queries' || rawTab === 'events' ? rawTab : undefined
  const source = rawSource === 'server' || rawSource === 'local' ? rawSource : undefined

  return {
    ...(tab ? { tab } : {}),
    ...(source ? { source } : {}),
    ...(rawSearch ? { search: rawSearch } : {}),
  }
}

export interface LocalHistoryLike {
  mdx: string
  executedAt: number
  rowCount: number
  executionTimeMs: number
  success: boolean
}

export interface ServerQueryLike {
  requestId: string
  cube: string
  mdxText: string
  status: string
  durationMs: number | null
  rowCount: number | null
  startedAt: string
}

/**
 * Prefer authoritative server query history when available; otherwise fall back
 * to the local Query Console execution history.
 */
export function mergeRecentQueries(
  localHistory: LocalHistoryLike[],
  serverEntries: ServerQueryLike[],
  limit = 6,
): RecentQueryCandidate[] {
  if (serverEntries.length > 0) {
    return serverEntries.slice(0, limit).map((q) => ({
      id: q.requestId,
      requestId: q.requestId,
      cube: q.cube || '—',
      mdx: q.mdxText,
      status: q.status,
      durationMs: q.durationMs,
      rowCount: q.rowCount,
      startedAt: q.startedAt,
      source: 'server' as const,
    }))
  }
  return localHistory.slice(0, limit).map((h, idx) => ({
    id: `local-${h.executedAt}-${idx}`,
    cube: 'Console',
    mdx: h.mdx,
    status: h.success ? 'success' : 'error',
    durationMs: h.executionTimeMs,
    rowCount: h.rowCount,
    startedAt: new Date(h.executedAt).toISOString(),
    source: 'local' as const,
  }))
}
