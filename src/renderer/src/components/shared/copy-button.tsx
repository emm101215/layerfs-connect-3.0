// Copies a value. Its icon says itself that this is done, or that it could not be done.
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react'

import { AlertCircle, Check, Copy } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

type Said = 'copied' | 'failed'
const SAID_MS = 1500
/** All three stand in the same place, and turn into one another. */
const FACES = [
  { says: null, icon: Copy, look: '' },
  { says: 'copied', icon: Check, look: 'text-success' },
  { says: 'failed', icon: AlertCircle, look: 'text-destructive' },
] as const

interface CopyButtonProps extends Pick<ComponentProps<typeof Button>, 'size' | 'className'> {
  /** What is copied; made only when it is asked for where it is long. */
  text: string | (() => string)
  /** What it does, in words. */
  label: string
}

export function CopyButton({ text, label, size = 'icon-xs', className }: CopyButtonProps) {
  const { t } = useI18n()
  const [said, setSaid] = useState<Said | null>(null)
  const quiet = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(quiet.current), [])
  const copy = async () => {
    const done = await navigator.clipboard.writeText(typeof text === 'string' ? text : text()).then(() => 'copied' as const, () => 'failed' as const)
    setSaid(done)
    clearTimeout(quiet.current)
    quiet.current = setTimeout(() => setSaid(null), SAID_MS)
  }
  const name = said ? t(said === 'copied' ? 'Copied' : 'Copy failed') : label
  return (
    <Button type="button" variant="ghost" size={size} aria-label={name} title={name} onClick={() => void copy()} className={cn('text-muted-foreground', className)}>
      <span className="grid place-items-center">
        {FACES.map(({ says, icon: Icon, look }) => (
          <Icon key={String(says)} aria-hidden="true" className={cn('col-start-1 row-start-1 transition-[opacity,scale,filter] duration-200 ease-[cubic-bezier(0.2,0,0,1)]', look, says === said ? 'scale-100 opacity-100 blur-none' : 'scale-25 opacity-0 blur-xs')} />
        ))}
      </span>
      <span role="status" className="sr-only">{said && name}</span>
    </Button>
  )
}

/** A value that is often taken elsewhere: what copies it shows once it is pointed at. */
export function Copyable({ text, label, children }: { text: string; label: string; children: ReactNode }) {
  return (
    <span className="group/copy inline-flex max-w-full items-start gap-1">
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
      {/* Level with the first line, whatever that is high, and without making it higher. */}
      <span className="flex h-lh shrink-0 items-center transition-opacity group-focus-within/copy:opacity-100 group-hover/copy:opacity-100 [@media(hover:hover)]:opacity-0">
        <CopyButton text={text} label={label} className="size-6 rounded-lg" />
      </span>
    </span>
  )
}
