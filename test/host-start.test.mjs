// What comes before anything is read: a Host that answers, and a home in it. Each test opens a
// window of its own on a bridge given here, which keeps every request that reaches it.
import assert from 'node:assert/strict'
import test from 'node:test'

import { load, openWindow } from './support/renderer.mjs'

const { validateBridgeRequest } = await load('@shared/connect-bridge')
const { homeIn } = await load('@/data/home')

const READY = { protocol: '3.0', home: 'ready', features: { 'home.initialize': { state: 'unavailable', reason: 'HomeInitialized' } } }
const EMPTY = { protocol: '3.0', home: 'uninitialized', features: { 'home.initialize': { state: 'available' } } }
const INITIALIZE = 'POST /api/home/initialize'

class Refused extends Error {
  constructor(code, message, status) { super(message); Object.assign(this, { code, status }) }
}
const later = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const settle = () => new Promise((done) => setTimeout(done, 15))

/** A window on a bridge. `answers` are by request: a value, or a function that may take its time or throw. */
async function open({ answers = {}, platform = 'win32', state = 'connected', lastError = null, restart } = {}) {
  const sent = []
  const listeners = new Set()
  const bridge = {
    sent,
    bodies: [],
    answers: { 'GET /api/projects': [], 'GET /api/machines': { available: false }, 'GET /api/storage': { stores: [] }, 'GET /api/status': { platform: 'windows' }, ...answers },
    restarts: 0,
    state: { state, lastError },
    say(state, lastError = null) { bridge.state = { state, lastError }; for (const listener of [...listeners]) listener({ ...bridge.state }) },
  }
  globalThis.window = {
    location: { hash: '' },
    connect: {
      platform,
      async request({ method, path, body, ...rest }) {
        assert.ok(validateBridgeRequest({ method, path, ...(body === undefined ? {} : { body }), ...rest }), `the bridge refuses ${method} ${path}`)
        sent.push(`${method} ${path}`)
        if (body !== undefined) bridge.bodies.push(body)
        try {
          const given = bridge.answers[`${method} ${path}`]
          if (given === undefined) throw new Refused('not-found', `no route ${method} ${path}`, 404)
          return { ok: true, status: 200, data: structuredClone(typeof given === 'function' ? await given() : given) }
        } catch (error) {
          return { ok: false, error: { code: error.code, message: error.message, status: error.status } }
        }
      },
      onEvent: () => () => {},
      onHostState: (listener) => { listeners.add(listener); listener({ ...bridge.state }); return () => listeners.delete(listener) },
      getHostState: async () => ({ ...bridge.state }),
      restartHost: () => { bridge.restarts++; return (restart ?? (async () => { bridge.say('starting'); await settle(); bridge.say('connected') }))(bridge) },
    },
  }
  const [client, start] = await openWindow('@/host/client', '@/host/start')
  return { bridge, start, host: client.host, client, now: () => start.startNow() }
}
/** What a page does as it opens, whether or not it may. */
const readPage = (host) => Promise.allSettled([host.projects(), host.machines(), host.storage()])
const PAGE = ['GET /api/projects', 'GET /api/machines', 'GET /api/storage']

// ---------- the first use ----------

test('before the Host said that there is a home nothing else is asked; then each read goes once', async () => {
  const slow = later()
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': () => slow.promise } })
  start.begin()
  start.begin()
  const page = readPage(host)
  await settle()
  assert.deepEqual([bridge.sent, now().home], [['GET /api/capabilities'], 'asking'])
  slow.resolve(READY)
  assert.deepEqual((await page).map(({ status }) => status), ['fulfilled', 'fulfilled', 'fulfilled'])
  assert.deepEqual([bridge.sent, now().home], [['GET /api/capabilities', ...PAGE], 'open'])
})

test('of an empty home nothing is read, and it is not initialized by itself', async () => {
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': EMPTY } })
  start.begin()
  assert.deepEqual((await readPage(host)).map(({ reason }) => reason.code), Array(3).fill('HomeUninitialized'))
  await readPage(host)
  assert.deepEqual(bridge.sent, ['GET /api/capabilities'])
  assert.deepEqual(now().home, { kernel: 'winfsp', blocked: null, busy: null, failed: null, made: false })
})

