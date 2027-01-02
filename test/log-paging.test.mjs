// Logs that are longer than one answer: a Session's journal, its trace and the LayerFS CLI calls, read
// a page at a time through the bridge. The Host here pages them as the S5 Host says it does: a place in
// the journal is good only for the question it came with, and only until the journal changes.
import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'

import { load } from './support/renderer.mjs'

const { validateBridgeRequest } = await load('@shared/connect-bridge')
const { Logs } = await load('@/data/log')

const settle = () => new Promise((done) => setTimeout(done, 5))
const later = () => { let open; const shut = new Promise((done) => { open = done }); return { shut, open } }
const refusal = (code, message, status) => Object.assign(new Error(message), { code, status })

/** The journal, oldest first; every request that reached the Host; and what may hold an answer back. */
let journal = []
let steps = []
let actions = []
let asked = []
let hold = () => null
let older = false

const entry = (i, session = 'long-record', more = {}) => ({
  id: `op-${i}`, operationId: `op-${i}`, sessionId: session, turnId: null, toolCallId: null, agentId: 'root', parentAgentId: null, caller: 'host', origin: 'sdk', cause: null,
  operation: 'file.write', category: 'file', project: 'store/app', projectKey: 'store/app', branch: 'main', workspace: null, outcome: 'success', status: 'succeeded', commitId: null,
  changedFiles: [`/entry-${i}.txt`], duration: 1, startedAt: i, finishedAt: i, timestamp: i, errorCode: null, errorMessage: null, unresolved: null, reconciled: false, source: 'layerfs-connect', ...more,
})

function journalPage(q) {
  const { after, ...question } = q
  const all = journal.filter((row) => (!q.session || row.sessionId === q.session) && (!q.project || row.projectKey === q.project) && (!q.outcome || row.outcome === q.outcome)).toReversed()
  const state = `${JSON.stringify(question)}#${journal.length}`
  let from = 0
  if (after) {
    const [given, at] = Buffer.from(after, 'base64').toString().split('@')
    if (given !== state) throw refusal('StaleCursor', 'The journal has changed since this page was read.', 409)
    from = Number(at)
  }
  const to = from + Number(q.limit)
  return { items: all.slice(from, to), total: all.length, errors: [], ...(!older && { next: to < all.length ? Buffer.from(`${state}@${to}`).toString('base64') : null }) }
}
function tracePage({ before, limit }) {
  const to = before === undefined ? steps.length : Math.min(Number(before), steps.length), from = Math.max(0, to - Number(limit))
  return { agent: 'root', kind: 'live', total: steps.length, from, records: steps.slice(from, to), agents: [{ name: 'root', parent: null, state: 'done' }] }
}
const keyOf = ({ at, id }) => `${at}:${id}`
function actionPage({ before, limit }) {
  const all = actions.toReversed().filter((action) => before === undefined || action.at < Number(before.split(':')[0])), items = all.slice(0, Number(limit))
  return { items: items.map(({ calls, ...action }) => ({ ...action, invocationCount: calls.length })), next: all.length > items.length ? keyOf(items.at(-1)) : null, warning: null }
}
function callPage(id, { after, limit }) {
  const { calls } = actions.find((action) => action.id === id), from = after ? calls.findIndex((call) => keyOf(call) === after) + 1 : 0, items = calls.slice(from, from + Number(limit))
  return { items, total: calls.length, next: from + items.length < calls.length ? keyOf(items.at(-1)) : null }
}

globalThis.window = {
  location: { hash: '' },
  connect: {
    platform: 'win32',
    async request(request) {
      assert.ok(validateBridgeRequest(request), `the bridge refuses ${request.path}`)
      const url = new URL(request.path, 'http://x'), q = Object.fromEntries(url.searchParams), parts = url.pathname.split('/').slice(3)
      asked.push(request.path)
      try {
        const data = url.pathname === '/api/sessions/journal' ? journalPage(q) : parts[1] === 'trace' ? tracePage(q) : parts[1] === 'invocations' ? callPage(parts[0], q) : actionPage(q)
        await hold(request.path)
        return { ok: true, status: 200, data: structuredClone(data) }
      } catch ({ code, message, status }) {
        await hold(request.path)
        return { ok: false, error: { code, message, status } }
      }
    },
    onEvent: () => () => {},
    onHostState: () => () => {},
    getHostState: async () => ({ state: 'connected', lastError: null }),
  },
}
const { journalLog, traceLog, cliLog, cliEntries } = await load('@/components/activity/read')

