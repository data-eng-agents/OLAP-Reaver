/**
 * Pure XMLA Tabular Endpoint configuration, connection-string builder,
 * XMLA Level 3 discovery XML parser, and corrupt-safe local persistence.
 *
 * Kept dependency-free of `@/` aliases so Node unit tests (`node --test`)
 * execute directly without Vite alias resolution.
 *
 * Security invariants:
 * - Never embeds passwords, bearer tokens, or credentials in URLs,
 *   MSOLAP connection strings, or persisted localStorage payloads.
 */

export type TabularCompatibilityMode = 'tabular' | 'multidimensional'
export type TabularAuthMode = 'basic' | 'oidc'

export interface TabularEndpointConfig {
  profile: string
  serverUrl: string
  catalog: string
  compatibilityMode: TabularCompatibilityMode
  authMode: TabularAuthMode
  username: string
  effectiveUserName: string
}

export interface DiscoveredTabularModel {
  name: string
  compatibilityLevel: string
  culture: string
  cubeOrTableCount: number
  csdlEntityCount: number
}

export interface ParsedTabularDiscovery {
  models: DiscoveredTabularModel[]
  catalogs: string[]
  csdlEntityNames: string[]
}

export const TABULAR_ENDPOINT_STORAGE_KEY = 'olapreaver.tabular_endpoint.v1'

const DEFAULT_CONFIG: TabularEndpointConfig = {
  profile: 'default',
  serverUrl: 'http://127.0.0.1:8081',
  catalog: 'FoodMart',
  compatibilityMode: 'tabular',
  authMode: 'basic',
  username: 'rolap',
  effectiveUserName: '',
}

export function defaultTabularEndpointConfig(
  overrides: Partial<TabularEndpointConfig> = {},
): TabularEndpointConfig {
  return {
    ...DEFAULT_CONFIG,
    ...overrides,
  }
}

/**
 * Strip embedded user:pass@ credentials check and validate `http://` or `https://`.
 * Accepts either base URL (`http://127.0.0.1:8081`) or explicit `/xmla` URL and
 * returns the clean base server URL without trailing slashes.
 */
export function normalizeXmlaServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    throw new Error('Server URL must start with http:// or https://')
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Enter a valid http:// or https:// server URL')
  }
  if (parsed.username || parsed.password) {
    throw new Error('Do not embed username or password directly in the server URL')
  }
  if (!parsed.host) {
    throw new Error('Server URL must include a hostname and port')
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\/xmla$/i, '')
  return `${parsed.protocol}//${parsed.host}${cleanPath === '/' ? '' : cleanPath}`
}

/**
 * Normalize either a base server URL or `/xmla` URL to its exact `/xmla` endpoint.
 */
export function resolveXmlaEndpointUrl(raw: string): string {
  return `${normalizeXmlaServerUrl(raw)}/xmla`
}

function sanitizeConnPropValue(raw?: string | null): string {
  if (!raw) return ''
  return raw
    .replace(/[\r\n;]+/g, ' ')
    .trim()
}

/**
 * Build a credential-free Analysis Services MSOLAP connection string for Power BI,
 * Tabular Editor, SSMS, DAX Studio, or Excel.
 *
 * Strictly omits passwords, secrets, and tokens and enforces `Persist Security Info=False`.
 */
