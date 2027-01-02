// Storage's operations tray: the moves, backups and restores this host started
// (live, or ended in the last minutes) and the operations LayerFS records on
// Stores this host is not running a job on (the CLI's too).
import { AlertCircle, CheckCircle, HelpCircle, Loader, Upload } from '@/components/icons'
import { useState } from 'react'

import { Refusal } from '@/components/refusal'
import { UnresolvedCalls } from '@/components/shared/unresolved-calls'
import { StateChip } from '@/components/state-chip'
import { Chip } from '@/components/storage/chips'
import { Bar } from '@/components/storage/meters'
import { Button } from '@/components/ui/button'
import { ago, bytes } from '@/data/format'
import { endedWords, jobOutcome, jobUncertain } from '@/data/job-progress'
import { opWords } from '@/data/states'
import { host } from '@/host/client'
import { t, useI18n } from '@/i18n'
import type { StorageJob, StoreRow } from '@shared/host-api'

/** How long an ended job stays in the tray. */
const RECENT_MS = 15 * 60e3

/** The jobs worth showing: running, or ended within RECENT_MS. */
export const trayJobs = (jobs: StorageJob[], now = Date.now()) => jobs.filter((j) => !j.ended || now - j.ended < RECENT_MS).slice(0, 8)

/** A running job's share done, when its call gives a total. */
export const jobShare = (j: StorageJob) => (j.total && !j.ended ? Math.min(1, (j.done ?? 0) / j.total) : null)

export function Operations({ jobs, stores }: { jobs: StorageJob[]; stores: StoreRow[] }) {
  useI18n()
  const recorded = stores.filter((s) => s.op && !jobs.some((j) => j.store === s.name && !j.ended))
  if (!jobs.length && !recorded.length) return null
  return (
    <section aria-label={t('Operations')} className="reveal flex flex-col divide-y rounded-2xl bg-card text-sm ring-1 ring-foreground/10">
      {recorded.map((s) => (
        <OpRow key={s.name} store={s} />
      ))}
      {jobs.map((j) => (
        <JobRow key={j.id} job={j} />
      ))}
    </section>
  )
}

/** An operation LayerFS records on a Store that this host did not start (or no longer tracks): a push from the CLI, an unresolved one. */
function OpRow({ store: s }: { store: StoreRow }) {
  useI18n()
  return (
    <div className="flex flex-col gap-1 px-4 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <StateChip entity="store" state={s.state} />
        <span className="font-sans font-medium">{s.name}</span>
        <span className="text-muted-foreground">{opWords(s.op)}</span>
        {s.op?.started && <span className="ml-auto text-muted-foreground">{t('started {when}', { when: ago(s.op.started) })}</span>}
      </div>
      {s.state === 'unresolved' && (
        <UnresolvedCalls entity="store" name={s.name} op={s.op} className="text-sm" />
      )}
    </div>
  )
}

export const KIND = { push: 'Push', pull: 'Pull', move: 'Move', backup: 'Backup', restore: 'Restore' } as const

/** A job's route: `shop → ui535-ac`, `shop ← r2/shop.lfs`. */
export const jobRoute = (j: StorageJob) => `${j.store} ${j.kind === 'restore' || j.kind === 'pull' ? '←' : '→'} ${j.kind === 'pull' ? (j.from ?? j.target) : j.target}${j.file ? `/${j.file}` : ''}`

/** A job this host started: its phase, done/total where the call gives it, and how it ended. */
function JobRow({ job: j }: { job: StorageJob }) {
  useI18n()
  const [again, setAgain] = useState<string | null>(null)
  const running = !j.ended
  const share = jobShare(j)
  const outcome = jobOutcome(j)
  const uncertain = jobUncertain(j)
  const StatusIcon = uncertain ? HelpCircle : outcome === 'failed' ? AlertCircle : outcome === 'succeeded' ? CheckCircle : Loader
  return (
    <div className="flex flex-col gap-2 px-4 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={uncertain ? 'warning' : outcome === 'failed' ? 'danger' : running ? 'info' : 'success'} icon={StatusIcon} spin={running}>
          {t(KIND[j.kind])}
        </Chip>
        <span className="font-mono">{jobRoute(j)}</span>
        {j.kind === 'move' && j.half && <span className="text-muted-foreground">{t(j.half === 'pull' ? '1 of 2: pull to home' : '2 of 2: push to {machine}', { machine: j.target })}</span>}
        <span className="font-sans text-muted-foreground">{outcome === 'failed' ? t('failed in {phase}', { phase: j.error?.phase ?? t('an unknown phase') }) : running ? (j.phase ?? t('starting')) : uncertain ? endedWords(j) : t('done {when}', { when: ago(j.ended) })}</span>
        {share !== null && (
          <span className="ml-auto flex min-w-40 items-center gap-2 tabular-nums text-muted-foreground">
            <Bar share={share} live className="flex-1" />
            {bytes(j.done)} / {bytes(j.total)}
          </span>
        )}
      </div>
      {j.error && <Refusal error={j.error} className="text-destructive" />}
      {j.error?.note === 'pulled' && (
        <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
          {t('The pull finished: {store} is in the home now.', { store: j.store })}
          <Button size="sm" variant="outline" disabled={again !== null} onClick={() => { setAgain('…'); host.pushStore(j.store, j.target).then(() => setAgain(null), (e: unknown) => setAgain(e instanceof Error ? e.message : String(e))) }}>
            <Upload /> {t('Push to {machine} again', { machine: j.target })}
          </Button>
          {again && again !== '…' && <span className="text-destructive">{again}</span>}
        </p>
      )}
    </div>
  )
}