let logs
beforeEach(() => {
  logs = new Logs()
  journal = Array.from({ length: 503 }, (_, i) => entry(i))
  steps = []
  actions = []
  asked = []
  hold = () => null
  older = false
})
const LONG = { session: 'long-record', limit: 500 }
const pathsOf = (source) => logs.view(source).log.items.map((row) => row.changedFiles[0])
const numbers = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => `/entry-${from - i}.txt`)
const queries = () => asked.map((path) => Object.fromEntries(new URL(path, 'http://x').searchParams))

test('503 entries are read in two pages, none missing and none twice, with the same question and the place as it was given', async () => {
  const source = journalLog(LONG)
  await logs.open(source)
  const { log } = logs.view(source)
  assert.deepEqual([log.items.length, log.before, log.pages], [500, 3, 1], 'it is known how many are left')
  assert.deepEqual(pathsOf(source), numbers(502, 3))
  await logs.older(source)
  assert.deepEqual(pathsOf(source), numbers(502, 0))
  const done = logs.view(source).log
  assert.deepEqual([done.next, done.before, done.pages, done.changed, done.error], [null, 0, 2, false, null])
  const [first, second] = queries()
  assert.deepEqual(first, { session: 'long-record', limit: '500' })
  const { after, ...question } = second
  assert.deepEqual([question, after === log.next], [first, true])
  await logs.older(source)
  assert.equal(asked.length, 2, 'after the last page nothing is asked for')
})

test('pressed twice, a page is asked for once', async () => {
  journal = Array.from({ length: 1203 }, (_, i) => entry(i))
  const source = journalLog(LONG)
  await logs.open(source)
  const pressed = [logs.older(source), logs.older(source)]
  assert.equal(logs.view(source).log.reading, true)
  await Promise.all(pressed)
  assert.deepEqual([asked.length, logs.view(source).log.items.length], [2, 1000])
})

test('a page that comes late stays in the log it was asked for', async () => {
  journal.push(...Array.from({ length: 2 }, (_, i) => entry(600 + i, 'short-record')))
  const long = journalLog(LONG), short = journalLog({ session: 'short-record', limit: 500 }), failed = journalLog({ ...LONG, outcome: 'failed' })
  await logs.open(long)
  const gate = later()
  hold = (path) => (path.includes('after=') ? gate.shut : null)
  const late = logs.older(long)
  await Promise.all([logs.open(short), logs.open(failed)])
  gate.open()
  await late
  assert.deepEqual([pathsOf(short), pathsOf(failed), pathsOf(long).length], [['/entry-601.txt', '/entry-600.txt'], [], 503])
  assert.notEqual(long.key, failed.key)
})

test('when the journal changed meanwhile, what was read stays, and it is read again only when the reader says so', async () => {
  const source = journalLog(LONG)
  await logs.open(source)
  journal.push(entry(503))
  await logs.older(source)
  const { log } = logs.view(source)
  assert.deepEqual([log.changed, log.reading, log.items.length, pathsOf(source)[0]], [true, false, 500, '/entry-502.txt'])
  const sent = asked.length
  await logs.older(source)
  await logs.poll(source)
  assert.equal(asked.length, sent, 'nothing goes out by itself')
  await logs.again(source)
  await logs.older(source)
  assert.deepEqual(pathsOf(source), numbers(503, 0))
  assert.equal(logs.view(source).log.changed, false)
})

test('what is new is laid over what was read, as far as that fits without a gap', async () => {
  const source = journalLog(LONG)
  await logs.open(source)
  await logs.older(source)
  const was = logs.view(source).log.items
  journal.push(entry(503), entry(504))
  journal[502] = { ...journal[502], outcome: 'failed' }
  await logs.poll(source)
  assert.deepEqual(pathsOf(source), numbers(504, 0))
  const { log } = logs.view(source)
  assert.ok(log.items.slice(3).every((row, i) => row === was[i + 1]), 'what did not change is not drawn again')
  assert.deepEqual([log.changed, log.before, log.pages, log.items[2].outcome], [false, 0, 2, 'failed'])
  // One that belongs further down came in with them: the newest page does not say where.
  journal.splice(1, 0, entry(700, 'long-record', { timestamp: 0 }))
  await logs.poll(source)
  assert.deepEqual([logs.view(source).log.changed, pathsOf(source).length], [true, 505])
  await logs.again(source)
  assert.deepEqual([logs.view(source).log.changed, pathsOf(source).length, new Set(pathsOf(source)).size], [false, 506, 506], 'as far as it was read before')
})

