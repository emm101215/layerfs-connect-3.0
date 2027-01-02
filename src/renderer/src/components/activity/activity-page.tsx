// Activity: everything LayerFS was asked to do, by day. On its own page it covers every project;
// as a project's tab, that project's. One search field and one menu narrow it.
import { useMemo } from 'react'
import { AlertTriangle, Hierarchy3 } from '@/components/icons'

import { ActivityLog } from '@/components/activity/activity-log'
import { LogChanged, LogCount, LogEnd } from '@/components/activity/log-state'
import { cliEntries, cliErrors, cliLog, entryAmong, journalLog } from '@/components/activity/read'
import { PageHeader } from '@/components/motion/page-header'
import { SearchField } from '@/components/projects/history/parts'
import { AsyncBanner, Empty, HostNotice, LoadError, Loading } from '@/components/projects/states'
import { normalizeOutcome } from '@/components/shared/outcome-badge'
import { ViewMenu } from '@/components/shared/view-menu'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { type ActivityEntry, byDay, entryMatches, projectOf } from '@/data/activity'
import { dayWords } from '@/data/format'
import { useLog } from '@/host/use-log'
import { useImportedSessions } from '@/host/use-session-records'
import { useI18n } from '@/i18n'
import { useKept, useKeptScroll } from '@/lib/use-kept'

type Source = 'journal' | 'cli'

const SOURCES = [
  { value: 'journal', label: 'Session operation journal' },
  { value: 'cli', label: 'LayerFS CLI calls' },
]
const ORIGINS = [
  { value: 'all', label: 'All activity' },
  { value: 'user', label: 'Desktop actions' },
  { value: 'background', label: 'Background calls' },
]
export const OUTCOMES = [
  { value: 'all', label: 'All outcomes' },
  { value: 'success', label: 'Success' },
  { value: 'failed', label: 'Failed' },
  { value: 'refused', label: 'Refused' },
  { value: 'running', label: 'Running' },
  { value: 'unknown', label: 'Unknown result' },
]
const NO_CLI = { value: 'no-cli', label: 'No CLI launched' }
/** How often a log on show is looked at for what is new. */
const FOLLOWED_MS = 10_000

interface ActivityPageProps {
  project?: string
  embedded?: boolean
  onOpenSession?: (id: string, title?: string) => void
  onOpenCommit?: (project: string, branch: string | undefined, commitId: string) => void
}

