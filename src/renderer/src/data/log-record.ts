// The records of the LayerFS Log: of what kind each is, how far back they are looked at and in which
// order, and the record itself. The Host tells kinds apart by the first part of an operation's name;
// those it has no word for are picked from what it calls `other`.
import type { JournalRow } from '@shared/connect-data'

import { type ActivityEntry, entryMatches } from '@/data/activity'
import type { Log } from '@/data/log'

export const LOG_KINDS = ['project', 'session', 'commit', 'branch', 'workspace', 'file', 'sandbox', 'terminal', 'system', 'other'] as const
export type LogKind = (typeof LOG_KINDS)[number]
export const KIND_WORDS: Readonly<Record<LogKind, string>> = { project: 'Project', session: 'Session', commit: 'Commit', branch: 'Branch', workspace: 'Workspace', file: 'File', sandbox: 'Sandbox', terminal: 'Terminal', system: 'System', other: 'Other' }
const isKind = (word: string): word is LogKind => (LOG_KINDS as readonly string[]).includes(word)

/** Kinds the Host calls `other`, by how their operations begin. */
const WITHIN_OTHER: readonly (readonly [LogKind, RegExp])[] = [
  ['session', /^(?:session|conversation)\./i],
  ['terminal', /^(?:terminal|shell)\./i],
  ['system', /^(?:system|coverage|migration)\./i],
]

export function kindOf({ operation, category }: Pick<JournalRow, 'operation' | 'category'>): LogKind {
  return WITHIN_OTHER.find(([, begins]) => begins.test(operation))?.[0] ?? (isKind(category) ? category : 'other')
}

/** What the Host is asked for; the page picks from it. */
export const askedKind = (kind: LogKind | 'all'): string | undefined =>
  kind === 'all' ? undefined : WITHIN_OTHER.some(([within]) => within === kind) ? 'other' : kind

const DAY = 864e5
const SPAN = { '24h': DAY, '7d': 7 * DAY, '30d': 30 * DAY } as const
export type LogSpan = 'all' | keyof typeof SPAN
/** When a span begins; null for one that takes in everything. */
export const startOf = (span: LogSpan, now: number): number | null => (span === 'all' ? null : now - SPAN[span])

/** Everything since then was read. The newest come first and those without a time last, so the last one that was read tells. */
export function reachesBack({ items, next, cutShort }: Pick<Log<JournalRow, unknown>, 'items' | 'next' | 'cutShort'>, since: number | null): boolean {
  if (next === null && !cutShort) return true
  const last = items.at(-1)
  if (since === null || !last) return false
  const at = last.timestamp ?? last.startedAt
  return at === null || at < since
}

export type LogOrder = 'newest' | 'oldest'
/** Given the newest first. What has no time stands last either way. */
export function inOrder(entries: readonly ActivityEntry[], order: LogOrder): readonly ActivityEntry[] {
  if (order === 'newest') return entries
  return [...entries.filter((entry) => entry.at !== null).reverse(), ...entries.filter((entry) => entry.at === null)]
}

/** What is shown of a record: these fields and no others. What else a Host puts into one may hold arguments. */
const SHOWN = [
  'id', 'operationId', 'operation', 'category', 'sessionId', 'agentTitle', 'turnId', 'toolCallId', 'agentId', 'parentAgentId', 'caller', 'origin', 'cause', 'source',
  'project', 'projectKey', 'branch', 'workspace', 'outcome', 'status', 'errorCode', 'errorMessage', 'commitId', 'changedFiles',
  'timestamp', 'startedAt', 'finishedAt', 'duration', 'attributionType', 'evidence', 'reconciled', 'manualBinding',
] as const satisfies readonly (keyof JournalRow)[]
export const recordOf = (row: JournalRow): Partial<JournalRow> => Object.fromEntries(SHOWN.flatMap((field) => (row[field] === undefined ? [] : [[field, row[field]]])))

/** Whether an entry, or the record it was made of, holds what was typed into the search field (already in lower case). */
export function recordMatches(entry: ActivityEntry, needle: string): boolean {
  if (entryMatches(entry, needle)) return true
  const { record } = entry
  return !!record && [record.operationId, record.cause, record.origin, record.caller, record.source, record.outcome, record.status].filter(Boolean).join(' ').toLowerCase().includes(needle)
}
