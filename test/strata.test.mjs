import assert from 'node:assert/strict'
import test from 'node:test'

import { load } from './support/renderer.mjs'

const { carryIndex, columnOf, indexAt, NAME_ROW, placeAt, platesFor, strataOf, timelineOf } = await load('@/data/strata')
const { buildForkTree } = await load('@/data/forks')

const commit = (id, branch, at, files = 1) => ({ id, branch, message: `m-${id}`, at, order: at, changes: Array.from({ length: files }, (_, i) => ({ path: `f${i}`, kind: 'modified' })) })
const layer = (id, at) => ({ id, message: `m-${id}`, at, order: at, changes: [] })

/** main: L1(10) L2(30) L3(60); login forks at L2: a(40) b(50); device forks at login's a: c(55). */
function tree() {
  const commits = { login: [commit('b', 'login', 50, 3), commit('a', 'login', 40)], device: [commit('c', 'device', 55)] }
  return {
    layers: [layer('L3', 60), layer('L2', 30), layer('L1', 10)],
    branches: new Map([
      ['main', { name: 'main', commits: [] }],
      ['login', { name: 'login', parent: 'main', forkedFrom: { kind: 'layer', id: 'L2' }, commits: commits.login }],
      ['device', { name: 'device', parent: 'login', forkedFrom: { kind: 'commit', id: 'a' }, commits: commits.device }],
    ]),
    commits: new Map(Object.values(commits).flat().map((c) => [c.id, c])),
    unread: new Map(),
  }
}
const ids = (items) => items.map((s) => s.id)

test('a stack holds the Branch, then only what lies under each fork point', () => {
  assert.deepEqual(ids(strataOf(tree(), 'main').items), ['L3', 'L2', 'L1'])
  assert.deepEqual(ids(strataOf(tree(), 'login').items), ['b', 'a', 'L2', 'L1'])
  assert.deepEqual(ids(strataOf(tree(), 'device').items), ['c', 'a', 'L2', 'L1'])
  assert.deepEqual(strataOf(tree(), 'login').items.map((s) => [s.kind, s.branch, s.changes]), [['commit', 'login', 3], ['commit', 'login', 1], ['layer', 'main', 0], ['layer', 'main', 0]])
})

test('a fork point that was not read ends the stack, and the Branch it is on is the one to read on', () => {
  const t = tree()
  t.branches.get('login').forkedFrom.id = 'older'
  assert.deepEqual(strataOf(t, 'login'), { items: strataOf(tree(), 'login').items.slice(0, 2), unread: null }, 'main was read whole: nothing more to ask for')
  t.unread = new Map([['main', 'L1']])
  assert.deepEqual(strataOf(t, 'login').unread, { branch: 'main', at: 2 })
  assert.deepEqual(ids(strataOf(t, 'device').items), ['c', 'a'])
  assert.deepEqual(strataOf(t, 'device').unread, { branch: 'main', at: 2 })
  assert.throws(() => strataOf(t, 'nope'), /nope/)
})

test('a stack says where versions are missing from it, and never closes the gap', () => {
  const t = tree()
  t.unread = new Map([['main', 'L1']])
  assert.deepEqual(strataOf(t, 'main').unread, { branch: 'main', at: 3 })
  assert.deepEqual(strataOf(t, 'login').unread, { branch: 'main', at: 4 }, 'b a L2 L1, then what main has under L1')
  // L1 was asked for by its id: between it and L2 there are versions nobody read.
  t.unread = new Map([['main', 'L2']])
  assert.deepEqual(strataOf(t, 'main').unread, { branch: 'main', at: 2 })
  assert.deepEqual(strataOf(t, 'login').unread, { branch: 'main', at: 3 })
  // A Branch's own older versions come before its fork point: nothing of main is drawn under the gap.
  t.unread = new Map([['login', 'b']])
  assert.deepEqual(ids(strataOf(t, 'login').items), ['b', 'a'])
  assert.deepEqual(strataOf(t, 'login').unread, { branch: 'login', at: 1 })
  // Nothing of it could be read.
  t.unread = new Map([['main', null]])
  assert.deepEqual(strataOf(t, 'main').unread, { branch: 'main', at: 0 })
})

