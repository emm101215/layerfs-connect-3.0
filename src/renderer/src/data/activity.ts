// What LayerFS was asked to do, one entry per recorded operation, and how a log groups them.
import type { AttributionType, ConnectSource } from '@shared/connect-contracts'
import type { JournalRow } from '@shared/connect-data'

export interface ActivityEntry {
  key: string
  at: number | null
  sessionId: string | null
  sessionTitle: string | null
  agent: string | null
  turnId: string | null
  toolCallId: string | null
  /** The name LayerFS recorded, or the command for a CLI call. */
  operation: string
  /** What to call it, for a step that is not a LayerFS operation. */
  title?: string
  project: string | null
  branch: string | null
  workspace: string | null
  outcome: string
  errorCode: string | null
  errorMessage: string | null
  commitId: string | null
  attribution: { type: AttributionType; source: ConnectSource; evidence: string[] }
  duration: number | null
  paths: string[]
  /** A CLI call's arguments, as the Host redacted them. */
  argv?: string[]
  exitCode: number | null
  /** Why the outcome could not be confirmed. */
  note?: string
  /** The journal's own row, for one that comes from there. */
  record?: JournalRow
}

/** The project an entry is about; null when it names none, or several. */
export const projectOf = ({ project }: ActivityEntry): string | null => (project?.includes(', ') ? null : project)

export interface EntryGroup {
  key: string
  entries: ActivityEntry[]
}

const dayKey = (at: number) => {
  const d = new Date(at)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** Runs of entries on the same local day, in the order given; entries without a time come under ''. */
export function byDay(entries: readonly ActivityEntry[]): EntryGroup[] {
  const groups: EntryGroup[] = []
  for (const entry of entries) {
    const key = entry.at === null ? '' : dayKey(entry.at)
    const last = groups.at(-1)
    if (last?.key === key) last.entries.push(entry)
    else groups.push({ key, entries: [entry] })
  }
  return groups
}

/** One group per Session, the one with the newest entry first; entries without a Session come under ''. */
export function bySession(entries: readonly ActivityEntry[]): EntryGroup[] {
  const groups = new Map<string, EntryGroup>()
  for (const entry of entries) {
    const key = entry.sessionId ?? ''
    const group = groups.get(key)
    if (group) group.entries.push(entry)
    else groups.set(key, { key, entries: [entry] })
  }
  return [...groups.values()]
}

/** Whether an entry holds what was typed into the search field (already in lower case). */
export const entryMatches = (e: ActivityEntry, needle: string): boolean =>
  !needle || [
    e.sessionId, e.sessionTitle, e.agent, e.turnId, e.toolCallId, e.operation, e.title, e.project, e.branch, e.workspace,
    e.commitId, e.errorCode, e.errorMessage, ...e.paths, ...(e.argv ?? []),
  ].filter(Boolean).join(' ').toLowerCase().includes(needle)
