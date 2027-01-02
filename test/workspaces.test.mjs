// What is mounted for a project: read through the Host's own routes on a LayerFS in memory, and, for
// what only a newer Host answers, from answers given here. Nothing is called empty, saved or ended
// that did not say so itself, and every answer stays with the instance it was asked for.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before, beforeEach } from 'node:test'

import { Projects } from '../host/projects.js'
import { createHostServer, listen } from '../host/server.js'
import { layerfsStandIn } from './support/layerfs-stand-in.mjs'
import { load } from './support/renderer.mjs'

const { validateBridgeRequest } = await load('@shared/connect-bridge')

let state
let server
let base
let lfs
let project
/** A project of its own for each test: what was read is kept. */
let key
let made = 0
/** Every request, as "GET /api/…" with its path decoded. */
let sent = []
/** Answers in place of the Host's, by such a request: a value, or a function that may take its time. */
let answers = {}
const route = { projects: null }

class Refused extends Error {
  constructor(code, message, status = 409) { super(message); Object.assign(this, { code, status }) }
}

/** Requests the Host did not answer yet. */
let onTheirWay = 0
globalThis.window = {
  location: { hash: '' },
  connect: {
    async request({ method, path, ...rest }) {
      assert.ok(validateBridgeRequest({ method, path, ...rest }), `the bridge refuses ${method} ${path}`)
      const name = `${method} ${decodeURIComponent(path)}`
      sent.push(name)
      if (name in answers) {
        try {
          const given = answers[name]
          return { ok: true, status: 200, data: structuredClone(typeof given === 'function' ? await given() : given) }
        } catch (error) {
          return { ok: false, error: { code: error.code, message: error.message, status: error.status, detail: null } }
        }
      }
      onTheirWay++
      const [reply, body] = await fetch(base + path, { method, headers: { authorization: 'Bearer t' } }).then(async (reply) => [reply, await reply.json()]).finally(() => { onTheirWay-- })
      return reply.ok ? { ok: true, status: reply.status, data: body } : { ok: false, error: { code: body.code, message: body.message, status: reply.status, detail: body.detail } }
    },
    onEvent: () => () => {},
    onHostState: () => () => {},
    getHostState: async () => ({ state: 'connected', lastError: null }),
  },
}
const mounts = await load('@/host/use-mounts')
const ws = await load('@/data/workspaces')
const { HostError, uncertainError } = await load('@/host/client')

before(async () => {
  state = await mkdtemp(join(tmpdir(), 'connect-workspaces-'))
  const calls = new Proxy({}, { get: (_, name) => (name === 'lfs' ? route.projects.lfs : (...args) => route.projects[name](...args)) })
  server = createHostServer({ token: 't', projects: calls, log: () => {} })
  base = await listen(server)
})
after(async () => {
  await new Promise((done) => server.close(done))
  await rm(state, { recursive: true, force: true })
})
beforeEach(() => {
  lfs = layerfsStandIn()
  key = `home/app-${++made}`
  project = lfs.make(key)
  route.projects = new Projects({ spec: { state }, client: lfs, log: () => {} })
  sent = []
  answers = {}
})

const now = () => mounts.mountsNow(key)
const sandbox = (name) => now().sandboxes.find((s) => s.sandbox.name === name)
const rowOf = (handle) => mounts.rowsOf(now()).find((row) => ws.handleOf(row.ws) === handle)
/** Every mount that is listed, by its handle, with what it holds that is not saved. */
const listed = () => Object.fromEntries(mounts.rowsOf(now()).map((row) => [ws.handleOf(row.ws), { unsaved: row.dirty, pendingMerge: row.pendingMerge }]))
const idOf = (handle) => rowOf(handle).id
/** What its line offers to do. */
const offered = (handle) => Object.entries(rowOf(handle).may).filter(([, may]) => may).map(([what]) => what)
const nothingMounted = () => now().sandboxes.every(mounts.isEmpty)
const later = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
/** Until all that can be answered was: the first request of a run may take longer than all others. */
const settle = async () => { do await new Promise((done) => setTimeout(done, 20)); while (onTheirWay > 0) }
/** Rows as a newer Host gives them, in place of this one's. */
const list = (...rows) => { answers[`GET /api/projects/${key}/sandboxes`] = rows.map((row) => ({ id: row.name, state: 'running', op: null, route: 'winfsp', machine: 'native', image: null, project: key, unread: true, workspaces: [], ...row })) }
const detail = (name, rows, more = {}) => ({ id: name, name, state: 'running', op: null, route: 'winfsp', machine: 'native', image: null, project: key, created: 1, runtimeId: 'r1', unread: false, workspaces: rows, ...more })

