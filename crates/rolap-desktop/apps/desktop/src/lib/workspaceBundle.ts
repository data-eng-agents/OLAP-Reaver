/**
 * Pure, secret-free Query Console workspace export/import helpers (`T-WORKSPACE-PERSIST-01`).
 *
 * Keeps backups lightweight by stripping cached query `result` cell payloads,
 * transient execution flags, and any credential patterns while preserving tabs,
 * MDX text, titles, and saved queries. Dependency-free for `node --test`.
 */

export const WORKSPACE_BUNDLE_VERSION = 1
export const WORKSPACE_BUNDLE_MAX_BYTES = 2 * 1024 * 1024

export interface ExportedQueryTab {
  id: string
  title: string
  mdx: string
  lastExecutedMdx: string
  executedAt: number | null
}

export interface ExportedSavedQuery {
  id: string
  name: string
  mdx: string
  database: string
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export interface WorkspaceBundle {
  version: number
  app: string
  exportedAt: string
  activeTabId: string | null
  tabs: ExportedQueryTab[]
  savedQueries: ExportedSavedQuery[]
}

function scrubUrlPasswords(raw: string): string {
  return raw.replace(/(:\/\/[^/\s:@"]+):[^/\s@"]+@/g, '$1@')
}

export function buildWorkspaceBundle(input: {
  tabs: ReadonlyArray<{
    id: string
    title: string
    mdx: string
    lastExecutedMdx?: string
    executedAt?: number | null
    result?: unknown
    error?: unknown
    running?: unknown
    cancelled?: unknown
  }>
  activeTabId: string | null
  savedQueries: ReadonlyArray<{
    id: string
    name: string
    mdx: string
    database?: string
    pinned?: boolean
    createdAt?: number
    updatedAt?: number
  }>
  exportedAt?: string
}): WorkspaceBundle {
  const tabs: ExportedQueryTab[] = (input.tabs ?? []).map((t) => ({
    id: String(t.id || ''),
    title: String(t.title || 'Query').slice(0, 120),
    mdx: scrubUrlPasswords(typeof t.mdx === 'string' ? t.mdx : ''),
    lastExecutedMdx: scrubUrlPasswords(
      typeof t.lastExecutedMdx === 'string' ? t.lastExecutedMdx : '',
    ),
    executedAt: typeof t.executedAt === 'number' ? t.executedAt : null,
  })).filter((t) => t.id.length > 0)

  const now = Date.now()
  const savedQueries: ExportedSavedQuery[] = (input.savedQueries ?? []).map((q) => ({
    id: String(q.id || ''),
    name: String(q.name || 'Saved Query').slice(0, 120),
    mdx: scrubUrlPasswords(typeof q.mdx === 'string' ? q.mdx : ''),
    database: typeof q.database === 'string' ? q.database : 'default',
    pinned: Boolean(q.pinned),
    createdAt: typeof q.createdAt === 'number' ? q.createdAt : now,
    updatedAt: typeof q.updatedAt === 'number' ? q.updatedAt : now,
  })).filter((q) => q.id.length > 0 && q.mdx.trim().length > 0)

  const activeTabId =
    input.activeTabId && tabs.some((t) => t.id === input.activeTabId)
      ? input.activeTabId
      : (tabs[0]?.id ?? null)

  return {
    version: WORKSPACE_BUNDLE_VERSION,
    app: 'OLAP Reaver',
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    activeTabId,
    tabs,
    savedQueries,
  }
}

export function parseWorkspaceBundle(rawText: string): WorkspaceBundle {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Workspace bundle file is empty')
  }
  if (rawText.length > WORKSPACE_BUNDLE_MAX_BYTES) {
    throw new Error('Workspace bundle exceeds maximum 2 MiB size limit')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new Error('Invalid workspace bundle JSON format')
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Workspace bundle must be a JSON object')
  }
  const obj = parsed as Record<string, unknown>
  if (obj.version !== undefined && obj.version !== WORKSPACE_BUNDLE_VERSION) {
    throw new Error(`Unsupported workspace bundle version: ${String(obj.version)}`)
  }
  if (!Array.isArray(obj.tabs) && !Array.isArray(obj.savedQueries)) {
    throw new Error('Workspace bundle contains neither tabs nor savedQueries')
  }

  return buildWorkspaceBundle({
    tabs: Array.isArray(obj.tabs) ? (obj.tabs as any[]) : [],
    activeTabId: typeof obj.activeTabId === 'string' ? obj.activeTabId : null,
    savedQueries: Array.isArray(obj.savedQueries) ? (obj.savedQueries as any[]) : [],
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
  })
}

export function mergeWorkspaceImport(params: {
  existingTabs: ReadonlyArray<{ id: string; title: string; mdx: string }>
  existingSaved: ReadonlyArray<{ id: string; name: string; mdx: string; database: string; pinned: boolean; createdAt: number; updatedAt: number }>
  imported: WorkspaceBundle
}): {
  addedTabs: ExportedQueryTab[]
  addedSavedQueries: ExportedSavedQuery[]
} {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ')
  const existingTabMdx = new Set(params.existingTabs.map((t) => norm(t.mdx)))
  const existingSavedKeys = new Set(
    params.existingSaved.map((q) => `${q.name.trim().toLowerCase()}::${norm(q.mdx)}`),
  )

  const addedTabs: ExportedQueryTab[] = []
  for (const t of params.imported.tabs) {
    const key = norm(t.mdx)
    if (!key || existingTabMdx.has(key)) continue
    existingTabMdx.add(key)
    addedTabs.push(t)
  }

  const addedSavedQueries: ExportedSavedQuery[] = []
  for (const sq of params.imported.savedQueries) {
    const key = `${sq.name.trim().toLowerCase()}::${norm(sq.mdx)}`
    if (existingSavedKeys.has(key)) continue
    existingSavedKeys.add(key)
    addedSavedQueries.push(sq)
  }

  return { addedTabs, addedSavedQueries }
}
