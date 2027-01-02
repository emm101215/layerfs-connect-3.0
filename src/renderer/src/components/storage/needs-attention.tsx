// What `layerfs doctor` finds in the home (#537 §5, §8.7): words beside Storage's title, only when
// it found something, that open the findings under the header. Doctor is report-only: it reads
// records, leases, intents and workers, starts no machine and changes nothing. Each finding names
// its entity and the call that fixes it, in LayerFS's words; Connect runs none of them for you.
// Read when the page loads or is refreshed, never on a timer.
import { AlertCircle, AlertTriangle, ChevronDown } from '@/components/icons'

import { Refusal } from '@/components/refusal'
import { Button } from '@/components/ui/button'
import { ago } from '@/data/format'
import { host } from '@/host/client'
import { useStart } from '@/host/start'
import { type Loaded, useHostQuery } from '@/host/use-host'
import { t, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { DoctorReport } from '@shared/host-api'

/** Reads `layerfs doctor` again whenever `tick` changes. */
export const useDoctor = (tick: number) => useHostQuery(() => host.doctor(), [tick])

/** How many findings there are, or that doctor did not answer; nothing while it reads or when all is well. */
export function DoctorButton({ read, open, onToggle }: { read: Loaded<DoctorReport>; open: boolean; onToggle: () => void }) {
  useI18n()
  const { away } = useStart()
  const findings = read.data?.findings ?? []
  if (away || (!read.error && findings.length === 0)) return null
  const bad = !!read.error || findings.some((f) => f.severity === 'error')
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-expanded={open}
      onClick={onToggle}
      title={read.data ? t('layerfs doctor · checked {when}', { when: ago(read.data.at) }) : 'layerfs doctor'}
      className={cn('-ml-2', bad ? 'text-destructive hover:text-destructive' : 'text-warning hover:text-warning')}
    >
      {bad ? <AlertCircle aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}
      {read.error ? t('Doctor did not answer') : t(findings.length === 1 ? 'Doctor: 1 finding' : 'Doctor: {count} findings', { count: findings.length })}
      <ChevronDown aria-hidden="true" className={cn('transition-transform', open && 'rotate-180')} />
    </Button>
  )
}

/** The findings, each with its entity and the call that fixes it. */
export function DoctorFindings({ read }: { read: Loaded<DoctorReport> }) {
  useI18n()
  if (read.error) return <Refusal error={read.error} className="text-destructive" />
  return (
    <ul aria-label={t('Needs attention')} className="flex max-w-3xl flex-col gap-6 pb-4">
      {(read.data?.findings ?? []).map((f, i) => (
        <li key={`${f.entity?.kind}:${f.entity?.name}:${i}`} className="flex min-w-0 gap-3 text-sm">
          {f.severity === 'error'
            ? <AlertCircle role="img" aria-label={t('error')} className="text-destructive" />
            : <AlertTriangle role="img" aria-label={t('warning')} className="text-warning" />}
          <div className="flex min-w-0 flex-col gap-1 leading-6">
            <p className="break-words">{f.entity && <span className="font-medium">{f.entity.name} </span>}{f.message}</p>
            {f.fix && <code className="min-w-0 break-words text-muted-foreground">{f.fix}</code>}
          </div>
        </li>
      ))}
    </ul>
  )
}
