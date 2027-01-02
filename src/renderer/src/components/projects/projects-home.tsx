import { useI18n } from '@/i18n'
import { FolderFiles, FolderOpen, LayersAlt, Menu, Plus } from '@/components/icons'
import { useMemo, useState } from 'react'
import { projectKey, type ProjectSummary } from '@shared/host-api'

import { PageHeader } from '@/components/motion/page-header'
import { revealStyle } from '@/components/motion/reveal'
import { Segmented, type SegmentedOption } from '@/components/motion/tabs'
import { SearchField } from '@/components/projects/history/parts'
import { ProjectStacks } from '@/components/projects/home/project-stacks'
import { ProjectList, type ProjectRowData } from '@/components/projects/home/project-list'
import { AsyncBanner, Empty, HostNotice, LoadError } from '@/components/projects/states'
import { storeFacts, useStorageView } from '@/components/projects/store-facts'
import { runsOn, sandboxesByProject, useMachinesView } from '@/components/projects/where-chips'
import { refusedWords } from '@/components/refusal'
import { ViewMenu } from '@/components/shared/view-menu'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toMs } from '@/data/format'
import { useReadable } from '@/host/start'
import { usePoll } from '@/host/use-host'
import { askAgain, UNREAD, useProjectDetails } from '@/host/use-project-details'
import type { ProjectCatalog } from '@/host/use-projects'
import { sessionProject, useSessionRecords } from '@/host/use-session-records'
import { useKept, useKeptScroll } from '@/lib/use-kept'
import { useNow } from '@/lib/use-now'

type Sort = 'recent' | 'name'
type Group = 'none' | 'store' | 'machine'
type StatusFilter = 'all' | 'attention' | 'unavailable' | 'unknown'
type View = 'stacks' | 'list'
const VIEW_STORE = 'connect.projects.view'
const VIEWS = [
  { value: 'stacks', label: 'Stacks', icon: LayersAlt },
  { value: 'list', label: 'List', icon: Menu },
] satisfies SegmentedOption<View>[]
const STATUSES: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'attention', label: 'Needs attention' },
  { value: 'unavailable', label: 'Unavailable' },
  { value: 'unknown', label: 'Unknown' },
]
const GROUPS: { value: Group; label: string }[] = [
  { value: 'none', label: 'No grouping' },
  { value: 'store', label: 'By Store' },
  { value: 'machine', label: 'By machine' },
]
const SORTS: { value: Sort; label: string }[] = [
  { value: 'recent', label: 'Recent activity' },
  { value: 'name', label: 'Name' },
]
const IDLE = '\u0000idle'

interface RowGroup {
  key: string
  head: string | null
  rows: ProjectRowData[]
}

function groupRows(rows: ProjectRowData[], group: Group, t: (s: string) => string): RowGroup[] {
  if (group === 'none') return [{ key: 'all', head: null, rows }]
  const by = new Map<string, ProjectRowData[]>()
  const add = (key: string, row: ProjectRowData) => by.set(key, [...(by.get(key) ?? []), row])
  for (const row of rows) {
    if (group === 'store') add(row.facts.name, row)
    else if (!row.runs?.length) add(IDLE, row)
    else for (const r of row.runs) add(r.machine, row)
  }
  const keys = [...by.keys()].sort((a, b) => Number(a === IDLE) - Number(b === IDLE))
  return keys.map((key) => ({ key, head: key === IDLE ? t('Not running') : key, rows: by.get(key)! }))
}

interface ProjectsHomeProps {
  projects: ProjectCatalog
  onOpenProject: (project: string) => void
  onNewProject: () => void
  onDeleteProject: (project: ProjectSummary) => void
}

