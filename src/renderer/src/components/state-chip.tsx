// One chip for a machine's, Store's or Sandbox's state as the SDK gives it.
// An operation in flight (`op`) overrides the word with its name and phase;
// an uncertain one is marked. See data/states.ts.
import type { SdkOperation } from '@shared/host-api'
import { AlertCircle, ArrowsRotate, CheckCircle, HelpCircle, PauseCircle } from '@/components/icons'

import { Chip } from '@/components/storage/chips'
import { type Entity, opWords, stateLook } from '@/data/states'
import { t, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

export function StateChip({ entity, state, op, className }: { entity: Entity; state: string | null | undefined; op?: SdkOperation | null; className?: string }) {
  useI18n()
  const look = stateLook(entity, state)
  const words = opWords(op)
  const key = `${state ?? ''} ${words ?? ''}`
  const active = /creating|removing|busy|closing|\w+\.(push|pull|move|create|remove|close|backup|restore)/i.test(key) || !!words
  const healthy = /^(running|ready|idle|in_use)$/.test(state ?? '') && !words
  const paused = /^(stopped|gone)$/.test(state ?? '') && !words
  const danger = look.tone === 'danger'
  const Icon = active ? ArrowsRotate : danger ? AlertCircle : healthy ? CheckCircle : paused ? PauseCircle : HelpCircle
  return (
    // an op's words truncate inside the chip (its title holds them all), so a long one never spills into the next column
    <span className={cn('inline-flex max-w-full min-w-0', className)} title={words ? t('Operation {op}{uncertain}', { op: words, uncertain: op?.uncertain ? t(' (outcome uncertain)') : '' }) : undefined}>
      <Chip tone={look.tone} icon={Icon} spin={active} dashed={look.dashed} className="max-w-full min-w-0 font-sans">
        {t(look.label)}
        {words && <span className="min-w-0 truncate font-mono font-normal opacity-80">· {words}</span>}
      </Chip>
    </span>
  )
}
