// LayerFS Log: what kind of operation a record is of, how far back it was read, in which order it is
// shown, and that the record itself shows nothing but its own fields. Then the projects and the mounts
// to choose from, here and on Sandbox / Workspace.
import assert from 'node:assert/strict'
import test from 'node:test'

import { load } from './support/renderer.mjs'

const { askedKind, inOrder, kindOf, LOG_KINDS, reachesBack, recordMatches, recordOf, startOf } = await load('@/data/log-record')
const { journalEntry } = await load('@/components/activity/read')
const { projectChoices } = await load('@/data/project-choices')
const { mountsCalled, referenceOf } = await load('@/data/workspaces')
const { firstRow } = await load('@/host/use-mounts')

const HOUR = 36e5
const rowOf = (more = {}) => ({
  id: 'op-1', operationId: 'op-1', sessionId: 's-1', turnId: 'turn-1', toolCallId: null, agentId: 'root', parentAgentId: null, caller: 'agent', origin: 'sdk', cause: null,
  operation: 'file.write', category: 'file', project: 'store/app', projectKey: 'store/app', branch: 'work', workspace: 'box:edit', outcome: 'success', status: 'succeeded', commitId: null,
  changedFiles: ['/a.txt'], duration: 1, startedAt: 5, finishedAt: 6, timestamp: 5, errorCode: null, errorMessage: null, unresolved: null, reconciled: false, source: 'layerfs-connect', ...more,
})
const logOf = (times, more = {}) => ({ items: times.map((timestamp) => rowOf({ timestamp, startedAt: timestamp })), next: 'more', before: 3, cutShort: false, ...more })

test('a record is of the kind its operation begins with, and else of the one the Host gives it', () => {
  const kinds = [
    ['session.save', 'other', 'session'], ['conversation.fork', 'other', 'session'], ['terminal.open', 'other', 'terminal'], ['shell.exec', 'other', 'terminal'], ['System.start', 'other', 'system'],
    ['coverage.gap', 'other', 'system'], ['migration.run', 'other', 'system'], ['workspace.exec', 'workspace', 'workspace'], ['fs.write', 'file', 'file'], ['store.push', 'other', 'other'], ['lease.take', 'lease', 'other'],
  ]
  assert.deepEqual(kinds.map(([operation, category]) => kindOf(rowOf({ operation, category }))), kinds.map(([, , kind]) => kind))
})

test('the Host is asked for the kinds it knows; of the others for what it calls other', () => {
  assert.deepEqual(LOG_KINDS.map((kind) => [kind, askedKind(kind)]), [
    ['project', 'project'], ['session', 'other'], ['commit', 'commit'], ['branch', 'branch'], ['workspace', 'workspace'], ['file', 'file'], ['sandbox', 'sandbox'], ['terminal', 'other'], ['system', 'other'], ['other', 'other'],
  ])
  assert.equal(askedKind('all'), undefined)
})

test('a span is whole as soon as something from before it was read', () => {
  const now = 100 * 24 * HOUR
  assert.deepEqual([startOf('all', now), startOf('24h', now), startOf('7d', now), startOf('30d', now)], [null, now - 24 * HOUR, now - 7 * 24 * HOUR, now - 30 * 24 * HOUR])
  const since = startOf('24h', now)
  assert.equal(reachesBack(logOf([now, now - 23 * HOUR]), since), false, 'there may be more in it')
  assert.equal(reachesBack(logOf([now, now - 24 * HOUR]), since), false, 'the first moment of it is in it')
  assert.equal(reachesBack(logOf([now, now - 25 * HOUR]), since), true)
  assert.equal(reachesBack(logOf([now, null]), since), true, 'those without a time come after all others')
  assert.equal(reachesBack(logOf([now, now - 25 * HOUR]), null), false, 'all there is, is not read')
  assert.equal(reachesBack(logOf([now], { next: null, before: 0 }), since), true)
  assert.equal(reachesBack(logOf([now], { next: null, cutShort: true }), since), false, 'an older Host says that there are more, and not where')
  assert.equal(reachesBack(logOf([], { next: 'more' }), since), false)
})

test('the oldest first is the same turned round, and what has no time stays last', () => {
  const entries = [30, 20, 20, 10, null].map((timestamp, i) => journalEntry(rowOf({ id: `op-${i}`, timestamp, startedAt: null })))
  assert.equal(inOrder(entries, 'newest'), entries)
  assert.deepEqual(inOrder(entries, 'oldest').map(({ key }) => key.slice(-1)), ['3', '2', '1', '0', '4'])
})

