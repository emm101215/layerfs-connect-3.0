// How a version is linked to a Session, as Activity, the Session's versions and History each say it:
// what the Host says of it stands, and what an older Host leaves out is gone by the shared rules.
import assert from 'node:assert/strict'
import test from 'node:test'

import { load } from './support/renderer.mjs'

const { entryAmong, journalEntry } = await load('@/components/activity/read')
const { sessionVersions } = await load('@/components/sessions/session-versions')
const { producersOf } = await load('@/components/projects/history/use-version-links')

const COMMIT = `12${'ab'.repeat(32)}`
const IDENTITY = ['invocation-identity', 'commit-id']

/** One operation as the journal has it. */
const rowOf = (session, more = {}) => ({
  id: `op-${session}`, operationId: `op-${session}`, sessionId: session, turnId: 'turn-1', toolCallId: 'call-1', agentId: 'root', parentAgentId: null, caller: 'agent',
  origin: 'sdk', cause: null, operation: 'workspace.commit', category: 'commit', project: 'store/app', projectKey: 'store/app', branch: 'work', workspace: null,
  outcome: 'success', status: 'succeeded', commitId: COMMIT, changedFiles: [], duration: 1, startedAt: 1, finishedAt: 2, timestamp: 1, errorCode: null, errorMessage: null,
  unresolved: null, reconciled: false, source: 'layerfs-connect', ...more,
})
/** The same as the version catalog has it. */
const linkOf = (session, more = {}) => ({
  session_id: session, operation_id: `op-${session}`, agent_id: 'root', method: 'workspace.commit', status: 'succeeded', tool_call_id: 'call-1', role: 'output', effect: 'created',
  commit_id: COMMIT, started_at: '2027-01-01T00:00:00Z', inherited_from: null, title: null, ...more,
})
const sessionOf = (id, more = {}) => ({ id, project: 'store/app', scenario: null, workspace: null, ...more })
const lookupOf = (producers, references = []) => new Map([[COMMIT, { ok: true, value: { producers, references, backend: 'memory' } }]])
/** The one version of a Session, as its page shows it. */
const versionOf = (session, row, producers, references) => {
  const versions = sessionVersions(session, 'store/app', [], row ? [row] : [], lookupOf(producers, references))
  assert.equal(versions.length, 1)
  return versions[0]
}

/** One version in five Sessions, each linked to it in another way, as the S5 Host says it. */
const SAMPLES = {
  direct: { attributionType: 'direct', source: 'layerfs-connect', evidence: IDENTITY, original: { commitId: COMMIT, outcome: 'success' } },
  reconciled: { attributionType: 'reconciled', source: 'reconciliation', evidence: [...IDENTITY, 'layerfs-call-log'], original: { commitId: null, outcome: 'unknown' } },
  imported: { attributionType: 'imported', source: 'imported-session', evidence: [...IDENTITY, 'legacy-receipt'], original: { commitId: COMMIT, outcome: 'success' } },
  manual: { attributionType: 'manual', source: 'layerfs-connect', evidence: [...IDENTITY, 'manual-binding'], original: { commitId: COMMIT, outcome: 'success' } },
  unknown: { attributionType: 'unknown', source: 'layerfs-connect', evidence: ['commit-id'], original: { commitId: COMMIT, outcome: 'success' } },
}
const TYPES = Object.keys(SAMPLES)

test('one version in five Sessions: Activity, the Session and History say the same of each', () => {
  const links = TYPES.map((type) => linkOf(type, { ...SAMPLES[type], ...(type === 'unknown' && { tool_call_id: null }) }))
  const history = new Map(producersOf(links).map(({ link, attribution }) => [link.session_id, attribution.type]))
  for (const type of TYPES) {
    const row = rowOf(type, { ...SAMPLES[type], ...(type === 'unknown' && { toolCallId: null }) })
    assert.deepEqual([journalEntry(row).attribution.type, versionOf(sessionOf(type), row, links).attribution.type, history.get(type)], [type, type, type])
  }
  // The one that was made there goes first, whatever else is linked to the version.
  assert.equal(producersOf(links.toReversed())[0].link.session_id, 'direct')
})

test('what the Host does not know stays unknown, however complete the record looks', () => {
  for (const attributionType of ['unknown', 'guessed']) {
    const said = { attributionType, source: 'layerfs-connect', evidence: IDENTITY }
    const row = rowOf('s', said), link = linkOf('s', said)
    assert.deepEqual([journalEntry(row), versionOf(sessionOf('s'), row, [link]), producersOf([link])[0]].map(({ attribution }) => attribution.type), Array(3).fill('unknown'), attributionType)
  }
})

