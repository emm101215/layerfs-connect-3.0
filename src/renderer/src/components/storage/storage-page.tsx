import { AlertTriangle, ArrowsRotate, HardDrive, Plus } from '@/components/icons'
import { useEffect, useMemo, useState } from 'react'

import { Collapse } from '@/components/motion/collapse'
import { PageHeader } from '@/components/motion/page-header'
import { AsyncBanner, Empty, HostNotice, LoadError, Loading } from '@/components/projects/states'
import { Refusal } from '@/components/refusal'
import { ConfirmByName } from '@/components/storage/dialogs/confirm-by-name'
import { DoctorButton, DoctorFindings, useDoctor } from '@/components/storage/needs-attention'
import { NewDialog } from '@/components/storage/new-dialog'
import { Notice } from '@/components/shared/notice'
import { PlaceSheet, type StorageDialog } from '@/components/storage/storage-dialogs'
import { useNow } from '@/components/storage/job-progress'
import { StoreRow as Row } from '@/components/storage/store-row'
import { StorePage } from '@/components/storage/store-page'
import { StrataColumn } from '@/components/strata/strata-column'
import { focusOf } from '@/components/tabs/go'
import { Button } from '@/components/ui/button'
import { biggestFirst, exactOf, scaled } from '@/data/exact'
import { allBytes, bytes } from '@/data/format'
import { cardJob } from '@/data/job-progress'
import { host, onHostEvent, onProjectsChanged } from '@/host/client'
import { dismissJob, seedJobs, useStorageJobs } from '@/host/storage-jobs'
import { useHostQuery, usePoll } from '@/host/use-host'
import type { ProjectCatalog } from '@/host/use-projects'
import { t, useI18n } from '@/i18n'
import type { MachineSandbox, StorageJob, StoreRow } from '@shared/host-api'

import '@/components/storage/storage.css'

const sizeOf = (s: StoreRow) => exactOf(s.size?.bytes)
const bySize = (a: StoreRow, b: StoreRow) => biggestFirst(sizeOf(a), sizeOf(b)) || a.name.localeCompare(b.name)

/** The biggest Store's plate, and the thinnest one that still reads as a plate. */
const THICK = 64
const THIN = 6

interface StoragePageProps {
  catalog: ProjectCatalog
  onOpenProject: (key: string, from?: string) => void
  focus?: string
  onAddProject?: (store: string) => void
  onOpenStore: (name: string | null) => void
  back?: { label: string; onBack: () => void; carry?: string }
}

