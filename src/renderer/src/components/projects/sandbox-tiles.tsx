import { useI18n } from '@/i18n'
import type { SandboxInfo } from '@shared/host-api'
import { ChevronDown, FolderConnection, Loader, Plus, X } from '@/components/icons'
import { useState } from 'react'

import { LfsBranch, LfsSandbox, LfsWorkspace } from '@/components/lfs-icons'
import { UnresolvedCalls } from '@/components/shared/unresolved-calls'
import { StateChip } from '@/components/state-chip'
import { Refusal } from '@/components/refusal'
import { Button } from '@/components/ui/button'
import { stateLook } from '@/data/states'
import { canForce } from '@/data/workspaces'
import { host, uncertainError } from '@/host/client'

/** Closes a Sandbox. One that was refused stays as it is, with the reason; closing it by force is offered only where LayerFS can, and not while it is unknown how the last try ended. */
export function CloseSandbox({ sandbox, onClosed }: { sandbox: SandboxInfo; onClosed?: () => void }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [unknown, setUnknown] = useState<string[] | null>(null)
  const close = async (force: boolean) => {
    setBusy(true)
    setError(null)
    try {
      const done = await host.closeSandbox(sandbox.name, force)
      setUnknown(done.unknown ?? [])
      onClosed?.()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return <span className="flex flex-wrap items-center justify-end gap-2">
    {error !== null && <Refusal error={error} compact className="max-w-96 text-sm text-destructive" />}
    {unknown && unknown.length > 0 && <span className="text-sm text-destructive" title={unknown.join('\n')}>{t('Closed by force; Workspaces of unknown state: {list}', { list: unknown.join(', ') })}</span>}
    {error !== null && !uncertainError(error) && canForce(sandbox) && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void close(true)} title={t('Close even with Workspaces whose state LayerFS cannot learn')}>{t('Force close')}</Button>}
    <button type="button" disabled={busy} onClick={() => void close(false)} title={t('Close this Sandbox')} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-muted-foreground outline-none hover:bg-foreground/[0.05] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
      {busy ? <Loader className="animate-spin" /> : <X />}{t('Close')}
    </button>
  </span>
}

const NEW_BRANCH = '\u0000new'

/**
 * Mount Workspace (#537 §7): a side Branch of the project, or a new one
 * forked from main first (only side Branches are mounted, owner D14), and an
 * optional Workspace name (its handle is then `<sandbox>:<name>`).
 */
function MountWorkspace({ sandbox, branches, onMounted }: { sandbox: string; branches: string[]; onMounted?: () => void }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [branch, setBranch] = useState(branches[0] ?? NEW_BRANCH)
  const [fresh, setFresh] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const forking = branch === NEW_BRANCH
  const chosen = forking ? fresh.trim() : branch
  const mount = async () => {
    setBusy(true)
    setError(null)
    try {
      await host.mountWorkspace(sandbox, { branch: chosen, ...(forking ? { fork: true } : {}), ...(name.trim() ? { name: name.trim() } : {}) })
      setOpen(false)
      setName('')
      setFresh('')
      onMounted?.()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="mt-2 inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm text-muted-foreground outline-none hover:bg-foreground/[0.05] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
      <Plus />{t('Mount Workspace')}
    </button>
  }
  return <form className="mt-2 flex flex-col gap-2 rounded-xl bg-muted/40 px-3 py-3 text-sm" onSubmit={(e) => { e.preventDefault(); if (chosen && !busy) void mount() }}>
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex min-w-40 flex-1 flex-col gap-1">
        <span className="text-muted-foreground">{t('Branch')}</span>
        <select value={branch} onChange={(e) => setBranch(e.target.value)} className="h-8 rounded-lg border border-border bg-background px-2 text-sm">
          {branches.map((b) => <option key={b} value={b}>{b}</option>)}
          <option value={NEW_BRANCH}>{t('New Branch from main…')}</option>
        </select>
      </label>
      {forking && <label className="flex min-w-36 flex-1 flex-col gap-1">
        <span className="text-muted-foreground">{t('New Branch name')}</span>
        <input value={fresh} onChange={(e) => setFresh(e.target.value)} placeholder="task-42" className="h-8 rounded-lg border border-border bg-background px-2 font-mono text-sm" />
      </label>}
      <label className="flex min-w-32 flex-1 flex-col gap-1">
        <span className="text-muted-foreground">{t('Workspace name (optional)')}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={chosen || 'build'} className="h-8 rounded-lg border border-border bg-background px-2 font-mono text-sm" />
      </label>
      <span className="flex gap-2">
        <button type="submit" disabled={!chosen || busy} className="inline-flex h-8 items-center gap-2 rounded-lg bg-primary px-3 font-medium text-primary-foreground disabled:opacity-50">{busy && <Loader className="animate-spin" />}{t('Mount')}</button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className="h-8 rounded-lg px-3 text-muted-foreground hover:bg-foreground/[0.05]">{t('Cancel')}</button>
      </span>
    </div>
    <p className="text-sm text-muted-foreground">{t('Only side Branches are mounted; main is the published line. A new Branch is forked from main first.')}</p>
    {error !== null && <Refusal error={error} className="text-destructive" />}
  </form>
}

function SandboxTile({ sandbox, branches, reading, unavailable, onBrowseFiles, onChanged }: { sandbox: SandboxInfo; branches: string[]; reading?: boolean; unavailable?: boolean; onBrowseFiles?: (branch: string) => void; onChanged?: () => void }) {
  const { t } = useI18n()
  const state = stateLook('sandbox', sandbox.state)
  const refusal = sandbox.refusal
  return <article className="min-w-0 border-t border-border/70 px-5 py-4" aria-label={t('Sandbox {value1}, {value2}', { value1: sandbox.name, value2: t(state.label) })}>
    <header className="flex min-w-0 items-center gap-3">
      <LfsSandbox className="shrink-0 text-muted-foreground" />
      <h4 className="min-w-0 flex-1 truncate text-sm font-medium" title={sandbox.name}>{sandbox.name}</h4>
      {sandbox.machine && (
        <span className="font-mono text-sm text-muted-foreground" title={sandbox.machine}>{sandbox.machine}</span>
      )}
      <StateChip entity="sandbox" state={sandbox.state} op={sandbox.op} />
      {sandbox.state !== 'gone' && <CloseSandbox sandbox={sandbox} onClosed={onChanged} />}
    </header>
    <ul className="flex flex-col mt-3 gap-1" aria-label={t('Mounted Workspaces')}>
      {sandbox.state === 'unresolved' && <li className="py-1">
        <UnresolvedCalls entity="sandbox" name={sandbox.name} op={sandbox.op} />
      </li>}
      {refusal ? <li className="rounded-xl bg-warning/5 px-3 py-2 text-sm break-words text-warning">
        <span className="font-semibold">{refusal.code}</span>: {refusal.message}
      </li> : sandbox.unread ? <li className="py-1 text-sm text-muted-foreground">{t('Reading its Workspaces…')}</li> : reading && !sandbox.workspaces.length && sandbox.state === 'running' ? <li className="py-1 text-sm text-muted-foreground">{t('Reading its Workspaces…')}</li>
        : unavailable ? <li className="py-1 text-sm text-muted-foreground">{t('Workspace status unavailable.')}</li>
          : !sandbox.workspaces.length ? <li className="py-1 text-sm text-muted-foreground">{t('No Workspace mounted')}</li>
          : sandbox.workspaces.map((workspace) => <li key={workspace.ws} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-muted/40 px-3 py-2 text-sm">
            <span className="flex min-w-0 flex-1 basis-40 items-center gap-2" title={workspace.path ?? undefined}>
              <LfsWorkspace className="shrink-0 text-muted-foreground" />
              {workspace.name && <span className="shrink-0 font-semibold">{workspace.name}</span>}
              <span className="truncate font-mono">{workspace.path}</span>
            </span>
            <span className="flex min-w-0 max-w-full items-center gap-2 text-muted-foreground" title={workspace.branch}>
              <LfsBranch className="shrink-0" /><span className="max-w-56 truncate">{workspace.branch || t('Unknown branch')}</span>
            </span>
            {onBrowseFiles && workspace.branch && <button type="button" onClick={() => onBrowseFiles(workspace.branch)} title={t('Browse the files on {branch}', { branch: workspace.branch })} className="inline-flex shrink-0 items-center gap-2 rounded-lg px-2 py-1 text-foreground outline-none hover:bg-foreground/[0.05] focus-visible:ring-2 focus-visible:ring-ring">
              <FolderConnection />{t('Browse files')}
            </button>}
          </li>)}
    </ul>
    {sandbox.state === 'running' && !refusal && <MountWorkspace sandbox={sandbox.name} branches={branches} onMounted={onChanged} />}
    <details className="group mt-2 text-sm text-muted-foreground">
      <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-md py-1 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {t('Details')}<ChevronDown className="group-open:rotate-180" />
      </summary>
      <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 leading-relaxed">
        <dt>{t('Name')}</dt><dd className="break-all font-mono">{sandbox.name}</dd>
        {sandbox.runtime && <><dt>{t('Runtime')}</dt><dd className="font-mono">{sandbox.runtime}</dd></>}
        <dt>{t('image')}</dt><dd className="break-all font-mono">{sandbox.image || '—'}</dd>
        {sandbox.backend && <><dt>{t('Backend')}</dt><dd className="font-mono">{sandbox.backend}</dd></>}
        {sandbox.route && <><dt>{t('Route')}</dt><dd className="font-mono">{sandbox.route}</dd></>}
      </dl>
    </details>
  </article>
}

/** Quiet rows keep the mounted paths and their file actions in the same place. */
export function SandboxTiles({ sandboxes, branches = [], reading, unavailable, onBrowseFiles, onChanged }: { sandboxes: SandboxInfo[]; branches?: string[]; reading?: boolean; unavailable?: boolean; onBrowseFiles?: (branch: string) => void; onChanged?: () => void }) {
  const { t } = useI18n()
  const open = sandboxes.filter((sandbox) => sandbox.state !== 'gone')
  const closed = sandboxes.filter((sandbox) => sandbox.state === 'gone')
  return <div className="min-w-0">
    {open.map((sandbox) => <SandboxTile key={sandbox.id} sandbox={sandbox} branches={branches} reading={reading} unavailable={unavailable} onBrowseFiles={onBrowseFiles} onChanged={onChanged} />)}
    {!open.length && <p className="border-t border-border/70 px-5 py-10 text-center text-sm text-muted-foreground">{t(reading ? 'Reading Sandboxes…' : 'No active Sandboxes')}</p>}
    {closed.length > 0 && <details className="group border-t border-border/70 px-5 py-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg py-1 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {t('Closed')}<span className="tabular-nums">{closed.length}</span><ChevronDown className="ml-auto group-open:rotate-180" />
      </summary>
      <ul className="flex flex-col mt-2 gap-2 pb-1 text-sm text-muted-foreground">
        {closed.map((sandbox) => <li key={sandbox.id} className="flex min-w-0 items-center gap-2" title={sandbox.id}><LfsSandbox className="shrink-0" /><span className="truncate">{sandbox.name}</span></li>)}
      </ul>
    </details>}
  </div>
}