test('an older Host says nothing of it: it is gone by what was recorded, in the order of the shared rules', () => {
  const RECONCILED = 'LayerFS call-log reconciliation record attached'
  const cases = [
    ['direct', {}, {}],
    ['reconciled', { reconciled: true, source: 'reconciliation', evidenceHint: [RECONCILED] }, {}],
    ['imported', { source: 'imported-session' }, {}],
    ['manual', { manualBinding: true }, { bound_from: 'other/app' }],
    ['manual', { manualBinding: true, reconciled: true, source: 'reconciliation', evidenceHint: [RECONCILED] }, { bound_from: 'other/app' }],
    ['unknown', { toolCallId: null }, { tool_call_id: null }],
  ]
  for (const [type, row, link] of cases)
    assert.deepEqual([journalEntry(rowOf('s', row)).attribution.type, versionOf(sessionOf('s'), rowOf('s', row), [linkOf('s', link)]).attribution.type], [type, type], JSON.stringify(row))
  assert.equal(producersOf([linkOf('s', { bound_from: 'other/app' })])[0].attribution.type, 'manual')
  // That the record was imported is in the Session's own record.
  assert.equal(versionOf(sessionOf('s', { imported: { from: 'store/app' } }), rowOf('s'), [linkOf('s')]).attribution.type, 'imported')
  // History has the operation itself, which tells that it was reconciled.
  assert.equal(producersOf([linkOf('s')], { reconciliation: [{ at: 'x', note: null, evidence: null }] })[0].attribution.type, 'reconciled')
  assert.equal(producersOf([linkOf('s')], { reconciliation: null })[0].attribution.type, 'direct')
})

test('that a record was inherited proves no reconciliation, and no call made here', () => {
  const hint = 'Inherited from earlier operation op-0'
  const row = rowOf('s', { reconciled: true, source: 'reconciliation', evidenceHint: [hint] }), link = linkOf('s', { inherited_from: 's-0' })
  assert.deepEqual([journalEntry(row), versionOf(sessionOf('s'), row, [link]), producersOf([link])[0]].map(({ attribution }) => attribution.type), ['unknown', 'unknown', 'unknown'])
  assert.equal(journalEntry({ ...row, evidenceHint: [hint, 'LayerFS call-log reconciliation record attached'] }).attribution.type, 'reconciled')
  // The Host knows better.
  assert.equal(producersOf([{ ...link, ...SAMPLES.reconciled }])[0].attribution.type, 'reconciled')
})

test('nothing that is missing of the call is filled in from the page that shows it', () => {
  const row = rowOf('', { sessionId: '' })
  assert.deepEqual([journalEntry(row).sessionId, versionOf(sessionOf('here'), row, []).attribution.type], [null, 'unknown'])
  const other = versionOf(sessionOf('here'), rowOf('here', { toolCallId: null }), [linkOf('there')])
  assert.deepEqual([other.attribution.type, other.producerSessionId, other.toolCallId], ['unknown', 'there', null])
})

test('a version links to the operation that made it, not to one that met it later', () => {
  const made = rowOf('s', { ...SAMPLES.reconciled, timestamp: 1 }), met = rowOf('s', { ...SAMPLES.direct, id: 'op-2', operationId: 'op-2', operation: 'branch.fork', timestamp: 9 })
  const [version] = sessionVersions(sessionOf('s'), 'store/app', [], [met, made], lookupOf([linkOf('s', SAMPLES.reconciled)]))
  assert.deepEqual([version.attribution.type, version.methods.toSorted()], ['reconciled', ['branch.fork', 'workspace.commit']])
  // Not in the catalog yet: the first operation that names it.
  assert.equal(sessionVersions(sessionOf('s'), 'store/app', [], [met, made], undefined)[0].attribution.type, 'reconciled')
})

test('what it rests on is said in words, and that the first receipt named no version', () => {
  const { evidence } = journalEntry(rowOf('s', SAMPLES.reconciled)).attribution
  assert.ok(evidence.includes('Found in the LayerFS call log'), evidence.join('\n'))
  assert.ok(evidence.includes('The first receipt named no version; its result was unknown'), evidence.join('\n'))
  for (const type of TYPES) for (const line of journalEntry(rowOf('s', SAMPLES[type])).attribution.evidence)
    assert.doesNotMatch(line, /invocation-identity|commit-id|layerfs-call-log|legacy-receipt|manual-binding/)
  assert.ok(!journalEntry(rowOf('s', SAMPLES.direct)).attribution.evidence.some((line) => line.startsWith('The first receipt')))
})

test('in a log of many Sessions an older Host does not say which came from another installation: the list of Sessions does', () => {
  const entryOf = entryAmong(new Set(['there']))
  const typeOf = (session, more) => entryOf(rowOf(session, more)).attribution.type
  assert.deepEqual([typeOf('here'), typeOf('there')], ['direct', 'imported'])
  assert.equal(typeOf('there', SAMPLES.direct), 'direct', 'what the Host says itself stands')
  const row = rowOf('there')
  assert.equal(entryOf(row), entryAmong(new Set(['there']))(row), 'its line is not drawn again when the list was read anew')
})
