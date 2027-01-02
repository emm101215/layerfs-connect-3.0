// LayerFS Log: every operation the Sessions recorded, by LayerFS's own names, each with its record
// inside. What it is narrowed to stands behind one menu; only a project is named beside the title,
// for that is what the page is about then, and its address says so too.
import { useMemo, useRef } from 'react'
import { projectRef } from '@shared/host-api'

import { ActivityLog } from '@/components/activity/activity-log'
import { LogChanged, LogCount, LogEnd } from '@/components/activity/log-state'
import { entryAmong, journalLog } from '@/components/activity/read'
import { DocText } from '@/components/icons'
import { PageHeader } from '@/components/motion/page-header'
import { SearchField } from '@/components/projects/history/parts'
import { AsyncBanner, Empty, HostNotice, LoadError, Loading } from '@/components/projects/states'
import { ViewMenu } from '@/components/shared/view-menu'
import { Button } from '@/components/ui/button'
import { type ActivityEntry, byDay, projectOf } from '@/data/activity'
import { dayWords } from '@/data/format'
import { askedKind, inOrder, KIND_WORDS, kindOf, LOG_KINDS, type LogKind, type LogOrder, type LogSpan, reachesBack, recordMatches, startOf } from '@/data/log-record'
import { projectChoices } from '@/data/project-choices'
import { useLog } from '@/host/use-log'
import type { ProjectCatalog } from '@/host/use-projects'
import { useImportedSessions } from '@/host/use-session-records'
import { useI18n } from '@/i18n'
import { useKept, useKeptScroll } from '@/lib/use-kept'

const KINDS = [{ value: 'all', label: 'All types' }, ...LOG_KINDS.map((kind) => ({ value: kind, label: KIND_WORDS[kind] }))]
const SPANS: { value: LogSpan; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
]
const ORDERS: { value: LogOrder; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
]
/** No project is called that. */
const EVERY_PROJECT = ''
/** How often it is looked at for what is new. */
const FOLLOWED_MS = 10_000

interface LayerFSLogPageProps {
  projects: ProjectCatalog
  /** The one it is narrowed to. */
  project?: string
  onProject: (project: string | undefined) => void
  onOpenProject: (project: string) => void
  onOpenSession: (id: string, title?: string) => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
  back?: { label: string; onBack: () => void; carry?: string }
}

