import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  TABULAR_ENDPOINT_STORAGE_KEY,
  buildTabularConnectionString,
  defaultTabularEndpointConfig,
  loadTabularEndpointConfig,
  normalizeXmlaServerUrl,
  parseTabularDiscoveryXml,
  parseXmlRows,
  resolveXmlaEndpointUrl,
  saveTabularEndpointConfig,
} from './tabular-endpoint.ts'

test('normalizeXmlaServerUrl strips trailing slashes and /xmla suffix cleanly', () => {
  assert.equal(normalizeXmlaServerUrl('http://127.0.0.1:8081/'), 'http://127.0.0.1:8081')
  assert.equal(normalizeXmlaServerUrl('https://bi.example.com:8443/xmla/'), 'https://bi.example.com:8443')
  assert.equal(resolveXmlaEndpointUrl('https://bi.example.com/olap/xmla'), 'https://bi.example.com/olap/xmla')
  assert.equal(resolveXmlaEndpointUrl('http://127.0.0.1:8081'), 'http://127.0.0.1:8081/xmla')
})

test('normalizeXmlaServerUrl rejects invalid schemes and embedded credentials', () => {
  assert.throws(() => normalizeXmlaServerUrl('ftp://host:8081'), /http:\/\/ or https:\/\//)
  assert.throws(() => normalizeXmlaServerUrl(''), /http:\/\/ or https:\/\//)
  assert.throws(() => normalizeXmlaServerUrl('https://user:secret@bi.example.com:8443'), /Do not embed username or password/)
})

test('buildTabularConnectionString builds credential-free MSOLAP strings for tabular and multidimensional modes', () => {
  const tabular = buildTabularConnectionString({
    endpoint: 'https://olap.acme.io:8081',
    catalog: 'FinanceModel',
    compatibilityMode: 'tabular',
    effectiveUserName: 'analyst@acme.io',
  })
  assert.equal(
    tabular,
    'Provider=MSOLAP;Data Source=https://olap.acme.io:8081/xmla;Initial Catalog=FinanceModel;Compatibility Mode=Tabular;EffectiveUserName=analyst@acme.io;Persist Security Info=False',
  )
  assert.doesNotMatch(tabular, /password|passwd|pwd|secret|token/i)

  const multi = buildTabularConnectionString({
    endpoint: 'http://127.0.0.1:8081/xmla',
    catalog: 'FoodMart',
    compatibilityMode: 'multidimensional',
  })
  assert.equal(
    multi,
    'Provider=MSOLAP;Data Source=http://127.0.0.1:8081/xmla;Initial Catalog=FoodMart;Persist Security Info=False',
  )

  const sanitized = buildTabularConnectionString({
    endpoint: 'http://127.0.0.1:8081',
    catalog: 'Sales;Password=leaked',
    compatibilityMode: 'tabular',
  })
  assert.match(sanitized, /Initial Catalog=Sales Password=leaked;/)
})

test('parseXmlRows decodes entities and parseTabularDiscoveryXml merges TMSCHEMA, CSDL, CUBES, and CATALOGS', () => {
  const rows = parseXmlRows(
    '<root><row><CATALOG_NAME>FoodMart &amp; Co</CATALOG_NAME><CUBE_NAME>Sales</CUBE_NAME></row></root>',
  )
  assert.equal(rows.length, 1)
  assert.equal(rows[0].CATALOG_NAME, 'FoodMart & Co')

  const parsed = parseTabularDiscoveryXml({
    tmsModelsXml:
      '<return><root><row><Name>SalesTabular</Name><CompatibilityLevel>1600</CompatibilityLevel><Culture>en-US</Culture></row></root></return>',
    csdlXml:
      '<Schema><EntityContainer><EntitySet Name="Sales" /><EntitySet Name="Product" /><EntitySet Name="Time" /></EntityContainer></Schema>',
    cubesXml:
      '<return><root><row><CATALOG_NAME>SalesTabular</CATALOG_NAME><CUBE_NAME>Sales</CUBE_NAME></row></root></return>',
    catalogsXml:
      '<return><root><row><CATALOG_NAME>SalesTabular</CATALOG_NAME></row><row><CATALOG_NAME>Finance</CATALOG_NAME></row></root></return>',
  })

  assert.equal(parsed.models.length, 1)
  assert.deepEqual(parsed.models[0], {
    name: 'SalesTabular',
    compatibilityLevel: '1600',
    culture: 'en-US',
    cubeOrTableCount: 3,
    csdlEntityCount: 3,
  })
  assert.deepEqual(parsed.catalogs, ['SalesTabular', 'Finance'])
  assert.deepEqual(parsed.csdlEntityNames, ['Sales', 'Product', 'Time'])
})

test('parseTabularDiscoveryXml gracefully handles empty or malformed XML', () => {
  const parsed = parseTabularDiscoveryXml({
    tmsModelsXml: '<broken><xml',
    csdlXml: null,
    cubesXml: '',
    catalogsXml: undefined,
  })
  assert.deepEqual(parsed, {
    models: [],
    catalogs: [],
    csdlEntityNames: [],
  })
})

test('localStorage persistence recovers from corruption and omits forbidden secrets', () => {
  const mem = new Map<string, string>()
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v)
    },
  }

  mem.set(TABULAR_ENDPOINT_STORAGE_KEY, '{not-valid-json')
  assert.deepEqual(loadTabularEndpointConfig(storage), defaultTabularEndpointConfig())

  const saved = saveTabularEndpointConfig(
    {
      ...defaultTabularEndpointConfig(),
      serverUrl: 'https://bi.internal:8443/xmla/',
      catalog: 'Finance',
      authMode: 'oidc',
      effectiveUserName: 'alice@corp.local',
      ...({ password: 'do-not-store-password' } as Record<string, string>),
    },
    storage,
  )

  assert.equal(saved.serverUrl, 'https://bi.internal:8443')
  const rawStored = mem.get(TABULAR_ENDPOINT_STORAGE_KEY) ?? ''
  assert.equal(rawStored.includes('do-not-store-password'), false)
  assert.equal(rawStored.includes('password'), false)
  assert.equal(loadTabularEndpointConfig(storage).catalog, 'Finance')
})
