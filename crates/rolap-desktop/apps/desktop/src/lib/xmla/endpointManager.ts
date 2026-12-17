/**
 * Pure XMLA Endpoints Registry, Connection String Importer (with automatic
 * secret stripping), and Multi-Format Client String Formatter.
 *
 * Kept dependency-free of `@/` aliases so Node tests (`node --test`) run
 * cleanly without Vite alias resolution.
 *
 * Security invariants:
 * - Never persists Passwords, PWD, Tokens, or embedded URL user:pass@ credentials
 *   to `localStorage`.
 * - Every generated MSOLAP / ADOMD.NET string explicitly sets `Persist Security Info=False`.
 */

import {
  normalizeXmlaServerUrl,
  resolveXmlaEndpointUrl,
} from './tabular-endpoint.ts'

export type XmlaProtocolPreset = 'xmla-tabular' | 'xmla-multidimensional' | 'adomd'
export type XmlaCompatibilityLevel = '1103' | '1600' | 'multidimensional'

export interface XmlaEndpointProfile {
  id: string
  name: string
  serverUrl: string
  catalog: string
  cube: string
  preset: XmlaProtocolPreset
  compatibilityLevel: XmlaCompatibilityLevel
  effectiveUserName: string
  applicationName: string
  notes: string
  lastLatencyMs?: number | null
  lastProbedAt?: string | null
  lastProbeOk?: boolean | null
}

export interface XmlaEndpointsRegistryState {
  version: 1
  activeId: string
  profiles: XmlaEndpointProfile[]
}

export interface ParsedXmlaConnectionString {
  profilePatch: Partial<XmlaEndpointProfile>
  strippedSecrets: string[]
  warnings: string[]
}

export interface FormattedXmlaStrings {
  xmlaUrl: string
  msolapTabular: string
  msolapExcel: string
  adomdNet: string
  curlSoapProbe: string
}

export const XMLA_ENDPOINTS_STORAGE_KEY = 'olapreaver.xmla_endpoints.v1'
export const MAX_XMLA_ENDPOINT_PROFILES = 25

const SECRET_KEYS_RE =
  /^(?:password|passwd|pwd|token|accesstoken|access_token|secret|client_secret|apikey|api_key|bearer|authorization)$/i

function sanitizeStringValue(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback
  return raw.replace(/[\r\n]+/g, ' ').trim()
}

function sanitizeConnProp(raw?: string | null): string {
  if (!raw) return ''
  return raw.replace(/[\r\n;]+/g, ' ').trim()
}

export function defaultXmlaEndpointProfile(
  overrides: Partial<XmlaEndpointProfile> = {},
): XmlaEndpointProfile {
  return {
    id: 'local-dev',
    name: 'Local OLAP Reaver (Loopback)',
    serverUrl: 'http://127.0.0.1:8081',
    catalog: 'FoodMart',
    cube: 'Sales',
    preset: 'xmla-tabular',
    compatibilityLevel: '1103',
    effectiveUserName: '',
    applicationName: 'OLAP Reaver Desktop',
    notes: 'Loopback cleartext development target',
    lastLatencyMs: null,
    lastProbedAt: null,
    lastProbeOk: null,
    ...overrides,
  }
}

export function defaultXmlaEndpointsState(): XmlaEndpointsRegistryState {
  const initial = defaultXmlaEndpointProfile()
  return {
    version: 1,
    activeId: initial.id,
    profiles: [initial],
  }
}

