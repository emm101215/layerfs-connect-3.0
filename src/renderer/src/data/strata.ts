// A Branch's history as a physical stack: its newest saved version on top, and under it
// everything that version was built on, down through each fork point to main. The timeline
// orders every version of the project, so a place on it picks a version in the stack.
import type { ForkBranch, ForkTree } from '@/data/forks'

/** A saved version, by id: a Commit, or a Layer on main. */
export type HistoryItem = { kind: 'commit' | 'layer'; id: string }

export interface Stratum extends HistoryItem {
  branch: string
  message: string
  /** Epoch ms; 0 when LayerFS did not say. */
  at: number
  /** How many files the version lists as changed; 0 when it lists none. */
  changes: number
}

export interface Strata {
  /** Newest first. */
  items: Stratum[]
  /**
   * Where it goes on with versions that were not read: the Branch to read on, and how many of
   * `items` lie above that place. Any below it were read by their id alone, and do not touch
   * those above. Null when the stack is whole.
   */
  unread: { branch: string; at: number } | null
}

/** A Branch's own versions, newest first; main's are its Layers. */
function ownOf(tree: ForkTree, branch: ForkBranch): Stratum[] {
  const layers = branch.parent ? [] : tree.layers.map((l) => ({ ...l, kind: 'layer' as const }))
  return [...layers, ...branch.commits.map((c) => ({ ...c, kind: 'commit' as const }))]
    .sort((a, b) => b.order - a.order)
    .map(({ kind, id, message, at, changes }) => ({ kind, id, branch: branch.name, message, at, changes: changes.length }))
}

export function strataOf(tree: ForkTree, name: string): Strata {
  const branch = tree.branches.get(name)
  if (!branch) throw new Error(`Branch ${name} is not in this history`)
  const own = ownOf(tree, branch)
  const oldest = tree.unread.get(name)
  if (oldest !== undefined) return { items: own, unread: { branch: name, at: own.findIndex((s) => s.id === oldest) + 1 } }
  const forkId = branch.forkedFrom?.id
  if (!branch.parent || !forkId) return { items: own, unread: null }
  const { items, unread } = strataOf(tree, branch.parent)
  const from = items.findIndex((s) => s.id === forkId)
  if (from < 0) return { items: own, unread: unread && { ...unread, at: own.length } }
  return { items: [...own, ...items.slice(from)], unread: unread && { ...unread, at: own.length + Math.max(1, unread.at - from) } }
}

export interface TimelineEvent extends HistoryItem {
  branch: string
  at: number
}

/** Every Layer and Commit, oldest first: an event's place in this list is its place on the timeline. */
export function timelineOf(tree: ForkTree): TimelineEvent[] {
  const layers = tree.layers.map((l) => ({ kind: 'layer' as const, id: l.id, branch: 'main', at: l.at, order: l.order }))
  const commits = [...tree.branches.values()].flatMap((b) => b.commits).map((c) => ({ kind: 'commit' as const, id: c.id, branch: c.branch, at: c.at, order: c.order }))
  // Each list is newest first; turned round, versions with the same place keep the order they were saved in.
  return [...commits, ...layers].reverse().sort((a, b) => a.order - b.order).map(({ kind, id, branch, at }) => ({ kind, id, branch, at }))
}

const placeOf = (order: ReadonlyMap<string, number>, id: string): number => {
  const place = order.get(id)
  if (place === undefined) throw new Error(`Version ${id} is not on the timeline`)
  return place
}

/** A place in the stack (0 is the newest version, 1.5 is halfway to the third) as a place on the timeline. */
export function placeAt(items: readonly Stratum[], order: ReadonlyMap<string, number>, index: number): number {
  const at = Math.min(items.length - 1, Math.max(0, index))
  const from = placeOf(order, items[Math.floor(at)].id)
  return from + (placeOf(order, items[Math.ceil(at)].id) - from) * (at - Math.floor(at))
}

/** The other way round: where in the stack a place on the timeline falls, held to the stack's ends. */
export function indexAt(items: readonly Stratum[], order: ReadonlyMap<string, number>, place: number): number {
  const older = items.findIndex((s) => placeOf(order, s.id) <= place)
  if (older < 0) return items.length - 1
  if (older === 0) return 0
  const newer = placeOf(order, items[older - 1].id)
  return older - (place - placeOf(order, items[older].id)) / (newer - placeOf(order, items[older].id))
}

/**
 * Where to stand in a new stack so that nothing on screen moves: the version nearest to `index`
 * that both stacks hold keeps its distance. Null when they share none.
 */
export function carryIndex(before: readonly Stratum[], after: readonly Stratum[], index: number): number | null {
  const at = new Map(after.map((s, i) => [s.id, i]))
  let best: { gap: number; to: number } | null = null
  before.forEach((s, i) => {
    const there = at.get(s.id)
    if (there === undefined || (best && Math.abs(i - index) >= Math.abs(best.gap))) return
    best = { gap: i - index, to: there }
  })
  const found = best as { gap: number; to: number } | null
  return found && Math.min(after.length - 1, Math.max(0, found.to - found.gap))
}

/** Plates in the tallest stack; the count under each one gives the real number. */
const MAX_PLATES = 16

/** How tall a stack stands beside the tallest one: never more plates than versions, and at least one. */
export const platesFor = (versions: number, most: number) =>
  versions === 0 ? 0 : Math.max(1, Math.min(versions, Math.round(MAX_PLATES * Math.sqrt(versions / most))))

/** The room each name has beside a column of plates, and the least gap between two plates. */
export const NAME_ROW = 64
const PLATE_GAP = 20

/** A column of plates as thick as given: each face's centre from the top, and the whole height. Names sit at their plate's middle and never overlap. */
export function columnOf(depths: readonly number[], edge: number): { tops: number[]; height: number } {
  const tops: number[] = []
  let y = edge / 2 + 8
  depths.forEach((depth, i) => {
    if (i > 0) y += depths[i - 1] + Math.max(PLATE_GAP, NAME_ROW - (depths[i - 1] + depth) / 2)
    tops.push(y)
  })
  return { tops, height: y + (depths.at(-1) ?? 0) + edge / 2 + 8 }
}
