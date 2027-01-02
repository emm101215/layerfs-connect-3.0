// A mount's terminal: what was typed stays, where nothing can run it that is said and nothing is sent,
// and what comes late from an earlier connection never changes the one that is on show.
import assert from 'node:assert/strict'
import test from 'node:test'

import { load } from './support/renderer.mjs'

const { Terminals, outputOf } = await load('@/data/terminal')
const { DisconnectedTerminalAdapter } = await load('@/host/terminal-adapter')

const settle = () => new Promise((done) => setTimeout(done, 5))
const later = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }

/** An adapter that can run commands; each connection and each command is answered when the test says so. */
function shell({ interruptSupported = true, connect } = {}) {
  const calls = { connected: [], ended: [], run: [], interrupted: [] }
  let made = 0
  return {
    calls, executionSupported: true, interruptSupported,
    connect: connect ?? (async (workspaceRef) => {
      const session = { id: `s${++made}`, workspaceRef, connectionStatus: 'connected', workingDirectory: '/work', executionStatus: 'idle', createdAt: 1, error: null }
      calls.connected.push(session.id)
      return session
    }),
    execute(session, input) { const answer = later(); calls.run.push({ session: session.id, ...input, ...answer }); return answer.promise },
    async interrupt(session) { calls.interrupted.push(session.id) },
    async disconnect(session) { calls.ended.push(session.id) },
  }
}
const result = (more = {}) => ({ id: 'x', command: 'x', stdout: '', stderr: '', exitCode: 0, startedAt: 1, completedAt: 2, durationMs: 1, status: 'completed', ...more })
const type = (terminals, id, ...commands) => { for (const command of commands) { terminals.write(id, command); terminals.submit(id) } }
const commandsOf = (terminals, id) => terminals.view(id).commands.map(({ command, status }) => [command, status])

test('without a terminal a command is written down as not executed, with no output and no exit code made up', async () => {
  const terminals = new Terminals(new DisconnectedTerminalAdapter())
  terminals.open('a', 'box:a')
  await settle()
  assert.deepEqual([terminals.view('a').session.connectionStatus, terminals.view('a').session.workingDirectory, terminals.view('a').session.error], ['disconnected', null, null])
  type(terminals, 'a', '  pnpm test\n  --run  ', '   ')
  const [only] = terminals.view('a').commands
  assert.deepEqual(commandsOf(terminals, 'a'), [['pnpm test\n  --run', 'not-executed']], 'one of blanks is none')
  assert.deepEqual([only.stdout, only.stderr, only.exitCode, only.completedAt, only.durationMs], ['', '', null, null, null])
  assert.deepEqual([terminals.view('a').draft, terminals.view('a').running], ['   ', null])
  assert.equal(outputOf(terminals.view('a').commands), '$ pnpm test\n  --run\n[Not executed]')
})

test('each mount keeps its own draft and history, also while another is on show', async () => {
  const terminals = new Terminals(new DisconnectedTerminalAdapter())
  const close = terminals.open('a', 'box:a')
  await settle()
  type(terminals, 'a', 'one')
  terminals.write('a', 'half')
  close()
  terminals.open('b', 'box:b')
  await settle()
  type(terminals, 'b', 'two')
  assert.equal(terminals.view('b').draft, '', 'what was sent does not stay in the prompt')
  terminals.open('a', 'box:a')
  assert.deepEqual([commandsOf(terminals, 'a'), terminals.view('a').draft, commandsOf(terminals, 'b')], [[['one', 'not-executed']], 'half', [['two', 'not-executed']]])
  terminals.clear('a')
  assert.deepEqual([commandsOf(terminals, 'a'), terminals.view('a').draft, commandsOf(terminals, 'b').length], [[], 'half', 1])
})

test('earlier commands come back one by one, and past the last one what was being typed', async () => {
  const terminals = new Terminals(new DisconnectedTerminalAdapter())
  terminals.open('a', 'box:a')
  await settle()
  terminals.recall('a', -1)
  assert.equal(terminals.view('a').draft, '', 'there is none yet')
  type(terminals, 'a', 'one', 'two')
  terminals.write('a', 'thr')
  const seen = [-1, -1, -1, 1, 1, 1].map((step) => { terminals.recall('a', step); return terminals.view('a').draft })
  assert.deepEqual(seen, ['two', 'one', 'one', 'two', 'thr', 'thr'])
  terminals.recall('a', -1)
  terminals.submit('a')
  terminals.recall('a', -1)
  assert.deepEqual([commandsOf(terminals, 'a').length, terminals.view('a').draft], [3, 'two'], 'after one is taken it starts from the last again')
})

