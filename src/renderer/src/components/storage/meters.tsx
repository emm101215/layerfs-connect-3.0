import { t, useI18n } from '@/i18n'
// Small measures shared by Storage and Compute: a bar that fills, and a
// free-space gauge with its low mark.
// Fills run on transform only; the global reduced-motion rule settles them.
import type { CSSProperties } from 'react'

import { CountBytes } from '@/components/projects/store-visuals'
import { Badge } from '@/components/ui/badge'
import { AlertTriangle, CheckCircle } from '@/components/icons'
import { cn } from '@/lib/utils'

import '@/components/storage/storage.css'

/** Free space under this is low: Init and Commits start to fail near a full disk. */
export const LOW_DISK = 20e9
/** A gauge reads full from here up. */
const GAUGE_TOP = 100e9

interface BarProps {
  /** 0 to 1. */
  share: number
  tone?: 'brand' | 'success' | 'warning' | 'danger'
  /** Delay before it fills, in ms. */
  wait?: number
  className?: string
  /** Glow and shimmer, for a live measure. */
  live?: boolean
}

const FILL = {
  brand: 'sc-bar-brand',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
}

/** A thin track whose fill grows from the left when it first shows and eases when it changes. */
export function Bar({ share, tone = 'brand', wait = 0, className }: BarProps) {
  useI18n()
  const s = Math.min(1, Math.max(0, share))
  return (
    <span className={cn('relative block h-1.5 overflow-hidden rounded-full bg-muted/90 ring-1 ring-foreground/[0.06] ring-inset', className)}>
      <span
        className={cn('sc-fill-x absolute inset-y-0 left-0 w-full rounded-full transition-transform duration-(--dur-slow) ease-out-expo', FILL[tone])}
        style={{ '--d': `${wait}ms`, transform: `scaleX(${s})` } as CSSProperties}
      />
    </span>
  )
}

/**
 * Free space as a gauge: full from 100 GB up, with a mark at the 20 GB low
 * line. `null` reads as unknown, with `unknown` as its words.
 */
export function DiskGauge({
  label,
  free,
  unknown = 'Unknown',
  index = 0,
}: {
  label: string
  free: number | null
  unknown?: string
  index?: number
}) {
  useI18n()
  const low = free !== null && free < LOW_DISK
  const percent = free !== null ? Math.min(100, Math.round((free / GAUGE_TOP) * 100)) : 0
  return (
    <div className="reveal min-w-0 flex flex-col justify-between" style={{ '--i': index } as CSSProperties}>
      <div>
        <dt className="flex items-center justify-between gap-2 text-sm">
          <span className="font-medium text-foreground">{label}</span>
          {free !== null && (
            <Badge
              variant="outline"
              className={cn(
                'font-medium',
                low ? 'border-warning/30 bg-warning/10 text-warning' : 'border-success/25 bg-success/[0.06] text-success',
              )}
            >
              {low ? <AlertTriangle aria-hidden="true" /> : <CheckCircle aria-hidden="true" />}
              {low ? t("Low Space") : t("Healthy")}
            </Badge>
          )}
        </dt>
        <dd className="mt-2">
          <div className="flex items-baseline gap-2">
            <span className={cn('text-lg font-semibold tracking-tight tabular-nums', low ? 'text-warning' : 'text-foreground')}>
              {free === null ? (
                <span className="text-base font-medium text-muted-foreground">{unknown}</span>
              ) : (
                <CountBytes value={free} />
              )}
            </span>
            {free !== null && <span className="text-sm text-muted-foreground font-medium">{t("available")}</span>}
          </div>
          <div className="relative mt-3">
            <Bar share={free === null ? 0 : free / GAUGE_TOP} tone={low ? 'warning' : 'brand'} wait={200 + index * 120} className="h-2" />
            {/* the 20 GB low threshold line */}
            <span
              aria-hidden="true"
              title={t("20 GB low threshold")}
              className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-foreground/35 shadow-xs"
              style={{ left: `${(LOW_DISK / GAUGE_TOP) * 100}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-sm text-muted-foreground tabular-nums">
            <span>{t("0 GB")}</span>
            <span className="text-sm font-medium text-muted-foreground">
              {free !== null ? t("{value1}% of 100 GB scale", {value1: percent}) : t("Offline")}
            </span>
            <span>{t("100 GB+")}</span>
          </div>
        </dd>
      </div>
    </div>
  )
}
