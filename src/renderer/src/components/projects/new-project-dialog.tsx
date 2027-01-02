// New project (LayerFS 2.0): Init (POST /api/projects) of a folder or an
// empty source into an existing Store: a sqlite Store on any machine (Init
// reads the folder on this Mac and writes through the Store's machine, a VM's
// worker), a PostgreSQL Store, or a new sqlite Store made first on native
// (project.init never makes a Store). Init's progress comes from the host's
// job table. A project made on native can then have its Store pushed to
// another machine: the whole Store goes, every project in it.
import { t, useI18n, getLocale } from '@/i18n'
import { AlertCircle, AlertTriangle, ArrowsRotate, FilePlus, FolderOpen, Loader, Upload } from '@/components/icons'
import { useEffect, useRef, useState } from 'react'
import type { ProjectInitJob, ProjectSummary, StoreRow } from '@shared/host-api'

import { initStores, reloadStorageView, useStorageView } from '@/components/projects/store-facts'
import { Refusal } from '@/components/refusal'
import { Notice } from '@/components/shared/notice'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import { bytes } from '@/data/format'
import { HostError, host } from '@/host/client'
import { cn } from '@/lib/utils'

interface NewProjectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (project: ProjectSummary) => void
  initialFolder?: string
  /** The Store to choose first (Storage's "Add project"). */
  initialStore?: string
}

/** The Select value for "make a new Store". */
const NEW_STORE = '__new__'
const PROJECT_NAME_RE = /^[a-z0-9](?:[a-z0-9_.-]{0,61}[a-z0-9])?$/
const PROJECT_NAME_RULE = 'Project names use lowercase letters, numbers, dots, underscores and hyphens, with a letter or number at each end (maximum 63 characters).'
/** The Store a project last went into, so the next one defaults to it. */
const LAST_STORE = 'connect.newProject.store'

/** A project name as a Store name: _ and . as hyphens, at most 32. */
const storeName = (project: string) => project.replace(/[_.]+/g, '-').slice(0, 32).replace(/-+$/, '')

function lastStore(): string | null {
  try { return localStorage.getItem(LAST_STORE) } catch { return null }
}

function rememberStore(name: string) {
  try { localStorage.setItem(LAST_STORE, name) } catch { /* a remembered default only */ }
}
/** project.init's steps (its on_progress), then the job's end. */
const STEPS: Record<string, string> = {
  scan: 'Reading source files…',
  files: 'Saving files…',
  tree: 'Building the tree…',
  publish: 'Publishing main…',
  seal: 'Finishing…',
  done: 'Project ready',
  failed: 'Project could not be created',
}