test('a command that runs shows what comes back as it comes, then how it ended', async () => {
  const adapter = shell(), terminals = new Terminals(adapter)
  terminals.open('a', 'ref-a')
  terminals.write('a', 'early')
  terminals.submit('a')
  assert.deepEqual([terminals.view('a').draft, adapter.calls.run.length], ['early', 0], 'not before it is connected, and it is not lost')
  await settle()
  type(terminals, 'a', 'ls')
  const [run] = adapter.calls.run
  run.onStdout('a.')
  run.onStdout('txt\n')
  run.onStderr('hm')
  const [now] = terminals.view('a').commands
  assert.deepEqual([now.status, now.stdout, now.stderr, terminals.view('a').running], ['executing', 'a.txt\n', 'hm', now.id])
  type(terminals, 'a', 'next')
  assert.deepEqual([adapter.calls.run.length, terminals.view('a').draft], [1, 'next'], 'one at a time')
  run.resolve(result({ stdout: 'a.txt\n', stderr: 'hm', exitCode: 2, durationMs: 40, status: 'completed' }))
  await settle()
  const [then] = terminals.view('a').commands
  assert.deepEqual([then.id, then.command, then.status, then.exitCode, then.durationMs, terminals.view('a').running, terminals.view('a').draft], [now.id, 'ls', 'completed', 2, 40, null, 'next'])
  assert.equal(outputOf(terminals.view('a').commands), '$ ls\na.txt\nhm\n[exit 2]')
  terminals.submit('a')
  adapter.calls.run[1].reject(new Error('the shell went away'))
  await settle()
  const last = terminals.view('a').commands[1]
  assert.deepEqual([last.status, last.stderr, last.exitCode, terminals.view('a').running, terminals.view('a').session.executionStatus], ['failed', 'the shell went away', null, null, 'error'])
})

test('what is running can be stopped, and stays stopped whatever comes after; clearing leaves it', async () => {
  const adapter = shell(), terminals = new Terminals(adapter)
  terminals.open('a', 'ref-a')
  await settle()
  terminals.interrupt('a')
  assert.deepEqual(adapter.calls.interrupted, [], 'nothing runs')
  type(terminals, 'a', 'one')
  adapter.calls.run[0].resolve(result())
  await settle()
  type(terminals, 'a', 'sleep 9')
  terminals.clear('a')
  assert.deepEqual(commandsOf(terminals, 'a'), [['sleep 9', 'executing']])
  terminals.interrupt('a')
  await settle()
  assert.deepEqual([adapter.calls.interrupted, commandsOf(terminals, 'a'), terminals.view('a').running], [['s1'], [['sleep 9', 'interrupted']], null])
  adapter.calls.run[1].resolve(result({ stdout: 'half', exitCode: 130 }))
  await settle()
  const [stopped] = terminals.view('a').commands
  assert.deepEqual([stopped.status, stopped.stdout, stopped.exitCode], ['interrupted', 'half', 130])
  const fixed = new Terminals(shell({ interruptSupported: false }))
  fixed.open('a', 'ref-a')
  await settle()
  type(fixed, 'a', 'sleep 9')
  fixed.interrupt('a')
  await settle()
  assert.equal(commandsOf(fixed, 'a')[0][1], 'executing')
})

test('a command that ends after its terminal was left tells its own entry, and nothing else', async () => {
  const adapter = shell(), terminals = new Terminals(adapter)
  const close = terminals.open('a', 'ref-a')
  await settle()
  type(terminals, 'a', 'build')
  close()
  assert.deepEqual(adapter.calls.ended, ['s1'])
  terminals.open('a', 'ref-a')
  await settle()
  assert.deepEqual([terminals.view('a').session.id, terminals.view('a').running], ['s2', null])
  type(terminals, 'a', 'ls')
  const [, ls] = terminals.view('a').commands
  adapter.calls.run[0].resolve(result({ stdout: 'built' }))
  await settle()
  assert.deepEqual([commandsOf(terminals, 'a'), terminals.view('a').running, terminals.view('a').commands[0].stdout], [[['build', 'completed'], ['ls', 'executing']], ls.id, 'built'])
})

test('a connection that comes after the terminal was left is ended, and one that fails says why and can be tried again', async () => {
  const slow = later(), adapter = shell({ connect: () => slow.promise }), terminals = new Terminals(adapter)
  terminals.open('a', 'ref-a')()
  slow.resolve({ id: 'late', workspaceRef: 'ref-a', connectionStatus: 'connected', workingDirectory: '/', executionStatus: 'idle', createdAt: 1, error: null })
  await settle()
  assert.deepEqual([adapter.calls.ended, terminals.view('a').session], [['late'], null])

  let tries = 0
  const broken = shell({ connect: async () => { if (++tries === 1) throw new Error('no pty'); return { id: 'ok', workspaceRef: 'ref-b', connectionStatus: 'connected', workingDirectory: '/', executionStatus: 'idle', createdAt: 1, error: null } } })
  const again = new Terminals(broken)
  const close = again.open('b', 'ref-b')
  await settle()
  assert.deepEqual([again.view('b').session.connectionStatus, again.view('b').session.error], ['error', 'no pty'])
  type(again, 'b', 'ls')
  assert.deepEqual([commandsOf(again, 'b'), broken.calls.run.length], [[['ls', 'not-executed']], 0])
  again.reconnect('b')
  await settle()
  assert.deepEqual([again.view('b').session.id, tries], ['ok', 2])
  close()
  assert.deepEqual(broken.calls.ended, ['ok'], 'and what ends is the connection there is by then')
})

test('those who look are told once for each change, and not when nothing changed', async () => {
  const terminals = new Terminals(new DisconnectedTerminalAdapter())
  let told = 0
  const stop = terminals.subscribe('a', () => { told++ })
  terminals.write('a', 'x')
  const view = terminals.view('a')
  terminals.write('a', 'x')
  terminals.recall('a', 1)
  assert.deepEqual([told, terminals.view('a') === view], [1, true])
  stop()
  terminals.write('a', 'y')
  assert.equal(told, 1)
})
