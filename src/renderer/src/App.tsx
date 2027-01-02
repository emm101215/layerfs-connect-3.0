import { useCallback, useEffect, useRef, useState } from 'react'
import { projectKey, projectLabel, type ProjectSummary } from '@shared/host-api'
import { parseHash, serializeHash, type RouteTarget } from '@shared/hash-route'

import { AppSidebar, type NavId, type Selection } from '@/components/app-sidebar'
import { ActivityPage } from '@/components/activity/activity-page'
import { viewTransition } from '@/components/motion/view-transition'
import { FirstUse } from '@/components/first-use'
import { LayerFSLogPage } from '@/components/log/layerfs-log-page'
import { DeleteProjectDialog } from '@/components/projects/delete-project-dialog'
import { NewProjectDialog } from '@/components/projects/new-project-dialog'
import { ProjectView } from '@/components/projects/project-view'
import { ProjectsHome } from '@/components/projects/projects-home'
import { SandboxWorkspacePage } from '@/components/sandbox/sandbox-workspace-page'
import { SessionPage } from '@/components/sessions/session-page'
import { SettingsPage } from '@/components/settings/settings-page'
import { StoragePage } from '@/components/storage/storage-page'
import { TabErrorBoundary } from '@/components/tabs/tab-error-boundary'
import { focusOf, setGo } from '@/components/tabs/go'
import { sameTarget, useTabs, type ProjectLocation, type TabPlace, type TabTarget } from '@/components/tabs/use-tabs'
import { Button } from '@/components/ui/button'
import { SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { UpgradeScreen, useConversion } from '@/components/upgrade-screen'
import { WindowBar } from '@/components/window-bar'
import { enterHome, useStart } from '@/host/start'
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

/** The ids of what a place is about, and of the page it came out of: their titles carry over. */
function carriedBy(...places: (Pick<TabTarget, 'selected' | 'location'> | undefined)[]): string[] {
  return places.flatMap((place) => {
    if (!place) return []
    const { selected, location } = place
    const store = selected.kind === 'nav' && location?.focus ? [`store/${focusOf(location.focus)?.name}`] : []
    return [selected.id, ...store, ...(location?.project ? [location.project] : [])]
  })
}

/** What the LayerFS Log or Sandbox / Workspace is about. A link may say either in `focus` too. */
function aboutOf(location: ProjectLocation | undefined): { project?: string; workspace?: string } {
  const focus = focusOf(location?.focus)
  const focused = (kind: string) => (focus?.kind === kind ? focus.name : undefined)
  return { project: location?.project ?? focused('project'), workspace: location?.workspace ?? focused('workspace') }
}

/** A project belongs to Projects; a Session, to the section it was opened from. */
function sectionOf({ selected, back }: { selected: Selection; back?: readonly TabPlace[] }): NavId {
  if (selected.kind !== 'session') return selected.kind === 'nav' ? selected.id : 'projects'
  const from = back?.findLast((place) => place.selected.kind !== 'session')
  return from ? sectionOf(from) : 'projects'
}

function readDesktopSidebarPreference(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORE) === 'open'
  } catch {
    return false
  }
}

