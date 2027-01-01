import { useCallback, useEffect, useRef, useState } from 'react'
import { projectKey, projectLabel, type ProjectSummary } from '@shared/host-api'
import { parseHash, serializeHash, type RouteTarget } from '@shared/hash-route'

import { AppSidebar, type NavId, type Selection } from '@/components/app-sidebar'
import { ActivityPage } from '@/components/activity/activity-page'
import { LayerFSLogPage } from '@/components/log/layerfs-log-page'
import { viewTransition } from '@/components/motion/view-transition'
import { DeleteProjectDialog } from '@/components/projects/delete-project-dialog'
import { NewProjectDialog } from '@/components/projects/new-project-dialog'
import { ProjectView } from '@/components/projects/project-view'
import { ProjectsHome } from '@/components/projects/projects-home'
import { SandboxWorkspacePage } from '@/components/sandbox/sandbox-workspace-page'
import { SessionPage } from '@/components/sessions/session-page'
import { SettingsPage } from '@/components/settings/settings-page'
import { StoragePage } from '@/components/storage/storage-page'
import { TabErrorBoundary } from '@/components/tabs/tab-error-boundary'
import { setGo } from '@/components/tabs/go'
import { sameTarget, useTabs, type ProjectLocation, type TabPlace, type TabTarget } from '@/components/tabs/use-tabs'
import { Button } from '@/components/ui/button'
import { SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { UpgradeScreen, useConversion } from '@/components/upgrade-screen'
import { WindowBar } from '@/components/window-bar'
import { useProjects } from '@/host/use-projects'
import { useI18n } from '@/i18n'

const SIDEBAR_STORE = 'connect.sidebar'
const COMPACT_SIDEBAR_QUERY = '(max-width: 1023px)'

const PAGE_LABELS: Record<NavId, string> = {
  projects: 'Projects',
  storage: 'Storage',
  settings: 'Settings',
  activity: 'Activity',
  log: 'LayerFS Log',
  sandbox: 'Sandbox / Workspace',
}

const home = (): TabTarget => ({ selected: { kind: 'nav', id: 'projects' } })

function hydrateRoute(route: RouteTarget): TabTarget {
  return {
    selected: route.selected,
    ...(route.location ? { location: route.location } : {}),
  }
}

const initialRoute = parseHash(window.location.hash)
const initialTarget = initialRoute ? hydrateRoute(initialRoute) : undefined

function readDesktopSidebarPreference(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORE) !== 'closed'
  } catch {
    return true
  }
}

