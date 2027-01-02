import { useEffect, useRef, useState } from 'react'
import { projectKey, type ProjectSummary, type SandboxInfo } from '@shared/host-api'

import { storeFacts, useStorageView } from '@/components/projects/store-facts'
import { ConfirmActionDialog } from '@/components/shared/confirm-action-dialog'
import { Button } from '@/components/ui/button'
import { canForce } from '@/data/workspaces'
import { host, HostError, NotSent, uncertainError } from '@/host/client'
import { t, useI18n } from '@/i18n'

interface DeleteProjectDialogProps {
  project: ProjectSummary
  onClose: () => void
  /** Deletes the project with this key (`<store>/<project>`). */
  onDelete: (key: string) => Promise<void>
}

export function DeleteProjectDialog({ project, onClose, onDelete }: DeleteProjectDialogProps) {
  useI18n()
  const store = storeFacts(project, useStorageView())
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const inFlight = useRef(false)
  /** Null while they are being listed; `unlisted` when that failed, which is not that there are none. */
  const [sandboxes, setSandboxes] = useState<SandboxInfo[] | null>(null)
  const [unlisted, setUnlisted] = useState(false)
  const [unknown, setUnknown] = useState<string[]>([])
  const readSandboxes = () =>
    host.projectSandboxes(projectKey(project)).then(
      (list) => { setSandboxes(list); setUnlisted(false) },
      () => { setSandboxes((known) => known ?? []); setUnlisted(true) },
    )
  useEffect(() => {
    void readSandboxes()
  }, [project.key]) // eslint-disable-line react-hooks/exhaustive-deps

  async function remove(close: boolean, force = false) {
    if (inFlight.current) return
    inFlight.current = true
    setDeleting(true)
    setError(null)
    setUncertain(false)
    try {
      if (close) {
        const closed = await host.closeSandboxes(projectKey(project), force)
        setUnknown(closed.flatMap((c) => c.unknown ?? []))
      }
      await onDelete(projectKey(project))
      onClose()
    } catch (cause) {
      const code = cause instanceof HostError ? cause.code : ''
      const failure = cause instanceof Error ? cause : new Error(String(cause))
      const known = code === 'InUse'
        ? t('A Sandbox of this project is still open. Close its Sandboxes, then delete.')
        : code === 'Unsupported' && store.family === 'postgresql'
          ? t('A project in a PostgreSQL Store cannot be deleted by LayerFS 2.0 yet. Disconnect the Store on Storage to drop it from this home.')
          : null
      setError(known && cause instanceof HostError ? new HostError(cause.code, `${known} ${cause.message}`, cause.status) : failure)
      setUncertain(!(cause instanceof NotSent) && (close || uncertainError(cause)))
      void readSandboxes()
      inFlight.current = false
      setDeleting(false)
    }
  }
  const open = sandboxes ?? []
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(next) => { if (!next) onClose() }}
      title={t('Delete {name}?', { name: project.name })}
      description={
        <>
          {t('This permanently deletes the project and its history from the Store {store}. This cannot be undone.', { store: store.name })}
          {open.length > 0 && <span className="block">{t(open.length === 1 ? 'Its Sandbox {names} closes first.' : 'Its Sandboxes {names} close first.', { names: open.map((s) => s.name).join(', ') })}</span>}
          {unlisted && <span className="block">{t('Its Sandboxes could not be listed. If one is open, LayerFS refuses to delete it.')}</span>}
        </>
      }
      confirmLabel={t('Delete project')}
      pendingLabel={t('Deleting…')}
      pending={deleting}
      confirmDisabled={sandboxes === null}
      error={error}
      uncertain={uncertain}
      errorTitle={t('Could not delete {name}', { name: project.name })}
      onConfirm={() => void remove(open.length > 0)}
      // Only where LayerFS can end a Sandbox by force, and never while it is unknown what became of the last try.
      other={open.length > 0 && open.every((sandbox) => canForce(sandbox)) && error && !uncertainError(error) && (
        <Button variant="outline" disabled={deleting} onClick={() => void remove(true, true)} title={t('Closes them even with Workspaces whose state LayerFS cannot learn')}>{t('Force close and delete')}</Button>
      )}
    >
      {unknown.length > 0 && <p className="text-sm text-destructive">{t('Closed by force; Workspaces of unknown state: {list}', { list: unknown.join(', ') })}</p>}
    </ConfirmActionDialog>
  )
}