test('versions keep the order they were saved in when a time is missing or a clock was off', () => {
  const at = (ms) => 1_700_000_000_000 + ms
  const info = (id, time, more = {}) => ({ id, branch: 'work', message: id, at: time, parent: null, ...more })
  const state = {
    project: { name: 'app' }, branches: [{ name: 'main', head: 'L4', parent: null, forkedFrom: null, state: 'open' }, { name: 'work', head: 'w3', parent: 'main', forkedFrom: 'L2', state: 'open' }],
    layers: [{ id: 'L4', message: '', at: null, from: null }, { id: 'L3', message: '', at: at(50), from: null }, { id: 'L2', message: '', at: null, from: null }, { id: 'L1', message: '', at: at(10), from: null }],
  }
  const t = buildForkTree(state, { work: [info('w3', at(40)), info('w2', at(90)), info('w1', null)] })
  assert.deepEqual(ids(strataOf(t, 'main').items), ['L4', 'L3', 'L2', 'L1'])
  assert.deepEqual(ids(strataOf(t, 'work').items), ['w3', 'w2', 'w1', 'L2', 'L1'])
  assert.deepEqual(strataOf(t, 'main').items.map((s) => s.at), [0, at(50), 0, at(10)], 'a time that was not recorded is not made up')
  const events = ids(timelineOf(t))
  for (const line of [['L1', 'L2', 'L3', 'L4'], ['w1', 'w2', 'w3']]) assert.deepEqual(events.filter((id) => line.includes(id)), line)
})

test('the timeline and the stack are one continuous place', () => {
  const t = tree()
  const events = timelineOf(t)
  assert.deepEqual(ids(events), ['L1', 'L2', 'a', 'b', 'c', 'L3'])
  const order = new Map(events.map((e, i) => [e.id, i]))
  const device = strataOf(t, 'device').items // c, a, L2, L1 at 4, 2, 1, 0
  assert.deepEqual([0, 0.5, 1, 1.5, 3, -2, 9].map((i) => placeAt(device, order, i)), [4, 3, 2, 1.5, 0, 4, 0])
  assert.deepEqual([5, 4, 3, 2, 1.5, 0, -1].map((p) => indexAt(device, order, p)), [0, 0, 0.5, 1, 1.5, 3, 3])
  for (let i = 0; i <= 3; i += 0.1) assert.ok(Math.abs(indexAt(device, order, placeAt(device, order, i)) - i) < 1e-9)
})

test('changing stacks keeps the shared versions where they are', () => {
  const t = tree()
  const [main, login] = ['main', 'login'].map((n) => strataOf(t, n).items) // L3 L2 L1 / b a L2 L1
  assert.equal(carryIndex(main, login, 1), 2)
  assert.equal(carryIndex(main, login, 0), 1)
  assert.equal(carryIndex(main, login, 1.5), 2.5)
  assert.equal(carryIndex(login, main, 0), 0)
  assert.equal(carryIndex(login, login.slice(1), 2), 1)
  assert.equal(carryIndex([], main, 0), null)
})

test('stack heights follow how many versions there are without inventing any', () => {
  assert.deepEqual([63, 42, 28, 17, 9, 3, 1, 0].map((n) => platesFor(n, 63)), [16, 13, 11, 8, 6, 3, 1, 0])
  assert.equal(platesFor(1, 5000), 1)
  assert.equal(platesFor(4, 4), 4)
  assert.equal(platesFor(0, 0), 0)
})

test('a column of plates leaves room for every name, however thin or thick the plates are', () => {
  for (const depths of [[64, 22, 6, 6], [6, 6, 6], [64, 64], [12]]) {
    const { tops, height } = columnOf(depths, 200)
    const names = tops.map((top, i) => top + depths[i] / 2)
    for (let i = 1; i < names.length; i++) {
      assert.ok(names[i] - names[i - 1] >= NAME_ROW, `names ${i - 1} and ${i} of ${depths} overlap`)
      assert.ok(tops[i] >= tops[i - 1] + depths[i - 1] + 20, `plates ${i - 1} and ${i} of ${depths} touch`)
    }
    assert.equal(tops[0], 108, 'the first face fits under the top')
    assert.equal(height, tops.at(-1) + depths.at(-1) + 108, 'the last plate fits above the bottom')
  }
  assert.deepEqual(columnOf([], 200), { tops: [], height: 216 })
})
