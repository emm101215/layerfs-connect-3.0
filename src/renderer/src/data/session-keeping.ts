// What can be done to keep a Session's record on its Branch, and what is in the way of it. Only the
// installation that wrote the record writes it, and a save nobody knows the result of is not sent a
// second time: what is offered then is to look whether it went through.
import { refusalOfLayerfs } from '@/data/layerfs-missing'
import type { KeepAction, SessionPersistence } from '@/host/client'

interface Kept {
  persistence: SessionPersistence | undefined
  /** The Session's record says that it was imported. */
  imported: boolean
  /** The Host is away. */
  away: boolean
  /** Why LayerFS could not be asked the last time; null when it answered. */
  layerfs: Error | null
}

/** What is in the way of both, in words to be translated. What does not change by itself goes first. */
function inTheWayOfBoth({ persistence, imported, away, layerfs }: Kept): string | null {
  if (away) return 'The Connect host is offline'
  if (!persistence) return 'How its record is kept was not read.'
  if (persistence.readOnly ?? imported) return 'This is an imported copy, which can only be read here.'
  if (persistence.state === 'conflict') return 'Its Session Branch belongs to another installation.'
  if (!persistence.portable) return 'Only Sessions attached to a project can be saved to a Session branch.'
  return refusalOfLayerfs(layerfs) ?? (persistence.state === 'saving' ? 'It is being saved.' : null)
}

/** Why each of the two cannot be done now; null when it can. */
export function inTheWay(kept: Kept): Record<KeepAction, string | null> {
  const both = inTheWayOfBoth(kept)
  return { save: both ?? (kept.persistence?.state === 'save-unknown' ? 'It is not known whether the last save went through. Reconcile it first.' : null), reconcile: both }
}