export function StoragePage({ catalog, onOpenProject, onAddProject, onOpenStore, focus, back }: StoragePageProps) {
  useI18n()
  const [tick, setTick] = useState(0)
  const reload = () => setTick((n) => n + 1)
  const [look, setLook] = useState(0)
  const [checks, setChecks] = useState(0)
  const storage = useHostQuery(() => host.storage(), [tick], 'storage')
  const machinesRead = useHostQuery(() => host.machines(), [look])
  const doctor = useDoctor(checks)
  const known = useStorageJobs()
  const now = useNow(10_000)
  const [doctorOpen, setDoctorOpen] = useState(false)
  const [dialog, setDialog] = useState<StorageDialog | null>(null)
  const [removing, setRemoving] = useState<StoreRow | null>(null)
  const [disconnecting, setDisconnecting] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [failed, setFailed] = useState<unknown>(null)
  const act = (work: () => Promise<unknown>) => {
    setFailed(null)
    work().then(reload, (e: unknown) => setFailed(e))
  }
  const changed = () => {
    reload()
    setLook((n) => n + 1)
  }
  const refresh = () => {
    changed()
    setChecks((n) => n + 1)
  }
  useEffect(() => onProjectsChanged(changed), [])
  useEffect(
    () =>
      onHostEvent((e) => {
        if (e.type === 'storage') changed()
      }),
    [],
  )
  const view = storage.data
  const f = focusOf(focus)
  const detail = f?.kind === 'store' ? f.name : null
  usePoll(reload)
  const done = () => {
    changed()
    catalog.reload()
  }
  useEffect(() => {
    if (storage.data) seedJobs(storage.data.jobs.filter((j) => j.kind !== 'backup' && j.kind !== 'restore'))
  }, [storage.data])
  const allJobs = useMemo(() => known.jobs.filter((j) => j.kind !== 'backup' && j.kind !== 'restore'), [known.jobs])
  const jobOf = (store: string) => cardJob(allJobs, store, known.dismissed, now)
  const bridgeBanners = (
    <>
      <HostNotice shown={!!view} />
      {view && storage.error && (
        <AsyncBanner
          kind="stale"
          detail={storage.error.message}
          action={<Button variant="outline" size="sm" className="rounded-lg" onClick={storage.reload}>{t('Retry')}</Button>}
        />
      )}
    </>
  )
  const retry = (j: StorageJob) => {
    if (j.kind === 'push' || (j.kind === 'move' && j.error?.note === 'pulled')) return host.pushStore(j.store, j.target)
    if (j.kind === 'pull') return host.pullStore(j.store)
    return host.moveStore(j.store, j.target)
  }
  const stores = useMemo(() => [...(view?.stores ?? [])].sort(bySize), [view])
  const measured = stores.flatMap((s) => sizeOf(s) ?? [])
  const largest = measured[0] ?? 0n
  const total = measured.reduce((sum, size) => sum + size, 0n)
  const sandboxes = useMemo(() => {
    const read = machinesRead.data
    const m = read?.available ? read : null
    if (!m) return null
    const by = new Map<string, MachineSandbox[]>()
    for (const b of m.sandboxes) if (b.project) by.set(b.project, [...(by.get(b.project) ?? []), b])
    return by
  }, [machinesRead.data])
  const actionsFor = (s: StoreRow) => ({
    push: (() => setDialog({ kind: 'push', store: s })),
    pull: (() => act(() => host.pullStore(s.name))),
    move: (() => setDialog({ kind: 'move', store: s })),
    remove: (() => setRemoving(s)),
    disconnect: (() => setDisconnecting(s.name)),
    start: (() => act(() => host.startMachine(s.machine!))),
    addProject: onAddProject && (() => onAddProject(s.name)),
    retry: ((j: StorageJob) => {
      dismissJob(j.id)
      act(() => retry(j))
    }),
  })

  const dialogs = (
    <>
      <NewDialog open={newOpen} onOpenChange={setNewOpen} onChanged={done} />
      {dialog && <PlaceSheet dialog={dialog} onClose={() => setDialog(null)} done={done} />}
      <ConfirmByName
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t('Remove {store}?', { store: removing?.name ?? '' })}
        body={t('Deletes this Store and its projects')}
        name={removing?.name}
        action={t('Remove')}
        onConfirm={async (typed) => {
          await host.removeStore(removing!.name, typed)
          done()
        }}
      />
      <ConfirmByName
        open={!!disconnecting}
        onOpenChange={(o) => !o && setDisconnecting(null)}
        title={t('Disconnect the PostgreSQL Store {name}?', { name: disconnecting ?? '' })}
        body={t('This home forgets the Store and its projects. The database and its data stay; connect it again to use them.')}
        action={t('Disconnect')}
        onConfirm={async () => {
          if (disconnecting) await host.disconnectStore(disconnecting)
          done()
        }}
      />
    </>
  )

  const notices = (
    <>
      {bridgeBanners}
      {failed !== null && (
        <Notice tone="danger" icon={AlertTriangle} title={t('Refused')} actions={<Button size="sm" variant="ghost" onClick={() => setFailed(null)}>{t('Dismiss')}</Button>}>
          <Refusal error={failed} />
        </Notice>
      )}
    </>
  )

  if (detail && view)
    return (
      <div className="@container/storage flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <StorePage
          key={detail}
          name={detail}
          view={view}
          job={jobOf(detail)}
          jobs={allJobs.filter((j) => j.store === detail)}
          sandboxes={sandboxes}
          catalog={catalog}
          actions={actionsFor}
          back={back ?? { label: t('Storage'), onBack: () => onOpenStore(null), carry: 'title:storage' }}
          onOpenProject={(key) => onOpenProject(key, detail)}
          notices={notices}
        />
        {dialogs}
      </div>
    )

  return (
    <div className="@container/storage flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        sticky
        className="reveal-host"
        width="max-w-none"
        title={t('Storage')}
        carry="title:storage"
        badges={
          <>
            {measured.length > 0 && <span className="text-base text-muted-foreground tabular-nums" title={allBytes(total)}>{bytes(total)}</span>}
            <DoctorButton read={doctor} open={doctorOpen} onToggle={() => setDoctorOpen(!doctorOpen)} />
          </>
        }
        actions={
          <>
            <Button variant="ghost" size="icon" className="reveal-action text-muted-foreground" aria-label={t('Refresh')} title={t('Refresh')} onClick={refresh}><ArrowsRotate aria-hidden="true" /></Button>
            <Button onClick={() => setNewOpen(true)}><Plus data-icon="inline-start" />{t('New Store')}</Button>
          </>
        }
      />
      <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-8 px-8 pt-1 pb-12 @min-[56rem]/workspace:px-12">
        {notices}
        <Collapse open={doctorOpen}><DoctorFindings read={doctor} /></Collapse>
        {!view ? (
          storage.error ? <LoadError error={storage.error} what={t('Storage')} onRetry={storage.reload} retrying={storage.loading} /> : <Loading label={t('Reading the Stores')} />
        ) : stores.length === 0 ? (
          <Empty icon={HardDrive} title={t('No Stores yet')} />
        ) : (
          <StrataColumn
            label={t('Stores')}
            plates={stores.map((s) => {
              const size = sizeOf(s)
              return {
                id: `store:${s.name}`,
                depth: size === null ? THIN : Math.max(THIN, Math.round(scaled(size, largest, THICK))),
                hollow: size === null,
                onOpen: () => onOpenStore(s.name),
                row: (open) => <Row store={s} machine={view.machines.find((m) => m.name === s.machine)} job={jobOf(s.name)} on={actionsFor(s)} onOpen={open} />,
              }
            })}
          />
        )}
      </div>

      {dialogs}
    </div>
  )
}