test('it is initialized once however often that is pressed, looked at again, and only then read', async () => {
  const slow = later()
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': EMPTY, [INITIALIZE]: () => slow.promise } })
  start.begin()
  await readPage(host)
  let readable = 0
  start.onReadable(() => { readable++ })
  const pressed = [start.initializeHome(), start.initializeHome()]
  await settle()
  assert.equal(now().home.busy, 'initializing')
  await readPage(host)
  assert.deepEqual([bridge.sent.slice(1), bridge.bodies, readable], [[INITIALIZE], [{ kernel: 'winfsp' }], 0])
  bridge.answers['GET /api/capabilities'] = READY
  slow.resolve({ home: 'ready', machine: 'native', kernel: 'winfsp' })
  await Promise.all(pressed)
  assert.deepEqual([bridge.sent.slice(2).sort(), now().home.made, readable], [['GET /api/capabilities', 'GET /api/status'], true, 1])
  await readPage(host)
  assert.deepEqual(bridge.sent.slice(4), PAGE)
  start.enterHome()
  assert.equal(now().home, 'open')
  await start.initializeHome()
  assert.equal(bridge.sent.filter((request) => request === INITIALIZE).length, 1)
})

test('when its answer is lost that is said, and all that goes out after it are reads', async () => {
  for (const lost of [new Refused('host-offline', 'The Connect host did not respond.', 0), new Refused('Unknown', 'the reply was lost', 500)]) {
    const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': EMPTY, [INITIALIZE]: () => { throw lost } } })
    start.begin()
    await readPage(host)
    await start.initializeHome()
    assert.deepEqual([now().home.failed.unsure, now().home.failed.error.code, now().home.busy], [true, lost.code, null])
    // Pressing what is not offered any more sends nothing either.
    await start.initializeHome()
    await settle()
    assert.deepEqual(bridge.sent, ['GET /api/capabilities', INITIALIZE])
    // The question may fail too: then it is still not known.
    bridge.answers['GET /api/capabilities'] = () => { throw new Refused('Timeout', 'it did not answer', 500) }
    await start.lookAgain()
    assert.deepEqual([now().home.failed.unsure, now().home.failed.error.code], [true, 'Timeout'])
    bridge.answers['GET /api/capabilities'] = READY
    await Promise.all([start.lookAgain(), start.lookAgain()])
    assert.deepEqual([bridge.sent.slice(2).sort(), now().home.made], [['GET /api/capabilities', 'GET /api/capabilities', 'GET /api/status'], true])
  }
})

test('refused, it says why; once the Host says that it can be, the reader may press again', async () => {
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': EMPTY, [INITIALIZE]: () => { throw new Refused('Busy', 'another process is at it', 409) } } })
  start.begin()
  await readPage(host)
  await start.initializeHome()
  assert.deepEqual([now().home.failed.unsure, now().home.failed.error.code], [false, 'Busy'])
  await start.initializeHome()
  assert.equal(bridge.sent.length, 2, 'not before it was looked at again')
  await start.lookAgain()
  assert.deepEqual(now().home, { kernel: 'winfsp', blocked: null, busy: null, failed: null, made: false })
  bridge.answers[INITIALIZE] = () => { bridge.answers['GET /api/capabilities'] = READY; return { home: 'ready' } }
  await start.initializeHome()
  assert.equal(now().home.made, true)
})

test('a Host that said it was done and still has no home is not taken at its word', async () => {
  const { start, host, now } = await open({ answers: { 'GET /api/capabilities': EMPTY, [INITIALIZE]: { home: 'ready' } } })
  start.begin()
  await readPage(host)
  await start.initializeHome()
  assert.deepEqual([now().home.made, now().home.failed.unsure], [false, true])
})

