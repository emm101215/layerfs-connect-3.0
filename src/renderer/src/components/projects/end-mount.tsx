// Asks before a mount ends, and ends that one only: when it is gone or was mounted anew meanwhile,
// nothing is sent.
import { useState } from 'react'

import { nameOf } from '@/components/projects/mount-lines'
import { ConfirmActionDialog } from '@/components/shared/confirm-action-dialog'
import { asError } from '@/data/paged'
import { handleOf } from '@/data/workspaces'
import { uncertainError } from '@/host/client'
import { type MountRow, unmount } from '@/host/use-mounts'
import { useI18n } from '@/i18n'

/** The mount a question is about, as it was when it was asked. */
export interface Ending {
  row: MountRow
  discard: boolean
}

interface EndMountProps {
  project: string
  ending: Ending
  /** That very mount as it is now; left out when it is not listed any more. */
  now?: MountRow
  onClose: () => void
  /** It is not mounted any more, and nothing of it was left behind. */
  onEnded?: () => void
}

export function EndMount({ project, ending: { row, discard }, now, onClose, onEnded }: EndMountProps) {
  const { t } = useI18n()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const { id, ws } = row
  const may = discard ? now?.may.discard : now?.may.unmount
  const end = async () => {
    setPending(true)
    setError(null)
    try {
      await unmount(project, id, discard)
      onEnded?.()
      onClose()
    } catch (reason) {
      setError(asError(reason))
      setPending(false)
    }
  }
  const name = nameOf(ws)
  const which = [handleOf(ws), ws.branch, ws.path].filter(Boolean).join(' · ')
  const unsure = !!error && uncertainError(error)
  // It was unmounted, and only the cleanup after that failed: the question is answered.
  if (now?.unclean && !pending) return <ConfirmActionDialog open over onOpenChange={onClose} title={t('{name} is unmounted', { name })} description={which} error={now.unclean} errorTitle={t('The cleanup after it failed')} />
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(next) => { if (!next) onClose() }}
      destructive={discard}
      title={discard ? t('Discard changes and unmount {name}?', { name }) : t('Unmount Workspace {name}?', { name })}
      description={
        discard ? t('This permanently discards uncommitted changes in the Workspace and unmounts it. Committed history stays in the Store.')
          : (now ?? row).dirty ? t('It has unsaved changes: LayerFS refuses to unmount it until they are saved.')
            : t('Saved versions stay. If anything in it is not saved, LayerFS refuses.')
      }
      confirmLabel={t(discard ? 'Discard & unmount' : 'Unmount')}
      pendingLabel={t(discard ? 'Discarding…' : 'Unmounting…')}
      pending={pending}
      confirmDisabled={!pending && !may}
      error={error}
      uncertain={unsure}
      errorTitle={t(unsure ? 'Unmount not confirmed' : discard ? 'Could not discard and unmount' : 'Could not unmount Workspace')}
      onConfirm={() => void end()}
    >
      <p className="text-sm break-words text-muted-foreground">{which}</p>
      {!may && !unsure && !pending && <p role="status" className="text-sm">{t('What is mounted here has changed since. Close this and look again.')}</p>}
    </ConfirmActionDialog>
  )
}
