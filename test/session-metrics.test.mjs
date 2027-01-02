import assert from 'node:assert/strict'
import test from 'node:test'
import { agentOf, sessionMetrics } from '../src/renderer/src/components/sessions/session-metrics.ts'

const session = (over = {}) => ({
  id: 's-1',
  execution: { phase: 'idle', turns: 42, toolCalls: 130 },
  usage: { toolCalls: 128 },
  ...over,
})
const userRow = (id) => ({ id, kind: 'user', turn: 1, step: null, title: 'task', status: 'ok', start: 1, ms: null, opens: true })
const toolRow = (id, kind = 'tool') => ({ id, kind, turn: 1, step: 1, title: 'call', status: 'ok', start: 2, ms: 10 })
const page = (over) => ({ agent: 'root', kind: 'live', total: 4, from: 0, records: [], agents: [], ...over })

test('complete trace counts opening user turns and tool/subagent rows', () => {
  const m = sessionMetrics(session(), page({
    records: [userRow('u1'), { ...userRow('u2'), opens: false }, userRow('u3'), toolRow('t1'), toolRow('t2', 'subagent')],
  }))
  assert.deepEqual(m, { turns: 2, toolCalls: 2, turnsSource: 'trace', toolCallsSource: 'trace' })
})

test('partial trace window (limit 300 tail page) never overrides session totals', () => {
  const m = sessionMetrics(session(), page({
    from: 200,
    total: 500,
    records: [...Array.from({ length: 20 }, (_, i) => userRow('u' + i)), ...Array.from({ length: 40 }, (_, i) => toolRow('t' + i))],
  }))
  assert.deepEqual(m, { turns: 42, toolCalls: 128, turnsSource: 'execution', toolCallsSource: 'usage' })
})

test('partial trace without session totals labels window counts explicitly', () => {
  const m = sessionMetrics(session({ execution: undefined, usage: undefined }), page({
    from: 50,
    total: 200,
    records: [userRow('u1'), toolRow('t1')],
  }))
  assert.deepEqual(m, { turns: 1, toolCalls: 1, turnsSource: 'trace-window', toolCallsSource: 'trace-window' })
})

test('missing trace falls back to execution turns and usage tool calls', () => {
  const m = sessionMetrics(session(), undefined)
  assert.deepEqual(m, { turns: 42, toolCalls: 128, turnsSource: 'execution', toolCallsSource: 'usage' })
})

test('who ran it is the recorded model, else the first agent of the trace; a Host that names no agents is no error', () => {
  const agents = [{ name: 'child', parent: 'builder', state: 'done' }, { name: 'builder', parent: null, state: 'done' }]
  assert.equal(agentOf(session({ provider: 'acme', modelId: 'm-1' }), page({ agents })), 'acme m-1')
  assert.equal(agentOf(session(), page({ agents })), 'builder')
  const { agents: _, ...unnamed } = page()
  assert.equal(agentOf(session(), unnamed), null)
  assert.equal(agentOf(session(), undefined), null)
})
