import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowsRotate,
  DocText,
  HelpCircle,
  LinkOff,
  MoreH,
  PowerOff,
  ShieldAlert,
  TerminalSquare,
  Trash2,
} from '@/components/icons'
import { projectLabel, type ProjectState, type ProjectSummary } from '@shared/host-api'

import { ActivityPage } from '@/components/activity/activity-page'
import { PageHeader } from '@/components/motion/page-header'
import { viewTransition } from '@/components/motion/view-transition'
import { FilesTab } from '@/components/projects/files-tab'
import { HistoryTab } from '@/components/projects/history-tab'
import { AsyncBanner, HostNotice, LoadError, Loading } from '@/components/projects/states'
import { isProject } from '@/components/projects/store-facts'
import { StoreBanner } from '@/components/projects/store-banner'
import { TrajectoryTab } from '@/components/projects/trajectory-tab'
import { WorkspacesTab } from '@/components/projects/workspaces-tab'
import { type FactItem, FactsButton } from '@/components/shared/facts-button'
import { StatusWord } from '@/components/shared/status-word'
import { go } from '@/components/tabs/go'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { shortId } from '@/data/format'
import { host, onHostEvent } from '@/host/client'
import { useReadable, useStart } from '@/host/start'
import { useHostQuery, usePoll } from '@/host/use-host'
import { isEmpty, knownOf, useMounts } from '@/host/use-mounts'
import { useI18n } from '@/i18n'
import { useKeptScroll } from '@/lib/use-kept'
import { cn } from '@/lib/utils'

import '@/components/projects/history/history.css'

export type ProjectTab = 'files' | 'history' | 'trajectory' | 'workspaces' | 'activity'

const PROJECT_TABS: { id: ProjectTab; label: string }[] = [
  { id: 'history', label: 'History' },
  { id: 'files', label: 'Files' },
  { id: 'trajectory', label: 'Trajectory' },
  { id: 'workspaces', label: 'Workspaces' },
  { id: 'activity', label: 'Activity' },
]

function askedTab(initial?: string): ProjectTab | undefined {
  if (!initial) return undefined
  if (initial === 'work' || initial === 'worktree' || initial === 'worktrees' || initial === 'sandboxes' || initial === 'storage') return 'workspaces'
  if (initial === 'live' || initial === 'chats' || initial === 'sessions' || initial === 'runs') return 'trajectory'
  if (initial === 'blame') return 'files'
  if (initial === 'map') return 'history'
  return PROJECT_TABS.find((item) => item.id === initial)?.id
}

interface ProjectViewProps {
  project: string
  initialTab?: string
  initialBranch?: string
  initialCommit?: string
  onBack: () => void
  backLabel?: string
  /** The mark of the page the back button returns to. */
  backCarry?: string
  onOpenSession?: (sessionId: string, title?: string) => void
  onOpenProjectCommit?: (project: string, branch: string | undefined, commitId: string) => void
  onLocationChange?: (location: { tab?: string; branch?: string; commit?: string }) => void
  onDeleteProject?: (project: ProjectSummary) => void
}

/** What keeps the project from being ready; nothing when it is. */
function ProjectStatus({ state, error, loading }: { state?: ProjectState; error?: Error; loading: boolean }) {
  const { t } = useI18n()
  const { away } = useStart()
  const storeState = state?.project.storeState
  // The page says already why nothing is known of it now.
  if (away) return null
  if (!state) return error ? <StatusWord tone="warning" icon={LinkOff}>{t('Unavailable')}</StatusWord> : loading ? <StatusWord tone="quiet" icon={ArrowsRotate} spin>{t('Loading…')}</StatusWord> : null
  if (error) return <StatusWord tone="warning" icon={AlertTriangle} title={error.message}>{t('Stale')}</StatusWord>
  if (storeState === 'busy' || state.project.storeOp) return <StatusWord tone="warning" icon={AlertTriangle}>{t('Busy')}</StatusWord>
  if (storeState === 'down') return <StatusWord tone="danger" icon={PowerOff}>{t('Store down')}</StatusWord>
  if (storeState === 'unresolved') return <StatusWord tone="quiet" icon={HelpCircle}>{t('Unresolved')}</StatusWord>
  if (state.project.refusal) return <StatusWord tone="warning" icon={ShieldAlert}>{t('Refused')}</StatusWord>
  return null
}

