import { CheckCircle, HelpCircle, LinkOff, MinusCircle, ShieldAlert, XCircle } from '@/components/icons'
import { Badge } from '@/components/ui/badge'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'

export type OutcomeKind = 'success' | 'failed' | 'refused' | 'running' | 'unknown' | 'no-cli' | 'unavailable'

export function normalizeOutcome(value: string | null | undefined, errorCode?: string | null): OutcomeKind {
  if (value === 'success' || value === 'succeeded' || value === 'ok') return 'success'
  if (value === 'refused' || (value === 'failed' && errorCode && ['Denied', 'Forbidden', 'PermissionDenied'].includes(errorCode))) return 'refused'
  if (value === 'failed' || value === 'launch-failed' || value === 'error') return 'failed'
  if (value === 'running' || value === 'queued' || value === 'pending' || value === 'in-progress') return 'running'
  if (value === 'no-cli' || value === 'none') return 'no-cli'
  if (value === 'unavailable' || value === 'unreachable') return 'unavailable'
  return 'unknown'
}

const MAP = {
  success: { label: 'Success', cls: 'text-success' },
  failed: { label: 'Failed', cls: 'text-destructive' },
  refused: { label: 'Refused', cls: 'text-warning' },
  running: { label: 'Running', cls: 'text-info' },
  unknown: { label: 'Unknown result', cls: 'text-muted-foreground' },
  'no-cli': { label: 'No CLI launched', cls: 'text-muted-foreground' },
  unavailable: { label: 'Unavailable', cls: 'text-muted-foreground' },
} as const

export function OutcomeBadge({ outcome, errorCode, className }: { outcome: string | null | undefined; errorCode?: string | null; className?: string }) {
  const { t } = useI18n()
  const kind = normalizeOutcome(outcome, errorCode)
  const look = MAP[kind]
  const icon = kind === 'success' ? <CheckCircle aria-hidden="true" />
    : kind === 'failed' ? <XCircle aria-hidden="true" />
      : kind === 'refused' ? <ShieldAlert aria-hidden="true" />
        : kind === 'running' ? <Spinner aria-hidden="true" className="motion-reduce:animate-none" />
          : kind === 'no-cli' ? <MinusCircle aria-hidden="true" />
            : kind === 'unavailable' ? <LinkOff aria-hidden="true" />
              : <HelpCircle aria-hidden="true" />
  const hint = kind === 'unknown'
    ? t('Outcome is unknown and is not counted as success.')
    : kind === 'refused'
      ? t('Refused by LayerFS or permissions; not merged into generic failures.')
      : undefined
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-2 font-sans', className)} title={hint}>
      <Badge variant="outline" className={cn('font-medium', look.cls)}>
        {icon}
        <span>{t(look.label)}</span>
      </Badge>
      {errorCode && kind !== 'success' && <span className="font-sans text-sm font-normal break-all text-muted-foreground" title={errorCode}>{errorCode}</span>}
    </span>
  )
}
