// Sandbox / Workspace: what is mounted for a project, and beside it the terminal of the mount that is
// chosen. The address names both, so a link leads to the very mount. One that is asked for and is not
// there is said to be missing: nothing else is opened in its place.
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { projectKey } from '@shared/host-api'

import { ArrowsRotate, FolderConnection, FolderMinus, FolderOpen, HelpCircle, MoreH, Plus, Trash2 } from '@/components/icons'
import { PageHeader } from '@/components/motion/page-header'
import { EndMount, type Ending } from '@/components/projects/end-mount'
import { Again, mountFacts, mountWords, nameOf, reasonOf, Words } from '@/components/projects/mount-lines'
import { AsyncBanner, BusyButton, Empty, HostNotice, LoadError, Loading } from '@/components/projects/states'
import { MountList } from '@/components/sandbox/mount-list'
import { Terminal } from '@/components/sandbox/terminal'
import { Copyable } from '@/components/shared/copy-button'
import { type FactItem, FactsButton } from '@/components/shared/facts-button'
import { Split } from '@/components/shared/split'
import { go } from '@/components/tabs/go'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { when } from '@/data/format'
import { projectChoices } from '@/data/project-choices'
import { mountsCalled, referenceOf } from '@/data/workspaces'
import { useReadable } from '@/host/start'
import { askAgain, dismiss, firstRow, isEmpty, type MountRow, openMounts, readMounts, rowsOf, useMounts } from '@/host/use-mounts'
import type { ProjectCatalog } from '@/host/use-projects'
import { useI18n } from '@/i18n'

interface SandboxWorkspacePageProps {
  projects: ProjectCatalog
  project?: string
  /** The mount that is open, by any of its names (see mountsCalled). */
  workspace?: string
  /** Puts what the page is about into its address. */
  onPlace: (project: string, workspace?: string) => void
  onNewProject: () => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
  back?: { label: string; onBack: () => void; carry?: string }
}

