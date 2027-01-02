// The renderer's reads through the Host's own routes, on a LayerFS in memory: every request is one
// the Host takes, and what comes back a page at a time is the whole, from one saved version.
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
const all = () => false
const numbered = (n, width = 4) => String(n).padStart(width, '0')

let state
let server
let base
let lfs
let project
/** A project of its own for each test: what was read of saved versions is kept. */
let key
let made = 0
/** Every request the renderer made, and a gate a test may hold a reply at. */
let asked = []
let hold = () => null
const route = { projects: null }

// The bridge as the app has it: it checks each request, then the Host answers over HTTP.
globalThis.window = {
  location: { hash: '' },
  connect: {
    async request(request) {
      assert.ok(validateBridgeRequest(request), `the bridge refuses ${request.path}`)
      asked.push(request.path)
      const reply = await fetch(base + request.path, { headers: { authorization: 'Bearer t' } })
      const body = await reply.json()
      await hold(request.path)
      return reply.ok ? { ok: true, status: reply.status, data: body } : { ok: false, error: { code: body.code, message: body.message, status: reply.status, detail: body.detail } }
    },
    onEvent: () => () => {},
    onHostState: () => () => {},
    getHostState: async () => ({ state: 'connected', lastError: null }),
  },
}
const client = await load('@/host/client')
const saved = await load('@/host/saved-files')
const history = await load('@/host/use-project-history')
const details = await load('@/host/use-project-details')
const { strataOf } = await load('@/data/strata')
// As in the app, the page listens to the Host before it reads anything.
await new Promise((connected) => client.onHostEvent(() => {}, connected))

before(async () => {
  state = await mkdtemp(join(tmpdir(), 'connect-paging-'))
  const calls = new Proxy({}, { get: (_, name) => (...args) => route.projects[name](...args) })
  server = createHostServer({ token: 't', projects: calls, log: () => {} })
  base = await listen(server)
})
after(async () => {
  await new Promise((done) => server.close(done))
  await rm(state, { recursive: true, force: true })
})
beforeEach(() => { start(); asked = []; hold = () => null })

function start(limits) {
  lfs = layerfsStandIn(limits)
  key = `home/app-${++made}`
  project = lfs.make(key)
  route.projects = new Projects({ spec: { state }, client: lfs, log: () => {} })
}
const query = (path) => new URL(path, 'http://x').searchParams
const read = (resource, enough = all) => saved.savedReads.until(resource, enough)

test('a folder of 1,001 files comes whole, without one twice, from the version it was opened at', async () => {
  const names = Array.from({ length: 1001 }, (_, i) => `/${numbered(i + 1)}.txt`)
  project.save('main', Object.fromEntries(names.map((name) => [name, 'a\n'])))
  const version = await saved.newestVersion(key, 'main')
  hold = () => { project.save('main', { '/0500.txt': null, '/zzz.txt': 'new\n' }) }
  const folder = await read(saved.folderOf(key, version, '/'))
  assert.equal(folder.error, null)
  assert.deepEqual(folder.items.map((e) => e.path), names)
  assert.deepEqual(asked.map((path) => [query(path).get('pin'), query(path).get('pos')]), [[null, null], [version.id, '284'], [version.id, '568'], [version.id, '852']])
})

test('a page of a folder that came empty leads on to the next', async () => {
  start({ entries: 2, hole: 2 })
  project.save('main', { '/a.txt': 'a\n', '/b.txt': 'b\n', '/c.txt': 'c\n' })
  const folder = await read(saved.folderOf(key, await saved.newestVersion(key, 'main'), '/'))
  assert.deepEqual([folder.items.map((e) => e.name), folder.next, folder.error], [['a.txt', 'b.txt', 'c.txt'], null, null])
  assert.equal(asked.length, 3)
})

