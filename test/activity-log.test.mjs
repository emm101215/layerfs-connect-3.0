import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { byDay, bySession, entryMatches } from '../src/renderer/src/data/activity.ts'
import { operationWords } from '../src/renderer/src/data/operations.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const entry = (key, at, more = {}) => ({
  key, at, sessionId: null, sessionTitle: null, agent: null, turnId: null, toolCallId: null, operation: 'file.write', project: null, branch: null,
  workspace: null, outcome: 'success', errorCode: null, errorMessage: null, commitId: null, attribution: { type: 'unknown', source: 'layerfs-connect', evidence: [] },
  duration: null, paths: [], exitCode: null, ...more,
})
const keys = (groups) => groups.map((g) => g.entries.map((e) => e.key).join(' '))

test('a log is cut where the local day changes, and keeps its order', () => {
  const at = (day, hour) => new Date(2026, 11, day, hour).getTime()
  const groups = byDay([entry('a', at(31, 9)), entry('b', at(31, 0)), entry('c', at(30, 23)), entry('d', at(29, 23)), entry('e', null)])
  assert.deepEqual(keys(groups), ['a b', 'c', 'd', 'e'])
  assert.equal(groups.at(-1).key, '', 'entries without a time stand apart')
})

test('by Session, each Session comes once, the one with the newest entry first', () => {
  const groups = bySession([entry('a', 5, { sessionId: 's1' }), entry('b', 4, { sessionId: 's2' }), entry('c', 3, { sessionId: 's1' }), entry('d', 2)])
  assert.deepEqual(groups.map((g) => g.key), ['s1', 's2', ''])
  assert.deepEqual(keys(groups), ['a c', 'b', 'd'])
})

test('search looks at what a line shows and at what it holds', () => {
  const e = entry('a', 1, { sessionTitle: 'Rework login', branch: 'feature-login', commitId: '12ab', paths: ['src/token.ts'], argv: ['layerfs', 'store', 'push'] })
  for (const needle of ['', 'rework', 'feature-', '12ab', 'token.ts', 'store push']) assert.equal(entryMatches(e, needle), true, needle)
  assert.equal(entryMatches(e, 'orders'), false)
})

test('known operations read as plain words, under either family name; others stay as recorded', () => {
  assert.equal(operationWords('workspace.commit'), 'Save version')
  assert.equal(operationWords('fs.write'), operationWords('file.write'))
  assert.equal(operationWords('store.integrity'), null)
})

test('every plain word for an operation has a Chinese one', () => {
  const words = readFileSync(join(root, 'src/renderer/src/data/operations.ts'), 'utf8').match(/^ {2}'[\w.]+': '([^']+)'/gm).map((line) => line.split(": '")[1].slice(0, -1))
  assert.equal(words.length, 18)
  const i18n = ['connect3', 'layerfs2', 'compute', 'storage', 'resources', 'projects', 'live', 'scenarios', 'settings', 'chat', 'common', 'preferences', 'trace', 'tabs', 'signin'].map((name) => readFileSync(join(root, `src/renderer/src/i18n/${name}.ts`), 'utf8')).join('\n')
  for (const word of words) assert.ok(i18n.includes(`'${word}': '`) || i18n.includes(`"${word}": "`), `missing Chinese for ${word}`)
})