test('without a LayerFS CLI that fits it cannot be initialized, and the reason is the Host’s own', async () => {
  const blocked = (feature, more) => ({ ...EMPTY, features: { 'home.initialize': feature }, ...more })
  const cases = [
    [blocked({ state: 'unavailable', code: 'CliUnavailable', message: 'The configured LayerFS CLI could not be started' }), { code: 'CliUnavailable', message: 'The configured LayerFS CLI could not be started' }],
    [blocked({ state: 'unavailable', reason: 'CliIncompatible' }), { code: 'CliIncompatible', message: null }],
    [blocked({ state: 'unavailable', reason: 'WinFsp is not installed' }), { code: null, message: 'WinFsp is not installed' }],
    [blocked({ state: 'unavailable', reason: { code: 'Denied', message: 'not by this user' } }), { code: 'Denied', message: 'not by this user' }],
  ]
  for (const [answer, why] of cases) {
    const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': answer } })
    start.begin()
    await readPage(host)
    assert.deepEqual(now().home.blocked, why)
    await start.initializeHome()
    assert.deepEqual(bridge.sent, ['GET /api/capabilities'], 'nothing is sent')
  }
  // Without a word of why, LayerFS is asked how it is.
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': blocked({ state: 'unavailable' }), 'GET /api/status': () => { throw new Refused('CliUnavailable', 'could not be started', 503) } } })
  start.begin()
  await readPage(host)
  assert.deepEqual([now().home.blocked, bridge.sent], [{ code: 'CliUnavailable', message: 'could not be started' }, ['GET /api/capabilities', 'GET /api/status']])
  // That the home is empty is no reason why it cannot be.
  bridge.answers['GET /api/status'] = () => { throw new Refused('HomeUninitialized', 'the LayerFS home is not initialized', 409) }
  await start.lookAgain()
  assert.deepEqual(now().home.blocked, { code: null, message: null })
  // Put right meanwhile, it can be.
  bridge.answers['GET /api/capabilities'] = EMPTY
  await start.lookAgain()
  assert.equal(now().home.blocked, null)
})

test('a home that turns out to be empty only as it is read leads to the first use too', async () => {
  const empty = () => { throw new Refused('HomeUninitialized', 'the LayerFS home is not initialized', 409) }
  const reads = Object.fromEntries(PAGE.map((request) => [request, empty]))
  // The LayerFS CLI was missing as the window opened, and was put right since.
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': () => { throw new Refused('CliUnavailable', 'could not be started', 503) } } })
  start.begin()
  await readPage(host)
  assert.equal(now().home, 'open')
  Object.assign(bridge.answers, reads, { 'GET /api/capabilities': EMPTY })
  bridge.sent.length = 0
  await readPage(host)
  await settle()
  assert.deepEqual([bridge.sent, now().home], [[...PAGE, 'GET /api/capabilities'], { kernel: 'winfsp', blocked: null, busy: null, failed: null, made: false }], 'asked once for all of them')
  await readPage(host)
  assert.equal(bridge.sent.length, 4, 'and nothing is read of it from then on')

  // One that has no account of itself is asked once for each time it is read, and never by itself.
  const old = await open({ answers: reads })
  old.start.begin()
  for (const sent of [5, 9]) {
    assert.deepEqual((await readPage(old.host)).map(({ reason }) => reason.code), Array(3).fill('HomeUninitialized'))
    await settle()
    assert.deepEqual([old.bridge.sent.length, old.now().home], [sent, 'open'])
  }
})

test('what the Host says of its home', () => {
  const of = (answer, platform = 'win32') => homeIn(answer, platform)
  assert.deepEqual(of(READY), { ready: true })
  assert.deepEqual(of(EMPTY), { ready: false, kernel: 'winfsp', blocked: null })
  assert.deepEqual(of({ protocol: '3.0' }), { ready: true }, 'one that does not say is read, and says so itself')
  assert.deepEqual(of({ ...EMPTY, protocol: '4.0' }).blocked, { code: 'ProtocolMismatch', message: 'protocol 4.0' })
  assert.equal(of({ ...EMPTY, protocol: undefined }).blocked, null)
  assert.deepEqual(of({ ...EMPTY, features: {} }).blocked, { code: null, message: null })
  assert.deepEqual(of(EMPTY, 'darwin').blocked, { code: null, message: 'On this system a LayerFS home is initialized with the LayerFS CLI.' }, 'which kernel another system mounts with is not known')
})

