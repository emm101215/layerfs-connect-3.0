// A list with what is chosen in it beside it, and the room between the two, which can be taken hold
// of. What follows the pointer is written straight to the columns: nothing is drawn anew for it.
import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useRef } from 'react'

import { useKept } from '@/lib/use-kept'

const WIDTH = { least: 192, usual: 256, most: 448, step: 16 }
/** However wide the list was made, more than half of a narrow page stays for the other side. */
const COLUMNS = 'sm:grid-cols-[clamp(12rem,var(--list),min(28rem,45%))_2rem_minmax(0,1fr)] lg:grid-cols-[clamp(12rem,var(--list),min(28rem,45%))_3rem_minmax(0,1fr)]'

const within = (width: number) => Math.round(Math.min(WIDTH.most, Math.max(WIDTH.least, width)))

interface SplitProps {
  /** Where its width is kept. */
  id: string
  /** What the room between them does, for who cannot see it. */
  label: string
  list: ReactNode
  children: ReactNode
}

export function Split({ id, label, list, children }: SplitProps) {
  const [width, setWidth] = useKept(`split:${id}`, WIDTH.usual)
  const columns = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLDivElement>(null)
  /** Where it was taken hold of, and how wide the list was there. */
  const held = useRef<{ x: number; width: number; now: number } | null>(null)

  const take = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !first.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const { offsetWidth } = first.current
    held.current = { x: event.clientX, width: offsetWidth, now: offsetWidth }
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!held.current) return
    held.current.now = within(held.current.width + event.clientX - held.current.x)
    columns.current?.style.setProperty('--list', `${held.current.now}px`)
  }
  const letGo = () => {
    if (held.current) setWidth(held.current.now)
    held.current = null
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const now = first.current?.offsetWidth ?? width
    const to = { ArrowLeft: now - WIDTH.step, ArrowRight: now + WIDTH.step, Home: WIDTH.least, End: WIDTH.most }[event.key]
    if (to === undefined) return
    event.preventDefault()
    setWidth(within(to))
  }
  return (
    <div ref={columns} style={{ '--list': `${width}px` } as CSSProperties} className={`grid h-0 min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-y-8 sm:grid-rows-[minmax(0,1fr)] sm:gap-y-0 ${COLUMNS}`}>
      <div ref={first} className="flex max-h-48 min-h-0 min-w-0 flex-col sm:max-h-none">{list}</div>
      <div
        role="separator"
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={WIDTH.least}
        aria-valuemax={WIDTH.most}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={take}
        onPointerMove={move}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onDoubleClick={() => setWidth(WIDTH.usual)}
        onKeyDown={onKeyDown}
        className="group/split hidden w-4 cursor-col-resize touch-none items-center justify-center justify-self-center outline-none select-none sm:flex"
      >
        <span aria-hidden="true" className="h-12 w-1 rounded-full bg-border opacity-0 transition-opacity duration-150 group-hover/split:opacity-100 group-focus-visible/split:bg-ring group-focus-visible/split:opacity-100 group-active/split:opacity-100" />
      </div>
      <div className="flex min-h-0 min-w-0 flex-col">{children}</div>
    </div>
  )
}
