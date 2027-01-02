// A log is read newest first, a page at a time, and goes on growing while it is read. What is kept of
// it is always one stretch without a gap: the newest page, read again, is laid over what was read
// before only where the numbers say that nothing else came or went. Where they do not, or the Host
// says that a place in it is no good any more, what was read stays as it is until the reader has it
// all read again. An answer lands under the key it was asked for, however late it comes.
import { asError, type Paged } from '@/data/paged'

export interface LogPage<Item, Facts> {
  /** The newest first. */
  items: readonly Item[]
  /** Where the entries before these start; null when there are none, undefined when the Host does not say. */
  next: string | null | undefined
  /** How many there are in all; null when the Host does not say. */
  total: number | null
  /** How far back it goes, where it is not said how many there are. */
  since?: number | null
  /** What else came with it; the last answer is the one that holds. */
  facts: Facts
}

export interface LogSource<Item, Facts> {
  /** Names everything that is asked for. */
  key: string
  idOf: (item: Item) => string
  /** The page that starts at `next`; the newest one without it. */
  read: (next: string | null) => Promise<LogPage<Item, Facts>>
}

export interface Log<Item, Facts> extends Paged<Item, string> {
  /** How many there are before the ones read; null when that is not known. */
  before: number | null
  since: number | null
  /** There are more, and the Host does not say where to read on. */
  cutShort: boolean
  pages: number
  /** It changed further down than the newest page tells. */
  changed: boolean
  facts: Facts
}

/** A log of which one page was read. */
function started<Item, Facts>({ items, next = null, total, since = null, facts }: LogPage<Item, Facts>): Log<Item, Facts> {
  const before = total === null ? null : total - items.length
  return { items, next, before, since, cutShort: next === null && before !== null && before > 0, pages: 1, changed: false, facts, reading: false, error: null }
}