export function ProjectsHome({ projects, onOpenProject, onNewProject, onDeleteProject }: ProjectsHomeProps) {
  const { t } = useI18n()
  const [query, setQuery] = useKept('projects:query', '')
  const [group, setGroup] = useKept<Group>('projects:group', 'none')
  const [sort, setSort] = useKept<Sort>('projects:sort', 'recent')
  const [statusFilter, setStatusFilter] = useKept<StatusFilter>('projects:status', 'all')
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_STORE) === 'list' ? 'list' : 'stacks'))
  const details = useProjectDetails(projects.data)
  const scroller = useKeptScroll('projects')
  const storage = useStorageView()
  const sessions = useSessionRecords('projects-home').sessions
  usePoll(projects.reload, 15_000)
  const machines = useMachinesView()
  const sandboxes = useMemo(() => sandboxesByProject(machines), [machines])
  const data = projects.data
  const error = projects.error

  const lastSession = useMemo(() => {
    const by = new Map<string, number>()
    for (const session of sessions ?? []) {
      const key = sessionProject(session)
      if (key && !session.archived) by.set(key, Math.max(by.get(key) ?? 0, session.updated ?? 0))
    }
    return by
  }, [sessions])
  const now = useNow(true, 30_000)

  const all = data ?? []
  const rows: ProjectRowData[] = all.map((project) => {
    const key = projectKey(project)
    const detail = details[key] ?? UNREAD
    return {
      project,
      facts: storeFacts(project, storage),
      runs: sandboxes ? runsOn(sandboxes.get(key)) : null,
      activity: Math.max(lastSession.get(key) ?? 0, toMs(detail.versions[0]?.at) ?? 0, toMs(project.created) ?? 0) || null,
      detail,
    }
  })

  const needsAttention = (row: ProjectRowData) =>
    ['down', 'busy', 'unresolved'].includes(String(row.project.storeState)) || !!row.project.storeOp || !!row.project.refusal
  const q = query.trim().toLowerCase()
  const shown = rows
    .filter((row) => {
      const text = `${row.project.name} ${row.project.key} ${row.project.store} ${row.detail.branch ?? ''} ${row.runs?.map((r) => r.machine).join(' ') ?? ''}`.toLowerCase()
      if (q && !text.includes(q)) return false
      if (statusFilter === 'attention') return needsAttention(row)
      if (statusFilter === 'unavailable') return row.detail.state === 'error' || row.project.storeState === 'down'
      if (statusFilter === 'unknown') return row.project.storeState === 'unresolved' || (row.detail.state !== 'loaded' && row.detail.state !== 'loading')
      return true
    })
    .sort((a, b) => {
      if (sort === 'name') return a.project.name.localeCompare(b.project.name) || a.project.key.localeCompare(b.project.key)
      return (b.activity ?? 0) - (a.activity ?? 0) || a.project.name.localeCompare(b.project.name) || a.project.key.localeCompare(b.project.key)
    })
  const groups = groupRows(shown, sandboxes ? group : group === 'machine' ? 'none' : group, t)
  const clear = () => { setQuery(''); setStatusFilter('all') }
  const changeView = (next: View) => {
    localStorage.setItem(VIEW_STORE, next)
    setView(next)
  }
  const narrowed = statusFilter !== 'all' || group !== 'none' || sort !== 'recent'
  const refresh = () => { askAgain(); projects.reload() }
  useReadable(askAgain)
  const refused = rows.flatMap(({ project, detail }) => (detail.refused && detail.error ? [[project.name, detail.error] as const] : []))

  return (
    <div {...scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <PageHeader
        sticky
        width="max-w-none"
        title={t('Projects')}
        carry="title:projects"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {all.length > 0 && (
              <>
                <SearchField label={t('Search projects')} value={query} onChange={setQuery} className="w-56" />
                <ViewMenu
                  label={t('Filter, group and sort')}
                  narrowed={narrowed}
                  parts={[
                    { label: t('Filter'), value: statusFilter, options: STATUSES, onChange: (value) => setStatusFilter(value as StatusFilter) },
                    { label: t('Group'), value: group, options: sandboxes ? GROUPS : GROUPS.filter((g) => g.value !== 'machine'), onChange: (value) => setGroup(value as Group) },
                    { label: t('Sort'), value: sort, options: SORTS, onChange: (value) => setSort(value as Sort) },
                  ]}
                  loading={projects.loading}
                  onRefresh={refresh}
                />
                <Segmented
                  aria-label={t('View')}
                  value={view}
                  onChange={changeView}
                  options={VIEWS.map(({ label, ...option }) => ({ ...option, title: t(label), label: <span className="sr-only">{t(label)}</span> }))}
                />
              </>
            )}
            <Button onClick={onNewProject}><Plus data-icon="inline-start" />{t('New project')}</Button>
          </div>
        }
      />
      <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-8 px-8 pt-1 pb-12 @min-[56rem]/workspace:px-12">
        <HostNotice shown={!!data} />
        {data && error && <AsyncBanner kind="stale" detail={error.message} action={<Button variant="outline" size="sm" onClick={projects.reload}>{t('Retry')}</Button>} />}
        {refused.length > 0 && <AsyncBanner kind="partial" detail={refusedWords(refused)} action={<Button variant="outline" size="sm" disabled={projects.loading} onClick={refresh}>{t('Retry')}</Button>} />}
        {error && !data ? (
          <LoadError error={error} what={t('Projects')} onRetry={projects.reload} retrying={projects.loading} />
        ) : !data ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label={t('Loading projects')}>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="reveal h-14 rounded-xl" style={revealStyle(i)} />
            ))}
          </div>
        ) : all.length === 0 ? (
          <Empty
            icon={FolderOpen}
            title={t('No projects yet')}
            className="rounded-2xl py-16"
            action={<Button size="sm" className="rounded-lg" onClick={onNewProject}><Plus data-icon="inline-start" />{t('Create project')}</Button>} />
        ) : (
          <>
            <p aria-live="polite" className="sr-only">
              {shown.length < all.length ? t('{value1} of {value2} projects', { value1: shown.length, value2: all.length }) : t(all.length === 1 ? '{count} project' : '{count} projects', { count: all.length })}
            </p>
            {shown.length === 0 ? (
              <Empty icon={FolderFiles} title={t('No projects match')} action={<Button variant="outline" size="sm" className="rounded-lg" onClick={clear}>{t('Clear search')}</Button>} className="rounded-2xl" />
            ) : (
              groups.map((g) => view === 'stacks'
                ? <ProjectStacks key={g.key} rows={g.rows} feature={group === 'none' && q === ''} onOpen={onOpenProject} onDeleteProject={onDeleteProject} heading={g.head} />
                : <ProjectList key={g.key} rows={g.rows} now={now} onOpen={onOpenProject} onDeleteProject={onDeleteProject} heading={g.head} />)
            )}
          </>
        )}
      </div>
    </div>
  )
}
