// What may be done to keep a Session's record. A record of another installation is only read here, and
// a save nobody knows the result of is never sent a second time: what is offered then is to look.
import assert from 'node:assert/strict'
import test from 'node:test'

import { load } from './support/renderer.mjs'

const { inTheWay } = await load('@/data/session-keeping')

const OWN = { state: 'saved', last_seq: 5, saved_through: 5, pending: 0, portable: true, local_only: null, branch: 'session/s', error: null, conflict: null }
/** Which of the two can be done, and what is said where one cannot. */
const of = (persistence, more = {}) => {
  const { save, reconcile } = inTheWay({ persistence: persistence && { ...OWN, ...persistence }, imported: false, away: false, layerfs: null, ...more })
  return { can: [!save && 'save', !reconcile && 'reconcile'].filter(Boolean), why: [save, reconcile] }
}

test('a record of this computer can be saved and reconciled, however it stands', () => {
  for (const state of ['saved', 'local', 'failed']) assert.deepEqual(of({ state }), { can: ['save', 'reconcile'], why: [null, null] }, state)
  assert.deepEqual(of({ readOnly: false }).can, ['save', 'reconcile'])
})

test('a copy of another installation is only read, and it says why', () => {
  const only = { can: [], why: Array(2).fill('This is an imported copy, which can only be read here.') }
  assert.deepEqual(of({ readOnly: true }), only)
  // An older Host says it only of the Session, until it is told otherwise.
  assert.deepEqual(of({}, { imported: true }), only)
  assert.deepEqual(of({ readOnly: false }, { imported: true }).can, ['save', 'reconcile'])
})

test('one that is owned elsewhere, and one with no Branch to go to, can neither be saved nor reconciled', () => {
  assert.deepEqual(of({ state: 'conflict', conflict: { message: 'owned by another installation' } }), { can: [], why: Array(2).fill('Its Session Branch belongs to another installation.') })
  for (const local_only of ['simulation', 'scenario', 'no-project']) assert.deepEqual(of({ state: 'local', portable: false, local_only }), { can: [], why: Array(2).fill('Only Sessions attached to a project can be saved to a Session branch.') })
})

test('while it is saved nothing is sent again, and after a lost result only looking is offered', () => {
  assert.deepEqual(of({ state: 'saving' }), { can: [], why: Array(2).fill('It is being saved.') })
  assert.deepEqual(of({ state: 'save-unknown' }), { can: ['reconcile'], why: ['It is not known whether the last save went through. Reconcile it first.', null] })
})

test('without LayerFS or without the Host there is nothing to save to', () => {
  const missing = Object.assign(new Error('The configured LayerFS CLI could not be started'), { code: 'CliUnavailable', status: 503 })
  assert.deepEqual(of({}, { layerfs: missing }), { can: [], why: Array(2).fill('The LayerFS CLI was not found') })
  assert.deepEqual(of({ state: 'save-unknown' }, { layerfs: missing }).can, [])
  assert.deepEqual(of({}, { layerfs: Object.assign(new Error('no machine answers'), { code: 'Unavailable', status: 503 }) }).why, Array(2).fill('no machine answers'))
  // A refusal of something else is no reason not to try.
  assert.deepEqual(of({}, { layerfs: Object.assign(new Error('a store is busy'), { code: 'Busy', status: 409 }) }).can, ['save', 'reconcile'])
  assert.deepEqual(of({}, { away: true }), { can: [], why: Array(2).fill('The Connect host is offline') })
  // What stays so goes first: that it is a copy does not change once LayerFS is there.
  assert.equal(of({ readOnly: true }, { layerfs: missing }).why[0], 'This is an imported copy, which can only be read here.')
})

test('as long as it is not known how the record is kept nothing is offered', () => {
  assert.deepEqual(of(undefined), { can: [], why: Array(2).fill('How its record is kept was not read.') })
})