test('a look for what is new that finds nothing changes nothing on the page', async () => {
  const source = journalLog(LONG)
  await logs.open(source)
  const before = logs.view(source)
  let told = 0
  logs.subscribe(source, () => { told++ })
  await logs.poll(source)
  assert.deepEqual([asked.length, told, logs.view(source) === before], [2, 0, true])
})

test('a page that was refused leaves what was read, and is asked for again from the same place', async () => {
  const source = journalLog(LONG)
  await logs.open(source)
  const place = logs.view(source).log.next
  const { connect } = globalThis.window, request = connect.request
  connect.request = async () => ({ ok: false, error: { code: 'Busy', message: 'the journal is being written', status: 409 } })
  await logs.older(source)
  const { log } = logs.view(source)
  assert.deepEqual([log.error.code, log.items.length, log.next, log.changed], ['Busy', 500, place, false])
  await logs.poll(source)
  assert.deepEqual([logs.view(source).error.code, logs.view(source).log.items.length], ['Busy', 500])
  connect.request = request
  await logs.older(source)
  assert.deepEqual([pathsOf(source).length, logs.view(source).log.error], [503, null])
})

/** A log given page by page. */
const given = (...pages) => ({ key: 'given', idOf: (item) => item, read: async () => { const page = pages.shift(); return typeof page === 'function' ? page() : { facts: null, ...page } } })

test('pages that overlap are put together without one twice, and one that is missing at the end is noticed', async () => {
  const overlap = given({ items: [5, 4, 3], next: 'a', total: 5 }, { items: [3, 2, 1], next: null, total: 5 })
  await logs.open(overlap)
  await logs.older(overlap)
  assert.deepEqual([logs.view(overlap).log.items, logs.view(overlap).log.changed], [[5, 4, 3, 2, 1], false])
  logs = new Logs()
  const gap = given({ items: [5, 4, 3], next: 'a', total: 5 }, { items: [1], next: null, total: 5 })
  await logs.open(gap)
  await logs.older(gap)
  assert.deepEqual([logs.view(gap).log.items, logs.view(gap).log.changed], [[5, 4, 3, 1], true])
  logs = new Logs()
  const circle = given({ items: [5], next: 'a', total: 5 }, { items: [4], next: 'a', total: 5 })
  await logs.open(circle)
  await logs.older(circle)
  assert.match(logs.view(circle).log.error.message, /starts where this one did/)
})

test('what is new leaves the reason why an older page failed, and a page that is on its way', async () => {
  const gate = later()
  const source = given(
    { items: [5, 4], next: 'a', total: 5 }, () => { throw refusal('Busy', 'it is being written', 409) },
    { items: [6, 5], next: 'b', total: 6 }, async () => { await gate.shut; return { items: [7, 6], next: 'c', total: 7, facts: null } }, { items: [5, 4, 3, 2, 1], next: null, total: 7 },
  )
  await logs.open(source)
  await logs.older(source)
  await logs.poll(source)
  assert.deepEqual([logs.view(source).log.items, logs.view(source).log.error.code], [[6, 5], 'Busy'])
  const poll = logs.poll(source), older = logs.older(source)
  gate.open()
  await poll
  assert.equal(logs.view(source).log.reading, true, 'the button that was pressed goes on saying so')
  await older
  assert.deepEqual([logs.view(source).log.items, logs.view(source).log.reading], [[7, 6, 5, 4, 3, 2, 1], false])
})