test('a Sandbox that was only listed is asked before anything is said; a file that was rewritten is not saved', async () => {
  const first = project.save('main', { '/a.txt': 'a\n' })
  project.fork('side', first)
  const desk = project.sandbox('desk', { route: 'winfsp' })
  project.mount(desk, 'edit', 'side', { dirty: { inodes: 1, entries: 0 } })
  const shown = []
  const stop = later()
  answers['GET /api/sandboxes/desk'] = async () => { await stop.promise; delete answers['GET /api/sandboxes/desk']; return (await fetch(`${base}/api/sandboxes/desk`, { headers: { authorization: 'Bearer t' } })).json() }
  const reading = mounts.openMounts(key)
  void mounts.openMounts(key)
  await settle()
  shown.push([sandbox('desk').mounts, sandbox('desk').reading, nothingMounted()])
  stop.resolve()
  await reading
  assert.deepEqual(shown, [[null, true, false]], 'while it is asked, it is not said that nothing is mounted')
  assert.deepEqual(listed(), { 'desk:edit': { unsaved: true, pendingMerge: false } })
  assert.equal(nothingMounted(), false)
  assert.deepEqual(sent, [`GET /api/projects/${key}/sandboxes`, 'GET /api/sandboxes/desk'], 'and its row told everything')
  assert.equal(ws.mountedAt(sandbox('desk').mounts[0]), first, 'the version it was mounted at, not the digest of its content')
})

test('nothing is mounted only once every Sandbox said so itself; one that is refused is asked once, and the others show', async () => {
  project.save('main', { '/a.txt': 'a\n' })
  project.fork('side', project.head('main'))
  project.save('side', { '/a.txt': 'b\n' })
  const [one, two] = [project.sandbox('one'), project.sandbox('two')]
  project.sandbox('old', { state: 'gone' })
  await mounts.readMounts(key)
  assert.equal(nothingMounted(), true)
  project.mount(one, 'login', 'side')
  answers['GET /api/sandboxes/two'] = () => { throw new Refused('Busy', 'its daemon admits no connection') }
  sent = []
  await mounts.readMounts(key)
  assert.deepEqual([Object.keys(listed()), sandbox('two').error.code, nothingMounted()], [['one:login'], 'Busy', false])
  one.workspaces = []
  await mounts.askAgain(key, sandbox('one').key)
  assert.equal(nothingMounted(), false, 'one of them has not said so')
  assert.equal(sent.filter((request) => request === 'GET /api/sandboxes/two').length, 1)
  answers = {}
  project.mount(two, 'orders', 'side')
  await mounts.askAgain(key, sandbox('two').key)
  assert.deepEqual([Object.keys(listed()), sandbox('two').error], [['two:orders'], null])
  assert.ok(!sent.some((request) => request.includes('/old')), 'one that is gone is not asked')
})

test('a Sandbox that is down, refused in the list, or busy with something nobody knows the end of, is never empty', async () => {
  list({ name: 'down', downReason: 'its machine is stopped' }, { name: 'refused', unread: false, refusal: { code: 'Unresolved', message: 'sandbox.create was lost' } }, { name: 'lost', op: { id: '1', name: 'workspace.mount', phase: 'attach', started: null, uncertain: true } })
  answers['GET /api/sandboxes/lost'] = detail('lost', [], { created: null, op: { id: '1', name: 'workspace.mount', phase: 'attach', started: null, uncertain: true } })
  await mounts.readMounts(key)
  assert.deepEqual(now().sandboxes.map((s) => [s.sandbox.name, s.mounts, s.error?.code ?? null, mounts.isEmpty(s)]), [['down', null, 'Unavailable', false], ['refused', null, 'Unresolved', false], ['lost', [], null, false]])
  assert.deepEqual(sent.slice(1), ['GET /api/sandboxes/lost'], 'the list already said why the others do not tell')
  answers['GET /api/sandboxes/lost'] = { ...detail('lost', []), created: null, workspaces: undefined }
  await mounts.askAgain(key, sandbox('lost').key)
  assert.match(sandbox('lost').error.message, /did not say what is mounted/)
})