export function LayerFSLogPage({ projects, project, onProject, onOpenProject, onOpenSession, onOpenCommit, back }: LayerFSLogPageProps) {
  const { t, locale } = useI18n()
  const [kind, setKind] = useKept<LogKind | 'all'>('log:kind', 'all')
  const [span, setSpan] = useKept<LogSpan>('log:span', 'all')
  const [order, setOrder] = useKept<LogOrder>('log:order', 'newest')
  const [query, setQuery] = useKept('log:query', '')
  const scroller = useKeptScroll(`log:${project ?? ''}`)

  const reader = useLog(journalLog({ project, limit: 500, category: askedKind(kind) }), FOLLOWED_MS)
  const { log, error, loading, again } = reader
  // While something else is asked for, what was read before is looked through for it: the page never goes blank in between.
  const before = useRef(log)
  if (log) before.current = log
  const read = log ?? (error ? null : before.current)
  const since = useMemo(() => startOf(span, Date.now()), [span, log])

  const imported = useImportedSessions()
  const needle = query.trim().toLowerCase()
  const days = useMemo(() => byDay(inOrder((read?.items ?? []).map(entryAmong(imported)).filter((entry) => {
    if (project && !log && entry.project !== project) return false
    if (kind !== 'all' && kindOf(entry.record!) !== kind) return false
    if (since !== null && (entry.at === null || entry.at < since)) return false
    return recordMatches(entry, needle)
  }), order)), [read, log, imported, project, kind, since, needle, order, locale])

  /** There may be records of projects that were deleted since. */
  const recorded = useMemo(() => [...(read?.items ?? []).flatMap(({ projectKey }) => projectKey ?? []), ...(project ? [project] : [])], [read, project])
  const narrowed = kind !== 'all' || span !== 'all' || needle !== ''
  const clear = () => { setKind('all'); setSpan('all'); setOrder('newest'); setQuery('') }
  const openVersion = (entry: ActivityEntry) => {
    const target = projectOf(entry), { commitId } = entry
    return target && commitId ? () => onOpenCommit(target, entry.branch ?? undefined, commitId) : null
  }
  const isWhole = !!log && reachesBack(log, since)
  const end = log && !isWhole && <LogEnd reader={reader} />

  return (
    <div {...scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <PageHeader
        sticky
        width="max-w-none"
        title={t('LayerFS Log')}
        carry="title:log"
        back={back}
        badges={
          <>
            {project && (
              <button type="button" data-carry={`title:${project}`} title={project} onClick={() => onOpenProject(project)} className="max-w-64 truncate rounded-md text-sm font-medium outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
                {projectRef(project).name}
              </button>
            )}
            {/* A span that was read to its beginning is all there; and the oldest first, the count stands over them already. */}
            {(since === null || !isWhole) && !(order === 'oldest' && end) && <LogCount log={log} searched={narrowed} />}
          </>
        }
        actions={
          <div className="flex items-center gap-3">
            <SearchField label={t('Search records')} value={query} onChange={setQuery} className="w-56" />
            <ViewMenu
              label={t('Filters and order')}
              narrowed={!!project || kind !== 'all' || span !== 'all' || order !== 'newest'}
              parts={[
                { label: t('Project'), value: project ?? EVERY_PROJECT, options: [{ value: EVERY_PROJECT, label: 'All projects' }, ...projectChoices(projects.data, recorded).map((choice) => ({ ...choice, named: true }))], onChange: (value) => onProject(value === EVERY_PROJECT ? undefined : value) },
                { label: t('Time'), value: span, options: SPANS, onChange: (value) => setSpan(value as LogSpan) },
                { label: t('Type'), value: kind, options: KINDS, onChange: (value) => setKind(value as LogKind | 'all') },
                { label: t('Order'), value: order, options: ORDERS, onChange: (value) => setOrder(value as LogOrder) },
              ]}
              loading={loading}
              onRefresh={again}
              onClear={narrowed || order !== 'newest' ? clear : undefined}
            />
          </div>
        }
      />
      <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-8 px-8 pt-2 pb-12 @min-[56rem]/workspace:px-12">
        <HostNotice shown={!!read} />
        {log && error && <AsyncBanner kind="stale" detail={error.message} action={<Button variant="outline" size="sm" onClick={again}>{t('Retry')}</Button>} />}
        <LogChanged reader={reader} />
        {log && log.facts.errors.length > 0 && <AsyncBanner kind="partial" detail={log.facts.errors.slice(0, 3).join(' · ')} />}
        {/* What was not read yet is older: it stands where the oldest are. */}
        {order === 'oldest' && end}
        {!read || (!log && days.length === 0) ? (
          error ? <LoadError error={error} what={t('LayerFS Log')} onRetry={again} retrying={loading} /> : <Loading label={t('Reading the log…')} />
        ) : days.length === 0 ? (
          <Empty
            icon={DocText}
            title={t(end ? 'None in what was read so far' : narrowed ? 'No records match these filters' : 'No operations recorded yet')}
            action={narrowed
              ? <Button variant="outline" size="sm" onClick={clear}>{t('Clear filters')}</Button>
              : project && <Button variant="outline" size="sm" onClick={() => onProject(undefined)}>{t('Show all projects')}</Button>}
          />
        ) : (
          <ActivityLog exact groups={days} heading={(day) => dayWords(day.entries[0].at)} time="clock" hide={{ project: !!project }} onOpenSession={onOpenSession} openVersion={openVersion} />
        )}
        {order === 'newest' && end}
      </div>
    </div>
  )
}
