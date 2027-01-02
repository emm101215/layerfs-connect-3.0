// What a Store's row says about its status, and what it leaves open. A status that was refused,
// or whose machine did not answer, says nothing: not that nobody has the Store open, nor that it
// can be written to.
import type { StoreRow } from '@shared/host-api'

type Status = Pick<StoreRow, 'state' | 'holders' | 'refusal' | 'down'>

/** How many processes have it open; null when that was not observed. None counts only from a status that was read. */
export function holdersOf({ holders, refusal, down }: Status): number | null {
  if (typeof holders !== 'number' || !Number.isSafeInteger(holders) || holders < 0) return null
  return holders === 0 && (refusal || down) ? null : holders
}

/** An operation has it, by its state or by the refusal its status met: nothing else can be started on it. */
export const isHeld = ({ state, refusal }: Status): boolean => state === 'busy' || refusal?.code === 'Busy' || refusal?.code === 'Unresolved'

/** Why its status is not known, in LayerFS's words; null when it was read. */
export const statusUnread = ({ refusal, down }: Status): string | null => (refusal ? `${refusal.code}: ${refusal.message}` : down)

/** Nothing runs on it, and nothing keeps it from being reached. */
const AT_REST = new Set(['idle', 'ready'])

/** Nobody has it, and that was observed. LayerFS refuses to move a Store that any process has open, so a count that was left out is not enough. */
export const isFree = (store: Status): boolean => AT_REST.has(store.state) && statusUnread(store) === null && holdersOf(store) === 0

/** What keeps a Store at rest from being pushed, in a word; null when nothing does, or its state says so already. */
export function keptBy(store: Status): string | null {
  if (isHeld(store)) return 'Busy'
  if (statusUnread(store)) return 'Status unknown'
  const holders = holdersOf(store)
  if (holders === null) return 'Use unknown'
  return holders > 0 || store.state === 'in_use' ? 'In use' : null
}
