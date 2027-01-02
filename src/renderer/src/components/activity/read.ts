// Reads what LayerFS was asked to do from the two places it is recorded: the Sessions' operation
// journals, and the Host's own record of the LayerFS CLI calls it made.
import { classifyAttribution, type ConnectSource } from '@shared/connect-contracts'
import type { JournalRow } from '@shared/connect-data'
import type { TracePage, TraceRecord } from '@shared/host-api'

import { journalAttribution, shortRef } from '@/components/shared/attribution-utils'
import type { ActivityEntry } from '@/data/activity'
import type { LogSource } from '@/data/log'
import { host, type CliActivityAction, type CliActivityInvocation } from '@/host/client'
import { t } from '@/i18n'
import { madeOnce } from '@/lib/made-once'

/** `imported`: the Session it is in came from another installation (journalAttribution). */
export function journalEntry(row: JournalRow, imported = false): ActivityEntry {
  return {
    key: `journal:${row.sessionId}:${row.id}`,
    at: row.timestamp ?? row.startedAt,
    sessionId: row.sessionId || null,
    sessionTitle: row.agentTitle ?? null,
    agent: row.agentId || null,
    turnId: row.turnId,
    toolCallId: row.toolCallId,
    operation: row.operation,
    project: row.projectKey || row.project || null,
    branch: row.branch,
    workspace: row.workspace,
    outcome: row.outcome || 'unknown',
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    commitId: row.commitId,
    attribution: journalAttribution(row, imported),
    duration: row.duration,
    exitCode: null,
    paths: row.changedFiles,
    record: row,
  }
}

/** The rows of a journal as entries of a log. */
export const ownEntry = madeOnce((row: JournalRow) => journalEntry(row))
export const importedEntry = madeOnce((row: JournalRow) => journalEntry(row, true))
/** The same for the rows of many Sessions, of which some are `imported`. */
export const entryAmong = (imported: ReadonlySet<string>) => (row: JournalRow): ActivityEntry => (imported.has(row.sessionId) ? importedEntry : ownEntry)(row)

function errorWords(item: unknown): string | null {
  if (typeof item === 'string') return item.trim() || null
  if (!item || typeof item !== 'object') return item == null ? null : String(item)
  const { sessionId, code, message } = item as { sessionId?: unknown; code?: unknown; message?: unknown }
  const session = typeof sessionId === 'string' && sessionId ? shortRef(sessionId, 8) : null
  const what = typeof code === 'string' && code ? code : typeof message === 'string' && message ? message : null
  return [session, what].filter(Boolean).join(': ') || null
}

interface JournalQuery {
  session?: string
  project?: string
  limit: number
  outcome?: string
  caller?: string
  category?: string
}

/** The journals of the Sessions that are asked for. Each page is asked for with the same question, and with the place as the page before gave it. */
export const journalLog = (query: JournalQuery): LogSource<JournalRow, { errors: string[] }> => ({
  key: `journal:${JSON.stringify(query)}`,
  idOf: (row) => `${row.sessionId}:${row.id}`,
  read: async (after) => {
    const { items, total, next, errors } = await host.journal({ ...query, after })
    return { items, total, next, facts: { errors: (errors as unknown[]).map(errorWords).filter((words): words is string => !!words) } }
  },
})

const TRACE_PAGE = 300
/** What a Session did step by step, the last step first. */
export const traceLog = (session: string): LogSource<TraceRecord, Pick<TracePage, 'agent' | 'kind' | 'agents'>> => ({
  key: `trace:${session}`,
  idOf: (record) => record.id,
  read: async (before) => {
    const { records, from, total, agent, kind, agents } = await host.sessionTrace(session, { limit: TRACE_PAGE, ...(before !== null && { before: Number(before) }) })
    return { items: records.toReversed(), next: from > 0 ? String(from) : null, total, facts: { agent, kind, agents } }
  },
})

async function poolMap<T, R>(list: readonly T[], concurrency: number, run: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(list.length)
  let cursor = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (cursor < list.length) {
        const index = cursor++
        try {
          results[index] = { status: 'fulfilled', value: await run(list[index]) }
        } catch (reason) {
          results[index] = { status: 'rejected', reason }
        }
      }
    }),
  )
  return results
}

/** An action, and the LayerFS CLI calls it made. */
export interface CliStep {
  action: CliActivityAction
  calls: CliActivityInvocation[]
  /** Why its calls are not all here, in a few words. */
  missing: string | null
}

const CALL_PAGES = 10
async function callsOf(action: CliActivityAction): Promise<CliStep> {
  const calls: CliActivityInvocation[] = []
  let after: string | undefined
  for (let page = 0; page < CALL_PAGES; page++) {
    const { items, next } = await host.cliActivityInvocations(action.id, 100, after)
    calls.push(...items)
    if (!next) return { action, calls, missing: null }
    after = next
  }
  return { action, calls, missing: t('only its first {n} calls were read', { n: calls.length }) }
}

/** An action that ended makes no more calls: they are read once, until there is another number of them. */
const ended = new Map<string, { action: string; step: Promise<CliStep> }>()
const ENDED_KEPT = 2000
function stepOf(action: CliActivityAction): Promise<CliStep> {
  if (action.status === 'running') return callsOf(action)
  const now = JSON.stringify([action.status, action.invocationCount, action.outcome])
  const known = ended.get(action.id)
  if (known?.action === now) return known.step
  const step = callsOf(action)
  ended.set(action.id, { action: now, step })
  if (ended.size > ENDED_KEPT) ended.delete(ended.keys().next().value!)
  step.catch(() => ended.delete(action.id))
  return step
}

