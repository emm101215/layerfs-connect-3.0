// What the app shows while its LayerFS home is empty: an outline where the first plate will be, and
// the one step that fills it. Nothing is sent before the reader presses it. What was pressed stays
// where it is and becomes what comes next: that it is under way, that it is to be looked at again,
// or that LayerFS is ready, and then the app opens.
import { useEffect, useRef } from 'react'

import { AlertTriangle, Check, HelpCircle } from '@/components/icons'
import { BusyButton } from '@/components/projects/states'
import { Slab, slabHalfWidth } from '@/components/strata/slab'
import { WindowBar } from '@/components/window-bar'
import type { Why } from '@/data/home'
import { MISSING } from '@/data/layerfs-missing'
import { HostError } from '@/host/client'
import { type EmptyHome, initializeHome, lookAgain, restartHost, useStart } from '@/host/start'
import { t, useI18n } from '@/i18n'

const EDGE = 160
const DEPTH = 12
/** How long it shows that LayerFS is ready before the app opens. */
const SEEN_MS = 700

const NAMES: Readonly<Record<string, string>> = { winfsp: 'WinFsp' }
/** Codes the app has words for. */
const WORDS: Readonly<Record<string, string>> = {
  ...MISSING,
  ProtocolMismatch: 'This version of the Host does not fit',
}

/** What is in the way, and under it how the Host put it. */
function Reason({ why: { code, message }, unsure = false }: { why: Why; unsure?: boolean }) {
  const known = code && WORDS[code]
  const Icon = unsure ? HelpCircle : AlertTriangle
  const rest = [known && message, code].filter(Boolean).join(' · ')
  return (
    <>
      <span className="flex items-start justify-center gap-1 text-warning"><Icon aria-hidden="true" /><span className="min-w-0 break-words">{t(known || message || 'The Host does not say why.')}</span></span>
      {rest && <span className="break-words">{rest}</span>}
    </>
  )
}

const whyOf = (error: Error): Why => ({ code: error instanceof HostError ? error.code : null, message: error.message })

export function FirstUse({ home: { kernel, blocked, busy, failed, made }, onEnter }: { home: EmptyHome; onEnter: () => void }) {
  useI18n()
  const host = useStart()
  const enter = useRef(onEnter)
  enter.current = onEnter
  useEffect(() => {
    if (!made) return
    const timer = setTimeout(() => enter.current(), SEEN_MS)
    return () => clearTimeout(timer)
  }, [made])

  const width = slabHalfWidth(EDGE) * 2 + 4
  const ready = made && !host.away
  const title = host.away ? t(host.failed ? 'The Host could not be started again' : 'The Connect host is offline')
    : made ? t('LayerFS is ready')
      : failed ? t(failed.unsure ? 'It is not known whether LayerFS was initialized' : 'LayerFS could not be initialized')
        : t('This computer has no LayerFS home yet')
  // One button for every step: what was pressed becomes the next one, and keeps the focus.
  const step = host.away ? { busy: host.restarting, words: host.restarting ? 'Restarting the Host…' : 'Restart the Host', take: restartHost }
    : failed ? { busy: busy !== null, words: busy ? 'Checking…' : 'Check again', take: lookAgain }
      : { busy: busy === 'initializing', words: busy === 'initializing' ? 'Initializing…' : 'Initialize LayerFS', take: initializeHome }
  const shut = !host.away && !failed && blocked !== null
  return (
    <div className="flex h-svh min-w-0 flex-col">
      <WindowBar />
      <main className="vt-page flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-8 pb-16">
        <svg aria-hidden="true" width={width} height={EDGE + DEPTH + 4} className="mb-12 block shrink-0 overflow-visible">
          <Slab edge={EDGE} depth={DEPTH} tone={ready ? 'accent' : 'future'} at={{ x: width / 2, y: EDGE / 2 + 2 }} />
        </svg>
        <div role="status" className="flex min-h-24 w-full max-w-md flex-col gap-3 text-center">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="flex flex-col gap-1 text-sm leading-6 text-muted-foreground">
            {host.away ? host.reason && t(host.reason)
              : failed ? <Reason why={whyOf(failed.error)} unsure={failed.unsure} />
                : blocked ? <Reason why={blocked} />
                  : !made && t('Initializing creates it here. Workspaces are mounted with {kernel}.', { kernel: NAMES[kernel ?? ''] ?? kernel ?? '' })}
          </p>
        </div>
        <div className="mt-6 flex items-center justify-center gap-3">
          <BusyButton size="lg" disabled={shut} busy={step.busy || ready} aria-label={ready ? title : undefined} className={ready ? 'aria-disabled:opacity-100' : undefined} onClick={() => void step.take()}>
            {ready ? <Check aria-hidden="true" /> : t(step.words)}
          </BusyButton>
          {shut && <BusyButton size="lg" variant="outline" busy={busy === 'looking'} onClick={() => void lookAgain()}>{t(busy === 'looking' ? 'Checking…' : 'Check again')}</BusyButton>}
        </div>
      </main>
    </div>
  )
}