test('a Sandbox that does not answer is not in the state the list recorded', async () => {
  const box = () => [sandbox('desk').sandbox.state, sandbox('desk').error?.code ?? null, sandbox('desk').mounts]
  const row = { ws: 'desk:edit', workspaceRef: 'desk:@1', name: 'edit', branch: 'side', path: null, dirty: { inodes: 1, entries: 0 }, pendingMerge: false }
  list({ name: 'desk', created: 1, runtimeId: 'r1', state: 'running' })
  // It says itself that it is lost: that is its state now, though it does not tell what is mounted.
  answers['GET /api/sandboxes/desk'] = detail('desk', [], { state: 'lost', downReason: 'worker unavailable' })
  await mounts.readMounts(key)
  assert.deepEqual([box(), nothingMounted()], [['lost', 'Unavailable', null], false])
  // While it is asked again, what it said last stays; then it is what it says.
  const slow = later()
  answers['GET /api/sandboxes/desk'] = () => slow.promise
  const again = mounts.readMounts(key)
  await settle()
  assert.deepEqual([box(), sandbox('desk').reading], [['lost', 'Unavailable', null], true])
  slow.resolve(detail('desk', [row]))
  await again
  assert.deepEqual(box(), ['running', null, [row]])
  // Refused without a word of its state, that is not known any more; what was mounted stays, and nothing is done to it unseen.
  assert.deepEqual(offered('desk:edit'), ['unmount'])
  for (const [code, status] of [['Busy', 409], ['Unavailable', 502]]) {
    answers['GET /api/sandboxes/desk'] = () => { throw new Refused(code, 'it does not answer', status) }
    await mounts.readMounts(key)
    assert.deepEqual([box(), offered('desk:edit')], [['unknown', code, [row]], []])
  }
  answers['GET /api/sandboxes/desk'] = detail('desk', [row])
  await mounts.askAgain(key, sandbox('desk').key)
  assert.deepEqual([box(), offered('desk:edit')], [['running', null, [row]], ['unmount']])
})

test('the one that was listed is who a Sandbox is compared with, also when its detail leaves that out', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' })
  answers['GET /api/sandboxes/desk'] = detail('desk', [], { created: null, runtimeId: null })
  await mounts.readMounts(key)
  assert.equal(nothingMounted(), true)
  answers['GET /api/sandboxes/desk'] = detail('desk', [], { created: null, runtimeId: 'r2' })
  await mounts.askAgain(key, sandbox('desk').key)
  assert.ok(sandbox('desk').error instanceof mounts.Gone)
})

test('a detail of another instance is dropped: another time, another run, another project', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' })
  const row = { ws: 'desk:edit', name: 'edit', branch: 'side', path: 'X:\\', dirty: { inodes: 0, entries: 0 } }
  for (const other of [{ created: 2 }, { runtimeId: 'r2' }, { project: 'home/other' }, { name: 'desk2' }]) {
    answers['GET /api/sandboxes/desk'] = detail('desk', [row], other)
    await mounts.readMounts(key)
    assert.ok(sandbox('desk').error instanceof mounts.Gone, JSON.stringify(other))
    assert.deepEqual([sandbox('desk').mounts, nothingMounted()], [null, false])
  }
  // Asked again, the project is listed anew: that is where the new one is.
  list({ name: 'desk', created: 2, runtimeId: 'r2' })
  answers['GET /api/sandboxes/desk'] = detail('desk', [{ ...row, workspaceRef: 'm-2' }], { created: 2, runtimeId: 'r2' })
  await mounts.askAgain(key, sandbox('desk').key)
  assert.deepEqual([sandbox('desk').error, sandbox('desk').mounts.length], [null, 1])
  // A time too long for a number comes as an object, and is the same time all the same.
  const time = { $layerfs: 'i64-v1', decimal: '1798787924329123456' }
  list({ name: 'desk', created: time, runtimeId: 'r2' })
  answers['GET /api/sandboxes/desk'] = detail('desk', [row], { created: time, runtimeId: 'r2' })
  await mounts.readMounts(key)
  assert.deepEqual([sandbox('desk').error, sandbox('desk').mounts.length], [null, 1])
  // A name is free only once its Sandbox is closed: nothing of the former one is mounted, and its handles are the next one's.
  list({ name: 'desk', created: 3, runtimeId: 'r3' })
  answers['GET /api/sandboxes/desk'] = detail('desk', [row], { created: 3, runtimeId: 'r3' })
  await mounts.readMounts(key)
  const former = idOf('desk:edit')
  answers['GET /api/sandboxes/desk'] = detail('desk', [row], { created: 4, runtimeId: 'r4' })
  await mounts.askAgain(key, sandbox('desk').key)
  assert.deepEqual([listed(), nothingMounted()], [{}, false])
  sent = []
  await assert.rejects(mounts.unmount(key, former), /not there any more/)
  assert.deepEqual(sent, [])
})