test('a file opened after the Branch moved on is still the one in the tree; asking for the newest shows the new one', async () => {
  project.save('main', { '/src/a.txt': 'A\n' })
  const then = await saved.newestVersion(key, 'main')
  await read(saved.folderOf(key, then, '/src'))
  project.save('main', { '/src/a.txt': 'B\n' })
  assert.equal((await read(saved.textOf(key, then, '/src/a.txt'))).text, 'A\n')
  assert.equal(query(asked.at(-1)).get('pin'), then.id)
  const now = await saved.newestVersion(key, 'main')
  assert.notEqual(now.id, then.id)
  assert.equal((await read(saved.textOf(key, now, '/src/a.txt'))).text, 'B\n')
  assert.equal(saved.savedReads.get(saved.textOf(key, then, '/src/a.txt')).text, 'A\n', 'what was open has not changed')
})

test('a text of 3,001 lines comes back byte for byte, and a line that was cut is said to be', async () => {
  const crlf = Array.from({ length: 3001 }, (_, i) => `第 ${i + 1} 行\r\n`).join('').slice(0, -2)
  project.save('main', { '/long.txt': crlf, '/wide.txt': `one\n${'x'.repeat(90_000)}\nthree\n`, '/logo.png': Buffer.from([1, 0, 2]) })
  const version = await saved.newestVersion(key, 'main')
  const long = await read(saved.textOf(key, version, '/long.txt'))
  assert.ok(Buffer.from(long.text).equals(Buffer.from(crlf)))
  assert.equal(long.size, Buffer.byteLength(crlf))
  assert.ok(asked.length > 2)
  const wide = await read(saved.textOf(key, version, '/wide.txt'))
  assert.deepEqual(wide.cut, [2])
  assert.deepEqual(wide.text.split('\n').filter((_, i) => i !== 1), ['one', 'three', ''])
  const logo = await read(saved.textOf(key, version, '/logo.png'))
  assert.deepEqual([logo.stopped, logo.size], [{ line: 1, binary: true }, 3])
  const gone = await read(saved.textOf(key, version, '/nope'))
  assert.equal(gone.error.code, 'NoSuchPath')
})

/** A Branch with 232 changed files, LayerFS answering 100 at a time; and how its list was asked for. */
async function compared() {
  const files = Object.fromEntries(Array.from({ length: 230 }, (_, i) => [`/${numbered(i)}.txt`, 'a\n']))
  const from = { branch: 'main', id: project.save('main', { ...files, '/old.txt': 'kept by main\n' }) }
  project.fork('work', from.id)
  project.save('work', { ...Object.fromEntries(Object.keys(files).map((path) => [path, 'b\n'])), '/old.txt': null, '/new.txt': 'n\n' })
  const to = await saved.newestVersion(key, 'work')
  asked = []
  const pages = () => asked.map(query).filter((q) => q.get('kind') === 'branch-diff').map((q) => {
    assert.deepEqual([q.get('left'), q.get('pin')], [from.id, to.id], 'every page compares the same two versions')
    return [q.get('size'), q.get('page'), q.get('continuation')]
  })
  return { from, to, changes: saved.changesOf(key, from, to), pages }
}
const once = (paths) => assert.deepEqual(paths.filter((path, i) => paths.indexOf(path) !== i), [], 'asked for more than once')

test('the changed files of a Branch come whole through its continuations', async () => {
  const { from, to, changes, pages } = await compared()
  const { error, items } = await read(changes)
  assert.deepEqual([error, items.length], [null, 232])
  assert.deepEqual(pages(), [['1000', '1', null], ['1000', null, 'lfq1:100'], ['1000', null, 'lfq1:200']])
  assert.deepEqual(items.filter((c) => c.kind !== 'modified'), [{ path: '/new.txt', kind: 'added' }, { path: '/old.txt', kind: 'removed' }])
  assert.equal((await read(saved.textOf(key, from, '/old.txt'))).text, 'kept by main\n', 'a file that was removed is read from the side that has it')
  const gone = await read(saved.fileDiffOf(key, from, to, '/old.txt'))
  assert.deepEqual([gone.kind, gone.items], ['Removed', [{ op: '-', text: 'kept by main', left: null, right: null }]])
})

