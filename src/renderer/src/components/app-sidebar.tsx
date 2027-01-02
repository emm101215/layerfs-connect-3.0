import { Activity, ArrowsRotate, ChevronRight, Database, DocText, Folder4, Plus, Settings2, SidebarLeft, SidebarLeft2, TerminalSquare, Trash2 } from '@/components/icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import { projectKey, projectRef, type ProjectSummary } from '@shared/host-api'

import { useFlip } from '@/components/motion/flip'
import { useIndicator } from '@/components/motion/indicator'
import { LfsProject } from '@/components/lfs-icons'
import { BusyButton } from '@/components/projects/states'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { toMs } from '@/data/format'
import { useStart } from '@/host/start'
import type { ProjectCatalog } from '@/host/use-projects'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import './app-shell.css'

export type NavId = 'projects' | 'storage' | 'settings' | 'activity' | 'log' | 'sandbox'
export type Selection =
  | { kind: 'nav'; id: NavId }
  | { kind: 'project'; id: string }
  /** `title`: as the page that opened it showed it. */
  | { kind: 'session'; id: string; title?: string }

export const NAV_ITEMS: { id: NavId; label: string; icon: typeof Folder4 }[] = [
  { id: 'projects', label: 'Projects', icon: Folder4 },
  { id: 'storage', label: 'Storage', icon: Database },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'log', label: 'LayerFS Log', icon: DocText },
  { id: 'sandbox', label: 'Sandbox / Workspace', icon: TerminalSquare },
  { id: 'settings', label: 'Settings', icon: Settings2 },
]

interface AppSidebarProps {
  selected: Selection
  /** The section the reader is in: a page opened out of one stays in it. */
  section: NavId
  projects: ProjectCatalog
  onSelect: (selection: Selection, newTab?: boolean) => void
  onNewProject: () => void
  onDeleteProject: (project: ProjectSummary) => void
}

const inNewTab = (e: React.MouseEvent) => e.metaKey || e.ctrlKey
const RECENT_PROJECTS = 6