export function App() {
  const conversion = useConversion()
  const { home: found } = useStart()
  const empty = typeof found === 'object' ? found : null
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
  const here = useRef(tab)
  here.current = tab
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
      viewTransition(() => tabs.openHere(next), { carry: carriedBy(next, here.current) })
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [tabs.openHere])

  const open = (target: TabTarget) => {
    if (sameTarget(selected, target.selected) && !target.location) return
    viewTransition(() => tabs.open(target), { carry: carriedBy(tab, target) })
  }
  /** What these two pages were about when they were left: the sidebar leads back to that. */
  const about = useRef<Partial<Record<NavId, ProjectLocation>>>({})
  if (page === 'log' || page === 'sandbox') about.current[page] = tab.location
  const select = (next: Selection) => {
    if (next.kind !== 'nav' || next.id !== page) return open({ selected: next, location: next.kind === 'nav' ? about.current[next.id] : undefined })
    if (page === 'storage' && tab.location?.focus) openStore(null)
  }
  const openSession = (sessionId: string, title?: string) => open({ selected: { kind: 'session', id: sessionId, title } })
  const openProject = (id: string) => open({ selected: { kind: 'project', id }, location: { tab: 'history' } })
  const openProjectCommit = (project: string, branch: string | undefined, commitId: string) =>
    open({
      selected: { kind: 'project', id: project },
      location: { tab: 'history', ...(branch ? { branch } : {}), commit: commitId },
    })
  const openStorageProject = (id: string, from?: string) =>
    viewTransition(() => tabs.openHere({ selected: { kind: 'project', id }, location: { tab: 'history' } }, from ?? t('Storage')), { carry: carriedBy(tab, { selected: { kind: 'project', id } }) })

  useEffect(() =>
    setGo((place) => {
      if (!('page' in place)) return open({ selected: { kind: 'project', id: place.project }, ...(place.tab ? { location: { tab: place.tab } } : {}) })
      if (place.page === 'storage') return open({ selected: { kind: 'nav', id: place.page }, ...(place.focus ? { location: { focus: place.focus } } : {}) })
      const target: TabTarget = { selected: { kind: 'nav', id: place.page }, location: { project: place.project, workspace: place.workspace } }
      if (page === place.page) return open(target)
      // The name of what it is opened out of marks the way back (see linkedBack).
      viewTransition(() => tabs.openHere(target, placeLabel(tab)), { carry: carriedBy(tab, target) })
    }),
  )

  const cameFrom: TabPlace | undefined = tab.back?.at(-1)
  const goBack = () => viewTransition(() => tabs.go(-1), { carry: carriedBy(tab, cameFrom) })
  const placeLabel = (place: TabPlace): string =>
    place.selected.kind === 'project'
      ? projectLabel(place.selected.id)
      : place.selected.kind === 'session'
        ? place.selected.title ?? t('Session')
        : t(PAGE_LABELS[place.selected.id])
  const backLabel = cameFrom?.label ?? (cameFrom ? placeLabel(cameFrom) : undefined)
  const pageBack = (board: NavId) =>
    cameFrom && backLabel && !(cameFrom.selected.kind === 'nav' && cameFrom.selected.id === board && !cameFrom.location?.focus)
      ? { label: backLabel, onBack: goBack, carry: `title:${cameFrom.selected.id}` }
      : undefined

  /** These two are pages of the sidebar: they lead back only to what a link opened them out of. */
  const linkedBack = (board: NavId) => (cameFrom?.label ? pageBack(board) : undefined)
  const { project, workspace } = aboutOf(tab.location)
  const place = (location: ProjectLocation) => tabs.updateLocation(tab.id, () => location)

  const openStore = (name: string | null) => {
    const carry = [...carriedBy(tab), 'storage', ...(name ? [`store/${name}`] : [])]
    if (name) return viewTransition(() => tabs.openHere({ selected: { kind: 'nav', id: 'storage' }, location: { focus: `store:${name}` } }, t('Storage')), { carry })
    if (cameFrom?.selected.kind === 'nav' && cameFrom.selected.id === 'storage' && !cameFrom.location?.focus) goBack()
    else viewTransition(() => tabs.openHere({ selected: { kind: 'nav', id: 'storage' } }), { carry })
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
        ? selected.title ?? t('Session')
        : t(PAGE_LABELS[selected.id])
    document.title = empty ? 'LayerFS Connect' : `${label} · LayerFS Connect`
  }, [selected, locale, t, empty])

  const updateProjectLocation = (location: { tab?: string; branch?: string; commit?: string }) => {
    tabs.updateLocation(tab.id, (previous: ProjectLocation | undefined) => {
      const next: ProjectLocation = { ...previous, ...location }
      if ('commit' in location && location.commit === undefined) delete next.commit
      if ('branch' in location && location.branch === undefined) delete next.branch
      return next
    })
  }

  if (conversion) return <UpgradeScreen refusal={conversion} />
  // A home that was just made has nothing yet that another place could be about.
  const goIn = () => viewTransition(() => {
    tabs.closeWhere((place) => place.selected.kind !== 'nav' || place.selected.id !== 'projects')
    enterHome()
  })
  if (empty) return <FirstUse home={empty} onEnter={goIn} />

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
          section={sectionOf(tab)}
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
                />
              )}
              {selected.kind === 'project' && (
                <ProjectView
                  key={`${tab.id}:${selected.id}`}
                  project={selected.id}
                  backLabel={backLabel}
                  backCarry={`title:${cameFrom?.selected.id ?? 'projects'}`}
                  onBack={() => (cameFrom ? goBack() : select({ kind: 'nav', id: 'projects' }))}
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
                  title={selected.title}
                  back={{
                    label: backLabel ?? t('Projects'),
                    onBack: () => (cameFrom ? goBack() : select({ kind: 'nav', id: 'projects' })),
                    carry: `title:${cameFrom?.selected.id ?? 'projects'}`,
                  }}
                  onOpenProject={openProject}
                  onOpenCommit={openProjectCommit}
                />
              )}
              {page === 'activity' && <ActivityPage key={tab.id} onOpenSession={openSession} onOpenCommit={openProjectCommit} />}
              {page === 'log' && (
                <LayerFSLogPage
                  key={tab.id}
                  projects={projects}
                  project={project}
                  onProject={(project) => place({ project })}
                  onOpenProject={openProject}
                  onOpenSession={openSession}
                  onOpenCommit={openProjectCommit}
                  back={linkedBack('log')}
                />
              )}
              {page === 'sandbox' && (
                <SandboxWorkspacePage
                  key={tab.id}
                  projects={projects}
                  project={project}
                  workspace={workspace}
                  onPlace={(project, workspace) => place({ project, workspace })}
                  onNewProject={() => setNewProjectOpen(true)}
                  onOpenCommit={openProjectCommit}
                  back={linkedBack('sandbox')}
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
            for (const left of ['log', 'sandbox'] as const) if (about.current[left]?.project === key) delete about.current[left]
            if (project === key) place({})
          }}
        />
      )}
    </TooltipProvider>
  )
}
