// A Storage job as the pages draw it (docs/ui/storage.md): a small bar beside its Store's name,
// the same bar grown across the Store's page with what it is doing under it, and the ones that
// ended as lines. Its steps, words and speed come from data/job-progress.ts.
import { type CSSProperties, useEffect, useState } from 'react'

import { Check, HelpCircle, XCircle } from '@/components/icons'
import { Refusal } from '@/components/refusal'
import { Line, LineGroup, LineName, Lines } from '@/components/shared/lines'
import { StatusWord } from '@/components/shared/status-word'
import { Button } from '@/components/ui/button'
import { ago, bytes, when } from '@/data/format'
import { doingWords, endedWords, halfOf, jobOutcome, jobShare, jobUncertain, leftWords, rateOf, rateWords, secondsLeft, stepShare, stepWords, tookWords } from '@/data/job-progress'
import { opWords } from '@/data/states'
import { dismissJob, samplesOf } from '@/host/storage-jobs'
import { t, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { SdkOperation, StorageJob, StoreRow } from '@shared/host-api'

/** Re-renders every `ms` while mounted: "just now", elapsed times. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(timer)
  }, [ms])
  return now
}

/** How much of a job is done; the small one and the wide one are the same bar. */
function Bar({ job, className }: { job: StorageJob; className?: string }) {
  const outcome = jobOutcome(job)
  return (
    <span
      role="progressbar"
      aria-label={doingWords(job)}
      aria-valuenow={Math.round(jobShare(job) * 100)}
      data-carry={`bar:store/${job.store}`}
      className={cn('block shrink-0 overflow-hidden rounded-full bg-muted', className)}
    >
      <span className={cn('block h-full w-(--share) rounded-full transition-[width] duration-(--dur-slow)', outcome === 'failed' ? 'bg-destructive' : outcome === 'running' || outcome === 'succeeded' ? 'bg-primary' : 'bg-warning')} style={{ '--share': `${jobShare(job) * 100}%` } as CSSProperties} />
    </span>
  )
}

const VERB: Record<StorageJob['kind'], string> = { push: 'pushing…', pull: 'pulling…', move: 'moving…', backup: 'backing up…', restore: 'restoring…' }
const FAILED: Record<StorageJob['kind'], string> = { push: 'Push failed', pull: 'Pull failed', move: 'Move failed', backup: 'Backup failed', restore: 'Restore failed' }
const DONE: Record<StorageJob['kind'], string> = { push: 'Pushed', pull: 'Pulled', move: 'Moved', backup: 'Backed up', restore: 'Restored' }

/** A job in a word or two, beside its Store's name: its bar while it runs, how it ended after. */
export function JobMark({ job }: { job: StorageJob }) {
  useI18n()
  const outcome = jobOutcome(job)
  if (outcome === 'running')
    return (
      <span className="flex min-w-0 items-center gap-3 text-sm text-muted-foreground" title={`${doingWords(job)} · ${stepWords(job.phase)}`}>
        <Bar job={job} className="h-1 w-12" />
        <span className="truncate">{t(VERB[job.kind])}</span>
      </span>
    )
  const why = endedWords(job)
  if (jobUncertain(job)) return <StatusWord tone="warning" icon={HelpCircle} title={why}>{t('Unknown result')}</StatusWord>
  if (outcome === 'failed') return <StatusWord tone="danger" icon={XCircle} title={why}>{t(FAILED[job.kind])}</StatusWord>
  return <StatusWord tone="success" icon={Check} title={why}>{t(DONE[job.kind])}</StatusWord>
}

/** The job on a Store's page: its bar across the page, what it is doing and how fast; or why it stopped, and what to do about it. */
export function JobNow({ job: j, onRetry }: { job: StorageJob; onRetry?: () => void }) {
  useI18n()
  const now = useNow(1000)
  const running = jobOutcome(j) === 'running'
  const rate = stepShare(j) !== null ? rateOf(samplesOf(j.id)) : null
  const left = secondsLeft(j, rate)
  const doing = [
    j.kind === 'move' && t(halfOf(j) === 1 ? 'Push to {place}' : 'Pull to Home', { place: j.target }),
    stepWords(j.phase),
    j.total !== null && j.done !== null && `${bytes(j.done)} / ${bytes(j.total)}`,
  ].filter(Boolean).join(' · ')
  return (
    <section aria-label={doingWords(j)} className="flex min-w-0 flex-col gap-3 text-sm">
      <h2 className="text-base font-medium">{running ? doingWords(j) : endedWords(j)}</h2>
      <Bar job={j} className="h-2 w-full" />
      <p className="flex justify-between gap-6 text-muted-foreground tabular-nums">
        <span>{running ? doing : t('took {time}', { time: tookWords(j.ended! - j.started) })}</span>
        {running && <span>{rate !== null ? [rateWords(rate), left !== null && leftWords(left)].filter(Boolean).join(' · ') : t('for {time}', { time: tookWords(now - j.started) })}</span>}
      </p>
      {jobUncertain(j) && <p>{t('The final result could not be confirmed. Inspect the Store and its destination before retrying.')}</p>}
      {j.error && <Refusal error={j.error} className="text-destructive" />}
      {!running && (
        <div className="flex gap-2">
          {onRetry && jobOutcome(j) !== 'succeeded' && <Button variant="outline" size="sm" onClick={onRetry}>{j.error?.note === 'pulled' ? t('Push to {place} again', { place: j.target }) : t('Try again')}</Button>}
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => dismissJob(j.id)}>{t('Dismiss')}</Button>
        </div>
      )}
    </section>
  )
}

