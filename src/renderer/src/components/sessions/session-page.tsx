// A recorded Session: the versions it is linked to, then what it did, day by day. Read-only. What
// kind of Session it was is behind the header's facts button; keeping its record is in the menu, as
// far as it is this installation's to keep. A long one is read on a page at a time.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, ArrowsRotate, Database, DownloadSquare, HelpCircle, Hierarchy3, type IconType, MoreH } from '@/components/icons'
import type { SessionRecordDetail } from '@shared/session-api'
import type { JournalRow } from '@shared/connect-data'
import { projectLabel, type TracePage, type TraceRecord } from '@shared/host-api'

import { ActivityLog } from '@/components/activity/activity-log'
import { LogChanged, LogCount, LogEnd } from '@/components/activity/log-state'
import { importedEntry, journalLog, ownEntry, traceLog } from '@/components/activity/read'
import { PageHeader } from '@/components/motion/page-header'
import { AsyncBanner, BusyButton, Empty, errorCodeOf, HostNotice, LoadError, Loading } from '@/components/projects/states'
import { useStorageRefusal } from '@/components/projects/store-facts'
import { outcomeOfTrace, type SessionVersion, useSessionVersions } from '@/components/sessions/session-versions'
import { agentOf, sessionMetrics } from '@/components/sessions/session-metrics'
import { Ago } from '@/components/shared/ago'
import { Attribution, AttributionBadge } from '@/components/shared/attribution-badge'
import { CommitDiffSection } from '@/components/shared/commit-diff-view'
import { type FactItem, FactsButton } from '@/components/shared/facts-button'
import { FactLink, Line, LineFacts, LineGroup, LineName, Lines } from '@/components/shared/lines'
import { Notice } from '@/components/shared/notice'
import { OutcomeBadge } from '@/components/shared/outcome-badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import { type ActivityEntry, byDay } from '@/data/activity'
import { dayWords, shortId, when } from '@/data/format'
import type { Log } from '@/data/log'
import { inTheWay } from '@/data/session-keeping'
import { host, type KeepAction, type SessionPersistence, uncertainError } from '@/host/client'
import { useStart } from '@/host/start'
import { useHostQuery, usePoll } from '@/host/use-host'
import { type LogReader, useLog } from '@/host/use-log'
import { t, useI18n } from '@/i18n'
import { madeOnce } from '@/lib/made-once'
import { useKeptScroll } from '@/lib/use-kept'

function messageOf(value: unknown): string | null {
  if (!value) return null
  if (typeof value === 'string') return value
  if (typeof value === 'object' && 'message' in value && typeof value.message === 'string') return value.message
  return JSON.stringify(value)
}

const reasonError = (reason: unknown): Error => (reason instanceof Error ? reason : new Error(String(reason)))

/** How often a Session that is running, or being saved, is looked at. */
const FOLLOWED_MS = 5000

type Trace = Pick<TracePage, 'agent' | 'kind' | 'agents'>
const NO_ROWS: readonly JournalRow[] = []
const NO_STEPS: readonly TraceRecord[] = []

/** What was read of a trace, as the Host gives a page of it: the last step last. */
const traceOf = ({ items, before, facts }: Log<TraceRecord, Trace>): TracePage => ({ ...facts, from: before ?? 0, total: (before ?? 0) + items.length, records: items.toReversed() })

interface SessionPageProps {
  sessionId: string
  /** Its title as the page before showed it, until the record is read. */
  title?: string
  back: { label: string; onBack: () => void; carry?: string }
  onOpenProject: (project: string) => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
}