export function SandboxWorkspacePage({ projects, project, workspace, onPlace, onNewProject, onOpenCommit, back }: SandboxWorkspacePageProps) {
  const { t } = useI18n()
  const mounts = useMounts(project ?? '')
  const [ending, setEnding] = useState<Ending | null>(null)
  useEffect(() => { if (project) void openMounts(project) }, [project])
  const refresh = () => { if (project) void readMounts(project) }
  useReadable(refresh)

  const sandboxes = mounts?.sandboxes
  const rows = mounts ? rowsOf(mounts) : []
  const called = workspace === undefined ? [] : mountsCalled(rows, workspace, ({ ws }) => ws)
  const chosen = called.length === 1 ? called[0] : undefined

  // Where nobody said which project, or which mount: the first one that is found, and it stays that one.
  const firstProject = project ? undefined : projects.data?.[0] && projectKey(projects.data[0])
  const first = workspace === undefined && mounts ? firstRow(mounts) : undefined
  const firstMount = first && referenceOf(first.ws)
  useLayoutEffect(() => {
    if (firstProject) onPlace(firstProject)
    else if (project && firstMount !== undefined) onPlace(project, firstMount)
  }, [project, firstProject, firstMount, onPlace])

  /** What they were called, for when one is not there any more: a reference says nothing to a reader. */
  const names = useRef(new Map<string, string>())
  for (const { ws } of rows) names.current.set(referenceOf(ws), nameOf(ws))
  /** The one beside the open one, to go on to when the reader ends that. */
  const beside = useRef<MountRow>(undefined)
  const at = rows.findIndex((row) => row === chosen)
  if (chosen) beside.current = rows[at + 1] ?? rows[at - 1]
  const goOn = () => { if (project) onPlace(project, beside.current && referenceOf(beside.current.ws)) }

  const isReading = !!mounts?.listing || !!sandboxes?.some((state) => state.reading)
  const reading = <Loading label={t('Reading Sandboxes and Workspaces…')} />
  const open = (project: string): ReactNode => {
    if (!sandboxes) return mounts?.error ? <LoadError error={mounts.error} what={t('Workspaces')} onRetry={refresh} retrying={mounts.listing} /> : reading
    if (!rows.length && !workspace && sandboxes.every(isEmpty)) return <Empty icon={FolderConnection} title={t('No Workspaces mounted')} />
    return (
      <Split id="sandbox" label={t('Width of the list')} list={<MountList sandboxes={sandboxes} rows={rows} chosen={chosen?.id} onChoose={({ ws }) => onPlace(project, referenceOf(ws))} onCheck={(key) => void askAgain(project, key)} />}>
        {chosen ? (
          <>
            <MountBar row={chosen} onCheck={() => void askAgain(project, chosen.in.key)} onDismiss={() => { dismiss(project, chosen.id); goOn() }} onOpenCommit={(branch, id) => onOpenCommit(project, branch, id)} />
            {chosen.unclean
              ? <p className="text-sm break-words text-muted-foreground">{reasonOf(chosen.unclean)}</p>
              : <Terminal key={chosen.id} id={chosen.id} reference={referenceOf(chosen.ws)} />}
          </>
        ) : isReading ? reading : workspace !== undefined && (
          <Empty icon={HelpCircle} title={t(called.length ? 'More than one mount is called {name}' : '{name} is not mounted', { name: names.current.get(workspace) ?? workspace })}>
            {called.length ? t('Choose the one you mean from the list.') : sandboxes.some(({ error }) => error) && t('Some Sandboxes did not say what is mounted in them.')}
          </Empty>
        )}
      </Split>
    )
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageHeader
        width="max-w-none"
        title={t('Sandbox / Workspace')}
        carry="title:sandbox"
        back={back}
        badges={project && (
          <Select value={project} onValueChange={(next) => onPlace(next)}>
            <SelectTrigger aria-label={t('Project')} title={project} data-carry={`title:${project}`} className="max-w-64 min-w-0 rounded-full border-0 bg-muted pl-4 font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectGroup>{projectChoices(projects.data, [project]).map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup>
            </SelectContent>
          </Select>
        )}
        actions={project && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={t('More actions')} title={t('More actions')}><MoreH aria-hidden="true" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuGroup>
                <DropdownMenuItem onSelect={() => go.project(project, 'workspaces')}><FolderOpen aria-hidden="true" />{t('Open project Workspaces')}</DropdownMenuItem>
                <DropdownMenuItem disabled={isReading} onSelect={refresh}><ArrowsRotate aria-hidden="true" />{t('Refresh')}</DropdownMenuItem>
              </DropdownMenuGroup>
              {chosen?.may.unmount && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onSelect={() => setEnding({ row: chosen, discard: false })}><FolderMinus aria-hidden="true" /><span className="truncate">{t('Unmount {name}', { name: nameOf(chosen.ws) })}</span></DropdownMenuItem>
                    {chosen.may.discard && <DropdownMenuItem variant="destructive" onSelect={() => setEnding({ row: chosen, discard: true })}><Trash2 aria-hidden="true" />{t('Discard & unmount')}</DropdownMenuItem>}
                  </DropdownMenuGroup>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      />
      <div className="mx-auto flex min-h-0 w-full min-w-0 max-w-none flex-1 flex-col gap-8 px-8 pt-3 pb-6 @min-[56rem]/workspace:px-12">
        <HostNotice shown={!!sandboxes}>
          {sandboxes && mounts.error && <AsyncBanner kind="stale" detail={reasonOf(mounts.error)} action={<BusyButton variant="outline" size="sm" busy={mounts.listing} onClick={refresh}>{t(mounts.listing ? 'Reading…' : 'Retry')}</BusyButton>} />}
          {project ? open(project)
            : projects.error && !projects.data ? <LoadError error={projects.error} what={t('Projects')} onRetry={projects.reload} retrying={projects.loading} />
              : projects.data?.length === 0 ? <Empty icon={FolderOpen} title={t('No projects yet')} action={<Button size="sm" onClick={onNewProject}><Plus data-icon="inline-start" />{t('Create project')}</Button>} />
                : <Loading label={t('Reading projects…')} />}
        </HostNotice>
      </div>
      {project && ending && (
        <EndMount
          key={`${ending.row.id}:${ending.discard}`}
          project={project}
          ending={ending}
          now={rows.find((row) => row.id === ending.row.id)}
          onClose={() => setEnding(null)}
          onEnded={goOn}
        />
      )}
    </div>
  )
}

interface MountBarProps {
  row: MountRow
  onCheck: () => void
  onDismiss: () => void
  onOpenCommit: (branch: string | undefined, commitId: string) => void
}

/** Which mount it is, and what needs a look about it. One line where there is room for it, so that the terminal stays where it is from mount to mount. */
function MountBar({ row, onCheck, onDismiss, onOpenCommit }: MountBarProps) {
  const { t } = useI18n()
  const { ws, in: { sandbox, reading }, may } = row
  const reference = referenceOf(ws)
  const facts: FactItem[] = [
    ...mountFacts(row, onOpenCommit),
    { label: t('Reference'), value: <Copyable text={reference} label={t('Copy reference')}><code>{reference}</code></Copyable> },
    { label: t('Runtime ID'), value: sandbox.runtimeId && <code>{sandbox.runtimeId}</code> },
    { label: t('Revision'), value: typeof ws.revision === 'number' && String(ws.revision) },
    { label: t('Content digest'), value: ws.root && <code>{ws.root}</code> },
    { label: t('Sandbox created'), value: typeof sandbox.created === 'number' && when(sandbox.created) },
  ]
  return (
    <div className="flex min-h-9 min-w-0 shrink-0 items-start gap-4 pb-4">
      <div className="flex min-h-9 min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
        <h2 title={nameOf(ws)} className="max-w-full truncate text-base font-medium">{nameOf(ws)}</h2>
        {ws.branch !== nameOf(ws) && <span title={ws.branch} className="max-w-full truncate text-sm text-muted-foreground">{ws.branch}</span>}
        <Words of={mountWords(row)} />
      </div>
      <div className="flex min-h-9 shrink-0 items-center gap-1">
        {may.check && <Again reading={reading} label="Check again" onClick={onCheck} />}
        {may.dismiss && <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>{t('Got it')}</Button>}
        <FactsButton label={t('Workspace facts')} facts={facts} />
      </div>
    </div>
  )
}
