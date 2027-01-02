// Workspaces: what is mounted for this project right now. That there is nothing is said only once
// every Sandbox said so itself; one that does not say keeps a line of its own.
import { useEffect, useRef, useState } from 'react'

import { FolderConnection } from '@/components/icons'
import { useFlip } from '@/components/motion/flip'
import { EndMount, type Ending } from '@/components/projects/end-mount'
import { MountLine, needsLine, SandboxLine } from '@/components/projects/mount-lines'
import { Empty, LoadError, Loading } from '@/components/projects/states'
import { LineGroup, Lines } from '@/components/shared/lines'
import { askAgain, dismiss, isEmpty, openMounts, readMounts, rowsOf, useMounts } from '@/host/use-mounts'
import { useI18n } from '@/i18n'

interface WorkspacesTabProps {
  project: string
  /** Goes up when the reader asks for what is newest: Sandboxes are asked only when someone wants to know. */
  asks?: number
  onOpenCommit?: (branch: string | undefined, commitId: string) => void
}

export function WorkspacesTab({ project, asks = 0, onOpenCommit }: WorkspacesTabProps) {
  const { t } = useI18n()
  const mounts = useMounts(project)
  const [ending, setEnding] = useState<Ending | null>(null)
  const list = useRef<HTMLUListElement>(null)
  useFlip(list, { leave: true })

  useEffect(() => { void openMounts(project) }, [project])
  const heard = useRef(asks)
  useEffect(() => {
    if (asks === heard.current) return
    heard.current = asks
    void readMounts(project)
  }, [asks, project])

  const sandboxes = mounts?.sandboxes
  const rows = mounts ? rowsOf(mounts) : []
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8">
      {sandboxes && mounts.error && <LoadError error={mounts.error} what={t('Workspaces')} onRetry={() => void readMounts(project)} retrying={mounts.listing} title={t('Refresh failed — showing previous Workspace list')} />}
      {!sandboxes ? (
        mounts?.error ? <LoadError error={mounts.error} what={t('Project Workspaces')} onRetry={() => void readMounts(project)} retrying={mounts.listing} /> : <Loading label={t('Reading Sandboxes and Workspaces…')} />
      ) : sandboxes.every(isEmpty) && !rows.length ? (
        <Empty icon={FolderConnection} title={t('No Workspaces mounted')} />
      ) : (
        <Lines>
          <LineGroup label={t('Project Workspaces')} list={list}>
            {rows.map((row) => <MountLine key={row.id} row={row} onEnd={(discard) => setEnding({ row, discard })} onCheck={() => void askAgain(project, row.in.key)} onDismiss={() => dismiss(project, row.id)} onOpenCommit={onOpenCommit} />)}
            {sandboxes.filter(needsLine).map((state) => <SandboxLine key={state.key} state={state} onCheck={() => void askAgain(project, state.key)} />)}
          </LineGroup>
        </Lines>
      )}
      {ending && (
        <EndMount
          key={`${ending.row.id}:${ending.discard}`}
          project={project}
          ending={ending}
          now={rows.find((row) => row.id === ending.row.id)}
          onClose={() => setEnding(null)}
        />
      )}
    </div>
  )
}