export function SessionPage({ sessionId, title, back, onOpenProject, onOpenCommit }: SessionPageProps) {
  const { t } = useI18n()
  const query = useHostQuery(async () => ({ id: sessionId, settled: await Promise.allSettled([host.session(sessionId), host.sessionPersistence(sessionId)] as const) }), [sessionId], `session:${sessionId}`)

  const answer = query.data?.id === sessionId ? query.data : undefined
  const good = answer?.settled[0].status === 'fulfilled' ? answer : undefined
  const lastGood = useRef<typeof good>(undefined)
  useEffect(() => { if (good) lastGood.current = good }, [good])
  const shown = good ?? (lastGood.current?.id === sessionId ? lastGood.current : undefined)
  const session = shown?.settled[0].status === 'fulfilled' ? shown.settled[0].value : undefined
  const kept = shown?.settled[1]
  const persistence = kept?.status === 'fulfilled' ? kept.value : undefined
  const running = session?.state === 'running'
  usePoll(query.reload, FOLLOWED_MS, running || persistence?.state === 'saving')
  const journal = useLog(journalLog({ session: sessionId, limit: 500 }), running ? FOLLOWED_MS : null)
  const trace = useLog(traceLog(sessionId), running ? FOLLOWED_MS : null)
  const failure = answer?.settled[0].status === 'rejected' ? reasonError(answer.settled[0].reason) : query.error
  const reload = () => { query.reload(); journal.again(); trace.again() }

  if (!session || [journal, trace].some(({ log, error }) => !log && !error))
    return (
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <PageHeader sticky motion={false} size="md" width="max-w-none" back={back} carry={`title:${sessionId}`} title={title ?? t('Session')} />
        <div className="mx-auto w-full min-w-0 max-w-none px-8 pt-2 pb-12 @min-[56rem]/workspace:px-12">
          {failure ? <LoadError error={failure} what={t('Session')} onRetry={reload} retrying={query.loading} /> : <Loading label={t('Reading Session…')} />}
        </div>
      </div>
    )

  const unread = (what: string, { log, error }: Pick<LogReader<unknown, unknown>, 'log' | 'error'>) => (!log && error ? `${t(what)}: ${error.message}` : null)
  const silent = journal.log?.facts.errors.length ?? 0
  return (
    <SessionBody
      session={session}
      back={back}
      trace={trace}
      journal={journal}
      persistence={persistence}
      unread={[
        unread('Trace', trace),
        unread('Operation journal', journal),
        kept?.status === 'rejected' ? `${t('Persistence')}: ${reasonError(kept.reason).message}` : null,
        silent > 0 ? t('{n} journal sources could not be read', { n: silent }) : null,
      ].filter((words): words is string => words !== null)}
      stale={failure ?? [journal, trace].find(({ log, error }) => log && error)?.error ?? undefined}
      loading={query.loading || journal.loading || trace.loading}
      onReload={reload}
      onOpenProject={onOpenProject}
      onOpenCommit={onOpenCommit}
    />
  )
}

interface SessionBodyProps {
  session: SessionRecordDetail
  back: SessionPageProps['back']
  trace: LogReader<TraceRecord, Trace>
  journal: LogReader<JournalRow, { errors: string[] }>
  persistence: SessionPersistence | undefined
  /** What could not be read, each in a few words. */
  unread: string[]
  stale: Error | undefined
  loading: boolean
  onReload: () => void
  onOpenProject: SessionPageProps['onOpenProject']
  onOpenCommit: SessionPageProps['onOpenCommit']
}