export function buildTabularConnectionString(options: {
  endpoint: string
  catalog?: string | null
  compatibilityMode?: TabularCompatibilityMode
  effectiveUserName?: string | null
}): string {
  const endpoint = resolveXmlaEndpointUrl(options.endpoint)
  const parts: string[] = [
    'Provider=MSOLAP',
    `Data Source=${endpoint}`,
  ]

  const catalog = sanitizeConnPropValue(options.catalog)
  if (catalog) {
    parts.push(`Initial Catalog=${catalog}`)
  }

  const mode = options.compatibilityMode ?? 'tabular'
  if (mode === 'tabular') {
    parts.push('Compatibility Mode=Tabular')
  }

  const effectiveUser = sanitizeConnPropValue(options.effectiveUserName)
  if (effectiveUser) {
    parts.push(`EffectiveUserName=${effectiveUser}`)
  }

  parts.push('Persist Security Info=False')
  return parts.join(';')
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

/**
 * Extract `<row>...</row>` elements from an XMLA Discover SOAP/rowset XML response.
 */
export function parseXmlRows(xml?: string | null): Array<Record<string, string>> {
  if (!xml || typeof xml !== 'string') return []
  const rows: Array<Record<string, string>> = []
  const rowMatches = xml.matchAll(/<(?:\w+:)?row\b[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/gi)
  for (const rowMatch of rowMatches) {
    const body = rowMatch[1] ?? ''
    const record: Record<string, string> = {}
    const fieldMatches = body.matchAll(/<(?:\w+:)?([A-Za-z0-9_.-]+)\b[^>]*>([\s\S]*?)<\/(?:\w+:)?\1>/g)
    for (const f of fieldMatches) {
      const tag = f[1]
      const rawVal = f[2] ?? ''
      if (!tag) continue
      const stripped = rawVal.replace(/<[^>]+>/g, '')
      record[tag] = decodeXmlEntities(stripped.trim())
    }
    if (Object.keys(record).length > 0) {
      rows.push(record)
    }
  }
  return rows
}

/**
 * Parse XMLA Level 3 tabular discovery outputs (`TMSCHEMA_MODELS`, `DISCOVER_CSDL_METADATA`,
 * `MDSCHEMA_CUBES`, `MDSCHEMA_CATALOGS`) into structured models & catalog names.
 */
export function parseTabularDiscoveryXml(params: {
  tmsModelsXml?: string | null
  cubesXml?: string | null
  csdlXml?: string | null
  catalogsXml?: string | null
}): ParsedTabularDiscovery {
  const catalogSet = new Set<string>()
  for (const row of parseXmlRows(params.catalogsXml)) {
    const c = (row.CATALOG_NAME || row.CatalogName || '').trim()
    if (c) catalogSet.add(c)
  }

  const csdlEntities = new Set<string>()
  if (params.csdlXml && typeof params.csdlXml === 'string') {
    for (const m of params.csdlXml.matchAll(/<(?:[\w]+:)?EntitySet\b[^>]*\bName="([^"]+)"/gi)) {
      if (m[1]?.trim()) csdlEntities.add(m[1].trim())
    }
    if (csdlEntities.size === 0) {
      for (const m of params.csdlXml.matchAll(/<(?:[\w]+:)?EntityType\b[^>]*\bName="([^"]+)"/gi)) {
        if (m[1]?.trim()) csdlEntities.add(m[1].trim())
      }
    }
  }

  const cubeRows = parseXmlRows(params.cubesXml)
  for (const row of cubeRows) {
    if (row.CATALOG_NAME?.trim()) catalogSet.add(row.CATALOG_NAME.trim())
  }

  const modelRows = parseXmlRows(params.tmsModelsXml)
  const models: DiscoveredTabularModel[] = []
  const seenNames = new Set<string>()

  for (const row of modelRows) {
    const name = (row.Name || row.MODEL_NAME || row.CATALOG_NAME || '').trim()
    if (!name || seenNames.has(name.toLowerCase())) continue
    seenNames.add(name.toLowerCase())
    catalogSet.add(name)
    models.push({
      name,
      compatibilityLevel: (row.CompatibilityLevel || row.COMPATIBILITY_LEVEL || '1600').trim(),
      culture: (row.Culture || row.CULTURE || 'en-US').trim(),
      cubeOrTableCount: Math.max(cubeRows.length, csdlEntities.size),
      csdlEntityCount: csdlEntities.size,
    })
  }

  if (models.length === 0 && cubeRows.length > 0) {
    const byCatalog = new Map<string, number>()
    for (const row of cubeRows) {
      const cat = (row.CATALOG_NAME || row.CUBE_NAME || 'FoodMart').trim()
      byCatalog.set(cat, (byCatalog.get(cat) ?? 0) + 1)
    }
    for (const [cat, count] of byCatalog.entries()) {
      models.push({
        name: cat,
        compatibilityLevel: csdlEntities.size > 0 ? '1600' : 'Multidimensional',
        culture: 'en-US',
        cubeOrTableCount: count,
        csdlEntityCount: csdlEntities.size,
      })
    }
  }

  return {
    models,
    catalogs: Array.from(catalogSet),
    csdlEntityNames: Array.from(csdlEntities),
  }
}

function sanitizePersistedConfig(raw: unknown): TabularEndpointConfig {
  const base = defaultTabularEndpointConfig()
  if (!raw || typeof raw !== 'object') return base
  const rec = raw as Record<string, unknown>

  const serverUrl =
    typeof rec.serverUrl === 'string' && rec.serverUrl.trim()
      ? (() => {
          try {
            return normalizeXmlaServerUrl(rec.serverUrl)
          } catch {
            return base.serverUrl
          }
        })()
      : base.serverUrl

  const compatibilityMode: TabularCompatibilityMode =
    rec.compatibilityMode === 'multidimensional' ? 'multidimensional' : 'tabular'

  const authMode: TabularAuthMode =
    rec.authMode === 'oidc' ? 'oidc' : 'basic'

  return {
    profile: typeof rec.profile === 'string' && rec.profile.trim() ? rec.profile.trim() : base.profile,
    serverUrl,
    catalog: typeof rec.catalog === 'string' && rec.catalog.trim() ? rec.catalog.trim() : base.catalog,
    compatibilityMode,
    authMode,
    username: typeof rec.username === 'string' ? rec.username.trim() : base.username,
    effectiveUserName: typeof rec.effectiveUserName === 'string' ? rec.effectiveUserName.trim() : '',
  }
}

export function loadTabularEndpointConfig(
  storage?: Pick<Storage, 'getItem'> | null,
): TabularEndpointConfig {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
  if (!store) return defaultTabularEndpointConfig()
  try {
    const raw = store.getItem(TABULAR_ENDPOINT_STORAGE_KEY)
    if (!raw) return defaultTabularEndpointConfig()
    return sanitizePersistedConfig(JSON.parse(raw))
  } catch {
    return defaultTabularEndpointConfig()
  }
}

export function saveTabularEndpointConfig(
  config: TabularEndpointConfig,
  storage?: Pick<Storage, 'setItem'> | null,
): TabularEndpointConfig {
  const sanitized = sanitizePersistedConfig(config)
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
  if (store) {
    try {
      store.setItem(TABULAR_ENDPOINT_STORAGE_KEY, JSON.stringify(sanitized))
    } catch {
      // Ignore quota/storage errors in restricted browser frames.
    }
  }
  return sanitized
}