test('a page too big to answer is asked for once; smaller ones are the reader’s choice, and start over', async () => {
  const { changes, pages } = await compared()
  lfs.rules.largestPage = 200
  const refused = await read(changes)
  assert.deepEqual([refused.error.code, refused.items.length, saved.tooBig(refused)], ['Capacity', 0, true])
  for (let i = 0; i < 3; i++) await saved.savedReads.begin([changes], all)
  assert.deepEqual(pages(), [['1000', '1', null]], 'nothing smaller is tried by itself')
  saved.readSmaller(changes, all)
  const { error, items } = await read(changes)
  assert.deepEqual([error, items.length], [null, 232])
  assert.deepEqual(pages().slice(1), [['200', '1', null], ['200', null, 'lfq1:100'], ['200', null, 'lfq1:200']])
})

test('what was read before a page too big to answer stays, and comes only once', async () => {
  const { changes, pages } = await compared()
  const first = await read(changes, (list) => list.items.length > 0)
  lfs.rules.largestPage = 50
  const refused = await read(changes)
  assert.deepEqual([refused.error.code, refused.items], ['Capacity', first.items])
  saved.readSmaller(changes, all)
  const still = await read(changes)
  assert.deepEqual([still.error.code, still.items, saved.tooBig(still)], ['Capacity', first.items, true], '200 is too big as well')
  assert.deepEqual(pages(), [['1000', '1', null], ['1000', null, 'lfq1:100'], ['200', '1', null]])
  saved.readSmaller(changes, all)
  const whole = await read(changes)
  assert.deepEqual([whole.error, whole.items.length, new Set(whole.items.map((c) => c.path)).size], [null, 232, 232])
  assert.deepEqual(whole.items.slice(0, 100), first.items)
  assert.deepEqual(pages().slice(3, 5), [['50', '1', null], ['50', null, 'lfq1:50']])
})

test('a file’s last change is found at the version that is open, with the one before it', async () => {
  const first = project.save('main', { '/a.txt': '1\n' })
  const second = project.save('main', { '/a.txt': '2\n' })
  const version = { branch: 'main', id: project.save('main', { '/b.txt': 'b\n' }) }
  project.save('main', { '/a.txt': '3\n' })
  const last = await read(saved.lastChangeOf(key, version, '/a.txt'))
  assert.deepEqual([last.id, last.before, last.next], [second, { id: first, branch: 'main' }, null])
  const diff = await read(saved.fileDiffOf(key, last.before, version, '/a.txt'))
  assert.deepEqual(diff.items.map((l) => l.op + l.text), ['-1', '+2'])
})

/** 23 versions on a side Branch, each published: main has those and the one it began with. */
function published() {
  project.save('main', { '/a.txt': '0\n' }, { message: 'Init' })
  project.fork('work', project.head('main'))
  for (let i = 1; i <= 23; i++) {
    project.save('work', { '/a.txt': `${i}\n`, [`/${numbered(i, 2)}.txt`]: 'x\n' }, { message: `Change ${i}` })
    project.publish('work')
  }
}
const now = () => history.historyNow(key)
const tree = () => history.treeOf(now())
const ids = (versions) => versions.map((v) => v.id)

test('main’s 24 versions are read on from where the first page was, while others are published', async () => {
  published()
  const head = project.head('main')
  await history.refreshHistory(key)
  const line = () => now().lines.main
  assert.deepEqual([line().items.length, line().next.head], [20, head])
  assert.equal(tree().branches.get('work').commits.length, 23)
  assert.deepEqual(strataOf(tree(), 'main').unread, { branch: 'main', at: 20 })
  project.save('work', { '/a.txt': 'later\n' })
  project.publish('work')
  await history.readOlder(key, 'main')
  assert.deepEqual([line().items.length, line().next], [24, null])
  assert.equal(strataOf(tree(), 'main').unread, null)
  assert.deepEqual([query(asked.at(-1)).get('head'), query(asked.at(-1)).get('at')], [head, line().items[20].id])
  assert.equal(line().items[0].id, head, 'the newer one is not part of this reading')
  await history.refreshHistory(key)
  assert.deepEqual([line().items.length, line().next], [25, null], 'reading it again puts it on top')
  assert.equal(new Set(line().items.map((v) => v.id)).size, 25)
})

