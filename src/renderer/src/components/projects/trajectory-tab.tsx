// Trajectory: what each Session did in this project, step by step, the Session with the newest
// step first. One search field and one menu narrow it; a saved Session can be imported.
import { useMemo, useState } from 'react'
import { FolderMove, Hierarchy3 } from '@/components/icons'

import { ActivityLog } from '@/components/activity/activity-log'
import { OUTCOMES } from '@/components/activity/activity-page'
import { LogChanged, LogCount, LogEnd } from '@/components/activity/log-state'
import { entryAmong, journalLog } from '@/components/activity/read'
import { SearchField } from '@/components/projects/history/parts'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { ImportSessionDialog } from '@/components/sessions/import-session-dialog'
import { ViewMenu } from '@/components/shared/view-menu'
import { Button } from '@/components/ui/button'
import { bySession, type EntryGroup, entryMatches } from '@/data/activity'
import { useLog } from '@/host/use-log'
import { useImportedSessions } from '@/host/use-session-records'
import { useI18n } from '@/i18n'
import { useKept } from '@/lib/use-kept'

const CALLERS = [
  { value: 'all', label: 'All callers' },
  { value: 'agent', label: 'Agent' },
  { value: 'host', label: 'Host' },
  { value: 'background', label: 'Background' },
]
const KINDS = [
  { value: 'all', label: 'All kinds' },
  { value: 'file', label: 'File operations' },
  { value: 'branch', label: 'Branch operations' },
  { value: 'commit', label: 'Commit operations' },
  { value: 'workspace', label: 'Workspace operations' },
  { value: 'sandbox', label: 'Sandbox operations' },
  { value: 'other', label: 'Other LayerFS calls' },
]

interface TrajectoryTabProps {
  project: string
  onOpenSession?: (sessionId: string, title?: string) => void
  onOpenCommit?: (branch: string | undefined, commitId: string) => void
}

export function TrajectoryTab({ project, onOpenSession, onOpenCommit }: TrajectoryTabProps) {
  const { t, locale } = useI18n()
  const place = `trajectory:${project}`
  const [outcome, setOutcome] = useKept(`${place}:outcome`, 'all')
  const [caller, setCaller] = useKept(`${place}:caller`, 'all')
  const [category, setCategory] = useKept(`${place}:category`, 'all')
  const [query, setQuery] = useKept(`${place}:query`, '')
  const [importOpen, setImportOpen] = useState(false)

  const asked = (value: string) => (value === 'all' ? undefined : value)
  const reader = useLog(journalLog({ project, limit: 300, outcome: asked(outcome), caller: asked(caller), category: asked(category) }), 8000)
  const { log, error } = reader
  const imported = useImportedSessions()
  const entries = useMemo(() => log?.items.map(entryAmong(imported)) ?? [], [log?.items, imported, locale])
  const needle = query.trim().toLowerCase()
  const sessions = useMemo(() => bySession(entries.filter((entry) => entryMatches(entry, needle))), [entries, needle])
  const narrowed = [outcome, caller, category].some((value) => value !== 'all')

  const heading = ({ key, entries }: EntryGroup) => {
    if (!key) return t('No Session')
    const title = entries[0].sessionTitle || key
    if (!onOpenSession) return title
    return (
      <button type="button" title={key} onClick={() => onOpenSession(key, entries[0].sessionTitle ?? undefined)} className="max-w-full rounded-md text-left outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
        <span data-carry={`title:${key}`}>{title}</span>
      </button>
    )
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8">
      <div className="flex min-w-0 items-center gap-3">
        <SearchField label={t('Search trajectory')} value={query} onChange={setQuery} className="w-56" />
        <ViewMenu
          label={t('Filters')}
          narrowed={narrowed}
          parts={[
            { label: t('Caller'), value: caller, options: CALLERS, onChange: setCaller },
            { label: t('Operation kind'), value: category, options: KINDS, onChange: setCategory },
            { label: t('Outcome'), value: outcome, options: OUTCOMES, onChange: setOutcome },
          ]}
          loading={reader.loading}
          onRefresh={reader.again}
        />
        <LogCount log={log} searched={needle !== ''} />
        <Button variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setImportOpen(true)}><FolderMove data-icon="inline-start" />{t('Import session')}</Button>
      </div>
      <ImportSessionDialog
        project={project}
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={(sessionId) => {
          setImportOpen(false)
          reader.again()
          onOpenSession?.(sessionId)
        }}
      />

      {log && error && <AsyncBanner kind="stale" detail={error.message} action={<Button variant="outline" size="sm" onClick={reader.again}>{t('Retry')}</Button>} />}
      <LogChanged reader={reader} />
      {log && log.facts.errors.length > 0 && <AsyncBanner kind="partial" detail={log.facts.errors.join(' · ')} />}

      {!log ? (
        error ? <LoadError error={error} what={t('Trajectory')} onRetry={reader.again} retrying={reader.loading} /> : <Loading label={t('Reading agent trajectory…')} />
      ) : sessions.length === 0 ? (
        <Empty
          icon={Hierarchy3}
          title={query || narrowed ? t('No operations match these filters') : t('No agent operations recorded yet')}
          action={query || narrowed ? <Button variant="outline" size="sm" onClick={() => { setQuery(''); setOutcome('all'); setCaller('all'); setCategory('all') }}>{t('Clear filters')}</Button> : undefined}
        />
      ) : (
        <ActivityLog
          groups={sessions}
          heading={heading}
          aside="wide"
          time="ago"
          branch={null}
          hide={{ project: true, session: true }}
          onOpenSession={onOpenSession}
          openVersion={(entry) => { const { commitId } = entry; return commitId && onOpenCommit ? () => onOpenCommit(entry.branch ?? undefined, commitId) : null }}
        />
      )}
      <LogEnd reader={reader} />
    </div>
  )
}
