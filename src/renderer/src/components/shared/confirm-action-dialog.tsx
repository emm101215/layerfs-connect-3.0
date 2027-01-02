// Asks before something that cannot be taken back, or that reaches further than it looks: what
// will happen in a title, what it takes with it in a sentence, and the two ways out.
import { type ReactNode, useRef } from 'react'

import { LoadError } from '@/components/projects/states'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Spinner } from '@/components/ui/spinner'
import { uncertainError } from '@/host/client'
import { useI18n } from '@/i18n'

export interface ConfirmActionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  /** What was asked is done, and there is nothing left to confirm: the one button closes it. */
  over?: boolean
  confirmLabel?: string
  pendingLabel?: string
  destructive?: boolean
  pending?: boolean
  confirmDisabled?: boolean
  error?: Error | null
  /** The failed change may have applied anyway. */
  uncertain?: boolean
  errorTitle?: string
  onConfirm?: () => void
  /** Another way through, beside the confirm button. */
  other?: ReactNode
  /** Something to fill in first. */
  children?: ReactNode
}

export function ConfirmActionDialog({ open, onOpenChange, title, description, over = false, confirmLabel, pendingLabel, destructive = true, pending = false, confirmDisabled = false, error, uncertain = false, errorTitle, onConfirm, other, children }: ConfirmActionDialogProps) {
  const { t } = useI18n()
  const cameFrom = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null)
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!pending || next) onOpenChange(next) }}>
      <AlertDialogContent
        onOpenAutoFocus={(event) => {
          // Something to fill in comes first; otherwise the way out does.
          const field = (event.currentTarget as HTMLElement).querySelector('input')
          if (!field) return
          event.preventDefault()
          field.focus()
        }}
        onCloseAutoFocus={(event) => {
          // What it was opened from may be gone: a deleted project's row is.
          const target = cameFrom.current?.isConnected ? cameFrom.current : document.querySelector<HTMLElement>('main')
          event.preventDefault()
          target?.focus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="[overflow-wrap:anywhere]">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        {error && <LoadError error={error} what={title} uncertain={uncertain || uncertainError(error)} mutation title={errorTitle} />}
        <AlertDialogFooter>
          <AlertDialogCancel variant={over ? 'outline' : 'ghost'} disabled={pending}>{t(over ? 'Close' : 'Cancel')}</AlertDialogCancel>
          {other}
          {!over && <AlertDialogAction
            variant={destructive ? 'destructive' : 'default'}
            disabled={pending || confirmDisabled}
            onClick={(event) => {
              event.preventDefault()
              if (!pending && !confirmDisabled) onConfirm?.()
            }}
          >
            {pending && <Spinner data-icon="inline-start" className="motion-reduce:animate-none" />}
            {pending && pendingLabel ? pendingLabel : confirmLabel}
          </AlertDialogAction>}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
