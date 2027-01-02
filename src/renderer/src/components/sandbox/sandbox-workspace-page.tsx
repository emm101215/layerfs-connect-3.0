import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { Box, CircleAlert, FolderOpen, FolderTree, GitBranch, GripVertical, LoaderCircle, RefreshCw, Tag, Unplug } from 'lucide-react'
import { projectKey, projectLabel } from '@shared/host-api'

import { PageHeader } from '@/components/motion'
import { Empty, LoadError, Loading, uncertainError } from '@/components/projects/states'
import { ConfirmActionDialog } from '@/components/shared/confirm-action-dialog'
import { go } from '@/components/tabs/go'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { host } from '@/host/client'
import { useProjects } from '@/host/use-projects'
import { useI18n } from '@/i18n'
import { TerminalPanel } from './terminal-panel'
import { WorkspaceDetailPanel } from './workspace-detail'
import { WorkspaceSidebar } from './workspace-sidebar'
import { captureUnmountSnapshot, sandboxCanUnmount, snapshotMatchesSandbox, useSandboxWorkspaces, workspaceRecords } from './use-sandbox-workspaces'
import type { UnmountSnapshot, WorkspaceRecord } from './types'

export interface SandboxWorkspacePageProps {
  focus?: string
  project?: string
  workspaceRef?: string
  onOpenProject: (id: string) => void
  onOpenSession: (id: string) => void
}