/** The same with the page before it. */
function longer<Item, Facts>({ idOf }: LogSource<Item, Facts>, log: Log<Item, Facts>, { items, next = null, since = null, facts }: LogPage<Item, Facts>): Log<Item, Facts> {
  if (next !== null && next === log.next) throw new Error('The next page starts where this one did.')
  const had = new Set(log.items.map(idOf))
  const more = items.filter((item) => !had.has(idOf(item)))
  const before = log.before === null ? null : log.before - more.length
  // At the end none may be left over, and none too many: otherwise some came or went meanwhile.
  return { ...log, items: [...log.items, ...more], next, before, since: since ?? log.since, pages: log.pages + 1, changed: next === null && before !== null && before !== 0, facts, reading: false, error: null }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The items, each as it was before where nothing of it changed: its line need not be drawn again. */
function asBefore<Item, Facts>({ idOf }: LogSource<Item, Facts>, before: Log<Item, Facts> | null, items: readonly Item[]): readonly Item[] {
  if (!before) return items
  const known = new Map(before.items.map((item) => [idOf(item), item]))
  return items.map((item) => { const was = known.get(idOf(item)); return was !== undefined && same(was, item) ? was : item })
}

/** The newest page, read again, over what was read before: the very same log when nothing changed, and null when the page does not tell all that did. */
function laidOver<Item, Facts>({ idOf }: LogSource<Item, Facts>, log: Log<Item, Facts>, page: LogPage<Item, Facts>): Log<Item, Facts> | null {
  // It is all there is, or all that was read: it stands for itself.
  if (page.next === null || log.pages === 1) {
    const fresh = { ...started(page), reading: log.reading }
    return same(fresh, { ...log, error: null }) ? log : { ...fresh, error: page.next ? log.error : null }
  }
  const had = new Set(log.items.map(idOf))
  const news = page.items.filter((item) => !had.has(idOf(item))).length
  const fits = page.total !== null && log.before !== null ? page.total === log.items.length + log.before + news : news < page.items.length
  if (!fits) return null
  if (!news && same([page.items, page.facts], [log.items.slice(0, page.items.length), log.facts])) return log
  const here = new Set(page.items.map(idOf))
  return { ...log, items: [...page.items, ...log.items.filter((item) => !here.has(idOf(item)))], facts: page.facts }
}

export interface LogView<Item, Facts> {
  /** What was read of it; null until the first answer. */
  log: Log<Item, Facts> | null
  /** Why the newest page could not be read. What was read before stays. */
  error: Error | null
  /** It is being read from the newest entry on, and the reader knows. */
  loading: boolean
}

interface Entry {
  // Each holds what its source gives; the key keeps them apart.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  view: LogView<any, any>
  /** The reads under way, one after the other. */
  line: Promise<void> | null
  /** It is to be read anew, and was not begun yet. */
  due: Promise<void> | null
  listeners: Set<() => void>
}

/** Beyond this the logs nobody looks at are dropped, the one seen longest ago first. */
const KEPT = 40
const isStale = (reason: unknown) => (reason as { code?: unknown } | null)?.code === 'StaleCursor'

export class Logs {
  /** The one used last comes last. */
  private readonly entries = new Map<string, Entry>()

  private entryOf(key: string): Entry {
    const entry = this.entries.get(key) ?? { view: { log: null, error: null, loading: false }, line: null, due: null, listeners: new Set() }
    this.entries.delete(key)
    this.entries.set(key, entry)
    if (this.entries.size > KEPT)
      for (const [old, { line, listeners }] of this.entries) {
        if (old === key || line || listeners.size > 0) continue
        this.entries.delete(old)
        break
      }
    return entry
  }

  private show(entry: Entry, change: Partial<Entry['view']>) {
    const next = { ...entry.view, ...change }
    if (next.log === entry.view.log && next.error === entry.view.error && next.loading === entry.view.loading) return
    entry.view = next
    for (const listener of [...entry.listeners]) listener()
  }

  /** One read of a log at a time: each goes on from what the one before it brought. */
  private inTurn(entry: Entry, work: () => Promise<void>): Promise<void> {
    const line: Promise<void> = (entry.line ?? Promise.resolve()).then(work).finally(() => { if (entry.line === line) entry.line = null })
    entry.line = line
    return line
  }

  view<Item, Facts>({ key }: LogSource<Item, Facts>): LogView<Item, Facts> {
    return this.entryOf(key).view
  }

  subscribe<Item, Facts>({ key }: LogSource<Item, Facts>, listener: () => void): () => void {
    const { listeners } = this.entryOf(key)
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  /** A page opens on what was read before, and on what is new as soon as that is there. */
  open<Item, Facts>(source: LogSource<Item, Facts>): Promise<void> {
    return this.newest(source, true)
  }

  /** Looks for what is new, without a word of it. Of a log that changed further down nothing is asked. */
  poll<Item, Facts>(source: LogSource<Item, Facts>): Promise<void> {
    return this.view(source).log?.changed ? Promise.resolve() : this.newest(source, false)
  }

  private newest<Item, Facts>(source: LogSource<Item, Facts>, opening: boolean): Promise<void> {
    const entry = this.entryOf(source.key)
    if (entry.line) return entry.line
    if (opening) this.show(entry, { loading: true })
    return this.inTurn(entry, async () => {
      try {
        const read = await source.read(null)
        const { log } = entry.view
        const page = { ...read, items: asBefore(source, log, read.items) }
        const laid = log && !log.changed ? laidOver(source, log, page) : null
        this.show(entry, { log: laid ?? (log && !opening ? { ...log, changed: true } : { ...started(page), reading: !!log?.reading }), error: null, loading: false })
      } catch (reason) {
        this.show(entry, { error: asError(reason), loading: false })
      }
    })
  }

  /** Reads the page before the oldest entry that was read, once however often that is pressed. */
  older<Item, Facts>(source: LogSource<Item, Facts>): Promise<void> {
    const entry = this.entryOf(source.key)
    const { log } = entry.view
    if (!log || log.next === null || log.reading) return Promise.resolve()
    this.show(entry, { log: { ...log, reading: true, error: null } })
    return this.inTurn(entry, async () => {
      const now = entry.view.log as Log<Item, Facts>
      if (now.next === null || now.changed) return this.show(entry, { log: { ...now, reading: false } })
      try {
        this.show(entry, { log: longer(source, now, await source.read(now.next)) })
      } catch (reason) {
        this.show(entry, { log: { ...now, reading: false, ...(isStale(reason) ? { changed: true } : { error: asError(reason) }) } })
      }
    })
  }

  /** Reads it anew from the newest entry on, as many pages as were read before. Until that is done, and if it fails, what was read stays. */
  again<Item, Facts>(source: LogSource<Item, Facts>): Promise<void> {
    const entry = this.entryOf(source.key)
    if (entry.due) return entry.due
    this.show(entry, { loading: true })
    entry.due = this.inTurn(entry, async () => {
      entry.due = null
      this.show(entry, { loading: true })
      const pages = entry.view.log?.pages ?? 1
      try {
        let log = started(await source.read(null))
        while (log.next !== null && !log.changed && log.pages < pages) log = longer(source, log, await source.read(log.next))
        this.show(entry, { log: { ...log, items: asBefore(source, entry.view.log, log.items) }, error: null, loading: false })
      } catch (reason) {
        this.show(entry, { error: asError(reason), loading: false })
      }
    })
    return entry.due
  }
}