test('a page of older versions that was asked for before the line started over is not put under the new one', async () => {
  published()
  await history.refreshHistory(key)
  let release
  const gate = new Promise((done) => { release = done })
  const under = now().lines.main.next.at
  hold = (path) => (query(path).get('at') === under ? gate : null)
  const older = history.readOlder(key, 'main')
  // So much was saved since that the new reading does not come down to the old one.
  for (let i = 0; i < 160; i++) project.save('main', { '/a.txt': `m${i}\n` })
  await history.refreshHistory(key)
  const fresh = now().lines.main
  assert.ok(!fresh.reading && !fresh.items.some((v) => v.id === under))
  release()
  await older
  assert.equal(now().lines.main, fresh)
})

test('a Branch that is refused does not take the others with it, and keeps its reason', async () => {
  published()
  project.fork('fix', project.head('main'))
  project.save('fix', { '/fix.txt': 'f\n' }, { message: 'Fix' })
  const { commits } = lfs.branch
  const refusing = async (k, name, ...rest) => { if (name === 'work') throw Object.assign(new Error('saved history page exceeds reply budget'), { code: 'Capacity' }); return commits(k, name, ...rest) }
  lfs.branch.commits = refusing
  await history.refreshHistory(key)
  once(asked)
  assert.deepEqual(Object.fromEntries(Object.entries(now().refused).map(([name, error]) => [name, error.code])), { work: 'Capacity' })
  assert.deepEqual(tree().branches.get('fix').commits.map((c) => c.message), ['Fix'])
  assert.equal(now().lines.work.error.code, 'Capacity')
  assert.deepEqual(strataOf(tree(), 'work'), { items: [], unread: { branch: 'work', at: 0 } }, 'not a Branch without versions')
  lfs.branch.commits = commits
  await history.refreshHistory(key)
  assert.equal(now().refused.work.code, 'Capacity', 'that it may work by now is not a reason to ask')
  await history.refreshHistory(key, undefined, true)
  assert.deepEqual([now().refused, tree().branches.get('work').commits.length], [{}, 20], 'too much at once, it is read a page at a time')
  await history.readOlder(key, 'work')
  assert.deepEqual([now().lines.work.next, tree().branches.get('work').commits.length], [null, 23])
  // Refused again, it keeps what was read.
  project.save('work', { '/a.txt': 'later\n' })
  lfs.branch.commits = refusing
  await history.refreshHistory(key)
  assert.deepEqual([now().refused.work.code, tree().branches.get('work').commits.length], ['Capacity', 23])
})