export function SandboxWorkspacePage({ focus, project, workspaceRef, onOpenProject, onOpenSession }: SandboxWorkspacePageProps) {
  const { t } = useI18n()
  const projects = useProjects()
  const focusProject = focus?.startsWith('project:') ? focus.slice('project:'.length) : undefined
  const focusWorkspace = focus?.startsWith('workspace:') ? focus.slice('workspace:'.length) : undefined
  const requestedProject = project ?? focusProject
  const requestedWorkspace = workspaceRef ?? focusWorkspace
  const [selectedProject, setSelectedProject] = useState<string | null>(requestedProject ?? null)
  const [selectedWorkspace, setSelectedWorkspace] = useState<string | null>(requestedWorkspace ?? null)
  const [detailRef, setDetailRef] = useState<string | null>(null)
  const [split, setSplit] = useState(30)
  const [confirmation, setConfirmation] = useState<UnmountSnapshot | null>(null)
  const [confirmationInvalid, setConfirmationInvalid] = useState(false)
  const [mutationPending, setMutationPending] = useState(false)
  const [mutationError, setMutationError] = useState<Error | null>(null)
  const splitContainer = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setSelectedProject(requestedProject ?? null)
    setSelectedWorkspace(requestedWorkspace ?? null)
    setDetailRef(null)
    setConfirmation(null)
  }, [requestedProject, requestedWorkspace, focus])

  useEffect(() => {
    if (requestedProject) return
    const catalog = projects.data
    if (!catalog?.length) return
    setSelectedProject((current) => current && catalog.some((item) => projectKey(item) === current) ? current : projectKey(catalog[0]))
  }, [projects.data, requestedProject])

  const sandboxes = useSandboxWorkspaces(selectedProject)
  const entries = useMemo(() => sandboxes.entries ?? [], [sandboxes.entries])
  const records = useMemo(() => selectedProject ? workspaceRecords(entries, selectedProject) : [], [entries, selectedProject])
  const selectedRecord = records.find((record) => record.workspaceRef === selectedWorkspace) ?? null
  const detailRecord = records.find((record) => record.workspaceRef === detailRef) ?? null
  const requestedWorkspaceUnavailable = Boolean(
    requestedWorkspace
    && selectedWorkspace === requestedWorkspace
    && !selectedRecord
    && sandboxes.entries
    && entries.every((entry) => entry.readState !== 'loading')
  )

  useEffect(() => {
    if (!sandboxes.entries) return
    setSelectedWorkspace((current) => {
      if (requestedWorkspace && current === requestedWorkspace) return current
      if (current && records.some((record) => record.workspaceRef === current)) return current
      if (entries.some((entry) => entry.readState === 'loading')) return current
      return records[0]?.workspaceRef ?? null
    })
  }, [sandboxes.entries, entries, records, requestedWorkspace])

  const changeProject = (value: string) => {
    setSelectedProject(value)
    setSelectedWorkspace(null)
    setDetailRef(null)
    setConfirmation(null)
  }

  const refresh = () => {
    setConfirmation(null)
    setDetailRef(null)
    setMutationError(null)
    sandboxes.reload()
  }

  const beginUnmount = (record: WorkspaceRecord) => {
    if (!sandboxCanUnmount(record.sandbox)) return
    setDetailRef(null)
    setMutationError(null)
    setConfirmationInvalid(false)
    setConfirmation(captureUnmountSnapshot(record))
  }

  const confirmUnmount = async () => {
    const snapshot = confirmation
    if (!snapshot || mutationPending || confirmationInvalid) return
    setMutationPending(true)
    setMutationError(null)
    try {
      const latest = await host.sandbox(snapshot.sandboxName)
      if (!snapshotMatchesSandbox(snapshot, latest)) {
        setConfirmationInvalid(true)
        throw Object.assign(new Error(t('This Workspace changed, was unmounted, or can no longer be read safely. Refresh before opening a new unmount confirmation.')), { code: 'StaleWorkspace' })
      }
      await host.unmountWorkspace(snapshot.workspaceRef, false)
      setConfirmation(null)
      setDetailRef(null)
      sandboxes.reload()
    } catch (cause) {
      setConfirmationInvalid(true)
      setMutationError(cause instanceof Error ? cause : new Error(String(cause)))
    } finally {
      setMutationPending(false)
    }
  }

  const updateSplit = (clientX: number) => {
    const bounds = splitContainer.current?.getBoundingClientRect()
    if (!bounds || bounds.width <= 0) return
    setSplit(Math.min(45, Math.max(24, ((clientX - bounds.left) / bounds.width) * 100)))
  }

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    updateSplit(event.clientX)
  }

  return (
    <div className="@container/sandbox flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <PageHeader
        className="shrink-0 border-b border-border bg-background"
        width="max-w-[100rem]"
        title={t('Sandbox / Workspace')}
        actions={
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Select value={selectedProject ?? ''} onValueChange={changeProject} disabled={!projects.data?.length}>
              <SelectTrigger className="w-56 max-w-[70vw]" aria-label={t('Current Project')}>
                <SelectValue placeholder={t('Select Project')} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {selectedProject && !(projects.data ?? []).some((item) => projectKey(item) === selectedProject) && (
                    <SelectItem value={selectedProject}>{projectLabel(selectedProject)}</SelectItem>
                  )}
                  {(projects.data ?? []).map((item) => <SelectItem key={projectKey(item)} value={projectKey(item)}>{projectLabel(projectKey(item))}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Button type="button" variant="outline" size="icon-sm" aria-label={t('Refresh')} title={t('Refresh')} disabled={!selectedProject || sandboxes.loading} onClick={refresh}>
              <RefreshCw className={sandboxes.loading ? 'animate-spin motion-reduce:animate-none' : ''} />
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={!selectedProject} onClick={() => { if (selectedProject) go.project(selectedProject, 'workspaces') }}>
              <FolderTree data-icon="inline-start" />{t('Open Project Workspaces')}
            </Button>
          </div>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full min-w-0 max-w-[100rem] flex-col gap-4 px-6 pt-4 pb-6 @min-[48rem]/sandbox:h-full @min-[48rem]/sandbox:min-h-0 @min-[48rem]/sandbox:overflow-y-auto @min-[56rem]/workspace:px-8">
          <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-2 rounded-xl bg-muted/30 px-4 py-2 text-sm @min-[32rem]/sandbox:grid-cols-2 @min-[56rem]/sandbox:grid-cols-4">
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <GitBranch aria-hidden="true" className="size-3.5 shrink-0" />
                {t('Branch')}
              </dt>
              <dd className="min-w-0 truncate font-mono text-foreground" title={selectedRecord?.branch || undefined}>
                {selectedRecord ? selectedRecord.branch || t('Not reported') : t('Not selected')}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <Box aria-hidden="true" className="size-3.5 shrink-0" />
                {t('Sandbox')}
              </dt>
              <dd className="min-w-0 truncate font-mono text-foreground" title={selectedRecord?.sandboxName}>
                {selectedRecord?.sandboxName || t('Not selected')}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <FolderOpen aria-hidden="true" className="size-3.5 shrink-0" />
                {t('Mount path')}
              </dt>
              <dd className="min-w-0 truncate font-mono text-foreground" title={selectedRecord?.mountPath}>
                {selectedRecord?.mountPath || t('Not selected')}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <Tag aria-hidden="true" className="size-3.5 shrink-0" />
                {t('Workspace ref')}
              </dt>
              <dd className="min-w-0 truncate font-mono text-foreground" title={selectedRecord?.workspaceRef}>
                {selectedRecord?.workspaceRef || t('Not selected')}
              </dd>
            </div>
          </dl>

          {requestedWorkspaceUnavailable && (
            <Alert variant="destructive" className="rounded-xl">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>{t('Requested Workspace unavailable')}</AlertTitle>
              <AlertDescription className="font-sans text-sm">
                {entries.some((entry) => entry.readState === 'error')
                  ? t('The requested Workspace could not be read. Retry the Sandbox details or select another Workspace manually.')
                  : t('The requested Workspace was not found in the authoritative Sandbox details. Select another Workspace manually.')}
              </AlertDescription>
            </Alert>
          )}

          {projects.error && !projects.data && !selectedProject ? (
            <LoadError error={projects.error} what={t('Projects')} onRetry={projects.reload} />
          ) : projects.loading && !projects.data && !selectedProject ? (
            <Loading label={t('Reading Projects…')} />
          ) : projects.data?.length === 0 && !selectedProject ? (
            <Empty icon={FolderTree} title={t('No Projects available')}>{t('Create or open a Project before inspecting its Sandboxes and Workspaces.')}</Empty>
          ) : sandboxes.error && !sandboxes.entries ? (
            <LoadError error={sandboxes.error} what={t('Project Sandboxes')} onRetry={sandboxes.reload} />
          ) : sandboxes.loading && !sandboxes.entries ? (
            <Loading label={t('Reading Sandbox records…')} />
          ) : sandboxes.entries ? (
            <div
              ref={splitContainer}
              className="grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-4 @min-[48rem]/sandbox:grid-cols-[var(--workspace-split)_0.75rem_minmax(0,1fr)] @min-[48rem]/sandbox:grid-rows-[minmax(0,1fr)] @min-[48rem]/sandbox:gap-0"
              style={{ '--workspace-split': `${split}%` } as CSSProperties}
            >
              <div className="flex max-h-[26rem] min-h-56 min-w-0 flex-col @min-[48rem]/sandbox:max-h-none @min-[48rem]/sandbox:min-h-0">
                <WorkspaceSidebar
                  entries={entries}
                  projectId={selectedProject ?? ''}
                  selectedWorkspaceRef={selectedWorkspace}
                  onSelect={setSelectedWorkspace}
                  onDetails={(record) => setDetailRef(record.workspaceRef)}
                  onRetry={sandboxes.reload}
                />
              </div>
              <div
                role="separator"
                aria-label={t('Resize Workspace and Terminal panels')}
                aria-orientation="vertical"
                aria-valuemin={24}
                aria-valuemax={45}
                aria-valuenow={Math.round(split)}
                tabIndex={0}
                onPointerDown={startResize}
                onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) updateSplit(event.clientX) }}
                onPointerUp={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowLeft') { event.preventDefault(); setSplit((value) => Math.max(24, value - 2)) }
                  if (event.key === 'ArrowRight') { event.preventDefault(); setSplit((value) => Math.min(45, value + 2)) }
                  if (event.key === 'Home') { event.preventDefault(); setSplit(24) }
                  if (event.key === 'End') { event.preventDefault(); setSplit(45) }
                }}
                className="relative z-10 hidden cursor-col-resize items-center justify-center text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none @min-[48rem]/sandbox:flex"
              >
                <GripVertical aria-hidden="true" className="size-3.5 shrink-0" />
              </div>
              <div className="relative flex min-h-[24rem] min-w-0 flex-col @min-[48rem]/sandbox:min-h-0">
                <TerminalPanel record={selectedRecord} />
              </div>
            </div>
          ) : (
            <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />{t('Reading Workspaces…')}</div>
          )}
        </div>
      </div>

      <WorkspaceDetailPanel
        record={detailRecord}
        open={detailRef !== null && detailRecord !== null}
        onOpenChange={(open) => { if (!open) setDetailRef(null) }}
        onOpenProject={onOpenProject}
        onOpenSession={onOpenSession}
        onUnmount={beginUnmount}
        mutationPending={mutationPending}
      />

      {confirmation && (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => {
            if (!open && !mutationPending) {
              setConfirmation(null)
              setMutationError(null)
              setConfirmationInvalid(false)
            }
          }}
          icon={Unplug}
          destructive={false}
          title={t('Unmount Workspace {name}?', { name: confirmation.name || confirmation.branch || confirmation.workspaceRef })}
          description={t('LayerFS will detach this exact Workspace mount without discarding uncommitted changes. The Workspace is read again immediately before the operation.')}
          subject={confirmation.workspaceRef}
          statusText={confirmationInvalid ? t('Stale confirmation — refresh required') : t('Mounted · exact Workspace snapshot captured')}
          impact={t('Affects Branch {branch} at {path} in Sandbox {sandbox}.', { branch: confirmation.branch, path: confirmation.path, sandbox: confirmation.sandboxName })}
          confirmLabel="Unmount"
          pendingLabel="Unmounting…"
          pending={mutationPending}
          confirmDisabled={confirmationInvalid}
          error={mutationError}
          uncertain={uncertainError(mutationError)}
          errorTitle={t('Could not unmount Workspace')}
          onConfirm={() => void confirmUnmount()}
        />
      )}
    </div>
  )
}