test('what LayerFS says is not there any more is not shown as mounted, nor as not unmounted', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' })
  const row = { ws: 'desk:edit', name: 'edit', branch: 'side', path: null, dirty: { inodes: 1, entries: 0 }, pendingMerge: false }
  answers['GET /api/sandboxes/desk'] = detail('desk', [row, { ...row, ws: 'desk:two', name: 'two' }])
  await mounts.readMounts(key)
  const [edit, two] = [idOf('desk:edit'), idOf('desk:two')]
  answers['DELETE /api/workspaces/desk:edit'] = () => { throw new Refused('NotFound', 'desk:edit is not mounted', 404) }
  answers['GET /api/sandboxes/desk'] = detail('desk', [{ ...row, ws: 'desk:two', name: 'two' }])
  await assert.rejects(mounts.unmount(key, edit), { code: 'NotFound' })
  assert.deepEqual([Object.keys(listed()), now().kept], [['desk:two'], {}], 'someone else unmounted it')
  await settle()
  answers['GET /api/sandboxes/desk'] = () => { throw new Refused('NotFound', 'no Sandbox desk', 404) }
  await mounts.askAgain(key, sandbox('desk').key)
  assert.ok(sandbox('desk').error instanceof mounts.Gone)
  assert.deepEqual([listed(), nothingMounted()], [{}, false])
  await assert.rejects(mounts.unmount(key, two), /not there any more/)
  // Asked again, the project is listed anew.
  list()
  await mounts.askAgain(key, sandbox('desk').key)
  assert.equal(nothingMounted(), true)
})

test('a change that was sent and never answered may have happened, whatever its code', () => {
  const error = (code, status, detail = null) => new HostError(code, 'said so', status, detail)
  const cases = [[error('Unknown', 500), true], [error('Unresolved', 409), true], [error('Timeout', 500), true], [error('host-offline', 0), true], [error('Failed', 500, { attempted: true }), true], [error('Failed', 500), false], [error('Failed', 500, { attempted: false }), false], [error('Dirty', 409), false], [error('Busy', 409, { phase: 'unmount:kernel' }), false], [null, false]]
  for (const [reason, uncertain] of cases) assert.equal(uncertainError(reason), uncertain, JSON.stringify(reason))
})

test('an answer that comes late changes nothing in a later reading, nor in another project', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' })
  const slow = later()
  answers['GET /api/sandboxes/desk'] = () => slow.promise
  const first = mounts.readMounts(key)
  await settle()
  const other = `home/other-${made}`
  answers[`GET /api/projects/${other}/sandboxes`] = []
  await mounts.readMounts(other)
  list()
  const second = mounts.readMounts(key)
  slow.resolve(detail('desk', [{ ws: 'desk:edit', branch: 'side', path: null }]))
  await Promise.all([first, second])
  assert.deepEqual([now().sandboxes, mounts.mountsNow(other).sandboxes], [[], []])
  // Nor does a list that was asked for before the last one: nothing in it is asked any more.
  const lists = [later(), later()]
  let asked = 0
  answers[`GET /api/projects/${key}/sandboxes`] = () => lists[asked++].promise
  const readings = [mounts.readMounts(key), mounts.readMounts(key)]
  sent = []
  lists[0].resolve([detail('desk', [], { unread: true })])
  await settle()
  assert.deepEqual([now().sandboxes, now().listing, sent], [[], true, [`GET /api/projects/${key}/sandboxes`]])
  lists[1].resolve([])
  await Promise.all(readings)
  assert.deepEqual([now().sandboxes, now().listing], [[], false])
})

test('a status lands on the mount it was asked for, also when its name and drive are used again', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' })
  const mount = (ref, more = {}) => ({ ws: 'desk:X:\\', workspace: 'desk:X:\\', workspaceRef: ref, kind: 'drive', route: 'winfsp', readOnly: false, branch: 'side', path: 'X:\\', dirty: null, ...more })
  answers['GET /api/sandboxes/desk'] = detail('desk', [mount('m-1')])
  const slow = later()
  answers['GET /api/workspaces/m-1/status'] = () => slow.promise
  const first = mounts.readMounts(key)
  await settle()
  assert.deepEqual(listed(), { 'desk:X:\\': { unsaved: null, pendingMerge: null } }, 'unknown until it answers')
  answers['GET /api/sandboxes/desk'] = detail('desk', [mount('m-2')])
  answers['GET /api/workspaces/m-2/status'] = { overlay: { inodes: 0, entries: 0, pending_merge: true } }
  const second = mounts.readMounts(key)
  slow.resolve({ overlay: { inodes: 7, entries: 0, pending_merge: false } })
  await Promise.all([first, second])
  assert.deepEqual(listed(), { 'desk:X:\\': { unsaved: false, pendingMerge: true } })
  // Mounted anew once more: what the former one said is not said of this one, which does not answer.
  const former = idOf('desk:X:\\')
  answers['GET /api/sandboxes/desk'] = detail('desk', [mount('m-3')])
  answers['GET /api/workspaces/m-3/status'] = () => { throw new Refused('Busy', 'its daemon admits no connection') }
  await mounts.askAgain(key, sandbox('desk').key)
  assert.deepEqual(listed(), { 'desk:X:\\': { unsaved: null, pendingMerge: null } })
  await assert.rejects(mounts.unmount(key, former), /not there any more/)
  assert.ok(sent.every((request) => !request.includes('X:') && !request.startsWith('DELETE')), 'a raw handle is never in a request')
})

