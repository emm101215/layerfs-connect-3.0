import { Check, Copy } from '@/components/icons'
import { useEffect, useState } from 'react'
import type { SdkOperation } from '@shared/host-api'

import { Button } from '@/components/ui/button'
import { clearingCall, type Entity } from '@/data/states'
import { t, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

function CommandRow({ label, command }: { label: string; command: string }) {
  useI18n()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])

  return (
    <div className="flex min-w-0 items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm text-muted-foreground">{label}</span>
        <code className="font-mono text-sm leading-relaxed break-words text-foreground">{command}</code>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`${copied ? t('Copied') : t('Copy')}: ${command}`}
        title={copied ? t('Copied') : t('Copy')}
        onClick={() => {
          void navigator.clipboard.writeText(command).then(() => setCopied(true), () => setCopied(false))
        }}
        className="mt-1 shrink-0 text-muted-foreground hover:text-foreground"
      >
        {copied ? <Check aria-hidden="true" className="text-success" /> : <Copy aria-hidden="true" />}
      </Button>
    </div>
  )
}

/** Status and clearing LayerFS commands for an unresolved operation: sans labels, mono commands, copy action. */
export function UnresolvedCalls({ entity, name, op, className }: { entity: Entity; name: string; op?: SdkOperation | null; className?: string }) {
  useI18n()
  const { status, clear } = clearingCall(entity, name, op)
  return (
    <div className={cn('flex min-w-0 flex-col gap-2 font-sans', className)}>
      <CommandRow label={t('Status command:')} command={status} />
      <CommandRow label={t('Clear command:')} command={clear} />
    </div>
  )
}
