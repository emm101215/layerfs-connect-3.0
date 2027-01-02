// A project's Sandboxes and what is mounted in each, to choose from. A Sandbox is a quiet heading over
// its mounts; it says more than its name only when nothing is mounted in it, or when it did not say.
import { Fragment, type KeyboardEvent } from 'react'

import { AlertTriangle } from '@/components/icons'
import { useFlip } from '@/components/motion/flip'
import { useIndicator } from '@/components/motion/indicator'
import { Again, mountWords, nameOf, needsLine, sandboxWord, stateWords, Words } from '@/components/projects/mount-lines'
import { handleOf } from '@/data/workspaces'
import { Gone, isEmpty, isFirstRead, type MountRow, type SandboxState } from '@/host/use-mounts'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

interface MountListProps {
  sandboxes: readonly SandboxState[]
  rows: readonly MountRow[]
  /** The one whose terminal is open, by its id. */
  chosen: string | undefined
  onChoose: (row: MountRow) => void
  /** Asks a Sandbox again what is mounted in it. */
  onCheck: (sandbox: string) => void
}

export function MountList({ sandboxes, rows, chosen, onChoose, onCheck }: MountListProps) {
  const { t } = useI18n()
  const { container, indicator } = useIndicator<HTMLUListElement>({ travels: true })
  useFlip(container, { leave: true })
  // One that was unmounted may stand here still when its Sandbox is not listed any more.
  const unlisted = rows.map((row) => row.in).filter(({ key }, i, states) => !sandboxes.some((state) => state.key === key) && states.findIndex((state) => state.key === key) === i)

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const at = rows.findIndex(({ id }) => id === (event.target as HTMLElement).dataset.mount)
    const to = at < 0 ? undefined : { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key]
    if (to === undefined) return
    event.preventDefault()
    if (!rows[to]) return
    onChoose(rows[to])
    container.current?.querySelector<HTMLElement>(`[data-mount="${CSS.escape(rows[to].id)}"]`)?.focus()
  }
  return (
    <ul ref={container} aria-label={t('Workspaces')} onKeyDown={onKeyDown} className="relative isolate -ml-3 flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
      <span ref={indicator} aria-hidden="true" className="indicator -z-10 rounded-xl bg-muted" />
      {[...sandboxes, ...unlisted].map((state, i) => {
        const note = stateWords(state) ?? (isEmpty(state) ? t('nothing mounted') : null)
        const isReading = isFirstRead(state)
        const isAsked = i < sandboxes.length && needsLine(state) && !isReading
        return (
          <Fragment key={state.key}>
            <li data-flip={`sandbox:${state.key}`} title={state.sandbox.name} className={cn('flex h-9 shrink-0 min-w-0 items-center gap-2 px-3 text-sm text-muted-foreground', i > 0 && 'mt-4')}>
              <span className="truncate">{state.sandbox.name}</span>
              {isReading ? <Words of={[sandboxWord(state)]} /> : note && !isAsked && <span className="shrink-0">· {note}</span>}
            </li>
            {isAsked && (
              <li data-flip={`said:${state.key}`} className="flex shrink-0 flex-col items-start px-3 pb-2">
                <Words of={[sandboxWord(state)]} />
                <span className="ml-4"><Again reading={state.reading} label={state.error instanceof Gone ? 'Refresh' : 'Check again'} onClick={() => onCheck(state.key)} /></span>
              </li>
            )}
            {rows.filter((row) => row.in.key === state.key).map((row) => <Mount key={row.id} row={row} on={row.id === chosen} onChoose={() => onChoose(row)} />)}
          </Fragment>
        )
      })}
    </ul>
  )
}

function Mount({ row, on, onChoose }: { row: MountRow; on: boolean; onChoose: () => void }) {
  const { id, ws } = row
  const name = nameOf(ws)
  const look = mountWords(row).filter(({ tone }) => tone === 'warning').map(({ text }) => text).join(' · ')
  return (
    <li data-flip={`mount:${id}`} className="shrink-0">
      <button
        type="button"
        data-mount={id}
        data-active={on}
        aria-current={on || undefined}
        title={[handleOf(ws), ws.path].filter(Boolean).join('\n')}
        onClick={onChoose}
        className={cn('flex h-9 w-full min-w-0 items-center gap-2 rounded-xl px-3 text-left text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', !on && 'hover:bg-surface-soft')}
      >
        <span className="min-w-0 truncate font-medium">{name}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{ws.branch !== name && ws.branch}</span>
        {look && <span role="img" aria-label={look} title={look} className="flex shrink-0 text-warning"><AlertTriangle aria-hidden="true" /></span>}
      </button>
    </li>
  )
}
