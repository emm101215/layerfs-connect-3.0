// The project page's banner for its Store (#537 §7): busy (a push or pull in
// flight: writes and new Sandboxes are refused), down (its machine is stopped
// or does not answer), unresolved (an operation's outcome was lost; the call
// that clears it). While the Store is busy or unresolved, LayerFS refuses
// Branch, Commit and file reads too (Busy, Unresolved): the page then shows
// what the home's records say, and the refusal in the SDK's words.
import { AlertCircle, AlertTriangle, Clock, Loader, Power } from '@/components/icons'
import { useState } from 'react'

import { Notice } from '@/components/shared/notice'
import { UnresolvedCalls } from '@/components/shared/unresolved-calls'
import { Refusal } from '@/components/refusal'
import { Button } from '@/components/ui/button'
import { opWords } from '@/data/states'
import { t, useI18n } from '@/i18n'
import type { ProjectState } from '@shared/host-api'

export function StoreBanner({ state, onStart }: { state: ProjectState; onStart?: (machine: string) => Promise<unknown> }) {
  useI18n()
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<unknown>(null)
  const p = state.project
  const store = p.store
  const op = p.storeOp ?? null
  const refusal = p.refusal ?? null
  const refused = refusal && <Refusal error={refusal} className="mt-1 text-muted-foreground" />
  if (p.storeState === 'busy') {
    return (
      <Notice tone="warning" icon={Clock} title={t('Store {store} is busy: {op}', { store, op: opWords(op) ?? t('an operation') })}>
        {t('Writes and new Sandboxes are refused until it ends; this page updates when it does.')}
        {refused}
      </Notice>
    )
  }
  if (p.storeState === 'unresolved') {
    return (
      <Notice tone="danger" icon={AlertTriangle} title={t('Store {store} is unresolved: {op}', { store, op: opWords(op) ?? t('an operation') })}>
        {t('Its outcome was lost; Store calls are refused until the clearing call runs.')}
        <UnresolvedCalls entity="store" name={store} op={op} className="mt-1 text-sm" />
        {refused}
      </Notice>
    )
  }
  if (p.storeState === 'down') {
    const machine = p.machine
    return (
      <Notice
        tone="danger"
        icon={Power}
        title={machine ? t('Store {store} is down: {machine} is not running', { store, machine }) : t('Store {store} is down', { store })}
        actions={
          machine && onStart ? (
            <Button size="sm" variant="outline" className="rounded-xl" disabled={starting} onClick={() => { setStarting(true); setStartError(null); void onStart(machine).catch((e) => setStartError(e)).finally(() => setStarting(false)) }}>
              {starting && <Loader className="animate-spin" />}
              {starting ? t('Starting…') : t('Start {machine}', { machine })}
            </Button>
          ) : undefined
        }
      >
        {p.storeDown ?? t('Its machine does not answer.')}
        {refused}
        {startError !== null && <Refusal error={startError} className="mt-1" />}
      </Notice>
    )
  }
  if (refusal) {
    return (
      <Notice tone="warning" icon={AlertCircle} title={t('Some of this project could not be read')}>
        {refused}
      </Notice>
    )
  }
  return null
}