function cliOutcome(status: string | undefined, fallback: string): string {
  if (!status) return fallback
  if (status === 'interrupted') return 'unknown'
  if (status === 'queued') return 'running'
  return status
}

function cliAttribution(sessionId: string | null, toolCallId: string | null, commitId: string | null, source: ConnectSource, extra: string[]) {
  const type = classifyAttribution({ sessionId, toolCallId, commitId, source })
  const evidence = [
    type === 'direct'
      ? t('Session, tool call and Commit id were recorded together on this CLI invocation.')
      : type === 'reconciled'
        ? t('Linked through LayerFS call-log reconciliation.')
        : type === 'manual'
          ? t('Explicit user binding.')
          : type === 'imported'
            ? t('Recorded on an imported or legacy session.')
            : t('CLI activity does not carry a complete session + tool call + Commit link; not Direct.'),
    sessionId ? t('Session recorded: {id}', { id: sessionId }) : t('Session missing on CLI invocation'),
    toolCallId ? t('Tool call recorded: {id}', { id: toolCallId }) : t('Tool call missing on CLI invocation'),
    commitId ? t('Commit recorded: {id}', { id: commitId }) : t('Commit id not recorded on CLI invocation (see Commit output / History)'),
    ...extra,
  ]
  return { type, source, evidence }
}

function cliEntry(action: CliActivityAction, inv: CliActivityInvocation | null, note?: string): ActivityEntry {
  const sessionId = inv?.sessionId ?? action.sessionId ?? null
  const toolCallId = inv?.toolCallId ?? action.toolCallId ?? null
  const commitId = inv?.commitId ?? action.commitId ?? null
  const source: ConnectSource = action.caller === 'agent' || action.origin === 'agent' ? 'local-agent' : 'layerfs-connect'
  const fallback = action.outcome ?? action.status ?? 'unknown'
  const argv = inv?.argv
  return {
    key: `cli:${action.id}:${inv?.id ?? 'action'}`,
    at: inv?.at ?? action.at ?? null,
    sessionId,
    sessionTitle: null,
    agent: inv?.agentId ?? action.agentId ?? null,
    turnId: inv?.turnId ?? action.turnId ?? null,
    toolCallId,
    operation: argv?.length ? argv.slice(0, 3).join(' ') : action.name || action.label,
    project: inv?.project ?? (action.projects?.length ? action.projects.join(', ') : action.target && action.target.includes('/') ? action.target : null),
    branch: inv?.branch ?? action.branch ?? null,
    workspace: inv?.workspace ?? action.workspace ?? null,
    outcome: inv ? cliOutcome(inv.status, fallback) : fallback,
    errorCode: inv?.code ?? action.errorCode ?? null,
    errorMessage: inv?.message ?? null,
    commitId,
    attribution: cliAttribution(sessionId, toolCallId, commitId, source, [t('CLI action: {name}', { name: action.name }), ...(note ? [note] : [])]),
    duration: inv?.durationMs ?? (inv?.started && inv?.ended ? Math.max(0, inv.ended - inv.started) : null),
    paths: [],
    argv,
    exitCode: typeof inv?.exit_code === 'number' ? inv.exit_code : null,
    note,
  }
}

const ACTIONS = 40
/** A project's actions are picked from among all of them, this many at a time, and this many times for each page that is asked for. */
const LOOKED_THROUGH = 100
const LOOKS = 5

/** The LayerFS CLI calls of every project, or of one, by the actions that made them. */
export const cliLog = (project: string | undefined, origin: string): LogSource<CliStep, { warning: string | null }> => ({
  key: `cli:${JSON.stringify([project, origin])}`,
  idOf: ({ action }) => action.id,
  read: async (before) => {
    const found: CliActivityAction[] = []
    let next: string | null = before, since: number | null = null, warning: string | null = null
    // The newest page is looked for again and again: one look each time.
    for (let look = 0; look < (before === null || !project ? 1 : LOOKS); look++) {
      const page = await host.cliActivity({ origin, status: 'all', search: '', limit: project ? LOOKED_THROUGH : ACTIONS, before: next })
      found.push(...page.items.filter((action) => !project || action.target === project || action.projects?.includes(project)))
      ;[next, since, warning] = [page.next, page.items.at(-1)?.at ?? since, page.warning]
      if (next === null || found.length >= ACTIONS) break
    }
    const settled = await poolMap(found, 4, stepOf)
    const items = settled.map((result, i): CliStep => (result.status === 'fulfilled' ? { ...result.value, action: found[i] } : { action: found[i], calls: [], missing: result.reason instanceof Error ? result.reason.message : String(result.reason) }))
    return { items, next, total: null, since, facts: { warning } }
  },
})

/** What could not be read of the calls, each in a few words. */
export const cliErrors = (steps: readonly CliStep[]): string[] => steps.flatMap(({ action, missing }) => (missing ? [`${action.label}: ${missing}`] : []))

const entriesOf = madeOnce(({ action, calls, missing }: CliStep): ActivityEntry[] => {
  if (calls.length > 0) return calls.map((call) => cliEntry(action, call))
  if (missing) return [cliEntry(action, null, t('Invocation list could not be read; showing action-level facts only (outcome kept unconfirmed when invocations are missing).'))]
  if (action.invocationCount && action.status !== 'running') return [{ ...cliEntry(action, null, t('{count} invocation(s) counted, but none were returned; outcome is Unknown.', { count: action.invocationCount })), outcome: 'unknown' }]
  return [cliEntry(action, null)]
})
export const cliEntries = (steps: readonly CliStep[]): ActivityEntry[] => steps.flatMap(entriesOf).sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