test('a Host that has no account of itself is read as before', async () => {
  const { bridge, start, host, now } = await open()
  start.begin()
  await readPage(host)
  assert.deepEqual([bridge.sent, now().home], [['GET /api/capabilities', ...PAGE], 'open'])
})

// ---------- a Host that is away ----------

const KEPT_OUT = new Refused('unauthorized', 'a valid bearer token is required', 401)
/** The Host lets nobody in, and the bridge goes offline over it, as in #7. */
const keptOut = (bridge) => () => { bridge.say('offline', 'The Host did not accept this window.'); throw KEPT_OUT }

test('while the Host is away nothing is sent, neither reads nor changes, and each says why', async () => {
  const { bridge, start, host, client, now } = await open()
  bridge.answers['GET /api/capabilities'] = keptOut(bridge)
  start.begin()
  const page = await readPage(host)
  assert.deepEqual(page.map(({ reason }) => [reason.code, reason.message]), Array(3).fill(['unauthorized', 'a valid bearer token is required']))
  await readPage(host)
  const change = await host.removeProject('a/b').catch((error) => error)
  assert.deepEqual(bridge.sent, ['GET /api/capabilities'])
  assert.deepEqual([change instanceof client.NotSent, client.uncertainError(change)], [true, false], 'it is known that it did not happen')
  assert.deepEqual([now().away, now().restarting, now().failed, now().reason], [true, false, false, 'The Host did not accept this window.'])
  assert.equal(bridge.restarts, 0, 'nor is it started again by itself')
})

test('the reader has it started again, once; then it is asked for its home, and what is on screen is read again', async () => {
  // The desktop app answers once the restart is over, the web preview as it begins.
  const over = async (bridge) => { bridge.say('starting'); await settle(); bridge.say('connected') }
  for (const restart of [over, async (bridge) => { void over(bridge) }]) {
    const { bridge, start, host, client, now } = await open({ restart })
    bridge.answers['GET /api/capabilities'] = keptOut(bridge)
    bridge.answers['DELETE /api/projects/a%2Fb'] = { removed: true }
    start.begin()
    await readPage(host)
    await host.removeProject('a/b').catch(() => {})
    const slow = later()
    bridge.answers['GET /api/capabilities'] = () => slow.promise
    const reads = []
    let connected = 0
    start.onReadable(() => { reads.push(readPage(host)) })
    client.onHostEvent(() => {}, () => { connected++ })
    const pressed = [start.restartHost(), start.restartHost()]
    assert.deepEqual([now().away, now().restarting], [true, true])
    // A change that is asked for meanwhile does not wait for the Host to be back.
    assert.ok(await host.removeProject('a/b').catch((error) => error) instanceof client.NotSent)
    await settle()
    await settle()
    assert.deepEqual([bridge.restarts, now().restarting, reads.length, bridge.sent.length], [1, true, 0, 2], 'it is under way until something can be read')
    slow.resolve(READY)
    await Promise.all(pressed)
    await Promise.all(reads)
    assert.deepEqual([now().away, now().restarting, now().failed, reads.length, connected], [false, false, false, 1, 0], 'told once, when it can be read')
    assert.deepEqual(bridge.sent, ['GET /api/capabilities', 'GET /api/capabilities', ...PAGE], 'and no change is sent that was asked for before')
  }
})

test('a restart that fails keeps the reason, and can be tried again', async () => {
  const { bridge, start, host, now } = await open({ restart: async (bridge) => { bridge.say('starting'); await settle(); bridge.say('offline', 'The Connect host exited (1).') } })
  start.begin()
  await readPage(host)
  bridge.say('offline', 'The Connect host process exited.')
  const before = bridge.sent.length
  await start.restartHost()
  assert.deepEqual([now().away, now().restarting, now().failed, now().reason], [true, false, true, 'The Connect host exited (1).'])
  await readPage(host)
  assert.deepEqual([bridge.sent.length, bridge.restarts], [before, 1])
  globalThis.window.connect.restartHost = async () => { bridge.restarts++; throw new Error('the window may not do that') }
  await start.restartHost()
  assert.deepEqual([now().failed, now().reason, bridge.restarts], [true, 'the window may not do that', 2])
  globalThis.window.connect.restartHost = async () => { bridge.restarts++; bridge.say('starting'); bridge.say('connected') }
  await start.restartHost()
  assert.deepEqual([now().away, now().failed, now().reason, bridge.restarts], [false, false, null, 3])
})

