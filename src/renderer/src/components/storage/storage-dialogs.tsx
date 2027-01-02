// The forms Storage opens: a sheet with fields and one submit that may be refused, and the one that
// sends a Store to another machine.
import { AlertTriangle, type IconType, Loader, Power } from '@/components/icons'
import { useEffect, useId, useState } from 'react'

import { Refusal } from '@/components/refusal'
import { Notice } from '@/components/shared/notice'
import { Field } from '@/components/storage/dialogs/fields'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { bytes } from '@/data/format'
import { holdersOf } from '@/data/store-status'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { t, useI18n } from '@/i18n'
import type { MachinesView, StoreRow } from '@shared/host-api'
import { cn } from '@/lib/utils'

/** Which dialog is open, and on what. */
export interface StorageDialog {
  kind: 'push' | 'move'
  store: StoreRow
}

interface FormSheetProps {
  open: boolean
  onClose: () => void
  title: string
  /** Only what the title and the fields do not say. */
  description?: string
  action: string
  valid: boolean
  submit: () => Promise<unknown>
  children: React.ReactNode
}

/** A form in a dialog: its fields, one submit that may be refused (shown under the fields). */
export function FormSheet({ open, onClose, title, description, action, valid, submit, children }: FormSheetProps) {
  useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  useEffect(() => {
    if (open) setError(undefined)
  }, [open])
  const go = async () => {
    if (!valid || busy) return
    setBusy(true)
    setError(undefined)
    try {
      await submit()
      onClose()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? undefined : 'sr-only'}>{description ?? title}</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); void go() }}>
          {children}
          {error !== undefined && <Refusal error={error} className="text-destructive" />}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t('Cancel')}</Button>
            <Button type="submit" disabled={!valid || busy}>{busy && <Loader className="animate-spin" />}{action}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function TextField({ label, value, onChange, hint, placeholder, autoFocus, mono }: { label: string; value: string; onChange: (v: string) => void; hint?: string; placeholder?: string; autoFocus?: boolean; mono?: boolean }) {
  const id = useId()
  return (
    <Field id={id} label={label} hint={hint}>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} autoComplete="off" spellCheck={false} className={mono ? 'font-mono' : undefined} />
    </Field>
  )
}

export function Choice({ label, value, onChange, options, hint }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; hint?: string }) {
  const id = useId()
  return (
    <Field id={id} label={label} hint={hint}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={t('Choose')} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

/**
 * Push a Store on native to a machine, or move one between two machines (a
 * pull, then a push: two operations, U5). The targets are the machines whose
 * `supports.sqlite` is true; each shows its state and free disk against the
 * Store's size. What holds the Store (open processes, its projects' Sandbox
 * records) is listed before it is sent: the push is refused `InUse` while any
 * remain, its refusal naming them.
 */
export function PlaceSheet({ dialog, onClose, done }: { dialog: StorageDialog; onClose: () => void; done: () => void }) {
  useI18n()
  const s = dialog.store
  const machines = useHostQuery(() => host.machines(), [])
  const [target, setTarget] = useState('')
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<unknown>(null)
  const view: Extract<MachinesView, { available: true }> | null = machines.data?.available ? machines.data : null
  const targets = (view?.machines ?? []).filter((m) => m.name !== 'native' && m.name !== s.machine && m.supports?.sqlite !== false)
  const chosen = targets.find((m) => m.name === target)
  const free = chosen ? (view?.status[chosen.name]?.freeDisk ?? null) : null
  const size = s.size?.bytes ?? null
  const sandboxes = (view?.sandboxes ?? []).filter((b) => b.project?.startsWith(`${s.name}/`))
  const holders = holdersOf(s)
  const push = dialog.kind === 'push'
  return (
    <FormSheet
      open
      onClose={onClose}
      title={t(push ? 'Push {store} to…' : 'Move {store} to another machine', { store: s.name })}
      description={
        push
          ? t('The whole Store goes, every project in it ({n}); its Sandboxes then run on that machine. Pull brings it back to native.', { n: s.projects.length })
          : t('A pull to the home, then a push to the machine: two operations. If the push fails, the Store stays in the home and you can push it again.')
      }
      action={t(push ? 'Push' : 'Move')}
      valid={!!target}
      submit={() => { setStartError(null); return (push ? host.pushStore(s.name, target) : host.moveStore(s.name, target)).then(done) }}
    >
      <Choice
        label={t('Machine')}
        value={target}
        onChange={(value) => { setTarget(value); setStartError(null) }}
        options={targets.map((m) => ({ value: m.name, label: `${m.name} (${m.platform}) · ${t(m.state)}` }))}
        hint={machines.loading && !view ? t('Reading the machines…') : undefined}
      />
      {chosen && (
        <p className="text-sm leading-6 text-muted-foreground tabular-nums">
          {free !== null ? t('{free} free on {machine}; the Store is {size}.', { free: bytes(free), machine: chosen.name, size: size !== null ? bytes(size) : t('of unknown size') }) : t('{machine}’s free disk is not known until it runs.', { machine: chosen.name })}
        </p>
      )}
      {chosen?.state === 'stopped' && (
        <Button type="button" size="sm" variant="outline" className="self-start px-3" disabled={starting} onClick={() => { setStartError(null); setStarting(true); host.startMachine(chosen.name).then(machines.reload, (e: unknown) => setStartError(e)).finally(() => setStarting(false)) }}>
          {starting ? <Loader className="animate-spin" /> : <Power />} {t('Start {machine}', { machine: chosen.name })}
        </Button>
      )}
      {startError !== null && <Refusal error={startError} className="text-destructive" />}
      {holders === null && <p className="text-sm leading-6 text-muted-foreground">{t('Whether a process has it open is not known. If one does, LayerFS refuses the move.')}</p>}
      {((holders ?? 0) > 0 || sandboxes.length > 0) && (
        <Notice tone="warning" icon={AlertTriangle} title={t('Held now: the push is refused while these remain')}>
          {[!!holders && t(holders === 1 ? '1 process has it open' : '{n} processes have it open', { n: holders }), ...sandboxes.map((b) => t('Sandbox {name} ({project})', { name: b.name, project: b.project ?? '' }))].filter(Boolean).join(' · ')}
        </Notice>
      )}
    </FormSheet>
  )
}

interface TileChoiceProps<T extends string> {
  label: string
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; icon: IconType }[]
}

/** A few kinds side by side, the chosen one in the accent. */
export function TileChoice<T extends string>({ label, value, onChange, options }: TileChoiceProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-3">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className={cn('flex min-w-0 items-center gap-3 rounded-2xl p-4 text-left text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring', value === o.value ? 'bg-primary/10 text-primary' : 'bg-muted hover:bg-surface-pressed')}>
          <o.icon aria-hidden="true" />
          <span className="min-w-0 truncate">{o.label}</span>
        </button>
      ))}
    </div>
  )
}
