// Something read a page at a time. What was read stays when a later page fails, and it is always
// known whether there is more: a first page is never taken for the whole.

export interface Unfinished<Place> {
  /** Where the rest starts; null once everything was read. */
  next: Place | null
  reading: boolean
  /** Why the last page could not be read. */
  error: Error | null
}

export interface Paged<Item, Place> extends Unfinished<Place> {
  items: readonly Item[]
}

/** Nothing read yet; the first page is at `next`. */
export const unread = <Item, Place>(next: Place): Paged<Item, Place> => ({ items: [], next, reading: false, error: null })

export const asError = (reason: unknown): Error => (reason instanceof Error ? reason : new Error(String(reason)))

/** Runs `work`, unless the same is still running under `key`: then it is that one. */
export function onceAtATime<T>(running: Map<string, Promise<T>>, key: string, work: () => Promise<T>): Promise<T> {
  const now = running.get(key) ?? work().finally(() => running.delete(key))
  running.set(key, now)
  return now
}

/** Runs `work` over `items`, a few at a time, so a page with many of them open does not ask for all at once. */
export async function eachOf<Item>(items: readonly Item[], work: (item: Item) => Promise<unknown>, atOnce = 4): Promise<void> {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, async () => { while (next < items.length) await work(items[next++]) }))
}

/**
 * Reads on from where `list` stops, a page at a time, until everything was read, `enough` says so
 * or a page fails; `show` gets the list after every step. `step` reads the page at `list.next` and
 * gives the longer list. An empty page is not the end, only one without a next place is; a page
 * that leads back to where it started is a failure, not a loop.
 */
export async function readOn<List extends Unfinished<unknown>>(list: List, step: (list: List) => Promise<List>, show: (list: List) => void, enough: (list: List) => boolean): Promise<List> {
  let now = list
  const say = (next: List) => { now = next; show(next) }
  while (now.next !== null && !enough(now)) {
    const place = JSON.stringify(now.next)
    say({ ...now, reading: true, error: null })
    try {
      const longer = await step(now)
      if (longer.next !== null && JSON.stringify(longer.next) === place) throw new Error('The next page starts where this one did.')
      say({ ...longer, reading: false, error: null })
    } catch (reason) {
      say({ ...now, reading: false, error: asError(reason) })
      break
    }
  }
  return now
}