export function AppSidebar({
  selected,
  section,
  projects,
  onSelect,
  onNewProject,
  onDeleteProject,
}: AppSidebarProps) {
  const { t } = useI18n()
  const { open, setOpen } = useSidebar()
  const { away } = useStart()
  const isMac = window.connect.platform === 'darwin'
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 1023px)').matches)
  const closeButton = useRef<HTMLButtonElement>(null)
  const prevOpen = useRef(open)

  useEffect(() => {
    if (prevOpen.current === open) return
    prevOpen.current = open
    // Follow the button that was just pressed; focus that is in the page stays there.
    if (document.activeElement && document.activeElement !== document.body) return
    if (open) closeButton.current?.focus()
    else document.getElementById('sidebar-toggle')?.focus()
  }, [open])

  useEffect(() => {
    const mql = window.matchMedia('(max-width: 1023px)')
    const onChange = () => setCompact(mql.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!open || !compact) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, compact, setOpen])

  const recentProjects = useMemo(
    () => [...(projects.data ?? [])]
      .sort((a, b) => (toMs(b.created) ?? 0) - (toMs(a.created) ?? 0) || a.name.localeCompare(b.name))
      .slice(0, RECENT_PROJECTS),
    [projects.data],
  )

  const recent = useRef<HTMLUListElement>(null)
  useFlip(recent, { leave: true })
  const nav = useIndicator<HTMLUListElement>({ selector: '[data-active="true"]' })

  const navigate = (selection: Selection, newTab = false) => {
    onSelect(selection, newTab)
    if (compact && !newTab) setOpen(false)
  }

  return (
    <>
      {open && compact && (
        <div
          aria-hidden="true"
          data-slot="sidebar-scrim"
          onClick={() => setOpen(false)}
          className="shell-sidebar-dismiss app-no-drag"
        />
      )}
      <div data-open={open} data-compact={compact} className="shell-sidebar-wrap relative z-10 h-svh shrink-0">
        <Sidebar collapsible="none" className="shell-sidebar sidebar-glass h-svh">
          <SidebarHeader className="shell-sidebar-header shrink-0 px-6 pt-13 pb-3 app-drag">
            <div className="flex h-10 min-w-0 items-center app-no-drag">
              {open ? (
                <>
                  <span className="flex size-10 shrink-0 items-center justify-center text-foreground"><LfsProject aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1 truncate pl-1 text-sm font-medium text-foreground" title="LayerFS Connect">LayerFS Connect</span>
                  <Button
                    ref={closeButton}
                    id="sidebar-close"
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setOpen(false)}
                    aria-label={t('Hide sidebar')}
                    title={`${t('Hide sidebar')} (${isMac ? '⌘B' : 'Ctrl+B'})`}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <SidebarLeft2 aria-hidden="true" />
                  </Button>
                </>
              ) : (
                <Button
                  id="sidebar-toggle"
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setOpen(true)}
                  aria-label={t('Show sidebar')}
                  title={`${t('Show sidebar')} (${isMac ? '⌘B' : 'Ctrl+B'})`}
                  className="group/logo size-10 text-foreground"
                >
                  <LfsProject className="group-hover/logo:hidden group-focus-visible/logo:hidden" />
                  <SidebarLeft aria-hidden="true" className="hidden group-hover/logo:block group-focus-visible/logo:block" />
                </Button>
              )}
            </div>
          </SidebarHeader>

          <SidebarContent className="min-h-0 flex-1 gap-6 overflow-x-hidden overflow-y-auto overscroll-contain px-6 pb-6">
            <SidebarGroup className="p-0">
              <SidebarMenu ref={nav.container} aria-label={t('Main navigation')} className="relative isolate gap-3">
                <span ref={nav.indicator} aria-hidden="true" className="indicator -z-10 rounded-xl bg-sidebar-accent" />
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon
                  return (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        isActive={section === item.id}
                        onClick={(e) => navigate({ kind: 'nav', id: item.id }, inNewTab(e))}
                        onAuxClick={(e) => { if (e.button === 1) navigate({ kind: 'nav', id: item.id }, true) }}
                        aria-label={t(item.label)}
                        title={open ? undefined : t(item.label)}
                        className={cn('h-10 gap-3 rounded-xl px-2 text-sm font-normal text-muted-foreground data-active:bg-transparent data-active:text-foreground data-active:hover:bg-transparent', !open && 'w-10')}
                      >
                        <Icon aria-hidden="true" />
                        {open && <span className="truncate">{t(item.label)}</span>}
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroup>

            {open && <SidebarGroup className="p-0">
              <Collapsible defaultOpen className="group/coll">
                <div className="flex min-w-0 items-center pr-1">
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="h-8 min-w-0 flex-1 justify-start gap-1 px-2 text-sm font-medium text-muted-foreground hover:text-foreground aria-expanded:bg-transparent aria-expanded:text-muted-foreground">
                      <ChevronRight aria-hidden="true" className="shrink-0 transition-transform duration-150 group-data-[state=open]/coll:rotate-90" />
                      <span className="truncate">{t('Recent projects')}</span>
                      {projects.data && <span className="ml-auto tabular-nums text-muted-foreground">{projects.data.length}</span>}
                    </Button>
                  </CollapsibleTrigger>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t('New project')} onClick={onNewProject} className="size-7 text-muted-foreground hover:text-foreground">
                        <Plus aria-hidden="true" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('New project')}</TooltipContent>
                  </Tooltip>
                </div>
                <CollapsibleContent className="pt-1">
                  {projects.error && !projects.data ? (
                    <div className="mx-1 mb-1 flex flex-wrap items-center gap-2 px-2 py-2 text-sm text-muted-foreground">
                      <span>{t('Projects unavailable')}</span>
                      {!away && (
                        <BusyButton variant="ghost" size="sm" busy={projects.loading} onClick={projects.reload} className="text-primary">
                          <ArrowsRotate data-icon="inline-start" />{t(projects.loading ? 'Reading…' : 'Retry')}
                        </BusyButton>
                      )}
                    </div>
                  ) : !projects.data ? (
                    <div className="flex flex-col gap-1 px-1 py-1" aria-busy="true" aria-label={t('Loading projects')}>
                      <Skeleton className="h-8 rounded-lg" />
                      <Skeleton className="h-8 rounded-lg" />
                    </div>
                  ) : recentProjects.length === 0 ? (
                    <p className="px-2 py-1 text-sm text-muted-foreground">{t('No projects yet')}</p>
                  ) : (
                    <SidebarMenu ref={recent} className="relative gap-1">
                      {recentProjects.map((project) => {
                        const key = projectKey(project)
                        return (
                          <SidebarMenuItem key={key} data-flip={key} className="group/project relative min-w-0">
                            <SidebarMenuButton
                              type="button"
                              isActive={selected.kind === 'project' && selected.id === key}
                              onClick={(e) => navigate({ kind: 'project', id: key }, inNewTab(e))}
                              title={projectRef(key).store ? `${project.name} · ${projectRef(key).store}` : project.name}
                              className="h-8 gap-2 pl-3 text-sm"
                            >
                              <Folder4 aria-hidden="true" />
                              <span className="min-w-0 flex-1 truncate">{project.name}</span>
                            </SidebarMenuButton>
                            <SidebarMenuAction
                              type="button"
                              showOnHover
                              aria-label={t('Delete project {name}', { name: project.name })}
                              title={t('Delete project')}
                              onClick={() => onDeleteProject(project)}
                              className="rounded-md text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 aria-hidden="true" />
                            </SidebarMenuAction>
                          </SidebarMenuItem>
                        )
                      })}
                    </SidebarMenu>
                  )}
                </CollapsibleContent>
              </Collapsible>
            </SidebarGroup>}
          </SidebarContent>
        </Sidebar>
      </div>
    </>
  )
}