export function App() {
  const conversion = useConversion()
  const { locale, t } = useI18n()
  const tabs = useTabs(home, initialTarget)
  const tab = tabs.active
  const selected = tab.selected
  const page = selected.kind === 'nav' ? selected.id : undefined
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [newProjectStore, setNewProjectStore] = useState<string | undefined>()
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null)
  const projects = useProjects()
  const mainRef = useRef<HTMLElement>(null)

  const desktopSidebarPref = useRef(readDesktopSidebarPreference())
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    window.matchMedia(COMPACT_SIDEBAR_QUERY).matches ? false : desktopSidebarPref.current)
  const showSidebar = useCallback((open: boolean) => {
    setSidebarOpen(open)
    if (!window.matchMedia(COMPACT_SIDEBAR_QUERY).matches) {
      desktopSidebarPref.current = open
      try {
        localStorage.setItem(SIDEBAR_STORE, open ? 'open' : 'closed')
      } catch {
        // preference lasts for this window only
      }
    }
  }, [])

  useEffect(() => {
    const media = window.matchMedia(COMPACT_SIDEBAR_QUERY)
    const onChange = (event: MediaQueryListEvent) => {
      setSidebarOpen(event.matches ? false : desktopSidebarPref.current)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const canonicalHash = serializeHash({
    selected,
    ...(tab.location ? { location: tab.location } : {}),
  })
  const canonicalRef = useRef(canonicalHash)
  canonicalRef.current = canonicalHash

  useEffect(() => {
    if (window.location.hash !== canonicalHash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${canonicalHash}`)
    }
  }, [canonicalHash])

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash
      const route = parseHash(hash)
      if (!route) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${canonicalRef.current}`)
        return
      }
      const next = hydrateRoute(route)
      if (serializeHash(next) === canonicalRef.current) {
        if (hash !== canonicalRef.current) {
          window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${canonicalRef.current}`)
        }
        return
      }
      viewTransition(() => tabs.openHere(next))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [tabs.openHere])

  const open = (target: TabTarget) => {
    if (sameTarget(selected, target.selected) && !target.location) return
    viewTransition(() => tabs.open(target))
  }
  const select = (next: Selection) =>
    next.kind === 'nav' && next.id === 'storage' && page === 'storage' && tab.location?.focus ? openStore(null)
      : open({ selected: next })
  const openSession = (sessionId: string) => open({ selected: { kind: 'session', id: sessionId } })
  const openProject = (id: string, branch?: string) =>
    open({ selected: { kind: 'project', id }, ...(branch ? { location: { tab: 'history', branch } } : {}) })
  const openProjectCommit = (project: string, branch: string | undefined, commitId: string) =>
    open({
      selected: { kind: 'project', id: project },
      location: { tab: 'history', ...(branch ? { branch } : {}), commit: commitId },
    })
  const openWorkspace = (project: string, workspaceRef: string) =>
    open({ selected: { kind: 'nav', id: 'sandbox' }, location: { project, workspace: workspaceRef } })
  const openStorageProject = (id: string, from?: string) =>
    viewTransition(() => tabs.openHere({ selected: { kind: 'project', id } }, from ?? t('Storage')))

  useEffect(() =>
    setGo((place) => {
      if ('page' in place) open({
        selected: { kind: 'nav', id: place.page },
        ...(place.focus || place.project || place.workspace
          ? { location: { focus: place.focus, project: place.project, workspace: place.workspace } }
          : {}),
      })
      else open({ selected: { kind: 'project', id: place.project }, ...(place.tab ? { location: { tab: place.tab } } : {}) })
    }),
  )

  const cameFrom: TabPlace | undefined = tab.back?.at(-1)
  const placeLabel = (place: TabPlace): string =>
    place.selected.kind === 'project'
      ? projectLabel(place.selected.id)
      : place.selected.kind === 'session'
        ? t('Session')
        : t(PAGE_LABELS[place.selected.id])
  const backLabel = cameFrom?.label ?? (cameFrom ? placeLabel(cameFrom) : undefined)
  const pageBack = (board: NavId) =>
    cameFrom && backLabel && !(cameFrom.selected.kind === 'nav' && cameFrom.selected.id === board && !cameFrom.location?.focus)
      ? { label: backLabel, onBack: () => viewTransition(() => tabs.go(-1)) }
      : undefined

  const openStore = (name: string | null) => {
    if (name) return viewTransition(() => tabs.openHere({ selected: { kind: 'nav', id: 'storage' }, location: { focus: `store:${name}` } }, t('Storage')))
    if (cameFrom?.selected.kind === 'nav' && cameFrom.selected.id === 'storage' && !cameFrom.location?.focus) viewTransition(() => tabs.go(-1))
    else viewTransition(() => tabs.openHere({ selected: { kind: 'nav', id: 'storage' } }))
  }

  useEffect(() => {
    const go = (delta: -1 | 1) => viewTransition(() => tabs.go(delta))
    const onKey = (e: KeyboardEvent) => {
      const mod = window.connect.platform === 'darwin' ? e.metaKey && !e.ctrlKey && !e.altKey : e.altKey && !e.ctrlKey && !e.metaKey
      if (!mod || e.shiftKey) return
      const [backKey, forwardKey] = window.connect.platform === 'darwin' ? ['BracketLeft', 'BracketRight'] : ['ArrowLeft', 'ArrowRight']
      const delta = e.code === backKey ? -1 : e.code === forwardKey ? 1 : 0
      if (!delta || (window.connect.platform !== 'darwin' && e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable]'))) return
      e.preventDefault()
      go(delta)
    }
    const onMouse = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return
      e.preventDefault()
      go(e.button === 3 ? -1 : 1)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  }, [tabs.go])

  useEffect(() => {
    if (window.connect.platform === 'darwin') {
      document.title = ''
      return
    }
    const label = selected.kind === 'project'
      ? projectLabel(selected.id)
      : selected.kind === 'session'
        ? t('Session')
        : t(PAGE_LABELS[selected.id])
    document.title = `${label} · LayerFS Connect`
  }, [selected, locale, t])

  const updateProjectLocation = (location: { tab?: string; branch?: string; commit?: string }) => {
    tabs.updateLocation(tab.id, (previous: ProjectLocation | undefined) => {
      const next: ProjectLocation = { ...previous, ...location }
      if ('commit' in location && location.commit === undefined) delete next.commit
      if ('branch' in location && location.branch === undefined) delete next.branch
      return next
    })
  }

  if (conversion) return <UpgradeScreen refusal={conversion} />

  return (
    <TooltipProvider>
      <Button asChild className="fixed top-3 left-1/2 z-50 -translate-x-1/2 -translate-y-[200%] shadow-md focus-visible:translate-y-0 motion-reduce:transition-none">
        <a
          href="#main-content"
          onClick={(event) => {
            event.preventDefault()
            const main = mainRef.current
            if (!main) return
            main.focus({ preventScroll: true })
            main.scrollIntoView({ block: 'nearest' })
          }}
        >
          {t('Skip to main content')}
        </a>
      </Button>
      <SidebarProvider open={sidebarOpen} onOpenChange={showSidebar} className="app-shell relative isolate h-svh min-h-0 w-full overflow-hidden">
        <AppSidebar
          selected={selected}
          projects={projects}
          onSelect={select}
          onNewProject={() => setNewProjectOpen(true)}
          onDeleteProject={setDeleteTarget}
        />
        <div className="canvas relative z-10 flex h-svh min-w-0 flex-1 flex-col">
          <WindowBar />
          <main ref={mainRef} id="main-content" tabIndex={-1} className="vt-page tab-body @container/workspace relative flex min-h-0 min-w-0 flex-1 flex-col outline-none">
            <TabErrorBoundary key={`${tab.id}:${selected.kind}:${selected.id}`}>
              {page === 'storage' && (
                <StoragePage
                  key={tab.id}
                  focus={tab.location?.focus}
                  catalog={projects}
                  onOpenProject={openStorageProject}
                  onOpenStore={openStore}
                  back={pageBack('storage')}
                  onAddProject={(store) => { setNewProjectStore(store); setNewProjectOpen(true) }}
                />
              )}
              {page === 'projects' && (
                <ProjectsHome
                  key={tab.id}
                  projects={projects}
                  onOpenProject={openProject}
                  onNewProject={() => setNewProjectOpen(true)}
                  onDeleteProject={setDeleteTarget}
                  onOpenSession={openSession}
                />
              )}
              {selected.kind === 'project' && (
                <ProjectView
                  key={`${tab.id}:${selected.id}`}
                  project={selected.id}
                  backLabel={backLabel}
                  onBack={() => (cameFrom ? viewTransition(() => tabs.go(-1)) : select({ kind: 'nav', id: 'projects' }))}
                  onOpenSession={openSession}
                  onOpenProjectCommit={openProjectCommit}
                  onDeleteProject={setDeleteTarget}
                  initialTab={tab.location?.tab}
                  initialBranch={tab.location?.branch}
                  initialCommit={tab.location?.commit}
                  onLocationChange={updateProjectLocation}
                />
              )}
              {selected.kind === 'session' && (
                <SessionPage
                  key={selected.id}
                  sessionId={selected.id}
                  onBack={() => (cameFrom ? viewTransition(() => tabs.go(-1)) : select({ kind: 'nav', id: 'projects' }))}
                  onOpenProject={(projectId) => openProject(projectId)}
                  onOpenCommit={openProjectCommit}
                />
              )}
              {page === 'activity' && <ActivityPage key={tab.id} onOpenSession={openSession} onOpenCommit={openProjectCommit} />}
              {page === 'log' && (
                <LayerFSLogPage
                  key={tab.id}
                  focus={tab.location?.focus}
                  project={tab.location?.project}
                  onOpenProject={openProject}
                  onOpenSession={openSession}
                  onOpenCommit={openProjectCommit}
                  onOpenWorkspace={openWorkspace}
                />
              )}
              {page === 'sandbox' && (
                <SandboxWorkspacePage
                  key={tab.id}
                  focus={tab.location?.focus}
                  project={tab.location?.project}
                  workspaceRef={tab.location?.workspace}
                  onOpenProject={openProject}
                  onOpenSession={openSession}
                />
              )}
              {page === 'settings' && <SettingsPage back={pageBack('settings')} />}
            </TabErrorBoundary>
          </main>
        </div>
      </SidebarProvider>
      <NewProjectDialog
        open={newProjectOpen}
        initialStore={newProjectStore}
        onOpenChange={(openNext) => { setNewProjectOpen(openNext); if (!openNext) setNewProjectStore(undefined) }}
        onCreated={(project) => { projects.add(project); openProject(projectKey(project)) }}
      />
      {deleteTarget && (
        <DeleteProjectDialog
          project={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDelete={async (key) => {
            await projects.remove(key)
            tabs.closeWhere((x) => x.selected.kind === 'project' && x.selected.id === key)
          }}
        />
      )}
    </TooltipProvider>
  )
}