function sanitizeProfile(raw: unknown, index: number): XmlaEndpointProfile {
  const base = defaultXmlaEndpointProfile({
    id: `endpoint-${index + 1}`,
    name: `XMLA Endpoint ${index + 1}`,
  })
  if (!raw || typeof raw !== 'object') return base
  const rec = raw as Record<string, unknown>

  const id = sanitizeStringValue(rec.id, base.id) || base.id
  const name = sanitizeStringValue(rec.name, base.name) || base.name

  let serverUrl = base.serverUrl
  if (typeof rec.serverUrl === 'string' && rec.serverUrl.trim()) {
    try {
      serverUrl = normalizeXmlaServerUrl(rec.serverUrl)
    } catch {
      serverUrl = base.serverUrl
    }
  }

  const preset: XmlaProtocolPreset =
    rec.preset === 'xmla-multidimensional' || rec.preset === 'adomd'
      ? rec.preset
      : 'xmla-tabular'

  const compatibilityLevel: XmlaCompatibilityLevel =
    rec.compatibilityLevel === '1600' || rec.compatibilityLevel === 'multidimensional'
      ? rec.compatibilityLevel
      : '1103'

  return {
    id,
    name,
    serverUrl,
    catalog: sanitizeStringValue(rec.catalog, base.catalog) || base.catalog,
    cube: sanitizeStringValue(rec.cube, base.cube) || base.cube,
    preset,
    compatibilityLevel,
    effectiveUserName: sanitizeStringValue(rec.effectiveUserName, ''),
    applicationName: sanitizeStringValue(rec.applicationName, 'OLAP Reaver Desktop'),
    notes: sanitizeStringValue(rec.notes, ''),
    lastLatencyMs:
      typeof rec.lastLatencyMs === 'number' && Number.isFinite(rec.lastLatencyMs)
        ? Math.max(0, Math.round(rec.lastLatencyMs))
        : null,
    lastProbedAt: typeof rec.lastProbedAt === 'string' ? rec.lastProbedAt : null,
    lastProbeOk: typeof rec.lastProbeOk === 'boolean' ? rec.lastProbeOk : null,
  }
}

export function sanitizeXmlaEndpointsState(raw: unknown): XmlaEndpointsRegistryState {
  if (!raw || typeof raw !== 'object') return defaultXmlaEndpointsState()
  const rec = raw as Record<string, unknown>
  const rawList = Array.isArray(rec.profiles) ? rec.profiles : []
  const seenIds = new Set<string>()
  const profiles: XmlaEndpointProfile[] = []

  for (let i = 0; i < rawList.length && profiles.length < MAX_XMLA_ENDPOINT_PROFILES; i++) {
    const p = sanitizeProfile(rawList[i], i)
    if (seenIds.has(p.id)) {
      p.id = `${p.id}-${profiles.length + 1}`
    }
    seenIds.add(p.id)
    profiles.push(p)
  }

  if (profiles.length === 0) {
    return defaultXmlaEndpointsState()
  }

  const rawActive = typeof rec.activeId === 'string' ? rec.activeId : ''
  const activeId = profiles.some((p) => p.id === rawActive) ? rawActive : profiles[0].id

  return {
    version: 1,
    activeId,
    profiles,
  }
}

export function loadXmlaEndpointsState(
  storage?: Pick<Storage, 'getItem'> | null,
): XmlaEndpointsRegistryState {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
  if (!store) return defaultXmlaEndpointsState()
  try {
    const raw = store.getItem(XMLA_ENDPOINTS_STORAGE_KEY)
    if (!raw) return defaultXmlaEndpointsState()
    return sanitizeXmlaEndpointsState(JSON.parse(raw))
  } catch {
    return defaultXmlaEndpointsState()
  }
}

export function saveXmlaEndpointsState(
  state: XmlaEndpointsRegistryState,
  storage?: Pick<Storage, 'setItem'> | null,
): XmlaEndpointsRegistryState {
  const sanitized = sanitizeXmlaEndpointsState(state)
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
  if (store) {
    try {
      store.setItem(XMLA_ENDPOINTS_STORAGE_KEY, JSON.stringify(sanitized))
    } catch {
      // Ignore quota / sandbox storage failures.
    }
  }
  return sanitized
}

