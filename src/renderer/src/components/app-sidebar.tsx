import {
  Activity,
  ChevronRight,
  Database,
  FolderClosed,
  PanelLeftClose,
  Plus,
  RotateCw,
  ScrollText,
  Settings,
  SquareTerminal,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { projectKey, projectRef, type ProjectSummary } from '@shared/host-api'

import { LfsProject } from '@/components/lfs-icons'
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
import type { ProjectCatalog } from '@/host/use-projects'
import { useI18n } from '@/i18n'
import './app-shell.css'

export type NavId = 'projects' | 'storage' | 'settings' | 'activity' | 'log' | 'sandbox'
export type Selection =
  | { kind: 'nav'; id: NavId }
  | { kind: 'project'; id: string }
  | { kind: 'session'; id: string }

export const NAV_ITEMS: { id: NavId; label: string; icon: typeof FolderClosed }[] = [
  { id: 'projects', label: 'Projects', icon: FolderClosed },
  { id: 'storage', label: 'Storage', icon: Database },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'log', label: 'LayerFS Log', icon: ScrollText },
  { id: 'sandbox', label: 'Sandbox / Workspace', icon: SquareTerminal },
  { id: 'settings', label: 'Settings', icon: Settings },
]

interface AppSidebarProps {
  selected: Selection
  projects: ProjectCatalog
  onSelect: (selection: Selection, newTab?: boolean) => void
  onNewProject: () => void
  onDeleteProject: (project: ProjectSummary) => void
}

const inNewTab = (e: React.MouseEvent) => e.metaKey || e.ctrlKey
const RECENT_PROJECTS = 6

export function AppSidebar({
  selected,
  projects,
  onSelect,
  onNewProject,
  onDeleteProject,
}: AppSidebarProps) {
  const { t } = useI18n()
  const { open, setOpen } = useSidebar()
  const isMac = window.connect.platform === 'darwin'
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 1023px)').matches)
  const closeButton = useRef<HTMLButtonElement>(null)
  const prevOpen = useRef(open)

  useEffect(() => {
    if (prevOpen.current === open) return
    prevOpen.current = open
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

  const activePage: NavId | undefined = selected.kind === 'project' || selected.kind === 'session'
    ? 'projects'
    : selected.kind === 'nav'
      ? selected.id
      : undefined

  const recentProjects = useMemo(
    () => [...(projects.data ?? [])]
      .sort((a, b) => (toMs(b.created) ?? 0) - (toMs(a.created) ?? 0) || a.name.localeCompare(b.name))
      .slice(0, RECENT_PROJECTS),
    [projects.data],
  )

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
      <div
        inert={!open}
        data-open={open}
        data-compact={compact}
        style={{ width: open ? 'var(--sidebar-width)' : 0 }}
        className="shell-sidebar-wrap relative z-10 h-svh shrink-0 overflow-hidden transition-[width] duration-200 ease-out motion-reduce:transition-none"
      >
        <Sidebar collapsible="none" className="shell-sidebar sidebar-glass relative z-10 h-svh w-(--sidebar-width) shrink-0">
          <SidebarHeader className="shell-sidebar-header shrink-0 px-3 pt-2.5 pb-2 app-drag">
            <div className="flex min-w-0 items-center gap-2 px-1.5 app-no-drag">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/[0.09] text-primary">
                <LfsProject className="size-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground" title="LayerFS Connect">LayerFS Connect</span>
              <Button
                ref={closeButton}
                id="sidebar-close"
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setOpen(false)}
                aria-label={t('Hide sidebar')}
                title={`${t('Hide sidebar')} (${isMac ? '⌘B' : 'Ctrl+B'})`}
                className="size-7 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <PanelLeftClose aria-hidden="true" />
              </Button>
            </div>
          </SidebarHeader>

          <SidebarContent className="min-h-0 flex-1 gap-1 overflow-y-auto overscroll-contain px-2 pb-2">
            <SidebarGroup className="px-1 pt-0.5 pb-1">
              <SidebarMenu aria-label={t('Main navigation')} className="gap-0.5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon
                  return (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        isActive={activePage === item.id}
                        onClick={(e) => navigate({ kind: 'nav', id: item.id }, inNewTab(e))}
                        onAuxClick={(e) => { if (e.button === 1) navigate({ kind: 'nav', id: item.id }, true) }}
                        className="h-9 gap-2.5 rounded-lg px-2.5 text-sm font-normal [&_svg]:size-4"
                      >
                        <Icon aria-hidden="true" />
                        <span className="truncate">{t(item.label)}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroup>

            <SidebarGroup className="px-1 pt-1 pb-0">
              <Collapsible defaultOpen className="group/coll">
                <div className="flex min-w-0 items-center pr-1">
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="h-8 min-w-0 flex-1 justify-start gap-1 px-2 text-sm font-medium text-muted-foreground hover:text-foreground">
                      <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 transition-transform duration-150 group-data-[state=open]/coll:rotate-90" />
                      <span className="truncate">{t('Recent projects')}</span>
                      <span className="ml-auto tabular-nums text-muted-foreground">{projects.data?.length ?? 0}</span>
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
                    <div className="mx-1 mb-1 flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2 py-1.5 text-sm text-muted-foreground">
                      <span>{t('Projects unavailable')}</span>
                      <Button type="button" variant="ghost" size="sm" onClick={projects.reload} className="text-primary">
                        <RotateCw data-icon="inline-start" />{t('Retry')}
                      </Button>
                    </div>
                  ) : !projects.data ? (
                    <div className="flex flex-col gap-1 px-1 py-1" aria-busy="true" aria-label={t('Loading projects')}>
                      <Skeleton className="h-8 rounded-lg" />
                      <Skeleton className="h-8 rounded-lg" />
                    </div>
                  ) : recentProjects.length === 0 ? (
                    <p className="px-2 py-1 text-sm text-muted-foreground">{t('No projects yet')}</p>
                  ) : (
                    <SidebarMenu className="gap-0.5">
                      {recentProjects.map((project) => {
                        const key = projectKey(project)
                        return (
                          <SidebarMenuItem key={key} className="group/project relative min-w-0">
                            <SidebarMenuButton
                              type="button"
                              isActive={selected.kind === 'project' && selected.id === key}
                              onClick={(e) => navigate({ kind: 'project', id: key }, inNewTab(e))}
                              title={projectRef(key).store ? `${project.name} · ${projectRef(key).store}` : project.name}
                              className="h-8 gap-2 pl-2.5 text-sm [&_svg]:size-3.5"
                            >
                              <FolderClosed aria-hidden="true" />
                              <span className="min-w-0 flex-1 truncate">{project.name}</span>
                            </SidebarMenuButton>
                            <SidebarMenuAction
                              type="button"
                              showOnHover
                              aria-label={t('Delete project {name}', { name: project.name })}
                              title={t('Delete project')}
                              onClick={() => onDeleteProject(project)}
                              className="rounded-md text-muted-foreground hover:text-destructive [&>svg]:size-3.5"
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
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
      </div>
    </>
  )
}
