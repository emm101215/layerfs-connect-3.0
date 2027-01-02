// What was read of saved versions, a page at a time, kept while the window is open. A saved
// version never changes, so a key that names the version names the answer too. A reply always
// lands under the key it was asked for: one that comes late cannot show up in what was opened since.
import { eachOf, readOn, type Unfinished } from '@/data/paged'

export interface Resource<List extends Unfinished<unknown>> {
  /** Names the saved version it is read from, and everything else that was asked. */
  key: string
  /** Nothing read yet. */
  start: List
  /** Reads the page at `list.next`, and gives the longer list. */
  step: (list: List) => Promise<List>
}

interface Entry {
  list: Unfinished<unknown>
  running: Promise<Unfinished<unknown>> | null
  listeners: Set<() => void>
}

/** More than one window shows at a time; beyond this the ones looked at longest ago are dropped. */
const KEPT = 400

export class SavedReads {
  /** The one used last comes last. */
  private readonly entries = new Map<string, Entry>()

  private entryOf<List extends Unfinished<unknown>>({ key, start }: Resource<List>): Entry {
    const entry = this.entries.get(key) ?? { list: start, running: null, listeners: new Set() }
    this.entries.delete(key)
    this.entries.set(key, entry)
    if (this.entries.size > KEPT)
      for (const [old, { listeners, running }] of this.entries) {
        if (old === key || listeners.size > 0 || running) continue
        this.entries.delete(old)
        break
      }
    return entry
  }

  /** What was read of it so far. */
  get<List extends Unfinished<unknown>>(resource: Resource<List>): List {
    return this.entryOf(resource).list as List
  }

  /** Puts in what another read already brought. */
  put<List extends Unfinished<unknown>>(resource: Resource<List>, list: List) {
    this.show(this.entryOf(resource), list)
  }

  /**
   * Reads on until `enough` says so, and gives what there is then, with the error if a page
   * failed. One reading at a time: a second caller waits for it and goes on from where it ended.
   */
  async until<List extends Unfinished<unknown>>(resource: Resource<List>, enough: (list: List) => boolean): Promise<List> {
    const entry = this.entryOf(resource)
    if (entry.running) {
      const list = (await entry.running) as List
      return list.error ? list : this.until(resource, enough)
    }
    const list = entry.list as List
    if (list.next === null || enough(list)) return list
    const running = readOn(list, resource.step, (next) => this.show(entry, next), enough)
    entry.running = running
    try {
      return await running
    } finally {
      entry.running = null
    }
  }

  /**
   * What a page reads by itself of the things it shows: each until `enough` says so. One that
   * failed stays as it is, however often the page comes by: only the reader asks for it again.
   */
  begin<List extends Unfinished<unknown>>(resources: readonly Resource<List>[], enough: (list: List) => boolean): Promise<void> {
    return eachOf(resources.filter((resource) => !this.get(resource).error), (resource) => this.until(resource, enough))
  }

  /** Drops the failures that say nothing of what was asked for: `begin` reads those on again. */
  forgive(which: (error: Error) => boolean) {
    for (const entry of this.entries.values()) if (entry.list.error && which(entry.list.error)) this.show(entry, { ...entry.list, error: null })
  }

  subscribe<List extends Unfinished<unknown>>(resource: Resource<List>, listener: () => void): () => void {
    const { listeners } = this.entryOf(resource)
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  private show(entry: Entry, list: Unfinished<unknown>) {
    entry.list = list
    for (const listener of [...entry.listeners]) listener()
  }
}
