import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_XMLA_ENDPOINT_PROFILES,
  XMLA_ENDPOINTS_STORAGE_KEY,
  defaultXmlaEndpointProfile,
  deleteXmlaEndpointProfile,
  duplicateXmlaEndpointProfile,
  formatConnectionStringsForProfile,
  loadXmlaEndpointsState,
  parseXmlaConnectionString,
  saveXmlaEndpointsState,
  setActiveXmlaEndpoint,
  upsertXmlaEndpointProfile,
} from './endpointManager.ts'

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
  }
}

test('endpointManager recovers gracefully from corrupt storage and seeds local profile', () => {
  const corrupt = createMemoryStorage({ [XMLA_ENDPOINTS_STORAGE_KEY]: '{not-valid-json' })
  const state = loadXmlaEndpointsState(corrupt)
  assert.equal(state.version, 1)
  assert.equal(state.profiles.length, 1)
  assert.equal(state.activeId, 'local-dev')
  assert.equal(state.profiles[0].serverUrl, 'http://127.0.0.1:8081')
})

test('endpointManager CRUD, duplication, activation, and 25-profile cap enforcement', () => {
  const storage = createMemoryStorage()
  let state = loadXmlaEndpointsState(storage)

  const staging = defaultXmlaEndpointProfile({
    id: 'staging-bi',
    name: 'Staging Tabular BI',
    serverUrl: 'https://olap-staging.example.com:8443/xmla',
    catalog: 'RetailAnalytics',
    compatibilityLevel: '1600',
  })
  state = upsertXmlaEndpointProfile(state, staging, storage)
  assert.equal(state.profiles.length, 2)
  assert.equal(state.profiles[1].serverUrl, 'https://olap-staging.example.com:8443')

  const dupResult = duplicateXmlaEndpointProfile(state, 'staging-bi', storage)
  state = dupResult.state
  assert.ok(dupResult.created)
  assert.equal(state.profiles.length, 3)

  state = setActiveXmlaEndpoint(state, 'staging-bi', storage)
  assert.equal(state.activeId, 'staging-bi')

  // Deleting active profile falls back cleanly to another saved profile
  state = deleteXmlaEndpointProfile(state, 'staging-bi', storage)
  assert.equal(state.profiles.length, 2)
  assert.notEqual(state.activeId, 'staging-bi')

  // Deleting all profiles falls back to baseline local profile
  for (const p of [...state.profiles]) {
    state = deleteXmlaEndpointProfile(state, p.id, storage)
  }
  assert.equal(state.profiles.length, 1)
  assert.equal(state.profiles[0].id, 'local-dev')

  // Enforce 25-profile cap
  for (let i = 2; i <= MAX_XMLA_ENDPOINT_PROFILES; i++) {
    state = upsertXmlaEndpointProfile(
      state,
      defaultXmlaEndpointProfile({ id: `ep-${i}`, name: `Endpoint ${i}` }),
      storage,
    )
  }
  assert.equal(state.profiles.length, MAX_XMLA_ENDPOINT_PROFILES)
  assert.throws(
    () =>
      upsertXmlaEndpointProfile(
        state,
        defaultXmlaEndpointProfile({ id: 'overflow', name: 'Too Many' }),
        storage,
      ),
    /Maximum of 25/,
  )

  const reloaded = loadXmlaEndpointsState(storage)
  assert.equal(reloaded.profiles.length, MAX_XMLA_ENDPOINT_PROFILES)
})

test('parseXmlaConnectionString parses MSOLAP/ADOMD/URL inputs and strips credentials cleanly', () => {
  const msolap = parseXmlaConnectionString(
    'Provider=MSOLAP;Data Source=https://admin:top-secret-pass@bi.corp.local:8443/xmla;Initial Catalog=SalesDW;Compatibility Mode=1600;Password=hunter2;PWD=abc;EffectiveUserName=alice@corp.local;Application Name=PowerBI',
  )
  assert.equal(msolap.profilePatch.serverUrl, 'https://bi.corp.local:8443')
  assert.equal(msolap.profilePatch.catalog, 'SalesDW')
  assert.equal(msolap.profilePatch.compatibilityLevel, '1600')
  assert.equal(msolap.profilePatch.effectiveUserName, 'alice@corp.local')
  assert.equal(msolap.profilePatch.applicationName, 'PowerBI')
  assert.ok(msolap.strippedSecrets.includes('Password'))
  assert.ok(msolap.strippedSecrets.includes('PWD'))
  assert.ok(msolap.strippedSecrets.includes('Data Source URL credentials'))
  assert.ok(msolap.warnings.length > 0)

  const bareUrl = parseXmlaConnectionString('http://svc:pass123@127.0.0.1:8081/xmla/')
  assert.equal(bareUrl.profilePatch.serverUrl, 'http://127.0.0.1:8081')
  assert.deepEqual(bareUrl.strippedSecrets, ['URL credentials'])

  assert.throws(() => parseXmlaConnectionString('   '), /Paste an MSOLAP/)
  assert.throws(() => parseXmlaConnectionString('invalid random text'), /Could not detect/)
})

test('formatConnectionStringsForProfile generates secret-free MSOLAP, Excel, ADOMD.NET, URL, and curl strings', () => {
  const profile = defaultXmlaEndpointProfile({
    serverUrl: 'https://olap.corp.example:8443',
    catalog: 'EnterpriseSales',
    compatibilityLevel: '1600',
    effectiveUserName: 'analyst@corp.example',
    applicationName: 'SSMS',
  })

  const out = formatConnectionStringsForProfile(profile)
  assert.equal(out.xmlaUrl, 'https://olap.corp.example:8443/xmla')
  assert.match(out.msolapTabular, /^Provider=MSOLAP;Data Source=https:\/\/olap\.corp\.example:8443\/xmla;Initial Catalog=EnterpriseSales;/)
  assert.match(out.msolapTabular, /Persist Security Info=False/)
  assert.match(out.msolapExcel, /^Provider=MSOLAP\.8;.*MDX Compatibility=1;/)
  assert.match(out.adomdNet, /^Data Source=https:\/\/olap\.corp\.example:8443\/xmla;.*Compatibility Level=1600;/)
  assert.match(out.curlSoapProbe, /DISCOVER_DATASOURCES/)
  assert.ok(!/password|secret|token/i.test(out.msolapTabular.replace('Persist Security Info=False', '')))

  // Save/load round-trip preserves normalized fields without secrets
  const mem = createMemoryStorage()
  saveXmlaEndpointsState({ version: 1, activeId: profile.id, profiles: [profile] }, mem)
  const loaded = loadXmlaEndpointsState(mem)
  assert.equal(loaded.profiles[0].catalog, 'EnterpriseSales')
})