test('a mount ends by its own reference, once; refused, it stays as it was with the reason', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' }, { name: 'nightly' })
  answers['GET /api/sandboxes/nightly'] = () => { throw new Refused('Busy', 'its daemon admits no connection') }
  const row = { ws: 'desk:edit', workspaceRef: 'm/1', name: 'edit', branch: 'side', path: 'X:\\', dirty: { inodes: 1, entries: 0 }, pendingMerge: false }
  answers['GET /api/sandboxes/desk'] = detail('desk', [row])
  await mounts.readMounts(key)
  const before = now().sandboxes
  const id = idOf('desk:edit')
  for (const [code, status] of [['Dirty', 409], ['Busy', 409], ['Unknown', 500]]) {
    sent = []
    answers['DELETE /api/workspaces/m/1'] = () => { throw new Refused(code, `it is ${code}`, status) }
    await assert.rejects(mounts.unmount(key, id), { code })
    await settle()
    assert.deepEqual(sent, ['DELETE /api/workspaces/m/1'], 'sent once, with nothing stronger after it')
    assert.deepEqual([now().sandboxes, now().kept[id].code], [before, code])
  }
  // Asked what is mounted now, the reason has done its part.
  await mounts.askAgain(key, sandbox('desk').key)
  assert.deepEqual(now().kept, {})
  sent = []
  answers['DELETE /api/workspaces/m/1'] = { ok: true }
  answers['GET /api/sandboxes/desk'] = detail('desk', [])
  await mounts.unmount(key, id)
  assert.deepEqual(listed(), {}, 'it leaves at once')
  await settle()
  assert.deepEqual([sent, mounts.isEmpty(sandbox('desk'))], [['DELETE /api/workspaces/m/1', 'GET /api/sandboxes/desk'], true], 'only its own Sandbox is asked what is left, not the one that refused')
  await assert.rejects(mounts.unmount(key, id), /not there any more/)
})

test('what was asked before an unmount has no say about it', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' })
  const row = { ws: 'desk:edit', workspaceRef: 'm-1', name: 'edit', branch: 'side', path: null, dirty: { inodes: 0, entries: 0 }, pendingMerge: false, readOnly: true }
  const detailOf = (rows) => { answers['GET /api/sandboxes/desk'] = rows }
  detailOf(detail('desk', [row]))
  await mounts.readMounts(key)
  const id = idOf('desk:edit')
  // Refused while an older question is on its way: its answer does not take the reason away.
  const [first, second, third] = [later(), later(), later()]
  detailOf(() => first.promise)
  const asked = mounts.askAgain(key, sandbox('desk').key)
  answers['DELETE /api/workspaces/m-1'] = () => { throw new Refused('Busy', 'a process holds it') }
  await assert.rejects(mounts.unmount(key, id), { code: 'Busy' })
  first.resolve(detail('desk', [row]))
  await asked
  assert.equal(now().kept[id]?.code, 'Busy')
  // Ended while an older question is on its way: its answer does not bring the mount back.
  detailOf(() => second.promise)
  const old = mounts.askAgain(key, sandbox('desk').key)
  await settle()
  answers['DELETE /api/workspaces/m-1'] = { ok: true }
  await mounts.unmount(key, id)
  detailOf(() => third.promise)
  second.resolve(detail('desk', [row]))
  await old
  await settle()
  assert.deepEqual([listed(), sandbox('desk').reading], [{}, true], 'it is being asked what is left')
  third.resolve(detail('desk', []))
  await settle()
  assert.deepEqual([nothingMounted(), sandbox('desk').reading], [true, false])
})