export function upsertXmlaEndpointProfile(
  state: XmlaEndpointsRegistryState,
  profile: XmlaEndpointProfile,
  storage?: Pick<Storage, 'setItem'> | null,
): XmlaEndpointsRegistryState {
  const next = sanitizeXmlaEndpointsState(state)
  const clean = sanitizeProfile(profile, next.profiles.length)
  const existingIdx = next.profiles.findIndex((p) => p.id === clean.id)
  if (existingIdx >= 0) {
    next.profiles.splice(existingIdx, 1, clean)
  } else {
    if (next.profiles.length >= MAX_XMLA_ENDPOINT_PROFILES) {
      throw new Error(
        `Maximum of ${MAX_XMLA_ENDPOINT_PROFILES} saved XMLA endpoint profiles reached`,
      )
    }
    next.profiles.push(clean)
  }
  return saveXmlaEndpointsState(next, storage)
}

export function duplicateXmlaEndpointProfile(
  state: XmlaEndpointsRegistryState,
  sourceId: string,
  storage?: Pick<Storage, 'setItem'> | null,
): { state: XmlaEndpointsRegistryState; created: XmlaEndpointProfile | null } {
  const current = sanitizeXmlaEndpointsState(state)
  if (current.profiles.length >= MAX_XMLA_ENDPOINT_PROFILES) {
    throw new Error(
      `Maximum of ${MAX_XMLA_ENDPOINT_PROFILES} saved XMLA endpoint profiles reached`,
    )
  }
  const source = current.profiles.find((p) => p.id === sourceId)
  if (!source) return { state: current, created: null }

  let suffix = 2
  let candidateId = `${source.id}-copy`
  const used = new Set(current.profiles.map((p) => p.id))
  while (used.has(candidateId)) {
    candidateId = `${source.id}-copy-${suffix}`
    suffix += 1
  }

  const copy: XmlaEndpointProfile = {
    ...source,
    id: candidateId,
    name: `${source.name} (Copy)`,
    lastLatencyMs: null,
    lastProbedAt: null,
    lastProbeOk: null,
  }
  const updated = upsertXmlaEndpointProfile(current, copy, storage)
  return { state: updated, created: copy }
}

export function deleteXmlaEndpointProfile(
  state: XmlaEndpointsRegistryState,
  targetId: string,
  storage?: Pick<Storage, 'setItem'> | null,
): XmlaEndpointsRegistryState {
  const current = sanitizeXmlaEndpointsState(state)
  const remaining = current.profiles.filter((p) => p.id !== targetId)
  if (remaining.length === 0) {
    const fallback = defaultXmlaEndpointsState()
    return saveXmlaEndpointsState(fallback, storage)
  }
  const nextActive =
    current.activeId === targetId || !remaining.some((p) => p.id === current.activeId)
      ? remaining[0].id
      : current.activeId
  return saveXmlaEndpointsState(
    {
      version: 1,
      activeId: nextActive,
      profiles: remaining,
    },
    storage,
  )
}

export function setActiveXmlaEndpoint(
  state: XmlaEndpointsRegistryState,
  activeId: string,
  storage?: Pick<Storage, 'setItem'> | null,
): XmlaEndpointsRegistryState {
  const current = sanitizeXmlaEndpointsState(state)
  if (!current.profiles.some((p) => p.id === activeId)) return current
  return saveXmlaEndpointsState(
    {
      ...current,
      activeId,
    },
    storage,
  )
}

function stripCredentialsFromUrl(rawUrl: string): {
  cleanUrl: string
  hadEmbeddedCredentials: boolean
} {
  const trimmed = rawUrl.trim()
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Connection URL must be a valid http:// or https:// address')
  }
  const hadEmbeddedCredentials = Boolean(parsed.username || parsed.password)
  parsed.username = ''
  parsed.password = ''
  const normalized = normalizeXmlaServerUrl(parsed.toString())
  return {
    cleanUrl: normalized,
    hadEmbeddedCredentials,
  }
}

