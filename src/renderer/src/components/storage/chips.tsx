import { useI18n } from '@/i18n'
import type { IconType } from '@/components/icons'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export type Tone = 'neutral' | 'success' | 'info' | 'warning' | 'danger'

const TONE: Record<Tone, string> = {
  neutral: 'bg-muted text-foreground',
  success: 'bg-success/10 text-success border-success/25',
  info: 'bg-info/10 text-info border-info/25',
  warning: 'bg-warning/10 text-warning border-warning/25',
  danger: 'bg-destructive/10 text-destructive border-destructive/25',
}

interface ChipProps {
  tone: Tone
  icon?: IconType
  dashed?: boolean
  spin?: boolean
  className?: string
  title?: string
  children: React.ReactNode
}

/** A small status label built on shadcn Badge, with an icon and words (never colour or dots alone). */
export function Chip({ tone, icon: Icon, dashed, spin, className, title, children }: ChipProps) {
  useI18n()
  return (
    <Badge
      variant={tone === 'neutral' ? 'secondary' : tone === 'danger' ? 'destructive' : 'outline'}
      title={title}
      className={cn(
        'min-h-6 gap-2 px-3 text-sm font-medium tracking-normal',
        TONE[tone],
        dashed && 'border border-dashed border-current/45 bg-transparent',
        className,
      )}
    >
      {Icon && <Icon aria-hidden="true" className={cn('', spin && 'motion-safe:animate-spin')} strokeWidth={2.5} />}
      {children}
    </Badge>
  )
}