test('the record is shown by its own fields: nothing else a Host may put into it', () => {
  const shown = recordOf(rowOf({ errorCode: 'Denied', attributionType: 'direct', evidence: ['commit-id'], original: { full_arguments: { token: 'hush' } }, arguments: { content: 'hush' }, env: { KEY: 'hush' }, unresolved: { argv: ['hush'] } }))
  assert.equal(JSON.stringify(shown).includes('hush'), false)
  assert.deepEqual([shown.operationId, shown.operation, shown.changedFiles, shown.errorCode, shown.attributionType], ['op-1', 'file.write', ['/a.txt'], 'Denied', 'direct'])
  assert.equal('commitId' in shown && shown.commitId === null, true, 'what is known to be none is said')
  assert.equal('manualBinding' in shown, false, 'what the Host left out is not')
})

test('the search finds a record by what its line and its record say', () => {
  const entry = journalEntry(rowOf({ operationId: 'op-77', cause: 'auto-checkpoint', origin: 'cli', caller: 'background', status: 'succeeded', agentTitle: 'Rework login', errorCode: 'Conflict' }))
  for (const needle of ['', 'file.write', 'op-77', 'auto-check', 'cli', 'background', 'succeeded', 'rework', 'conflict', 'a.txt', 'store/app', 'box:edit']) assert.equal(recordMatches(entry, needle), true, needle)
  assert.equal(recordMatches(entry, 'nowhere'), false)
})

const mount = (ws, more = {}) => ({ ws, name: null, branch: 'work', path: null, ...more })
test('a mount is found by its reference first, then by its handle, its path and its name; two alike are both given', () => {
  const edit = mount('box:edit', { workspaceRef: 'box:@1', name: 'edit', path: '/work/edit' })
  const other = mount('desk:edit', { workspaceRef: 'desk:@2', name: 'edit', path: 'X:\\' })
  const odd = mount('desk:box:@1', { name: 'odd', path: '/work/odd' })
  const sly = mount('desk:sly', { name: 'box:@1', path: 'box:edit' })
  const all = [sly, other, odd, edit]
  for (const [name, found] of [['box:@1', [edit]], ['box:edit', [edit]], ['/work/edit', [edit]], ['X:\\', [other]], ['odd', [odd]], ['edit', [other, edit]], ['gone', []]]) assert.deepEqual(mountsCalled(all, name, (ws) => ws), found, name)
  assert.deepEqual([referenceOf(edit), referenceOf(odd)], ['box:@1', 'desk:box:@1'])
})

test('a project goes by its name, with its Store where two have the same one; those the catalog does not list are there too', () => {
  const keys = (...all) => all.map((key) => ({ key }))
  assert.deepEqual(projectChoices(keys('studio/app', 'team/app', 'studio/web'), []).map(({ label }) => label), ['app · studio', 'app · team', 'web'])
  assert.deepEqual(projectChoices(keys('studio/app'), ['team/gone', 'team/gone']), [{ value: 'studio/app', label: 'app' }, { value: 'team/gone', label: 'gone' }])
  assert.deepEqual(projectChoices(keys('studio/app'), ['studio/app']).length, 1)
  assert.deepEqual(projectChoices(undefined, ['team/app']), [{ value: 'team/app', label: 'app' }], 'before the catalog was read')
})

test('the first mount is the first in the list, and not the one whose Sandbox answers first', () => {
  const box = (name, mounts, more = {}) => ({ key: name, listed: { name, workspaces: [] }, sandbox: { name, state: 'running', route: 'fuse', workspaces: [] }, mounts, reading: false, error: null, ...more })
  const first = (...sandboxes) => firstRow({ sandboxes, listing: false, error: null, statuses: {}, kept: {}, unclean: {} })?.ws.ws
  const reading = box('web', null, { reading: true })
  assert.equal(first(reading, box('desk', [mount('desk:edit')])), undefined, 'the one before it did not say yet')
  assert.equal(first(box('web', [mount('web:login'), mount('web:orders')]), box('desk', [mount('desk:edit')])), 'web:login')
  assert.equal(first(box('web', []), box('desk', [mount('desk:edit')]), reading), 'desk:edit', 'nothing is mounted in the one before it')
  assert.equal(first(box('web', null, { error: new Error('Busy') }), box('desk', [mount('desk:edit')])), 'desk:edit', 'the one before it does not say')
  assert.equal(first(box('web', [mount('web:login')], { reading: true })), 'web:login', 'it is asked again, and was known before')
  assert.equal(first(box('web', [])), undefined)
})