/**
 * Parse a pasted MSOLAP / ADOMD.NET semicolon-delimited connection string or
 * bare XMLA HTTP(S) URL into a profile patch, strictly stripping passwords,
 * bearer tokens, and URL-embedded credentials.
 */
export function parseXmlaConnectionString(raw: string): ParsedXmlaConnectionString {
  const trimmed = raw.trim()
  if (!trimmed) {
    throw new Error('Paste an MSOLAP, ADOMD.NET, or HTTP(S) XMLA connection string first')
  }

  const strippedSecrets: string[] = []
  const warnings: string[] = []
  const patch: Partial<XmlaEndpointProfile> = {}

  // Bare URL fast-path (http://... or https://...)
  if (/^https?:\/\//i.test(trimmed) && !trimmed.includes(';')) {
    const { cleanUrl, hadEmbeddedCredentials } = stripCredentialsFromUrl(trimmed)
    patch.serverUrl = cleanUrl
    if (hadEmbeddedCredentials) {
      strippedSecrets.push('URL credentials')
      warnings.push(
        'Embedded user:password credentials were stripped from the URL. Store secrets in the OS Keychain instead.',
      )
    }
    return { profilePatch: patch, strippedSecrets, warnings }
  }

  // Semicolon-separated Key=Value pairs
  const segments = trimmed.split(';').map((s) => s.trim()).filter(Boolean)
  let recognizedPairs = 0

  for (const seg of segments) {
    const eqIdx = seg.indexOf('=')
    if (eqIdx <= 0) continue
    const rawKey = seg.slice(0, eqIdx).trim()
    const rawVal = seg.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '')
    const keyLower = rawKey.toLowerCase()

    if (SECRET_KEYS_RE.test(rawKey)) {
      strippedSecrets.push(rawKey)
      continue
    }

    if (keyLower === 'data source' || keyLower === 'location' || keyLower === 'datasource') {
      recognizedPairs += 1
      let candidate = rawVal
      if (candidate.startsWith('ashttp://') || candidate.startsWith('ashttps://')) {
        candidate = candidate.slice(2)
      }
      if (/^https?:\/\//i.test(candidate)) {
        const { cleanUrl, hadEmbeddedCredentials } = stripCredentialsFromUrl(candidate)
        patch.serverUrl = cleanUrl
        if (hadEmbeddedCredentials) {
          strippedSecrets.push('Data Source URL credentials')
        }
      } else {
        // Host:port without scheme -> default to http:// on loopback or https:// otherwise
        const inferredScheme =
          /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(candidate)
            ? 'http://'
            : 'https://'
        const { cleanUrl, hadEmbeddedCredentials } = stripCredentialsFromUrl(
          `${inferredScheme}${candidate}`,
        )
        patch.serverUrl = cleanUrl
        if (hadEmbeddedCredentials) {
          strippedSecrets.push('Data Source URL credentials')
        }
      }
      continue
    }

    if (keyLower === 'provider') {
      recognizedPairs += 1
      if (/adomd/i.test(rawVal)) {
        patch.preset = 'adomd'
      } else if (/msolap/i.test(rawVal)) {
        patch.preset = 'xmla-tabular'
      }
      continue
    }

    if (keyLower === 'initial catalog' || keyLower === 'catalog') {
      recognizedPairs += 1
      if (rawVal) patch.catalog = rawVal
      continue
    }

    if (keyLower === 'cube') {
      recognizedPairs += 1
      if (rawVal) patch.cube = rawVal
      continue
    }

    if (keyLower === 'compatibility mode' || keyLower === 'compatibility level') {
      recognizedPairs += 1
      if (/multidimensional/i.test(rawVal)) {
        patch.preset = 'xmla-multidimensional'
        patch.compatibilityLevel = 'multidimensional'
      } else if (rawVal === '1600') {
        patch.preset = 'xmla-tabular'
        patch.compatibilityLevel = '1600'
      } else {
        patch.preset = 'xmla-tabular'
        patch.compatibilityLevel = '1103'
      }
      continue
    }

    if (keyLower === 'effectiveusername' || keyLower === 'effective user name') {
      recognizedPairs += 1
      patch.effectiveUserName = rawVal
      continue
    }

    if (keyLower === 'application name') {
      recognizedPairs += 1
      patch.applicationName = rawVal
    }
  }

  if (recognizedPairs === 0) {
    throw new Error(
      'Could not detect a Data Source, Initial Catalog, or http(s):// endpoint in the pasted text',
    )
  }

  if (strippedSecrets.length > 0) {
    warnings.push(
      `Stripped credential fields (${strippedSecrets.join(', ')}) so secrets are never stored in browser state.`,
    )
  }

  return {
    profilePatch: patch,
    strippedSecrets,
    warnings,
  }
}