test('after a refusal nothing is asked for again until the reader says so, however often the project is read', async () => {
  const first = project.save('main', { '/a.txt': 'a\n', '/src/b.txt': 'b\n' }, { message: 'One' })
  project.fork('work', first)
  project.save('work', { '/a.txt': 'w\n' }, { message: 'Work' })
  await history.refreshHistory(key)
  const version = await saved.newestVersion(key, 'work')
  const shown = [saved.folderOf(key, version, '/src'), saved.textOf(key, version, '/a.txt'), saved.changesOf(key, { branch: 'main', id: first }, version)]
  /** What the page does each time the project was read again: every 15 seconds, and after each event. */
  const poll = async () => { await history.refreshHistory(key, await client.host.project(key)); await saved.savedReads.begin(shown, all) }
  project.save('main', { '/a.txt': 'later\n' }, { message: 'Two' })
  project.save('work', { '/a.txt': 'later\n' }, { message: 'More' })
  lfs.rules.busy = ['branch.commits', 'branch.diff', 'file.list', 'file.read', 'file.stat']
  asked = []
  for (let i = 0; i < 4; i++) await poll()
  const overview = `/api/projects/${encodeURIComponent(key)}`
  const reads = () => asked.filter((path) => path !== overview)
  assert.equal(asked.length - reads().length, 4, 'the project itself goes on being read')
  once(reads())
  assert.deepEqual(reads().map((path) => path.slice(overview.length + 1).split('?')[0]).sort(), ['branch-commits', 'file', 'file-query', 'fs', 'history'])
  assert.deepEqual(Object.values(now().refused).map((error) => error.code), ['Busy', 'Busy'])
  assert.deepEqual([tree().layers.map((l) => l.message), tree().branches.get('work').commits.map((c) => c.message)], [['One'], ['Work']], 'what was read stays')
  assert.deepEqual(shown.map((resource) => saved.savedReads.get(resource).error.code), ['Busy', 'Busy', 'Busy'])

  lfs.rules.busy = []
  for (let i = 0; i < 2; i++) await poll()
  once(reads())
  await history.refreshHistory(key, undefined, true)
  for (const resource of shown) { saved.readMore(resource); await read(resource) }
  assert.deepEqual(now().refused, {})
  assert.deepEqual([tree().layers.map((l) => l.message), tree().branches.get('work').commits.map((c) => c.message)], [['Two', 'One'], ['More', 'Work']])
  assert.deepEqual([saved.savedReads.get(shown[0]).items.length, saved.savedReads.get(shown[1]).text, saved.savedReads.get(shown[2]).items.length], [1, 'w\n', 1])
})

test('a project that is read again asks only for Branches with something new, and for none twice at once', async () => {
  published()
  project.fork('fix', project.head('main'))
  const state = await client.host.project(key)
  asked = []
  await Promise.all([history.refreshHistory(key, state), history.refreshHistory(key, structuredClone(state))])
  once(asked)
  assert.equal(asked.length, 3)
  assert.equal(now().opening, false)
  await history.refreshHistory(key)
  project.save('fix', { '/fix.txt': 'f\n' })
  asked = []
  await history.refreshHistory(key)
  assert.deepEqual(asked.slice(1).map((path) => query(path).getAll('branch')), [['fix']])
})

test('a Store that an operation holds is not asked for each of its Branches', async () => {
  published()
  for (let i = 0; i < 12; i++) project.fork(`side-${i}`, project.head('main'))
  const state = await client.host.project(key)
  lfs.rules.busy = ['*']
  asked = []
  await history.refreshHistory(key, state)
  assert.ok(asked.length <= 4, `${asked.length} were sent`)
  assert.equal(Object.keys(now().refused).length, 14)
  assert.ok(Object.values(now().refused).every((error) => error.code === 'Busy'))
})

test('on the Projects page a stack stays while its Store is busy, and versions that were refused wait for the reader', async () => {
  project.save('main', { '/a.txt': 'a\n' }, { message: 'One' })
  const names = (detail) => [detail.state, detail.versions.map((v) => v.message)]
  const versionReads = () => asked.filter((path) => path.includes('/history')).length
  assert.deepEqual(names(await details.readDetail(key)), ['loaded', ['One']])
  await details.readDetail(key)
  assert.equal(versionReads(), 1, 'nothing was saved since')
  lfs.rules.busy = ['*']
  assert.deepEqual(names(await details.readDetail(key)), ['loaded', ['One']])
  project.save('main', { '/a.txt': 'b\n' }, { message: 'Two' })
  lfs.rules.busy = ['branch.commits']
  for (let i = 0; i < 3; i++) await details.readDetail(key)
  const refused = await details.readDetail(key)
  assert.deepEqual([names(refused), refused.refused, refused.error.code, versionReads()], [['error', ['One']], true, 'Busy', 2])
  lfs.rules.busy = []
  await details.readDetail(key)
  assert.equal(versionReads(), 2)
  details.askAgain()
  await Promise.all([details.readDetail(key), details.readDetail(key)])
  const read = await details.readDetail(key)
  assert.deepEqual([names(read), read.refused, read.error, versionReads()], [['loaded', ['Two', 'One']], undefined, undefined, 3])
})