test('unmounted, with only the cleanup failed: it has ended, the reason stays, and nothing is sent for it again', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' }, { name: 'nightly' })
  answers['GET /api/sandboxes/nightly'] = detail('nightly', [], { created: null, runtimeId: null })
  const row = (n, more) => ({ ws: `desk:${n}`, workspaceRef: `desk:@${n}`, name: n, branch: 'side', path: 'X:\\', dirty: { inodes: 1, entries: 0 }, pendingMerge: true, ...more })
  answers['GET /api/sandboxes/desk'] = detail('desk', [row('edit'), row('two')])
  await mounts.readMounts(key)
  const id = idOf('desk:edit')
  answers['DELETE /api/workspaces/desk:@edit'] = () => { throw new Refused('WorkspaceUnmounted', 'unmounted; its folder could not be removed', 502) }
  sent = []
  // The Host still lists it: that it is unmounted was said of this very one.
  await assert.rejects(mounts.unmount(key, id), { code: 'WorkspaceUnmounted' })
  await settle()
  assert.deepEqual(sent, ['DELETE /api/workspaces/desk:@edit', 'GET /api/sandboxes/desk'], 'its own Sandbox is asked again')
  const edit = rowOf('desk:edit')
  assert.deepEqual([edit.id, edit.unclean.code, edit.kept, edit.dirty, edit.pendingMerge, offered('desk:edit')], [id, 'WorkspaceUnmounted', undefined, false, false, ['check']])
  await assert.rejects(mounts.unmount(key, id), /not there any more/)
  await mounts.askAgain(key, sandbox('desk').key)
  await mounts.readMounts(key)
  assert.ok(!sent.slice(1).some((request) => request.startsWith('DELETE')), 'no second one is sent')
  assert.deepEqual([rowOf('desk:edit').unclean.code, offered('desk:edit'), offered('desk:two')], ['WorkspaceUnmounted', ['check'], ['unmount']])
  assert.deepEqual(mounts.knownOf([{ name: 'desk', created: 1, runtimeId: 'r1' }], now())[0].mounts.map((ws) => ws.name), ['two'], 'it does not count as mounted')
  // Listed no longer, the reason stays where the mount was, until the reader has seen it.
  answers['GET /api/sandboxes/desk'] = detail('desk', [row('two')])
  await mounts.readMounts(key)
  assert.deepEqual([mounts.rowsOf(now()).map(({ ws: { name } }) => name), offered('desk:edit')], [['edit', 'two'], ['dismiss']])
  list({ name: 'nightly' })
  await mounts.readMounts(key)
  assert.deepEqual([mounts.rowsOf(now()).map(({ ws: { name } }) => name), nothingMounted()], [['edit'], true], 'also when its Sandbox is closed')
  mounts.dismiss(key, id)
  assert.deepEqual(mounts.rowsOf(now()), [])
  // Should it be listed once more, it is still the one that ended.
  list({ name: 'desk', created: 1, runtimeId: 'r1' })
  answers['GET /api/sandboxes/desk'] = detail('desk', [row('edit')])
  await mounts.readMounts(key)
  assert.deepEqual([rowOf('desk:edit').unclean.code, offered('desk:edit')], ['WorkspaceUnmounted', ['check']])
  // Mounted anew it has another reference, and is another mount.
  answers['GET /api/sandboxes/desk'] = detail('desk', [row('edit', { workspaceRef: 'desk:@next' })])
  await mounts.readMounts(key)
  assert.deepEqual(mounts.rowsOf(now()).map(({ ws: { workspaceRef }, unclean }) => [workspaceRef, !!unclean]), [['desk:@next', false]])
})

test('without a reference, what the Sandbox lists after such an end is taken for mounted', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' })
  const row = { ws: 'desk:edit', name: 'edit', branch: 'side', path: null, dirty: { inodes: 1, entries: 0 }, pendingMerge: false }
  answers['GET /api/sandboxes/desk'] = detail('desk', [row])
  await mounts.readMounts(key)
  const slow = later()
  answers['GET /api/sandboxes/desk'] = () => slow.promise
  answers['DELETE /api/workspaces/desk:edit'] = () => { throw new Refused('WorkspaceUnmounted', 'unmounted; its folder could not be removed', 502) }
  await assert.rejects(mounts.unmount(key, idOf('desk:edit')), { code: 'WorkspaceUnmounted' })
  await settle()
  assert.deepEqual([rowOf('desk:edit').unclean.code, offered('desk:edit')], ['WorkspaceUnmounted', []], 'not before its Sandbox answered')
  slow.resolve(detail('desk', [row]))
  await settle()
  assert.deepEqual([rowOf('desk:edit').unclean, offered('desk:edit')], [undefined, ['unmount']])
})