test('one that comes back by itself is read again too, and one that was never away is not', async () => {
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': READY } })
  let readable = 0
  start.onReadable(() => { readable++ })
  start.begin()
  await readPage(host)
  bridge.say('reconnecting')
  assert.deepEqual([now().reconnecting, now().away], [true, false])
  bridge.say('connected')
  await settle()
  assert.deepEqual([readable, now().reconnecting], [0, false])
  bridge.say('offline', 'The Connect host process exited.')
  // The bridge may try by itself, and say so, before it is connected: until then the Host is away all the same.
  const before = bridge.sent.length
  for (const state of ['reconnecting', 'starting']) {
    bridge.say(state)
    assert.deepEqual([now().away, now().reconnecting, now().reason], [true, false, 'The Connect host process exited.'], state)
    await readPage(host)
  }
  assert.equal(bridge.sent.length, before)
  bridge.say('connected')
  await settle()
  assert.deepEqual([readable, bridge.sent.filter((request) => request === 'GET /api/capabilities').length, bridge.restarts], [1, 2, 0])
})

test('a read that fails while the Host is there is for the page to try again, not a reason to restart', async () => {
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': READY, 'GET /api/projects': () => { throw new Refused('CliUnavailable', 'The configured LayerFS CLI could not be started', 503) } } })
  start.begin()
  const error = await host.projects().catch((reason) => reason)
  assert.deepEqual([error.code, error.status, now().away], ['CliUnavailable', 503, false])
  bridge.answers['GET /api/projects'] = []
  assert.deepEqual(await host.projects(), [])
})

test('a home that is empty once the Host is back is not read, and one that was being initialized is looked at', async () => {
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': READY } })
  start.begin()
  await readPage(host)
  bridge.say('offline', 'gone')
  bridge.answers['GET /api/capabilities'] = EMPTY
  let readable = 0
  start.onReadable(() => { readable++ })
  await start.restartHost()
  const before = bridge.sent.length
  assert.deepEqual((await readPage(host)).map(({ reason }) => reason.code), Array(3).fill('HomeUninitialized'))
  assert.deepEqual([bridge.sent.length, now().home.blocked, now().away, readable], [before, null, false, 0])
  // It goes away while it is at it, and is ready when it is back: nobody has to send that again.
  bridge.answers[INITIALIZE] = () => { bridge.say('offline', 'gone again'); throw new Refused('host-offline', 'The Connect host did not respond.', 0) }
  await start.initializeHome()
  assert.equal(now().home.failed.unsure, true)
  bridge.answers['GET /api/capabilities'] = READY
  await start.restartHost()
  assert.deepEqual([now().home.made, bridge.sent.filter((request) => request === INITIALIZE).length], [true, 1])
})

test('asked for its home again before it had answered, the last answer has the say', async () => {
  const answers = [later(), later()]
  let asked = 0
  const { bridge, start, host, now } = await open({ answers: { 'GET /api/capabilities': () => answers[asked++].promise } })
  start.begin()
  const page = readPage(host)
  await settle()
  bridge.say('offline', 'gone')
  bridge.say('connected')
  answers[0].resolve(READY)
  await settle()
  assert.deepEqual([bridge.sent, now().home], [Array(2).fill('GET /api/capabilities'), 'asking'], 'reads go on waiting')
  answers[1].resolve(EMPTY)
  assert.deepEqual((await page).map(({ reason }) => reason.code), Array(3).fill('HomeUninitialized'))
  assert.equal(bridge.sent.length, 2)
})