test('a fork point deep under main is read down to, and the stack then goes on through it', async () => {
  const first = project.save('main', { '/a.txt': '0\n' })
  project.fork('old', first)
  project.save('old', { '/a.txt': 'side\n' })
  for (let i = 1; i < 70; i++) project.save('main', { '/a.txt': `${i}\n` })
  await history.refreshHistory(key)
  const before = strataOf(tree(), 'old')
  assert.deepEqual([before.items.length, before.unread], [1, { branch: 'main', at: 1 }])
  await history.readOlder(key, 'main', first)
  const { items, unread } = strataOf(tree(), 'old')
  assert.deepEqual([ids(items), unread], [[project.head('old'), first], null])
})

test('a version found by its id stands apart until the line comes down to it', async () => {
  published()
  await history.refreshHistory(key)
  const [oldest] = [...project.historyOf(project.head('main'))].slice(-2)
  assert.equal(await history.findVersion(key, 'main', oldest.id), true)
  assert.deepEqual(strataOf(tree(), 'main').unread, { branch: 'main', at: 20 })
  assert.equal(strataOf(tree(), 'main').items[20].id, oldest.id)
  await history.readOlder(key, 'main')
  assert.deepEqual([strataOf(tree(), 'main').unread, now().lines.main.items.length], [null, 24])
  assert.equal(new Set(ids(strataOf(tree(), 'main').items)).size, 24)
})

test('a comparison is read on with its own two versions, whatever is published in between', async () => {
  const many = Object.fromEntries(Array.from({ length: 23 }, (_, i) => [`/${numbered(i, 2)}.txt`, 'x\n']))
  start({ changes: 4 })
  const first = project.save('main', { '/a.txt': 'a\n' })
  const second = project.save('main', many)
  hold = () => { project.save('main', { '/a.txt': `${Math.random()}\n` }) }
  const diff = await read(saved.versionDiffOf(key, { branch: 'main', id: second }))
  assert.deepEqual([diff.error, diff.from, diff.items.length, diff.cutShort], [null, first, 23, false])
  assert.deepEqual(diff.items[0].lines, [{ op: '+', text: 'x' }])
  const pages = asked.map(query)
  assert.equal(pages.length, 6)
  assert.deepEqual(pages.slice(1).map((q) => [q.get('commit'), q.get('from')]), Array(5).fill([second, first]))
  assert.deepEqual(pages.map((q) => q.get('cursor')), [null, '/03.txt', '/07.txt', '/11.txt', '/15.txt', '/19.txt'])
  asked = []
  const names = await read(saved.changedPathsOf(key, { branch: 'main', id: second }))
  assert.deepEqual([names.items.length, names.from], [23, first])
  assert.deepEqual(asked.map(query).slice(1).map((q) => [q.get('commit'), q.get('from')]), Array(5).fill([second, first]))
})

test('the first version has none before it; a LayerFS that cannot compare main says so once', async () => {
  const first = project.save('main', { '/a.txt': 'a\n' })
  const diff = await read(saved.versionDiffOf(key, { branch: 'main', id: first }))
  assert.deepEqual([diff.from, diff.items, diff.next, diff.error], [null, [], null, null])
  start({ comparesLayers: false })
  project.save('main', { '/a.txt': 'a\n' })
  const layers = [1, 2].map((i) => project.save('main', { '/a.txt': `${i}\n` }))
  const asks = () => lfs.calls.filter(([name]) => name === 'commit.diff').length
  const [one, two] = [await read(saved.versionDiffOf(key, { branch: 'main', id: layers[0] })), await read(saved.versionDiffOf(key, { branch: 'main', id: layers[1] }))]
  assert.ok(saved.cannotCompare(one.error) && saved.cannotCompare(two.error))
  assert.equal(asks(), 1)
  const wrong = await read(saved.versionDiffOf(key, { branch: 'main', id: '12'.padEnd(66, '0') }))
  assert.equal(saved.cannotCompare(wrong.error), false, 'a version that is not there is another matter')
  assert.equal(wrong.error.code, 'NoSuchCommit')
})