test('through this Host, Dirty is refused and nothing is lost; saved, it ends', async () => {
  project.save('main', { '/a.txt': 'a\n' })
  project.fork('side', project.head('main'))
  const desk = project.sandbox('desk')
  const edit = project.mount(desk, 'edit', 'side', { dirty: { inodes: 1, entries: 0 } })
  await mounts.readMounts(key)
  await assert.rejects(mounts.unmount(key, idOf('desk:edit')), { code: 'Dirty' })
  assert.equal(desk.workspaces.length, 1)
  edit.dirty = { inodes: 0, entries: 0 }
  await mounts.unmount(key, idOf('desk:edit'))
  await settle()
  assert.deepEqual([desk.workspaces, nothingMounted()], [[], true])
})

test('without a reference, a handle with a drive or a backslash is not sent, and says so', async () => {
  list({ name: 'desk', created: 1, runtimeId: 'r1' })
  answers['GET /api/sandboxes/desk'] = detail('desk', [{ ws: 'desk:C:\\work\\edit', branch: 'side', path: 'C:\\work\\edit' }, { ws: 'desk:Y:', branch: 'two', path: 'Y:', dirty: { inodes: 2, entries: 0 } }])
  await mounts.readMounts(key)
  assert.deepEqual(sent.slice(1), ['GET /api/sandboxes/desk'])
  assert.match(rowOf('desk:C:\\work\\edit').unread.message, /no reference/)
  assert.deepEqual([offered('desk:C:\\work\\edit'), offered('desk:Y:')], [[], []])
  assert.deepEqual(listed(), { 'desk:C:\\work\\edit': { unsaved: null, pendingMerge: null }, 'desk:Y:': { unsaved: true, pendingMerge: null } })
  await assert.rejects(mounts.unmount(key, idOf('desk:Y:')), /no reference/)
  assert.ok(!sent.some((request) => request.startsWith('DELETE')))
})

test('what the project’s own answer lists is not read, and not said to be empty', async () => {
  const row = { id: 'desk', name: 'desk', state: 'running', created: 1, runtimeId: 'r1', project: key, machine: null, image: null, workspaces: [], unread: true }
  assert.deepEqual(mounts.knownOf([row], undefined).map((s) => [s.mounts, mounts.isEmpty(s)]), [[null, false]])
  assert.deepEqual(mounts.knownOf([{ ...row, unread: undefined }], undefined).map(mounts.isEmpty), [true])
  assert.deepEqual(mounts.knownOf([], undefined), [])
  list(row)
  answers['GET /api/sandboxes/desk'] = detail('desk', [{ ws: 'desk:edit', branch: 'side', path: null, dirty: { inodes: 0, entries: 1 }, pendingMerge: false }])
  await mounts.readMounts(key)
  assert.equal(mounts.knownOf([row], now())[0].mounts[0].ws, 'desk:edit')
  assert.deepEqual(mounts.knownOf([{ ...row, created: 9 }], now()).map((s) => s.mounts), [null], 'another instance was not asked')
})

test('something is not saved as soon as one count says so, and nothing is only when both do', () => {
  const big = { $layerfs: 'i64-v1', decimal: '9007199254740993' }
  const cases = [
    [{ dirty: { inodes: 1, entries: 0 } }, true],
    [{ dirty: { inodes: 0, entries: 2 } }, true],
    [{ dirty: { inodes: 0, entries: 0 } }, false],
    [{ dirty: { inodes: 0 } }, null],
    [{ dirty: { inodes: 0, entries: null } }, null],
    [{ dirty: null }, null],
    [{}, null],
    [{ overlay: { inodes: 1, entries: 0 } }, true],
    [{ overlay: { inode_count: 0, entry_count: 3 } }, true],
    [{ overlay: { inodes: 0, entries: 0 }, dirty: { inodes: 1, entries: 0 } }, true],
    [{ overlay: { inodes: 1, entries: 0 }, dirty: { inodes: 0, entries: 0 } }, true],
    [{ dirty: { inodes: big, entries: 0 } }, true],
    [{ dirty: 3 }, true],
    [{ dirty: 0 }, false],
    [{ changes: [] }, false],
    [{ changes: [], partial: true }, null],
    [{ changes: [{ path: '/a', change: 'modified' }] }, true],
    [{ dirty: { inodes: -1, entries: 1.5 } }, null],
  ]
  for (const [answer, unsaved] of cases) assert.equal(ws.isUnsaved(ws.unsavedOf(answer)), unsaved, JSON.stringify(answer))
  assert.equal(ws.unsavedOf({ dirty: { inodes: big, entries: 0 } }).inodes, 9007199254740993n)
  const merges = [[{ overlay: { pending_merge: true } }, true], [{ pending_merge: false }, false], [{ pendingMerge: true }, true], [{}, null]]
  for (const [answer, pending] of merges) assert.equal(ws.pendingMergeOf(answer), pending)
  assert.deepEqual(ws.changedIn({ dirty: { inodes: 4, entries: 0 }, pendingMerge: false }, { overlay: { inodes: 0, entries: 0, pending_merge: true } }), { unsaved: { inodes: 0n, entries: 0n }, pendingMerge: true }, 'its status was read after its row')
  assert.deepEqual(ws.changedIn({ dirty: { inodes: 4, entries: 0 } }, { overlay: { entries: 0 } }).unsaved, { inodes: 4n, entries: 0n }, 'a count it leaves open is the row’s')
  assert.equal(ws.isUnsaved(ws.changedIn({ dirty: { inodes: 4, entries: 0 } }, { changes: [] }).unsaved), false)
  assert.equal(ws.isUnsaved(ws.changedIn({ readOnly: true, dirty: null }).unsaved), false)
})

