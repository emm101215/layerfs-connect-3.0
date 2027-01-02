import { useI18n } from '@/i18n'
import type { IconType } from '@/components/icons'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { cn } from '@/lib/utils'

type NoticeTone = 'info' | 'warning' | 'danger'

const TONE: Record<NoticeTone, string> = {
  info: 'text-info',
  warning: 'text-warning',
  danger: 'text-destructive',
}

interface NoticeProps {
  tone: NoticeTone
  icon: IconType
  title: string
  children?: React.ReactNode
  /** Buttons on the right. */
  actions?: React.ReactNode
}

/** A state that needs the reader's attention: an icon, what it is, and what to do about it. */
export function Notice({ tone, icon: Icon, title, children, actions }: NoticeProps) {
  useI18n()
  return (
    <Alert
      variant={tone === 'danger' ? 'destructive' : 'default'}
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-0 bg-transparent p-0',
        TONE[tone],
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Icon aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <AlertTitle className="text-sm leading-6 font-medium text-foreground">{title}</AlertTitle>
          {children && <AlertDescription className="text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere] [&_p:not(:last-child)]:mb-1">{children}</AlertDescription>}
        </div>
      </div>
      {actions && <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </Alert>
  )
}
