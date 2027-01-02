import { useEffect, useMemo, useState } from 'react'
import { FolderClosed, GitBranch, History, ScrollText, TriangleAlert } from 'lucide-react'
import { projectLabel } from '@shared/host-api'

import { PageHeader } from '@/components/motion/page-header'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useProjects } from '@/host/use-projects'
import { useI18n } from '@/i18n'

import { LogDetailPanel } from './log-detail-panel'
import { filterLogEvents, logFocusProject } from './log-model'
import { LogTimeline } from './log-timeline'
import { LogToolbar } from './log-toolbar'
import { DEFAULT_LOG_FILTERS, type LogEvent, type LogFilters, type LogProjectOption } from './types'
import { useLogEvents } from './use-log-events'

interface LayerFSLogPageProps {
  focus?: string
  project?: string
  onOpenProject: (id: string) => void
  onOpenSession: (id: string) => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
  onOpenWorkspace: (project: string, workspaceRef: string) => void
}

export function LayerFSLogPage({ focus, project, onOpenProject, onOpenSession, onOpenCommit, onOpenWorkspace }: LayerFSLogPageProps) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const catalog = useProjects()
  const focusedProject = logFocusProject(focus)
  const contextProject = project?.trim() || focusedProject
  const [filters, setFilters] = useState<LogFilters>({ ...DEFAULT_LOG_FILTERS, project: contextProject ?? 'all' })
  const [detail, setDetail] = useState<LogEvent | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

  useEffect(() => {
    setFilters((current) => ({ ...current, project: contextProject ?? 'all' }))
    setDetail(null)
    setDetailOpen(false)
  }, [contextProject])

  const activeProject = filters.project === 'all' ? undefined : filters.project
  const log = useLogEvents(activeProject)
  const events = useMemo(() => filterLogEvents(log.data?.events ?? [], filters), [log.data, filters])
  const activeDetail = detail ? log.data?.events.find((event) => event.id === detail.id) ?? detail : null

  const projects = useMemo<LogProjectOption[]>(() => {
    const options = new Map<string, string>()
    for (const item of catalog.data ?? []) options.set(item.key, projectLabel(item.key))
    for (const event of log.data?.events ?? []) {
      if (event.projectId && !options.has(event.projectId)) options.set(event.projectId, projectLabel(event.projectId))
    }
    if (contextProject && !options.has(contextProject)) options.set(contextProject, projectLabel(contextProject))
    return [...options].map(([value, label]) => ({ value, label })).sort((left, right) => left.label.localeCompare(right.label))
  }, [catalog.data, log.data, contextProject])

  const recordedBranches = useMemo(() => activeProject
    ? [...new Set((log.data?.events ?? []).map((event) => event.branchId).filter((branch): branch is string => Boolean(branch)))]
    : [], [activeProject, log.data])

  const resetFilters = () => setFilters({ ...DEFAULT_LOG_FILTERS, project: contextProject ?? 'all' })
  const openDetail = (event: LogEvent) => {
    setDetail(event)
    setDetailOpen(true)
  }
  const filtersActive = filters.search !== ''
    || filters.timeRange !== 'all'
    || filters.category !== 'all'
    || filters.sort !== 'newest'
    || (!contextProject && filters.project !== 'all')
  const hasBanners = bridge.state === 'reconnecting'
    || Boolean(log.data && log.error)
    || Boolean(log.data && log.data.errors.length > 0)
    || log.atHostLimit

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <PageHeader
        size="lg"
        width="max-w-none"
        className="shrink-0"
        title={t('LayerFS Log')}
        description={t('Records project activity, workspace operations, and version changes.')}
        badges={
          <>
            <Badge variant="outline" className="max-w-64 font-normal text-muted-foreground" title={activeProject ?? t('All projects')}>
              <FolderClosed aria-hidden="true" /><span className="truncate">{activeProject ? projectLabel(activeProject) : t('All projects')}</span>
            </Badge>
            {activeProject && recordedBranches.length === 1 && (
              <Badge variant="outline" className="max-w-56 font-normal text-muted-foreground" title={t('Branch represented in loaded log records')}>
                <GitBranch aria-hidden="true" /><span className="truncate font-mono">{recordedBranches[0]}</span>
              </Badge>
            )}
            {activeProject && recordedBranches.length > 1 && (
              <Badge variant="outline" className="font-normal text-muted-foreground">
                <GitBranch aria-hidden="true" />{t('{count} recorded Branches', { count: recordedBranches.length })}
              </Badge>
            )}
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex min-w-0 flex-col gap-4 px-6 pt-2 pb-8 @min-[56rem]/workspace:px-8">
          {hasBanners && (
            <div className="flex min-w-0 flex-col gap-2">
              {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" />}
              {log.data && log.error && <AsyncBanner kind="stale" detail={log.error.message} action={<Button variant="outline" size="sm" onClick={log.reload}>{t('Retry')}</Button>} />}
              {log.data && log.data.errors.length > 0 && <AsyncBanner kind="partial" detail={log.data.errors.slice(0, 3).join(' · ')} />}
              {log.atHostLimit && (
                <Alert className="rounded-xl font-sans">
                  <TriangleAlert aria-hidden="true" />
                  <AlertDescription className="font-sans text-sm leading-relaxed">
                    {t('The Host journal read limit has been reached. Narrow the project filter to read a smaller history; local filters only refine records already loaded.')}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          <Card className="gap-0 py-0">
            <CardHeader className="gap-3 border-b px-4 py-3.5 @min-[56rem]/workspace:px-5">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                <CardTitle className="flex min-w-0 items-center gap-2">
                  <ScrollText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <span>{t('Operation timeline')}</span>
                  {log.data && <Badge variant="secondary" className="font-normal tabular-nums">{events.length}</Badge>}
                </CardTitle>
                {log.data && (
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {t('{loaded} loaded of {total} Host records', { loaded: log.data.events.length, total: log.data.total })}
                  </span>
                )}
              </div>
              <LogToolbar
                filters={filters}
                projects={projects}
                projectLocked={Boolean(contextProject)}
                loading={log.loading}
                onChange={(patch) => setFilters((current) => ({ ...current, ...patch }))}
                onRefresh={() => { log.reload(); catalog.reload() }}
                onReset={resetFilters}
              />
            </CardHeader>

            {!log.data && log.error ? (
              <CardContent className="p-4"><LoadError error={log.error} what={t('LayerFS Log')} onRetry={log.reload} /></CardContent>
            ) : !log.data ? (
              <CardContent className="p-0"><Loading label={t('Reading LayerFS Log…')} /></CardContent>
            ) : events.length === 0 ? (
              <CardContent className="p-4">
                <Empty
                  icon={History}
                  className="rounded-none bg-transparent ring-0"
                  title={filtersActive ? t('No log events match these filters') : t('No operations recorded yet')}
                  action={filtersActive ? <Button variant="outline" size="sm" onClick={resetFilters}>{t('Reset filters')}</Button> : undefined}
                >
                  {filtersActive
                    ? t('Clear a filter or broaden the search. Unknown outcomes are never counted as success.')
                    : t('LayerFS operations with saved Session journal records will appear here.')}
                </Empty>
              </CardContent>
            ) : (
              <CardContent className="p-0">
                <LogTimeline
                  events={events}
                  onSelect={openDetail}
                  onOpenProject={onOpenProject}
                  onOpenSession={onOpenSession}
                  onOpenCommit={onOpenCommit}
                  onOpenWorkspace={onOpenWorkspace}
                />
              </CardContent>
            )}

            {log.data && log.hasMore && (
              <CardContent className="flex justify-center border-t bg-muted/20 px-4 py-3">
                <Button type="button" variant="outline" size="sm" className="h-8" disabled={log.loading} onClick={log.loadMore}>
                  {log.loading ? t('Loading…') : t('Load more records')}
                </Button>
              </CardContent>
            )}
          </Card>
        </div>
      </div>

      <LogDetailPanel
        event={activeDetail}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onOpenProject={onOpenProject}
        onOpenSession={onOpenSession}
        onOpenCommit={onOpenCommit}
        onOpenWorkspace={onOpenWorkspace}
      />
    </div>
  )
}