test('the version of a mount is what it was mounted at; discarding is offered only where LayerFS can', () => {
  assert.deepEqual([{ base: 'c1', baseLayer: 'l1', root: 'r1' }, { base: null, baseLayer: 'l1', root: 'r1' }, { root: 'r1' }].map(ws.mountedAt), ['c1', 'l1', null])
  const at = (route, more = {}) => ({ state: 'running', route, ...more })
  const cases = [[at('fuse'), {}, true], [at('nfs'), {}, true], [at('winfsp'), {}, false], [at(null), {}, false], [at('fuse'), { route: 'winfsp' }, false], [at('something new'), {}, false], [at('fuse', { state: 'unresolved' }), {}, false], [at('fuse', { op: { uncertain: true } }), {}, false]]
  for (const [box, row, can] of cases) assert.equal(ws.canForce(box, row), can, JSON.stringify([box, row]))
})

test('a line offers what LayerFS can do to that mount, and only what is known to be there is discarded', async () => {
  const row = (name, more) => ({ ws: `web:${name}`, name, branch: 'side', path: null, route: 'fuse', dirty: { inodes: 0, entries: 0 }, pendingMerge: false, ...more })
  list({ name: 'web', created: 1, runtimeId: 'r1', route: 'fuse' })
  answers['GET /api/sandboxes/web'] = detail('web', [row('clean'), row('dirty', { dirty: { inodes: 1, entries: 0 } }), row('merging', { pendingMerge: true }), row('drive', { route: 'winfsp', dirty: { inodes: 1, entries: 0 } }), row('silent', { dirty: null }), row('late')], { route: 'fuse' })
  answers['GET /api/workspaces/web:clean/status'] = () => { throw new Refused('Busy', 'its daemon admits no connection') }
  answers['GET /api/workspaces/web:silent/status'] = () => { throw new Refused('Busy', 'its daemon admits no connection') }
  for (const name of ['merging', 'late']) answers[`GET /api/workspaces/web:${name}/status`] = { overlay: { inodes: 0, entries: 0 } }
  await mounts.readMounts(key)
  assert.deepEqual(Object.fromEntries(mounts.rowsOf(now()).map(({ ws: { name } }) => [name, offered(`web:${name}`)])), {
    clean: ['unmount'], // its row told everything
    dirty: ['unmount', 'discard'],
    merging: ['unmount', 'discard'],
    drive: ['unmount'],
    silent: ['check', 'unmount'],
    late: ['unmount'],
  })
  assert.deepEqual([rowOf('web:silent').dirty, rowOf('web:silent').unread.code], [null, 'Busy'])
  // What LayerFS found itself counts, whatever was counted before; how much it is, is not known.
  answers['DELETE /api/workspaces/web:late'] = () => { throw new Refused('Dirty', 'web:late has uncommitted changes') }
  await assert.rejects(mounts.unmount(key, idOf('web:late')), { code: 'Dirty' })
  assert.deepEqual([rowOf('web:late').dirty, rowOf('web:late').unsaved, offered('web:late')], [true, null, ['unmount', 'discard']])
  // While nobody knows whether it was unmounted, that comes first.
  answers['DELETE /api/workspaces/web:dirty'] = () => { throw new Refused('Unknown', 'the reply was lost', 500) }
  await assert.rejects(mounts.unmount(key, idOf('web:dirty')), { code: 'Unknown' })
  assert.deepEqual([rowOf('web:dirty').unsure, offered('web:dirty')], [true, ['check']])
})