function SessionBody({ session, back, trace: steps, journal, persistence, unread, stale, loading, onReload, onOpenProject, onOpenCommit }: SessionBodyProps) {
  const { t, locale } = useI18n()
  const { away } = useStart()
  const project = session.project ?? session.scenario?.project ?? null
  const trace = useMemo(() => steps.log ? traceOf(steps.log) : undefined, [steps.log?.items, steps.log?.before, steps.log?.facts])
  const rows = journal.log?.items ?? NO_ROWS
  const { versions, error: linksError, failures } = useSessionVersions(session, project, trace?.records ?? NO_STEPS, rows)
  const why = inTheWay({ persistence, imported: !!session.imported, away, layerfs: useStorageRefusal() })
  const [keeping, setKeeping] = useState<KeepAction | null>(null)
  const [refused, setRefused] = useState<{ action: KeepAction; error: Error; uncertain: boolean } | null>(null)
  const keep = async (action: KeepAction) => {
    if (keeping || why[action]) return
    setKeeping(action)
    setRefused(null)
    try {
      await host.sessionPersistenceAction(session.id, action)
    } catch (reason) {
      setRefused({ action, error: reasonError(reason), uncertain: uncertainError(reason) })
    } finally {
      setKeeping(null)
      onReload()
    }
  }
  // How the record is kept says the same already, and what can be done about it.
  const said = !!refused && (persistence?.state === 'save-unknown' ? refused.uncertain : persistence?.state === 'conflict' && errorCodeOf(refused.error) === 'SessionOwnership')
  // A Session without an operation journal still has its trace.
  const shown = rows.length > 0 ? journal : steps
  const days = useMemo(() => byDay(rows.length > 0 ? rows.map(session.imported ? importedEntry : ownEntry) : (steps.log?.items ?? []).map(traceEntry)), [rows, steps.log?.items, session.imported, locale])
  const openVersion = (owner: string | null, branch: string | null, id: string | null) => {
    const target = owner ?? project
    return target && id ? () => onOpenCommit(target, branch ?? undefined, id) : null
  }
  const branch = session.workspace?.branch
  const scroller = useKeptScroll(`session:${session.id}`)

  return (
    <div {...scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <PageHeader
        sticky
        motion={false}
        size="md"
        width="max-w-none"
        back={back}
        carry={`title:${session.id}`}
        title={session.title || t('Untitled session')}
        badges={
          <>
            {project && <button type="button" title={project} onClick={() => onOpenProject(project)} className="rounded-md text-base text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{projectLabel(project)}</button>}
            {branch && <span className="text-base text-muted-foreground">{branch}</span>}
            {(session.state === 'running' || session.state === 'error') && <OutcomeBadge outcome={session.state} />}
            <LogCount log={shown.log} />
          </>
        }
        actions={
          <>
            <FactsButton label={t('Session facts')} facts={factsOf(session, trace, persistence)} />
            <SessionMenu why={why} keeping={keeping} loading={loading} onKeep={keep} onReload={() => { setRefused(null); onReload() }} />
          </>
        }
      />
      <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-12 px-8 pt-2 pb-12 @min-[56rem]/workspace:px-12">
        <div className="flex flex-col gap-4 empty:hidden">
          <HostNotice shown />
          {stale && <AsyncBanner kind="stale" detail={stale.message} />}
          <LogChanged reader={shown} />
          {(unread.length > 0 || linksError || failures > 0) && (
            <AsyncBanner kind="partial" detail={[...unread.slice(0, 2), linksError?.message, failures > 0 ? t('{n} Commit version-link lookups failed; attribution falls back to session journal/trace evidence.', { n: failures }) : null].filter(Boolean).join(' · ')} />
          )}
          {troublesOf(session, trace, persistence).map(({ title: what, text, unsure, ...look }) => (
            <Notice key={what} {...look} title={what} actions={unsure && !why.reconcile && <BusyButton variant="outline" size="sm" className="text-foreground" busy={keeping !== null} onClick={() => void keep('reconcile')}>{t(keeping ? 'Reconciling…' : 'Reconcile')}</BusyButton>}>{text}</Notice>
          ))}
          {refused && !said && (
            <LoadError
              error={refused.error}
              what={t('Session persistence')}
              title={refused.uncertain ? t('Persistence result is unknown') : t('Persistence action failed')}
              uncertain={refused.uncertain}
              mutation
              onRetry={refused.uncertain || why[refused.action] ? undefined : () => void keep(refused.action)}
            />
          )}
        </div>
        {versions.length > 0 && (
          <Lines>
            <LineGroup heading={t('Versions')} label={t('Session Commits')}>
              {versions.map((v) => <VersionLine key={v.id} version={v} sessionId={session.id} project={project} onOpen={openVersion(v.project, v.branch, v.id)} />)}
            </LineGroup>
          </Lines>
        )}
        {days.length > 0 && (
          <ActivityLog
            groups={days}
            heading={(day) => dayWords(day.entries[0].at)}
            time="clock"
            branch={branch ?? null}
            hide={{ project: true, session: true }}
            openVersion={(entry) => openVersion(entry.project, entry.branch, entry.commitId)}
          />
        )}
        <LogEnd reader={shown} />
        {versions.length === 0 && days.length === 0 && <Empty icon={Hierarchy3} title={t('No Session operations or trace steps have been recorded yet.')} />}
      </div>
    </div>
  )
}

/** A trace step as a log entry: what a Session without an operation journal still tells. */
const traceEntry = madeOnce((record: TraceRecord): ActivityEntry => ({
  key: `trace:${record.id}`,
  at: record.start,
  sessionId: null,
  sessionTitle: null,
  agent: null,
  turnId: `turn-${record.turn}`,
  toolCallId: null,
  operation: record.tool ?? record.kind,
  title: record.title,
  project: null,
  branch: null,
  workspace: null,
  outcome: outcomeOfTrace(record.status),
  errorCode: null,
  errorMessage: record.error ?? null,
  commitId: null,
  attribution: { type: 'unknown', source: 'layerfs-connect', evidence: [] },
  duration: record.ms ?? null,
  paths: [],
  exitCode: null,
}))

const RELATION: Record<NonNullable<SessionVersion['relation']>, string | null> = {
  created: null,
  referenced: 'Referenced',
  reported: 'Reported link',
  'workspace-head': 'Workspace head',
}

interface VersionLineProps {
  version: SessionVersion
  sessionId: string
  project: string | null
  onOpen: (() => void) | null
}

/** A version: its id, and how it is linked. A link that is not plainly "made here" says what it is. */
function VersionLine({ version: v, sessionId, project, onOpen }: VersionLineProps) {
  const { t } = useI18n()
  const relation = v.relation && RELATION[v.relation]
  const elsewhere = v.producerSessionId && v.producerSessionId !== sessionId ? v.producerSessionId : null
  const owner = v.project ?? project
  return (
    <Line
      id={`${sessionId}:${v.id}`}
      columns="grid-cols-[minmax(0,1fr)_minmax(0,11rem)_6rem]"
      inset="col-span-3"
      details={
        <>
          <LineFacts
            facts={[
              { label: t('Commit'), value: onOpen ? <FactLink mono title={t('Open in History')} onClick={onOpen}>{v.id}</FactLink> : <code>{v.id}</code> },
              { label: t('Branch'), value: v.branch },
              { label: t('Operations'), value: v.methods.length > 0 && <code>{v.methods.join(', ')}</code> },
              { label: t('Tool call'), value: v.toolCallId && <code>{v.toolCallId}</code> },
              { label: t('Workspace'), value: v.workspace && <code>{v.workspace}</code> },
              { label: t('Other producer'), value: elsewhere && <code>{elsewhere}</code> },
              { label: t('Attribution type'), value: <Attribution attribution={v.attribution} versionId={v.id} /> },
            ]}
          />
          {v.branch && owner && <CommitDiffSection project={owner} branch={v.branch} commitId={v.id} />}
        </>
      }
    >
      <span className="flex min-w-0 items-center gap-4">
        <LineName className="font-mono text-sm" title={v.id}>{shortId(v.id)}</LineName>
        {relation && <span className="truncate text-sm text-muted-foreground">{t(relation)}</span>}
        {v.outcome !== null && v.outcome !== 'success' && <OutcomeBadge outcome={v.outcome} errorCode={v.errorCode} />}
      </span>
      <AttributionBadge type={v.attribution.type} source={v.attribution.source} evidence={v.attribution.evidence} compact />
      <span className="truncate text-right text-sm text-muted-foreground tabular-nums" title={when(v.at)}>{v.at ? <Ago at={v.at} /> : ''}</span>
    </Line>
  )
}

interface SessionMenuProps {
  /** Why each action cannot be done; null when it can. */
  why: Record<KeepAction, string | null>
  keeping: KeepAction | null
  loading: boolean
  onKeep: (action: KeepAction) => void
  onReload: () => void
}

function SessionMenu({ why, keeping, loading, onKeep, onReload }: SessionMenuProps) {
  const { t } = useI18n()
  const reason = useId()
  const words = why.save ?? why.reconcile
  const label = t(keeping === 'save' ? 'Saving…' : keeping ? 'Reconciling…' : 'More actions')
  const item = (action: KeepAction) => ({ disabled: keeping !== null || why[action] !== null, 'aria-describedby': why[action] ? reason : undefined, onSelect: () => onKeep(action) })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={label} title={label}>{keeping ? <Spinner aria-hidden="true" className="motion-reduce:animate-none" /> : <MoreH aria-hidden="true" />}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuItem {...item('save')}><DownloadSquare aria-hidden="true" />{t('Save now')}</DropdownMenuItem>
          <DropdownMenuItem {...item('reconcile')}><Database aria-hidden="true" />{t('Reconcile')}</DropdownMenuItem>
          {words && !keeping && <DropdownMenuLabel id={reason} className="leading-6 font-normal">{t(words)}</DropdownMenuLabel>}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={loading} onSelect={onReload}><ArrowsRotate aria-hidden="true" />{t('Refresh')}</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const KEPT: Record<string, string> = {
  saved: 'Saved',
  saving: 'Saving',
  conflict: 'Ownership conflict',
  'save-unknown': 'Save result unknown',
  failed: 'Save failed',
}
const keptWords = (state: string) => t(KEPT[state] ?? 'Local changes pending')

const LOCAL_ONLY: Record<string, string> = {
  simulation: 'Simulation Session (local record only)',
  scenario: 'Scenario Session before project binding',
  'no-project': 'Session is not attached to a project',
}

function factsOf(session: SessionRecordDetail, trace: TracePage | undefined, persistence: SessionPersistence | undefined): FactItem[] {
  const { turns, toolCalls, turnsSource, toolCallsSource } = sessionMetrics(session, trace)
  // Counted in the steps that were read, while there are more: none there says nothing.
  const counted = (n: number, source: string) => (source === 'trace-window' ? n > 0 && t('at least {n}', { n }) : String(n))
  const copy = persistence?.readOnly ?? !!session.imported
  const lastStep = trace?.records.findLast((row) => row.start !== null)
  const ended = lastStep?.start != null ? lastStep.start + (lastStep.ms ?? 0) : session.updated
  const kept = persistence && (persistence.local_only ? t(LOCAL_ONLY[persistence.local_only] ?? persistence.local_only) : copy ? t('Read-only copy') : keptWords(persistence.state))
  const facts: { label: string; value: FactItem['value'] | false | undefined }[] = [
    { label: t('Agent'), value: agentOf(session, trace) ?? t('Unknown') },
    { label: t('Started'), value: when(session.created) },
    { label: t('Ended'), value: session.state === 'running' ? t('Running (not ended)') : when(ended) },
    { label: t('Turns'), value: counted(turns, turnsSource) },
    { label: t('Tool calls'), value: counted(toolCalls, toolCallsSource) },
    { label: t('Workspace'), value: session.workspace?.path ? <code>{session.workspace.path}</code> : session.workspace?.sandbox },
    { label: t('Persistence'), value: kept && persistence && `${kept} · ${persistence.saved_through} / ${persistence.last_seq}` },
    { label: t('Session Branch'), value: persistence?.branch ?? persistence?.store?.branch },
    { label: 'id', value: <code>{session.id}</code> },
  ]
  return facts.filter((fact): fact is FactItem => Boolean(fact.value))
}

interface Trouble {
  tone: 'warning' | 'danger'
  icon: IconType
  title: string
  text?: string
  /** A save nobody knows the result of: it can be looked at whether it went through. */
  unsure?: boolean
}

/** What went wrong in the Session or in keeping its record; a Session that ended well has none. */
function troublesOf(session: SessionRecordDetail, trace: TracePage | undefined, persistence: SessionPersistence | undefined): Trouble[] {
  const failed = (trace?.records ?? []).filter((row) => row.status === 'failed' && row.error)
  const kept = persistence && messageOf(persistence.error ?? persistence.conflict)
  const troubles: (Trouble | false | '' | null | undefined)[] = [
    session.recovery.required && { tone: 'warning', icon: AlertTriangle, title: t('Recovery required') },
    session.error && { tone: 'danger', icon: AlertCircle, title: t('Session error'), text: session.error },
    session.workspace?.error && { tone: 'danger', icon: AlertCircle, title: t('Workspace error'), text: session.workspace.error },
    failed.length > 0 && { tone: 'danger', icon: AlertCircle, title: t('{n} failed trace steps in loaded trace', { n: failed.length }), text: failed.slice(-4).reverse().map((row) => `${row.tool ?? row.kind}: ${row.error}`).join('\n') },
    persistence && ['conflict', 'failed', 'save-unknown'].includes(persistence.state) && {
      tone: persistence.state === 'failed' ? 'danger' : 'warning',
      icon: persistence.state === 'save-unknown' ? HelpCircle : AlertTriangle,
      title: keptWords(persistence.state),
      text: kept ?? undefined,
      unsure: persistence.state === 'save-unknown',
    },
  ]
  return troubles.filter((trouble): trouble is Trouble => Boolean(trouble))
}
