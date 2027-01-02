// A Branch's own versions as far as they were read: one unbroken line from its newest down.
import type { CommitInfo } from '@shared/host-api'

import { type Paged, unread } from '@/data/paged'

/** A saved version as LayerFS lists it. */
export interface Version extends CommitInfo {
  /** The Branch a version of main was published from. */
  sourceBranch?: string | null
  /** It has more changed files than `changes` holds. */
  moreChanges?: boolean
}

export interface HistoryPlace {
  /** The newest version when the first page was read: every later page is asked for with it. */
  head: string | null
  /** The version the page starts at; null for the newest. */
  at: string | null
}

export type Line = Paged<Version, HistoryPlace>

/** Nothing read of a Branch yet. */
export const unreadLine = (): Line => unread({ head: null, at: null })

/** The line with the page under it added. */
export function withOlder(line: Line, page: { items: readonly Version[]; head: string | null; next: string | null }): Line {
  const first = !line.next?.at
  const known = new Set(line.items.map((c) => c.id))
  const head = line.next?.head ?? page.head
  // The first page is the line, whatever stood in for it.
  return { ...line, items: first ? page.items : [...line.items, ...page.items.filter((c) => !known.has(c.id))], next: page.next === null ? null : { head, at: page.next } }
}

/**
 * A Branch's newest versions, just read, on top of what was read of it before. Saved history does
 * not change, so from the first version both hold, the rest is the same; with nothing new it is the
 * line there was. Null when they do not meet: there are versions between them that were not read.
 */
export function joinLines(fresh: Line, before: Line): Line | null {
  const wasRead = before.next?.at !== null
  if (wasRead && fresh.items[0]?.id === before.items[0]?.id) return before
  if (!wasRead || fresh.next === null) return fresh
  const place = new Map(before.items.map((c, i) => [c.id, i]))
  const shared = fresh.items.findIndex((c) => place.has(c.id))
  const under = shared >= 0 ? place.get(fresh.items[shared].id) : fresh.next.at === null ? undefined : place.get(fresh.next.at)
  if (under === undefined) return null
  return {
    ...before,
    items: [...(shared >= 0 ? fresh.items.slice(0, shared) : fresh.items), ...before.items.slice(under)],
    next: before.next && { head: fresh.next.head, at: before.next.at },
  }
}

/**
 * Where a Branch's older versions go on when a list of its own versions does not say. It ends
 * above the version it was forked from; `elsewhere` tells the versions known to be another Branch's.
 */
export function olderThan(items: readonly CommitInfo[], forkedFrom: string | null, elsewhere: (id: string) => boolean): string | null {
  const parent = items.at(-1)?.parent ?? null
  return parent === null || parent === forkedFrom || elsewhere(parent) ? null : parent
}