/** What another client is doing to a Store, in words. */
export const opDoing = (op: SdkOperation): string =>
  op.name === 'store.push' ? t('Being pushed by another client')
    : op.name === 'store.pull' ? t('Being pulled by another client')
      : op.name.startsWith('backup.') ? t('Being backed up by another client')
        : t('Busy: {op}', { op: opWords(op) ?? '' })

/** An operation LayerFS records on a Store that this window did not start (the CLI's, another window's). */
export function OpNow({ store: { op } }: { store: StoreRow }) {
  useI18n()
  useNow(30_000)
  if (!op) return null
  return (
    <section role="status" className="flex min-w-0 flex-col gap-1 text-sm">
      <h2 className="text-base font-medium">{opDoing(op)}</h2>
      <p className="text-muted-foreground">{[op.phase && stepWords(op.phase), op.started != null && t('started {when}', { when: ago(op.started) })].filter(Boolean).join(' · ')}</p>
    </section>
  )
}

/** A Store's jobs since this window opened, newest first; one that failed opens to its refusal. */
export function JobHistory({ jobs }: { jobs: readonly StorageJob[] }) {
  useI18n()
  useNow(60_000)
  if (jobs.length === 0) return null
  return (
    <Lines>
      <LineGroup heading={t('Activity')}>
        {jobs.map((j) => {
          const failed = jobOutcome(j) === 'failed'
          return (
            <Line key={j.id} id={j.id} columns="grid-cols-[minmax(0,1fr)_6rem_6rem]" inset="col-span-3" details={j.error ? <Refusal error={j.error} className="text-destructive" /> : undefined}>
              {j.error
                ? <LineName className={cn('text-sm font-normal', failed && 'text-destructive')}>{endedWords(j)}</LineName>
                : <span className="truncate text-sm">{endedWords(j)}</span>}
              <span className="text-right text-sm text-muted-foreground tabular-nums">{j.total !== null && bytes(j.total)}</span>
              <span className="text-right text-sm text-muted-foreground tabular-nums" title={when(j.started)}>{ago(j.started)}</span>
            </Line>
          )
        })}
      </LineGroup>
    </Lines>
  )
}