/** Project workbench: Files, History, Trajectory, Workspaces, Activity over one persistent context. */
export function ProjectView({
  project,
  initialTab,
  initialBranch,
  initialCommit,
  onBack,
  backLabel,
  backCarry,
  onOpenSession,
  onOpenProjectCommit,
  onLocationChange,
  onDeleteProject,
}: ProjectViewProps) {
  const { t } = useI18n()
  const [ownTab, setTab] = useState<ProjectTab>(() => askedTab(initialTab) ?? (initialCommit ? 'history' : 'files'))
  const [branch, setBranch] = useState<string>(initialBranch ?? 'main')
  const [historyFocus, setHistoryFocus] = useState<{ kind: 'commit' | 'layer'; id: string } | undefined>(() =>
    initialCommit ? { kind: initialCommit.startsWith('32') ? 'layer' : 'commit', id: initialCommit } : undefined)
  const urlCommitRef = useRef<string | undefined>(initialCommit)
  const lastViewedCommitRef = useRef<string | undefined>(initialCommit)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (initialBranch && initialBranch !== branch) setBranch(initialBranch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBranch])

  const asked = askedTab(initialTab)
  useEffect(() => {
    setTab(asked ?? (initialCommit ? 'history' : 'files'))
  }, [asked, initialTab, initialCommit])

  useEffect(() => {
    if (initialCommit === urlCommitRef.current) return
    urlCommitRef.current = initialCommit
    lastViewedCommitRef.current = initialCommit
    if (initialCommit) {
      setHistoryFocus({ kind: initialCommit.startsWith('32') ? 'layer' : 'commit', id: initialCommit })
      setTab('history')
    } else {
      setHistoryFocus(undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCommit])

  const tab = ownTab
  const scroller = useKeptScroll(`project:${project}:${tab}`)
  const state = useHostQuery(() => host.project(project), [project, revision], `project:${project}`)
  const s = state.data && isProject(state.data.project, project) ? state.data : undefined
  const label = projectLabel(project)
  const slash = project.indexOf('/')
  const storeName = slash > 0 ? project.slice(0, slash) : null
  const refresh = () => setRevision((value) => value + 1)
  /** Goes up only when the reader asks: what is slow to read again. */
  const [asks, setAsks] = useState(0)
  useReadable(() => setAsks((value) => value + 1))
  usePoll(refresh, 15_000)

  // The project's own answer lists its Sandboxes and asks none of them: only the Workspaces tab does.
  const sandboxes = knownOf(s?.sandboxes ?? [], useMounts(project))
  const firstWs = sandboxes.flatMap(({ sandbox, mounts }) => (mounts ?? []).map((ws) => ({ ws, sandbox })))[0]
  const workspaceLabel = firstWs ? firstWs.ws.branch || firstWs.ws.name : !s ? t('Unknown') : sandboxes.every(isEmpty) ? null : t(sandboxes.some(({ error }) => error) ? 'Unknown' : 'Not read yet')
  const workspaceTitle = firstWs ? [firstWs.ws.path, `(${firstWs.sandbox.name})`].filter(Boolean).join(' ') : undefined
  const machineName = s?.project.machine ?? s?.sandboxes.find((box) => box.machine)?.machine ?? null

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      if (timer) return
      timer = setTimeout(() => { timer = undefined; refresh() }, 250)
    }
    const unsubscribe = onHostEvent((event) => {
      if (event.type === 'session-journal') schedule()
    }, schedule)
    return () => { unsubscribe(); if (timer) clearTimeout(timer) }
  }, [])

  const currentBranchInfo = s?.branches.find((b) => b.name === branch)
  const branchHead = currentBranchInfo?.head ?? (branch === 'main' ? s?.layers[0]?.id ?? null : null)

  // The chosen capsule moves in the header; only the tab's body changes under it.
  const select = (next: string) => viewTransition(() => {
    const nextTab = askedTab(next) ?? 'files'
    const commit = nextTab === 'history' ? lastViewedCommitRef.current : undefined
    urlCommitRef.current = commit
    if (nextTab === 'history') setHistoryFocus(commit ? { kind: commit.startsWith('32') ? 'layer' : 'commit', id: commit } : undefined)
    setTab(nextTab)
    onLocationChange?.({ tab: nextTab, branch, commit })
  }, { kind: 'tab' })
  const changeBranch = (next: string) => {
    setBranch(next)
    setHistoryFocus(undefined)
    urlCommitRef.current = undefined
    lastViewedCommitRef.current = undefined
    onLocationChange?.({ tab, branch: next, commit: undefined })
  }
  const openCommit = (branchName: string | undefined, commitId: string) => {
    const targetBranch = branchName || branch
    setBranch(targetBranch)
    urlCommitRef.current = commitId
    lastViewedCommitRef.current = commitId
    setHistoryFocus({ kind: commitId.startsWith('32') ? 'layer' : 'commit', id: commitId })
    setTab('history')
    onLocationChange?.({ tab: 'history', branch: targetBranch, commit: commitId })
  }
  const startStoreMachine = (machine: string) => host.startMachine(machine).then(refresh, (err) => { refresh(); throw err })

  const filesView = s ? (
    s.project.storeState === 'down' ? (
      <p className="rounded-xl border bg-card px-4 py-6 font-sans text-sm text-muted-foreground">
        {t('{machine} is stopped. Start it to browse this Store’s files.', { machine: s.project.machine ?? t('Its machine') })}
      </p>
    ) : (
      <FilesTab
        key={`${project}:${branch}`}
        project={project}
        branches={s.branches}
        closed={!!s.project.refusal}
        asks={asks}
        branch={branch}
        initialBranch={branch}
        onBranchChange={changeBranch}
        onOpenCommit={(b, id) => openCommit(b, id)}
      />
    )
  ) : state.error ? (
    <LoadError error={state.error} what={label} onRetry={refresh} retrying={state.loading} />
  ) : (
    <Loading label={t('Reading {value1}', { value1: label })} />
  )

  const historyViewNode = s ? (
    <HistoryTab
      key={`${project}:${historyFocus?.id ?? 'none'}`}
      project={project}
      state={s}
      asks={asks}
      branch={branch}
      initialBranch={branch}
      onBranchChange={(name) => {
        if (name === branch) return
        setBranch(name)
        onLocationChange?.({ tab: 'history', branch: name })
      }}
      onItemChange={(item) => {
        urlCommitRef.current = item?.id
        lastViewedCommitRef.current = item?.id
        onLocationChange?.({ tab: 'history', commit: item?.id })
      }}
      initialItem={historyFocus}
      onOpenSession={onOpenSession}
    />
  ) : state.error ? (
    <LoadError error={state.error} what={t("this project's history")} onRetry={refresh} retrying={state.loading} />
  ) : (
    <Loading label={t('Reading Branches and Commits')} />
  )

  const link = 'max-w-full truncate rounded-md text-left outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring'
  const facts: FactItem[] = [
    { label: t('Project key'), value: <span className="font-mono break-all">{project}</span> },
    {
      label: t('Workspace'),
      value: workspaceLabel
        ? <button type="button" title={workspaceTitle} onClick={() => select('workspaces')} className={link}>{workspaceLabel}</button>
        : t('Not mounted'),
    },
    { label: t('Machine'), value: machineName ?? t('Unknown') },
    {
      label: t('Recent commit'),
      value: branchHead
        ? <button type="button" title={branchHead} onClick={() => openCommit(branch, branchHead)} className={cn(link, 'font-mono')}>{shortId(branchHead)}</button>
        : t(!s || s.project.refusal || s.project.storeState === 'down' ? 'Unknown' : 'No Commits yet'),
    },
    ...(storeName ? [{ label: t('Store'), value: <button type="button" onClick={() => go.store(storeName)} className={link}>{storeName}</button> }] : []),
  ]

  return (
    <Tabs value={tab} onValueChange={select} className="project-workspace flex min-h-0 min-w-0 flex-1 flex-col gap-0">
      <PageHeader
        motion={false}
        size="md"
        width="max-w-none"
        back={{ label: backLabel ?? t('Projects'), onBack, carry: backCarry }}
        carry={`title:${project}`}
        title={
          <span className="inline-flex min-w-0 max-w-full items-center gap-2" title={project}>
            <span className="max-w-[22rem] truncate">{label}</span>
          </span>
        }
        badges={<ProjectStatus state={s} error={state.error} loading={state.loading} />}
        actions={
          <div className="flex max-w-full min-w-0 flex-wrap items-center gap-1">
            <TabsList variant="line" aria-label={t('Project views')} className="no-scrollbar mr-4 gap-1 overflow-x-auto overflow-y-hidden p-0 group-data-horizontal/tabs:h-9">
              {PROJECT_TABS.map((item) => (
                <TabsTrigger key={item.id} value={item.id} className="h-9 flex-none px-4">
                  {t(item.label)}
                </TabsTrigger>
              ))}
            </TabsList>
            <FactsButton label={t('Project facts')} facts={facts} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={t('More project actions')} title={t('More actions')}>
                  <MoreH data-icon="inline-start" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuGroup>
                  <DropdownMenuItem onSelect={() => go.log(project)}><DocText aria-hidden="true" />{t('Open LayerFS Log')}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => go.sandbox(project)}><TerminalSquare aria-hidden="true" />{t('Open Sandbox / Workspace')}</DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem disabled={state.loading} onSelect={() => { refresh(); setAsks((value) => value + 1) }}><ArrowsRotate aria-hidden="true" />{t('Refresh')}</DropdownMenuItem>
                </DropdownMenuGroup>
                {onDeleteProject && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuItem variant="destructive" disabled={!s} onSelect={() => s && onDeleteProject(s.project)}>
                        <Trash2 aria-hidden="true" />{t('Delete project')}
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />
      <div {...scroller} className={cn('vt-panel min-h-0 flex-1 overflow-y-auto', (tab === 'files' || tab === 'history') && 'flex flex-col')}>
        <div className={cn('mx-auto flex w-full min-w-0 flex-col gap-8 px-8 pt-3 pb-6 @min-[56rem]/workspace:px-12', tab === 'files' || tab === 'history' ? 'min-h-0 flex-1' : 'min-h-full')}>
          <HostNotice shown={!!s}>
            {s && state.error && <AsyncBanner kind="stale" detail={state.error.message} action={<Button variant="outline" size="sm" onClick={refresh}>{t('Retry')}</Button>} />}
            {s && <StoreBanner state={s} onStart={(machine) => startStoreMachine(machine)} />}
            {!s && state.error && tab !== 'files' && tab !== 'history' && tab !== 'trajectory' && tab !== 'activity' && (
              <LoadError error={state.error} what={label} onRetry={refresh} retrying={state.loading} />
            )}
            <TabsContent value="files" className={cn('mt-0 flex min-h-0 flex-1 flex-col outline-none')}>
              {filesView}
            </TabsContent>
            <TabsContent value="history" className="mt-0 flex min-h-0 flex-1 flex-col outline-none">
              {historyViewNode}
            </TabsContent>
            <TabsContent value="trajectory" className="mt-0 flex min-h-[24rem] flex-1 flex-col outline-none">
              <TrajectoryTab
                key={project}
                project={project}
                onOpenSession={onOpenSession}
                onOpenCommit={(b, id) => openCommit(b, id)}
              />
            </TabsContent>
            <TabsContent value="workspaces" className="mt-0 flex min-h-[24rem] flex-1 flex-col outline-none">
              <WorkspacesTab key={project} project={project} asks={asks} onOpenCommit={(b, id) => openCommit(b, id)} />
            </TabsContent>
            <TabsContent value="activity" className="mt-0 flex min-h-[24rem] flex-1 flex-col outline-none">
              <ActivityPage
                project={project}
                embedded
                onOpenSession={onOpenSession}
                onOpenCommit={(p, b, id) => (p === project || !onOpenProjectCommit ? openCommit(b, id) : onOpenProjectCommit(p, b, id))}
              />
            </TabsContent>
          </HostNotice>
        </div>
      </div>
    </Tabs>
  )

}
