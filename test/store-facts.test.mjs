import assert from 'node:assert/strict'
import test from 'node:test'

import { load } from './support/renderer.mjs'

const { biggestFirst, exactOf, scaled } = await load('@/data/exact')
const { allBytes, bytes } = await load('@/data/format')
const { holdersOf, isFree, isHeld, keptBy, statusUnread } = await load('@/data/store-status')

const big = (decimal) => ({ $layerfs: 'i64-v1', decimal })
const store = (more) => ({ state: 'idle', down: null, refusal: null, ...more })

test('nobody has a Store open only when that was observed', () => {
  assert.deepEqual([0, 1, 4].map((holders) => holdersOf(store({ holders }))), [0, 1, 4])
  assert.equal(holdersOf(store({})), null, 'left out is not none')
  assert.equal(holdersOf(store({ holders: null })), null)
  const refusal = { code: 'Busy', message: 'store.push is running' }
  assert.equal(holdersOf(store({ refusal })), null)
  assert.equal(holdersOf(store({ refusal, holders: 0 })), null, 'a status that was refused counted nobody')
  assert.equal(holdersOf(store({ down: 'store.status did not answer', holders: 0 })), null)
  assert.equal(holdersOf(store({ refusal, holders: 2 })), 2, 'two that were seen stay seen')
})

test('a refused status keeps its reason, and does not pass for a Store that is free', () => {
  const refusal = { code: 'Busy', message: 'store.push is running' }
  assert.equal(statusUnread(store({ refusal })), 'Busy: store.push is running')
  assert.equal(statusUnread(store({ down: 'machine stopped' })), 'machine stopped')
  assert.equal(statusUnread(store({ holders: 0 })), null)
  assert.deepEqual([store({}), store({ state: 'busy' }), store({ refusal }), store({ refusal: { code: 'Unresolved', message: '' } }), store({ refusal: { code: 'Denied', message: '' } })].map(isHeld), [false, true, true, true, false])
})

test('a Store may be pushed only once it was seen that nobody has it', () => {
  const held = { code: 'Busy', message: 'store.push is running' }
  const cases = [
    [{ holders: 0 }, true, null],
    [{ holders: 0, state: 'ready' }, true, null],
    [{}, false, 'Use unknown'],
    [{ holders: null }, false, 'Use unknown'],
    [{ holders: 1 }, false, 'In use'],
    [{ holders: 0, state: 'in_use' }, false, 'In use'],
    [{ holders: 0, state: 'busy' }, false, 'Busy'],
    [{ holders: 0, refusal: held }, false, 'Busy'],
    [{ holders: 0, refusal: { code: 'Denied', message: '' } }, false, 'Status unknown'],
    [{ holders: 0, down: 'machine stopped' }, false, 'Status unknown'],
    [{ holders: 0, state: 'unresolved' }, false, null],
  ]
  for (const [more, free, why] of cases) assert.deepEqual([isFree(store(more)), keptBy(store(more))], [free, why], JSON.stringify(more))
})

test('sizes are compared and added as they are, past what a number can hold', () => {
  const sizes = { none: null, zero: 0, small: 184_000_000, edge: Number.MAX_SAFE_INTEGER, over: big('9007199254740992'), more: big('9007199254740993') }
  const exact = Object.fromEntries(Object.entries(sizes).map(([name, size]) => [name, exactOf(size)]))
  assert.equal(exact.more - exact.over, 1n, 'these two are the same JavaScript number')
  assert.deepEqual(Object.keys(sizes).sort((a, b) => biggestFirst(exact[a], exact[b])), ['more', 'over', 'edge', 'small', 'zero', 'none'])
  for (const wrong of [undefined, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1, big('12.5'), big(''), { $layerfs: 'i64-v2', decimal: '1' }]) assert.equal(exactOf(wrong), null)
})

test('sizes read well at any length, with every byte in the tooltip', () => {
  assert.deepEqual([null, 0, 999, 184_000_000, Number.MAX_SAFE_INTEGER, big('9007199254740993'), big('9223372036854775807')].map(bytes), ['—', '0 B', '999 B', '184 MB', '9.0 PB', '9.0 PB', '9.2 EB'])
  assert.equal(allBytes(big('9007199254740993')), '9,007,199,254,740,993 B')
  assert.equal(allBytes(null), undefined)
  assert.equal(bytes(exactOf(big('9007199254740993')) + 184_000_000n), '9.0 PB')
})

test('a plate has a thickness that can be drawn, whatever it stands beside', () => {
  const thick = (size, largest) => scaled(exactOf(size), exactOf(largest), 64)
  assert.equal(thick(big('9007199254740993'), big('9007199254740993')), 64)
  assert.equal(thick(big('4503599627370496'), big('9007199254740993')), 31.999)
  assert.equal(thick(184_000_000, big('9007199254740993')), 0)
  assert.equal(thick(62, 184), 21.565)
  assert.equal(thick(0, 0), 0, 'an empty home divides by nothing')
  for (const size of [0, 1, 184_000_000, big('9223372036854775807')]) assert.ok(Number.isFinite(thick(size, big('9223372036854775807'))))
})