test('opened again it shows what was read before, and starts anew where that does not fit any more', async () => {
  const source = journalLog(LONG)
  await logs.open(source)
  await logs.older(source)
  const gate = later()
  hold = () => gate.shut
  const opened = logs.open(source)
  await settle()
  assert.deepEqual([pathsOf(source).length, logs.view(source).loading], [503, true])
  journal.splice(1, 0, entry(700, 'long-record', { timestamp: 0 }))
  gate.open()
  await opened
  await logs.open(source)
  assert.deepEqual([pathsOf(source).length, logs.view(source).log.before, logs.view(source).log.changed], [500, 4, false])
})

test('an older Host tells how many there are, and not where to read on', async () => {
  older = true
  const source = journalLog(LONG)
  await logs.open(source)
  const { log } = logs.view(source)
  assert.deepEqual([log.cutShort, log.before, log.next], [true, 3, null])
  await logs.older(source)
  assert.equal(asked.length, 1)
  journal = journal.slice(0, 20)
  await logs.again(source)
  assert.deepEqual([logs.view(source).log.cutShort, logs.view(source).log.items.length], [false, 20])
})

test('a trace is read backwards from where the page before it began', async () => {
  steps = Array.from({ length: 812 }, (_, i) => ({ id: `t:root:${i}`, kind: 'tool', turn: 1, step: i, title: `step ${i}`, status: 'ok', start: i, ms: 1 }))
  const source = traceLog('long-record')
  await logs.open(source)
  await logs.older(source)
  steps.push({ ...steps[0], id: 't:root:812', title: 'step 812' })
  await logs.poll(source)
  await logs.older(source)
  const { log } = logs.view(source)
  assert.deepEqual(log.items.map((step) => step.title), Array.from({ length: 813 }, (_, i) => `step ${812 - i}`))
  assert.deepEqual([log.next, log.before, log.facts.agents[0].name], [null, 0, 'root'])
  assert.deepEqual(queries(), [{ limit: '300' }, { before: '512', limit: '300' }, { limit: '300' }, { before: '212', limit: '300' }])
})

const action = (i, project, calls = 1) => ({
  id: `a${i}`, name: 'file.write', label: 'Write', origin: 'user', at: 1000 + i, status: 'success', projects: [project],
  calls: Array.from({ length: calls }, (_, n) => ({ id: `a${i}-${n}`, at: 1000 + i + n / 1000, status: 'success', exit_code: 0, argv: ['layerfs', 'file', 'write'], project })),
})

test('CLI calls are read on by their actions, and each action’s calls to their end', async () => {
  actions = Array.from({ length: 90 }, (_, i) => action(i, 'store/app', i === 88 ? 230 : 1))
  const source = cliLog(undefined, 'all')
  await logs.open(source)
  const first = logs.view(source).log
  assert.deepEqual([first.items.length, first.before, first.next !== null, first.since], [40, null, true, 1050])
  assert.equal(cliEntries(first.items).filter((e) => e.key.startsWith('cli:a88:')).length, 230)
  await logs.older(source)
  await logs.older(source)
  const { log } = logs.view(source)
  assert.deepEqual([log.items.map(({ action: a }) => a.id), log.next], [actions.map((a) => a.id).toReversed(), null])
  const before = queries().filter((q) => q.summary).map((q) => q.before)
  assert.deepEqual(before, [undefined, '1050:a50', '1010:a10'])
  const keys = cliEntries(log.items).map((e) => e.key)
  assert.deepEqual([keys.length, new Set(keys).size], [319, 319])
  // Calls of an action that ended do not change: they are not asked for again.
  asked = []
  await logs.poll(source)
  assert.deepEqual(asked.map((path) => path.split('?')[0]), ['/api/cli-activity'])
})

test('a project’s CLI calls are looked for page after page, but not without end', async () => {
  actions = Array.from({ length: 1200 }, (_, i) => action(i, i === 1150 || i === 60 ? 'store/mine' : 'store/app'))
  const source = cliLog('store/mine', 'all')
  await logs.open(source)
  assert.deepEqual([logs.view(source).log.items.map(({ action: a }) => a.id), asked.length], [['a1150'], 2])
  await logs.older(source)
  const { log } = logs.view(source)
  assert.deepEqual([log.items.length, log.next, log.since], [1, '1600:a600', 1600], 'none in the next 500, and there is more')
  await logs.older(source)
  await logs.older(source)
  assert.deepEqual([logs.view(source).log.items.map(({ action: a }) => a.id), logs.view(source).log.next], [['a1150', 'a60'], null])
})
