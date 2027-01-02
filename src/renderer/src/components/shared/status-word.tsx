// A state said in passing: an icon and a word in its colour, on the line it belongs to.
import type { ReactNode } from 'react'

import type { IconType } from '@/components/icons'
import { cn } from '@/lib/utils'

export type StatusTone = 'danger' | 'warning' | 'success' | 'info' | 'quiet'

const TONE: Record<StatusTone, string> = {
  danger: 'text-destructive',
  warning: 'text-warning',
  success: 'text-success',
  info: 'text-info',
  quiet: 'text-muted-foreground',
}

interface StatusWordProps {
  tone: StatusTone
  icon: IconType
  /** Why, for whoever points at it. */
  title?: string
  spin?: boolean
  children: ReactNode
}

export function StatusWord({ tone, icon: Icon, title, spin, children }: StatusWordProps) {
  return (
    <span title={title} className={cn('inline-flex min-w-0 items-center gap-1 text-sm', TONE[tone])}>
      <Icon aria-hidden="true" className={spin ? 'motion-safe:animate-spin' : undefined} />
      <span className="truncate">{children}</span>
    </span>
  )
}