export function NewProjectDialog({ open, onOpenChange, onCreated, initialFolder = '', initialStore }: NewProjectDialogProps) {
  useI18n()
  const [name, setName] = useState('')
  const [source, setSource] = useState<'empty' | 'folder'>('empty')
  const [folder, setFolder] = useState(initialFolder)
  const [job, setJob] = useState<ProjectInitJob | null>(null)
  const [error, setError] = useState('')
  const [pollError, setPollError] = useState('')
  const [posting, setPosting] = useState(false)
  const [browsing, setBrowsing] = useState(false)
  const [pollAttempt, setPollAttempt] = useState(0)
  const submitting = useRef(false)
  const chooser = useRef(false)
  const storage = useStorageView()
  /** The Stores Init can go into (any sqlite Store, PostgreSQL); undefined while read, null without a view. */
  const stores = storage === undefined ? undefined : initStores(storage)
  /** The project made, while the optional "Move Store to…" step shows. */
  const [made, setMade] = useState<ProjectSummary | null>(null)
  const [moveTo, setMoveTo] = useState('')
  const [moving, setMoving] = useState(false)
  const [store, setStore] = useState('')
  const [newStore, setNewStore] = useState('')
  const [storeNamed, setStoreNamed] = useState(false)
  const callbacks = useRef({ onCreated, onOpenChange })
  callbacks.current = { onCreated, onOpenChange }
  const pendingJob = !!job && !job.ended
  const busy = posting || pendingJob
  const canClose = !posting && !browsing && (!pendingJob || !!pollError)
  const storeProblem = !stores || store !== NEW_STORE
    ? null
    : !newStore.trim()
      ? 'Name the new Store.'
      : stores.some((item) => item.name === newStore.trim())
          ? 'A Store has this name; choose it in the list instead.'
          : null
  const nameProblem = name.trim() && !PROJECT_NAME_RE.test(name.trim()) ? PROJECT_NAME_RULE : null

  useEffect(() => {
    if (!open || pendingJob) return
    setName('')
    setSource('empty')
    setFolder(initialFolder)
    setJob(null)
    setError('')
    setPollError('')
    setStore(initialStore ?? '')
    setNewStore('')
    setStoreNamed(false)
    setMade(null)
    setMoveTo('')
  }, [open])

  // the Store to offer first: the one asked for (a Store row's Add project), else the one the last project went into, else the first, else a new one
  const storeChoices = stores?.map((item) => item.name).join('\n')
  useEffect(() => {
    if (!open || !stores || store) return
    const last = lastStore()
    const first = [initialStore, last].find((name) => name && stores.some((item) => item.name === name))
    setStore(first ?? stores[0]?.name ?? NEW_STORE)
  }, [open, storeChoices, store])

  function receive(next: ProjectInitJob) {
    setJob(next)
    if (next.step === 'done' && next.project) {
      callbacks.current.onCreated(next.project)
      // a sqlite Store on native can be pushed to another machine now; with none but native, there is nowhere to go
      if (next.project.kind === 'sqlite' && next.project.machine === 'native' && (storage?.machines.length ?? 0) > 1) setMade(next.project)
      else callbacks.current.onOpenChange(false)
    }
  }

  useEffect(() => {
    if (!open || !job || job.ended) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const id = job.id
    const poll = async () => {
      try {
        const next = await host.projectInit(id)
        if (!active) return
        setPollError('')
        receive(next)
        if (!next.ended) timer = setTimeout(poll, 1000)
      } catch (cause) {
        if (!active) return
        if (cause instanceof HostError && cause.status === 404) {
          setJob(null)
          setPollError('')
          setError('Creation status is no longer available. Refresh Projects to check its result before retrying.')
        } else setPollError((cause as Error).message)
      }
    }
    timer = setTimeout(poll, 500)
    return () => { active = false; clearTimeout(timer) }
  }, [open, job?.id, pollAttempt])

  async function browse() {
    if (chooser.current) return
    chooser.current = true
    setBrowsing(true)
    setError('')
    try {
      const chosen = await window.connect.chooseDirectory(folder.trim() || initialFolder || undefined, getLocale())
      if (chosen) setFolder(chosen)
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      chooser.current = false
      setBrowsing(false)
    }
  }

  async function create() {
    if (submitting.current || busy || browsing) return
    const projectName = name.trim()
    if (!projectName) {
      setError('Name the project.')
      return
    }
    if (!PROJECT_NAME_RE.test(projectName)) {
      setError(PROJECT_NAME_RULE)
      return
    }
    if (source === 'folder' && !folder.trim()) {
      setError('Choose a folder to import.')
      return
    }
    // the Store field shows what is wrong with a new Store's name
    if (storeProblem) return
    submitting.current = true
    setPosting(true)
    setError('')
    setPollError('')
    setJob(null)
    try {
      const into = making ? newStore.trim() : store
      if (making) {
        await host.createStore(into)
        setStore(into)
      }
      rememberStore(into)
      receive(await host.createProject({ name: projectName, store: into, ...(source === 'folder' ? { source: folder.trim() } : {}) }))
    } catch (cause) {
      setError(cause instanceof HostError && cause.status === 404 && cause.code === 'not-found'
        ? 'Connect’s local service needs a restart to enable project creation. Quit and reopen Connect, then try again.'
        : (cause as Error).message)
    } finally {
      submitting.current = false
      setPosting(false)
    }
  }

  const making = !!stores && store === NEW_STORE
  const chosen = stores?.find((item) => item.name === store)
  const failure = error || (job?.step === 'failed' ? job.error?.message || 'Project initialization failed.' : '')
  const counts = job?.progress
  const moveStore = async () => {
    if (!made || !moveTo) return
    setMoving(true)
    setError('')
    try {
      await host.pushStore(made.store, moveTo)
      onOpenChange(false)
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setMoving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (next || canClose) onOpenChange(next) }}>
      <DialogContent showCloseButton={canClose} className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[480px]">
        <DialogHeader className="shrink-0 px-8 pt-8 pb-6">
          <DialogTitle>{t("New project")}</DialogTitle>
          <DialogDescription className="sr-only">{t("A LayerFS workspace with its own history.")}</DialogDescription>
        </DialogHeader>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); void create() }}>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-8 pb-4">
            <fieldset disabled={busy || browsing} className="flex flex-col min-w-0 gap-8">
              <div className="flex flex-col gap-2">
                <Label htmlFor="new-project-name" className="text-sm">{t("Project name")}</Label>
                <Input id="new-project-name" value={name} maxLength={63} autoComplete="off" spellCheck={false} placeholder={t("my-project")} aria-invalid={!!nameProblem} onChange={(event) => { setName(event.target.value); if (!storeNamed) setNewStore(storeName(event.target.value.trim())); setError('') }} />
                {nameProblem && <p role="status" className="text-sm leading-relaxed text-destructive">{t(nameProblem)}</p>}
              </div>
              <fieldset className="flex flex-col min-w-0 gap-2">
                <legend className="mb-2 text-sm font-medium">{t("Start with")}</legend>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    { id: 'empty', label: 'Empty project', icon: FilePlus },
                    { id: 'folder', label: 'Import folder', icon: FolderOpen },
                  ] as const).map((option) => (
                    <label key={option.id} className="relative min-w-0 cursor-pointer has-disabled:cursor-default">
                      <input type="radio" name="project-source" value={option.id} checked={source === option.id} onChange={() => { setSource(option.id); setError('') }} className="peer sr-only" />
                      <span className={cn('flex min-w-0 items-center gap-3 rounded-2xl p-4 text-sm font-medium transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring', source === option.id ? 'bg-primary/10 text-primary' : 'bg-muted hover:bg-surface-pressed')}>
                        <option.icon aria-hidden="true" />
                        <span className="truncate">{t(option.label)}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {source === 'folder' && (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="new-project-folder" className="text-sm">{t("Source folder")}</Label>
                  <div className="flex min-w-0 gap-2">
                    <Input id="new-project-folder" value={folder} title={folder || undefined} autoComplete="off" spellCheck={false} placeholder={t("Choose a local folder…")} className="flex-1 font-mono" onChange={(event) => { setFolder(event.target.value); setError('') }} />
                    <Button type="button" variant="outline" size="sm" aria-label={t("Choose source folder")} className="h-9 px-3" onClick={() => void browse()}>
                      {browsing ? <Loader className="animate-spin" /> : <FolderOpen />}{browsing ? t("Opening…") : t("Browse")}
                    </Button>
                  </div>
                </div>
              )}
              {stores === null ? (
                <Notice tone="warning" icon={AlertTriangle} title={t('Storage unavailable')} actions={<Button type="button" variant="outline" size="sm" onClick={() => void reloadStorageView()}>{t('Retry')}</Button>}>
                  {t('The Store list could not be read. Retry before choosing a Store for this project.')}
                </Notice>
              ) : (
                <StoreField
                  stores={stores}
                  value={store}
                  chosen={chosen}
                  newStore={newStore}
                  problem={storeProblem}
                  onChange={(value) => { setStore(value); setError('') }}
                  onNewStore={(value) => { setNewStore(value); setStoreNamed(true); setError('') }}
                />
              )}
              {!making && chosen?.state === 'down' && chosen.machine && <StartFirst machine={chosen.machine} />}
            </fieldset>
            {busy && (
              <div role="status" className="mt-8">
                <p className="flex items-center gap-2 text-sm font-medium"><Loader className="animate-spin text-primary" />{posting && !job ? t("Starting project…") : job ? t(STEPS[job.step] ?? job.step) : t("Creating project…")}</p>
                {counts && <p className="pl-8 text-sm leading-6 text-muted-foreground tabular-nums">{t("{count} files · {size}", {count: counts.files ?? '—', size: bytes(counts.bytes)})}</p>}
              </div>
            )}
            {made && (
              <div className="mt-8 flex flex-col gap-3">
                <p className="text-sm font-medium">{t("{project} is ready on native.", { project: made.key })}</p>
                <p className="text-sm leading-relaxed text-muted-foreground">{t("Push its Store to another machine? The whole Store goes, every project in it, and their Sandboxes then run there.")}</p>
                <div className="flex gap-2">
                  <Select value={moveTo} onValueChange={setMoveTo}>
                    <SelectTrigger type="button" className="flex-1"><SelectValue placeholder={t("Keep it on native")} /></SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {(storage?.machines ?? []).filter((m) => m.name !== 'native' && m.supports?.sqlite !== false).map((m) => <SelectItem key={m.name} value={m.name}>{m.name} ({m.platform})</SelectItem>)}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <Button type="button" size="sm" className="h-9 px-3" disabled={!moveTo || moving} onClick={() => void moveStore()}>{moving ? <Loader className="animate-spin" /> : <Upload />}{t("Push Store")}</Button>
                </div>
              </div>
            )}
          </div>
          <div className="shrink-0">
            {(failure || pollError) && (
              <div className="flex flex-col gap-2 px-8 pt-3">
                {failure && <Notice tone="danger" icon={AlertCircle} title={t(failure)} />}
                {pollError && (
                  <Notice tone="warning" icon={AlertTriangle} title={t("Could not update creation status")}>
                    <p>{pollError}</p>
                    <p>{t("Creation may still be running. Check its status before starting another project.")}</p>
                  </Notice>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-3 px-8 pt-4 pb-8">
              <Button type="button" variant="ghost" disabled={!canClose || moving} onClick={() => onOpenChange(false)}>{pendingJob || made ? t("Close") : t("Cancel")}</Button>
              {made ? null : pollError ? (
                <Button type="button" onClick={() => { setPollError(''); setPollAttempt((value) => value + 1) }}><ArrowsRotate />{t("Check status")}</Button>
              ) : (
                <Button type="submit" disabled={busy || browsing || !name.trim() || !!nameProblem || !stores || (!making && !store)}>{busy && <Loader className="animate-spin" />}{busy ? t("Creating…") : t("Create project")}</Button>
              )}
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface StoreFieldProps {
  stores: StoreRow[] | undefined
  value: string
  chosen: StoreRow | undefined
  newStore: string
  problem: string | null
  onChange: (value: string) => void
  onNewStore: (value: string) => void
}

/** Where the project goes: a Store there is, with its size, or a new sqlite one named here. */
function StoreField({ stores, value, chosen, newStore, problem, onChange, onNewStore }: StoreFieldProps) {
  useI18n()
  const making = value === NEW_STORE
  const pending = value && !making && !chosen ? value : null
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="new-project-store" className="text-sm">{t("Store")}</Label>
      <Select value={value} onValueChange={onChange} disabled={!stores}>
        <SelectTrigger id="new-project-store" type="button" className="w-full min-w-0">
          {!stores ? (
            <span className="flex items-center gap-2 text-muted-foreground"><Loader className="animate-spin" />{t("Reading Stores…")}</span>
          ) : (
            <SelectValue placeholder={t("Choose a Store")}>{making ? t("New SQLite Store") : value}</SelectValue>
          )}
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {stores?.map((item) => (
              <SelectItem key={item.name} value={item.name} textValue={item.name} className="[&>span:last-child]:min-w-0 [&>span:last-child]:flex-1">
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <span className="text-muted-foreground tabular-nums">{item.kind === 'postgresql' ? 'PostgreSQL' : item.size ? bytes(item.size.bytes) : t("size unknown")}</span>
              </SelectItem>
            ))}
            {pending && <SelectItem value={pending} textValue={pending}>{pending}</SelectItem>}
            {(stores?.length ?? 0) > 0 && <SelectSeparator />}
            <SelectItem value={NEW_STORE} textValue={t("New SQLite Store")}>{t("New SQLite Store…")}</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
      {making ? (
        <>
          <Input aria-label={t("New Store name")} value={newStore} maxLength={32} autoComplete="off" spellCheck={false} placeholder={t("my-store")} aria-invalid={!!problem} onChange={(event) => onNewStore(event.target.value)} />
          {problem && <p role="status" className="text-sm leading-relaxed text-destructive">{t(problem)}</p>}
        </>
      ) : null}
    </div>
  )
}

/**
 * U3: a Store whose machine is stopped is down, and Init into it is refused.
 * Nothing starts a machine on its own: the dialog asks, and Start runs
 * machine.start; the Storage view is read again when it answers.
 */
function StartFirst({ machine }: { machine: string }) {
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState<unknown>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  useEffect(() => {
    if (failed != null) rootRef.current?.scrollIntoView({ block: 'nearest' })
  }, [failed])
  const start = async () => {
    setStarting(true)
    setFailed(null)
    try {
      await host.startMachine(machine)
      reloadStorageView()
    } catch (e) {
      setFailed(e)
    } finally {
      setStarting(false)
    }
  }
  return (
    <div ref={rootRef} role="status" className="flex flex-col items-start gap-2 text-sm leading-6">
      <p>{t("{machine} is stopped, so this Store is down. Start it to add a project here.", { machine })}</p>
      <Button type="button" size="sm" variant="outline" disabled={starting} onClick={() => void start()}>
        {starting && <Loader className="animate-spin" />}
        {t("Start {machine}", { machine })}
      </Button>
      {failed != null && <Refusal error={failed} className="text-destructive" />}
    </div>
  )
}
