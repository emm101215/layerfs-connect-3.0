import assert from 'node:assert/strict'
import test from 'node:test'

import { load } from './support/renderer.mjs'

const { readOn, unread } = await load('@/data/paged')
const { SavedReads } = await load('@/data/saved-reads')
const { unreadText, withWindow } = await load('@/data/file-text')
const { joinLines, olderThan, unreadLine, withOlder } = await load('@/data/history-lines')

const all = () => false
const later = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
/** A list whose pages are given by place: [items, next]. */
const listOf = (pages, key = 'list', asked = []) => ({
  key,
  start: unread(0),
  step: async (list) => {
    asked.push(list.next)
    const page = await pages[list.next]
    if (page instanceof Error) throw page
    return { ...list, items: [...list.items, ...page[0]], next: page[1] }
  },
})

test('a list is read to its end, through a page that came empty', async () => {
  const shown = []
  const list = await readOn(unread(0), listOf({ 0: [['a', 'b'], 2], 2: [[], 7], 7: [['c'], null] }).step, (l) => shown.push(`${l.items.length}${l.reading ? '…' : ''}`), all)
  assert.deepEqual(list, { items: ['a', 'b', 'c'], next: null, reading: false, error: null })
  assert.deepEqual(shown, ['0…', '2', '2…', '2', '2…', '3'])
})

test('a page that fails leaves what was read, and says where to go on', async () => {
  const pages = { 0: [['a'], 1], 1: new Error('Busy') }
  const resource = listOf(pages)
  const failed = await readOn(resource.start, resource.step, () => {}, all)
  assert.deepEqual([failed.items, failed.next, failed.error.message, failed.reading], [['a'], 1, 'Busy', false])
  pages[1] = [['b'], null]
  assert.deepEqual((await readOn(failed, resource.step, () => {}, all)).items, ['a', 'b'])
  const circle = await readOn(unread(0), listOf({ 0: [['a'], 3], 3: [[], 3] }).step, () => {}, all)
  assert.match(circle.error.message, /starts where this one did/)
})

test('one reading at a time, and no reading twice', async () => {
  const reads = new SavedReads()
  const gate = later()
  const asked = []
  const resource = listOf({ 0: gate.promise, 1: [['b'], 2], 2: [['c'], null] }, 'folder', asked)
  const first = reads.until(resource, (l) => l.items.length >= 1)
  const second = reads.until(resource, (l) => l.items.length >= 2)
  gate.resolve([['a'], 1])
  assert.deepEqual((await first).items, ['a'])
  assert.deepEqual((await second).items, ['a', 'b'])
  assert.deepEqual(asked, [0, 1])
  assert.equal(reads.get(resource), reads.get({ ...resource }), 'what is shown stays the same object until it changes')
})

test('a reply that comes late lands where it was asked for, not in what was opened since', async () => {
  const reads = new SavedReads()
  const slow = later()
  const [a, b] = [listOf({ 0: slow.promise }, 'files:A:/src'), listOf({ 0: [['new.ts'], null] }, 'files:B:/src')]
  const old = reads.until(a, all)
  await reads.until(b, all)
  slow.resolve([['old.ts'], null])
  await old
  assert.deepEqual(reads.get(b).items, ['new.ts'])
  assert.deepEqual(reads.get(a).items, ['old.ts'])
})

test('callers that waited for a page that failed do not ask again by themselves', async () => {
  const reads = new SavedReads()
  const gate = later()
  const asked = []
  const resource = listOf({ 0: gate.promise }, 'folder', asked)
  const both = [reads.until(resource, all), reads.until(resource, all)]
  gate.resolve(new Error('Busy'))
  assert.deepEqual((await Promise.all(both)).map((l) => l.error.message), ['Busy', 'Busy'])
  assert.deepEqual(asked, [0])
})

test('what failed for a reason that is gone is read on by itself, and what was refused is not', async () => {
  const reads = new SavedReads()
  const [gone, refused] = [new Error('the Host is away'), new Error('Busy')]
  const asked = { away: [], busy: [] }
  const pages = { away: { 0: [['a'], 1], 1: gone }, busy: { 0: refused } }
  const [away, busy] = [listOf(pages.away, 'away', asked.away), listOf(pages.busy, 'busy', asked.busy)]
  await reads.begin([away, busy], all)
  pages.away[1] = [['b'], null]
  pages.busy[0] = [['c'], null]
  await reads.begin([away, busy], all)
  assert.deepEqual([asked.away, asked.busy], [[0, 1], [0]], 'neither is, as long as nobody says so')
  let shown = 0
  reads.subscribe(away, () => { shown++ })
  reads.forgive((error) => error === gone)
  assert.deepEqual([reads.get(away), shown], [{ items: ['a'], next: 1, reading: false, error: null }, 1], 'what was read stays')
  await reads.begin([away, busy], all)
  assert.deepEqual([asked.away, asked.busy], [[0, 1, 1], [0]])
  assert.deepEqual([reads.get(away).items, reads.get(busy).error], [['a', 'b'], refused])
})

/** Windows as LayerFS cuts them: whole lines up to `lines` of them and `budget` bytes; a longer line alone, cut. */
function windowsOf(saved, { lines = 2000, budget = 48 * 1024 } = {}) {
  const rows = saved.split(/(?<=\n)/)
  const size = Buffer.byteLength(saved)
  return (line) => {
    let text = ''
    let at = line - 1
    let cut = false
    for (; at < rows.length && at - (line - 1) < lines; at++) {
      let row = rows[at]
      if (Buffer.byteLength(row) > budget) { row = Buffer.from(row).subarray(0, budget).toString().replace(/\uFFFD$/, ''); cut ||= text === '' }
      if (text && Buffer.byteLength(text + row) > budget) break
      text += row
    }
    return { path: '/a', size, binary: false, text, next_line: at < rows.length ? at + 1 : null, truncated: at < rows.length, line_truncated: cut }
  }
}
function read(saved, options) {
  const window = windowsOf(saved, options)
  let file = unreadText
  let windows = 0
  while (file.next !== null) { file = withWindow(file, window(file.next)); windows++ }
  return { file, windows }
}