/**
 * Format all secret-free client connection strings & probes for a profile.
 */
export function formatConnectionStringsForProfile(
  profile: Pick<
    XmlaEndpointProfile,
    'serverUrl' | 'catalog' | 'compatibilityLevel' | 'effectiveUserName' | 'applicationName'
  >,
): FormattedXmlaStrings {
  let xmlaUrl = 'http://127.0.0.1:8081/xmla'
  try {
    xmlaUrl = resolveXmlaEndpointUrl(profile.serverUrl)
  } catch {
    xmlaUrl = 'http://127.0.0.1:8081/xmla'
  }

  const catalog = sanitizeConnProp(profile.catalog) || 'FoodMart'
  const effectiveUser = sanitizeConnProp(profile.effectiveUserName)
  const appName = sanitizeConnProp(profile.applicationName)

  const tabularParts = [
    'Provider=MSOLAP',
    `Data Source=${xmlaUrl}`,
    `Initial Catalog=${catalog}`,
    profile.compatibilityLevel === 'multidimensional'
      ? 'MDX Compatibility=1'
      : 'Compatibility Mode=Tabular',
  ]
  if (effectiveUser) tabularParts.push(`EffectiveUserName=${effectiveUser}`)
  if (appName) tabularParts.push(`Application Name=${appName}`)
  tabularParts.push('Persist Security Info=False')

  const excelParts = [
    'Provider=MSOLAP.8',
    `Data Source=${xmlaUrl}`,
    `Initial Catalog=${catalog}`,
    'MDX Compatibility=1',
  ]
  if (effectiveUser) excelParts.push(`EffectiveUserName=${effectiveUser}`)
  excelParts.push('Persist Security Info=False')

  const adomdParts = [
    `Data Source=${xmlaUrl}`,
    `Initial Catalog=${catalog}`,
    profile.compatibilityLevel === 'multidimensional'
      ? 'MDX Compatibility=1'
      : `Compatibility Level=${profile.compatibilityLevel === '1600' ? '1600' : '1103'}`,
  ]
  if (effectiveUser) adomdParts.push(`EffectiveUserName=${effectiveUser}`)
  if (appName) adomdParts.push(`Application Name=${appName}`)
  adomdParts.push('Persist Security Info=False')

  const soapBody =
    '<Envelope xmlns="http://schemas.xmlsoap.org/soap/envelope/"><Body><Discover xmlns="urn:schemas-microsoft-com:xml-analysis"><RequestType>DISCOVER_DATASOURCES</RequestType><Restrictions/><Properties/></Discover></Body></Envelope>'

  const curlSoapProbe = [
    `curl -sS -X POST "${xmlaUrl}"`,
    '  -H "Content-Type: text/xml; charset=utf-8"',
    '  -H "SOAPAction: \\"urn:schemas-microsoft-com:xml-analysis:Discover\\""',
    `  -d '${soapBody}'`,
  ].join(' \\\n')

  return {
    xmlaUrl,
    msolapTabular: tabularParts.join(';'),
    msolapExcel: excelParts.join(';'),
    adomdNet: adomdParts.join(';'),
    curlSoapProbe,
  }
}
