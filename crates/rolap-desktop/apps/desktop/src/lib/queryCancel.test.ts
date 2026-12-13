import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractMdxCubeName, pickActiveRequestForMdx } from './queryCancel.ts'
import { ClientEventDispatcher, OlapEventBus } from './events.ts'

test('extractMdxCubeName parses bracketed, qualified, bare, and commented FROM clauses', () => {
  assert.equal(
    extractMdxCubeName('SELECT {[Measures].[Unit Sales]} ON COLUMNS FROM [Sales]'),
    'Sales',
  )
  assert.equal(
    extractMdxCubeName('/* header */\n-- FROM [Ignored]\nSELECT {} ON 0 FROM [Catalog].[Orders Cube]\nWHERE ()'),
    'Orders Cube',
  )
  assert.equal(
    extractMdxCubeName('SELECT {[Measures].[Amount]} ON 0 FROM retail_sales'),
    'retail_sales',
  )
  assert.equal(extractMdxCubeName('SELECT 1'), null)
  assert.equal(extractMdxCubeName(''), null)
})

test('pickActiveRequestForMdx selects matching cube with smallest elapsed_ms or unique fallback', () => {
  const active = [
    { request_id: 'req-old-sales', cube: 'Sales', elapsed_ms: 4200 },
    { request_id: 'req-new-sales', cube: 'sales', elapsed_ms: 250 },
    { request_id: 'req-inv', cube: 'Inventory', elapsed_ms: 120 },
  ]

  assert.equal(
    pickActiveRequestForMdx(active, 'SELECT {} ON 0 FROM [Sales]'),
    'req-new-sales',
  )
  assert.equal(
    pickActiveRequestForMdx(active, 'SELECT {} ON 0 FROM [Inventory]'),
    'req-inv',
  )
  // Ambiguous when multiple requests exist for other cubes and requested cube has none.
  assert.equal(
    pickActiveRequestForMdx(active, 'SELECT {} ON 0 FROM [Finance]'),
    null,
  )
  // Unambiguous single active request resolves even without FROM match.
  assert.equal(
    pickActiveRequestForMdx([{ request_id: 'req-only', cube: 'Sales', elapsed_ms: 300 }], 'WITH MEMBER ...'),
    'req-only',
  )
  assert.equal(pickActiveRequestForMdx([], 'SELECT {} ON 0 FROM [Sales]'), null)
  assert.equal(pickActiveRequestForMdx(null, 'SELECT {} ON 0 FROM [Sales]'), null)
})

test('workspace event bus records query:started and query:cancelled server correlation payloads', () => {
  const dispatcher = new ClientEventDispatcher()
  const bus = new OlapEventBus(dispatcher)
  const received: Array<{ type: string; payload: Record<string, unknown>; requestId: string | null }> = []
  bus.onPattern('query:*', (ev) => {
    received.push({
      type: ev.type,
      payload: ev.payload as Record<string, unknown>,
      requestId: ev.requestId,
    })
  })

  bus.emit('query:started', { tabId: 'tab-1', cube: 'Sales' }, { source: 'query' })
  bus.emit(
    'query:cancelled',
    { tabId: 'tab-1', requestId: '8f6c2a51-6f0e-4b1d-9f0a-1c2d3e4f5a6b', serverCancelled: true, reason: 'user' },
    { source: 'query' },
  )

  assert.equal(received.length, 2)
  assert.equal(received[0].type, 'query:started')
  assert.equal(received[0].payload.cube, 'Sales')
  assert.equal(received[1].type, 'query:cancelled')
  assert.equal(received[1].payload.serverCancelled, true)
  assert.equal(received[1].requestId, '8f6c2a51-6f0e-4b1d-9f0a-1c2d3e4f5a6b')
  const dispatched = dispatcher.recent().filter((e) => e.eventType === 'query_cancelled')
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].target, 'tab-1')
  assert.equal(dispatched[0].requestId, '8f6c2a51-6f0e-4b1d-9f0a-1c2d3e4f5a6b')
})