test('a text comes back byte for byte: CRLF, several bytes a character, no line break at the end', () => {
  const crlf = Array.from({ length: 3001 }, (_, i) => `line ${i + 1}\r\n`).join('')
  const { file, windows } = read(crlf)
  assert.equal(windows, 2)
  assert.ok(Buffer.from(file.text).equals(Buffer.from(crlf)))
  assert.equal(file.text.split('\n')[2000], 'line 2001\r')
  for (const saved of ['', 'one', 'one\n', '\n\n', '标题\n第二行，没有换行', 'a\rb\nc', `\uFEFFx\n${'汉'.repeat(40_000)}\n末`]) {
    const { file } = read(saved, { lines: 1, budget: 1 << 20 })
    assert.ok(Buffer.from(file.text).equals(Buffer.from(saved)), JSON.stringify(saved.slice(0, 20)))
    assert.deepEqual([file.cut, file.stopped, file.size], [[], null, Buffer.byteLength(saved)])
  }
})

test('a line too long for one answer is marked, and the lines after it keep their numbers', () => {
  const saved = `first\n${'x'.repeat(100_000)}\n\nfourth\n${'汉'.repeat(30_000)}\nsixth`
  const { file } = read(saved)
  assert.deepEqual(file.cut, [2, 5])
  const rows = file.text.split('\n')
  assert.deepEqual([rows[0], rows[2], rows[3], rows[5], rows.length], ['first', '', 'fourth', 'sixth', 6])
  assert.ok(rows[1].length < 100_000 && saved.includes(rows[1]) && saved.includes(rows[4]))
  assert.deepEqual(read('x'.repeat(100_000)).file.cut, [1], 'also when it is the whole file')
  // Cut inside a character, it leaves room for the empty line after it in the same window.
  const shared = read(`a${'😀'.repeat(20_000)}\n\nthird`).file
  assert.deepEqual([shared.cut, shared.text.split('\n').slice(1)], [[1], ['', 'third']])
})

test('a file that is not text, or stops being text, keeps what came before and says where', () => {
  const binary = withWindow(unreadText, { path: '/a', size: 9, binary: true, text: null })
  assert.deepEqual([binary.text, binary.stopped, binary.next, binary.size], ['', { line: 1, binary: true }, null, 9])
  const half = withWindow(withWindow(unreadText, { path: '/a', size: 9, binary: false, text: 'a\nb\n', next_line: 3 }), { path: '/a', size: 9, binary: true, text: null })
  assert.deepEqual([half.text, half.stopped, half.next], ['a\nb\n', { line: 3, binary: true }, null])
  assert.throws(() => withWindow({ ...unreadText, next: 5 }, { path: '/a', size: 9, binary: false, text: 'a\n', next_line: 4 }), /starts at line 4/)
  assert.throws(() => withWindow(binary, { path: '/a', size: 9, binary: false, text: '' }), /to its end/)
})

const version = (n) => ({ id: `v${n}`, parent: n > 1 ? `v${n - 1}` : null })
const versions = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => version(from - i))
const firstPage = (head, size) => withOlder(unread({ head: null, at: null }), { items: versions(head, Math.max(1, head - size + 1)), head: `v${head}`, next: head > size ? `v${head - size}` : null })
const ids = (line) => line.items.map((c) => c.id)

test('older pages are asked for with the head of the first, whatever was saved since', () => {
  const first = firstPage(23, 20)
  assert.deepEqual(first.next, { head: 'v23', at: 'v3' })
  const whole = withOlder(first, { items: versions(3, 1), head: 'v3', next: null })
  assert.deepEqual(ids(whole), versions(23, 1).map((c) => c.id))
  assert.equal(whole.next, null)
})

test('newly saved versions go on top of what was read; a gap is never closed', () => {
  const before = withOlder(firstPage(23, 20), { items: versions(3, 2), head: 'v3', next: 'v1' })
  const joined = joinLines(firstPage(25, 20), before)
  assert.deepEqual(ids(joined), versions(25, 2).map((c) => c.id))
  assert.deepEqual(joined.next, { head: 'v25', at: 'v1' })
  assert.deepEqual(ids(joinLines(firstPage(43, 20), before)), versions(43, 2).map((c) => c.id), 'the page ends right above what was read')
  assert.equal(joinLines(firstPage(60, 20), before), null)
  assert.equal(joinLines(firstPage(23, 20), before), before, 'with nothing new it is the same line')
  const stood = { ...unreadLine(), items: [{ id: 'v23', parent: null }] }
  assert.deepEqual(ids(joinLines(firstPage(23, 20), stood)), versions(23, 4).map((c) => c.id), 'a version that stood in for the line gives way to it')
  assert.deepEqual(ids(joinLines(firstPage(5, 20), before)), versions(5, 1).map((c) => c.id), 'a line read whole needs nothing from before')
})

test('a list that does not say whether it is whole is asked on only below a version of its own', () => {
  const none = () => false
  assert.equal(olderThan(versions(9, 4), 'v3', none), null, 'it ends at the fork point')
  assert.equal(olderThan(versions(9, 4), 'v1', none), 'v3')
  assert.equal(olderThan(versions(9, 4), null, (id) => id === 'v3'), null, 'what comes next is another Branch’s')
  assert.equal(olderThan(versions(3, 1), null, none), null)
  assert.equal(olderThan([], null, none), null)
})
