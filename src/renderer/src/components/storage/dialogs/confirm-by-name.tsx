// Asks before a Store goes from this home. Where data is lost with it, its name is typed before
// the button wakes up.
import { useEffect, useId, useState } from 'react'

import { ConfirmActionDialog } from '@/components/shared/confirm-action-dialog'
import { Field } from '@/components/storage/dialogs/fields'
import { Input } from '@/components/ui/input'
import { t, useI18n } from '@/i18n'

interface ConfirmByNameProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  body: string
  /** The name to type; omit for a one-click confirmation. */
  name?: string
  action: string
  /** Sends the request; `typed` is the name as typed. */
  onConfirm: (typed: string) => Promise<void>
}

export function ConfirmByName({ open, onOpenChange, title, body, name, action, onConfirm }: ConfirmByNameProps) {
  useI18n()
  const id = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  useEffect(() => {
    if (!open) return
    setTyped('')
    setError(null)
  }, [open])
  const matches = name === undefined || typed === name
  const go = async () => {
    if (!matches || busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm(typed)
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)))
    } finally {
      setBusy(false)
    }
  }
  return (
    <ConfirmActionDialog open={open} onOpenChange={onOpenChange} title={title} description={body} confirmLabel={action} pending={busy} confirmDisabled={!matches} error={error} onConfirm={() => void go()}>
      {name !== undefined && (
        <Field id={id} label={t('Type {name} to confirm', { name })}>
          <Input
            id={id}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void go() } }}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            aria-invalid={typed.length > 0 && !name.startsWith(typed)}
          />
        </Field>
      )}
    </ConfirmActionDialog>
  )
}