export function ActivityPage({ project, embedded = false, onOpenSession, onOpenCommit }: ActivityPageProps) {
  const { t, locale } = useI18n()
  const place = `activity:${project ?? ''}`
  const [source, setSource] = useKept<Source>(`${place}:source`, 'journal')
  const [origin, setOrigin] = useKept(`${place}:origin`, 'all')
  const [outcome, setOutcome] = useKept(`${place}:outcome`, 'all')
  const [query, setQuery] = useKept(`${place}:query`, '')
  const scroller = useKeptScroll(place)

  const journal = useLog(source === 'journal' ? journalLog({ project, limit: 500, outcome: outcome === 'all' ? undefined : outcome }) : null, FOLLOWED_MS)
  const cli = useLog(source === 'cli' ? cliLog(project, origin) : null, FOLLOWED_MS)
  const reader = source === 'journal' ? journal : cli
  const rows = journal.log?.items, steps = cli.log?.items
  const imported = useImportedSessions()
  const read = useMemo(() => rows?.map(entryAmong(imported)) ?? (steps && cliEntries(steps)), [rows, steps, imported, locale])
  const unread = journal.log?.facts.errors ?? cliErrors(steps ?? [])
  const warning = cli.log?.facts.warning

  const entries = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (read ?? []).filter((entry) => {
      // An action over several projects lists them all; one of its calls names its own.
      if (project && source === 'cli' && !entry.project?.split(', ').includes(project)) return false
      if (outcome !== 'all' && entry.outcome !== outcome && normalizeOutcome(entry.outcome, entry.errorCode) !== outcome) return false
      return entryMatches(entry, needle)
    })
  }, [read, query, outcome, project, source])
  const days = useMemo(() => byDay(entries), [entries])

  const openVersion = (entry: ActivityEntry) => {
    // Several projects on one entry: which one holds the version is not known.
    const target = project ?? projectOf(entry)
    const { commitId } = entry
    return target && commitId && onOpenCommit ? () => onOpenCommit(target, entry.branch ?? undefined, commitId) : null
  }
  const narrowed = outcome !== 'all' || origin !== 'all'
  const clear = () => { setQuery(''); setOutcome('all'); setOrigin('all') }
  const changeSource = (next: string) => {
    setSource(next as Source)
    setOrigin('all')
    if (next === 'journal' && outcome === NO_CLI.value) setOutcome('all')
  }

  const count = <LogCount log={reader.log} searched={query.trim() !== ''} />
  const controls = (
    <div className="flex items-center gap-3">
      <SearchField label={t('Search activity')} value={query} onChange={setQuery} className="w-56" />
      <ViewMenu
        label={t('Source and filters')}
        narrowed={narrowed || source !== 'journal'}
        parts={[
          { label: t('Source'), value: source, options: SOURCES, onChange: changeSource },
          ...(source === 'cli' ? [{ label: t('Caller'), value: origin, options: ORIGINS, onChange: setOrigin }] : []),
          { label: t('Outcome'), value: outcome, options: source === 'cli' ? [...OUTCOMES, NO_CLI] : OUTCOMES, onChange: setOutcome },
        ]}
        loading={reader.loading}
        onRefresh={reader.again}
      />
      {embedded && count}
    </div>
  )
  const body = (
    <>
      {!embedded && <HostNotice shown={!!read} />}
      {read && reader.error && <AsyncBanner kind="stale" detail={reader.error.message} action={<Button variant="outline" size="sm" onClick={reader.again}>{t('Retry')}</Button>} />}
      <LogChanged reader={reader} />
      {warning && <Note icon={AlertTriangle}>{warning}</Note>}
      {unread.length > 0 && <AsyncBanner kind="partial" detail={unread.slice(0, 3).join(' · ')} />}
      {!read ? (
        reader.error ? <LoadError error={reader.error} what={t('Activity')} onRetry={reader.again} retrying={reader.loading} /> : <Loading label={t('Reading activity…')} />
      ) : days.length === 0 ? (
        <Empty
          icon={Hierarchy3}
          title={t(query || narrowed ? 'No activity matches these filters' : reader.log?.next ? 'None in what was read so far' : source === 'journal' ? 'No session operations recorded yet' : 'No CLI calls recorded yet')}
          action={query || narrowed
            ? <Button variant="outline" size="sm" onClick={clear}>{t('Clear filters')}</Button>
            : source === 'journal' ? <Button variant="outline" size="sm" onClick={() => changeSource('cli')}>{t('Check LayerFS CLI calls')}</Button> : undefined}
        />
      ) : (
        <ActivityLog
          groups={days}
          heading={(day) => dayWords(day.entries[0].at)}
          time="clock"
          hide={{ project: !!project }}
          onOpenSession={onOpenSession}
          openVersion={openVersion}
        />
      )}
      <LogEnd reader={reader} />
    </>
  )

  if (embedded) return <div className="flex min-w-0 flex-col gap-8">{controls}{body}</div>
  return (
    <div {...scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <PageHeader sticky width="max-w-none" title={t('Activity')} carry="title:activity" badges={count} actions={controls} />
      <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-8 px-8 pt-2 pb-12 @min-[56rem]/workspace:px-12">{body}</div>
    </div>
  )
}

function Note({ icon: Icon, children }: { icon: typeof AlertTriangle; children: string }) {
  return (
    <Alert role="status" className="border-0 bg-transparent p-0">
      <Icon aria-hidden="true" />
      <AlertDescription className="text-sm break-words">{children}</AlertDescription>
    </Alert>
  )
}
