// A column of plates, each one something that opens: a Store on Storage, a project on a Store's
// page. A plate is as thick as the thing is big, with its name and facts beside it. The one
// pointed at slides out in the accent colour, and the page it opens starts from that plate.
import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { prefersReducedMotion } from '@/components/motion/reduced-motion'
import { flyFrom, type PlateSpot, spotOf, takePlates, useLeavePlates } from '@/components/strata/flight'
import { Slab, slabHalfWidth } from '@/components/strata/slab'
import { columnOf, NAME_ROW } from '@/data/strata'

/** How far the plate pointed at slides out along its edge. */
const PULL = 24
/** Room for the names and facts beside the plates. */
const NAMES = 480
const EDGE = { least: 144, most: 224 }

export interface Plate {
  id: string
  /** How thick it is drawn, in px. */
  depth: number
  /** Its size is not known: an outline instead of a solid plate. */
  hollow?: boolean
  /** What stands beside it: a `StrataName`, then its facts. */
  row: (open: () => void) => ReactNode
  onOpen: () => void
}

/** A plate's name, and the button that opens it: pressing anywhere on its row presses it. */
export function StrataName({ onOpen, title, children }: { onOpen: () => void; title: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      title={title}
      className="max-w-[70%] shrink-0 truncate rounded-md text-left text-base font-medium text-foreground outline-none after:absolute after:inset-y-1 after:right-0 after:left-7 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring in-data-[on=true]:text-primary"
    >
      {children}
    </button>
  )
}

interface StrataColumnProps {
  label: string
  plates: readonly Plate[]
  /** The plate this whole column was one page up. */
  whole?: string
}

export function StrataColumn({ label, plates, whole }: StrataColumnProps) {
  const box = useRef<HTMLDivElement>(null)
  const slabs = useRef(new Map<string, SVGGElement>())
  const names = useRef<HTMLUListElement>(null)
  const [width, setWidth] = useState(0)
  const [pointed, setPointed] = useState<string | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    setWidth(el.clientWidth)
    return () => observer.disconnect()
  }, [])

  const edge = Math.round(Math.min(EDGE.most, Math.max(EDGE.least, (width - NAMES) / 2)) / 4) * 4
  const cx = slabHalfWidth(edge) + 4
  const { tops, height } = useMemo(() => columnOf(plates.map((p) => p.depth), edge), [plates, edge])

  // Arriving from a page that showed these plates, or the one plate they were together.
  const drawn = width > 0
  useLayoutEffect(() => {
    const from = drawn ? takePlates() : null
    if (!from || !box.current || prefersReducedMotion()) return
    const frame = box.current.getBoundingClientRect()
    const stack = whole ? from.get(whole) : undefined
    plates.forEach((p, i) => {
      const el = slabs.current.get(p.id)
      if (!el) return
      const spot = from.get(p.id) ?? (stack && { ...stack, y: stack.y + ((stack.depth ?? 0) * i) / plates.length, accent: stack.accent && i === 0 })
      if (!spot) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 160, easing: 'ease-out', fill: 'backwards' })
        return
      }
      flyFrom(el, spot, frame, edge)
    })
    names.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 160, easing: 'ease-out', fill: 'backwards' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn])

  // Where the plates are, and the stack they make together.
  useLeavePlates(() => {
    const spots = new Map<string, PlateSpot>()
    for (const p of plates) {
      const el = slabs.current.get(p.id)
      if (el) spots.set(p.id, { ...spotOf(el, edge), depth: p.depth, accent: p.id === pointed })
    }
    const first = spots.get(plates[0]?.id)
    const last = spots.get(plates.at(-1)?.id ?? '')
    if (whole && first && last) spots.set(whole, { ...first, depth: last.y + (last.depth ?? 0) - first.y, accent: false })
    return spots
  })

  const open = (plate: Plate) => {
    const column = box.current
    const el = slabs.current.get(plate.id)
    if (column && el) {
      // The next page draws this plate from here on; the others fade with the page they are on.
      column.style.viewTransitionName = 'none'
      el.style.visibility = 'hidden'
      setTimeout(() => { column.style.viewTransitionName = ''; el.style.visibility = '' }, 600)
    }
    plate.onOpen()
  }

  return (
    <div ref={box} className="strata-column relative min-w-0" style={{ height }} onPointerLeave={() => setPointed(null)}>
      {drawn && (
        <>
          <svg aria-hidden="true" width={cx * 2 + PULL} height={height} className="absolute top-0 left-0 block overflow-visible">
            {plates.map((_, i) => i).reverse().map((i) => {
              const p = plates[i]
              const out = p.id === pointed ? PULL : 0
              return (
                <Slab
                  key={p.id}
                  ref={(el) => { if (el) slabs.current.set(p.id, el); else slabs.current.delete(p.id) }}
                  at={{ x: cx + out * 0.866, y: tops[i] + out * 0.5 }}
                  edge={edge}
                  depth={p.depth}
                  tone={p.id === pointed ? 'accent' : p.hollow ? 'future' : 'plain'}
                  onPointerEnter={() => setPointed(p.id)}
                  onClick={() => open(p)}
                  className="cursor-pointer"
                />
              )
            })}
          </svg>
          <ul ref={names} aria-label={label}>
            {plates.map((p, i) => (
              <li
                key={p.id}
                data-focus={p.id}
                data-on={p.id === pointed}
                onPointerEnter={() => setPointed(p.id)}
                onFocus={() => setPointed(p.id)}
                onBlur={() => setPointed(null)}
                className="stratum-label reveal-host absolute top-0 right-0 flex scroll-mt-24 items-center"
                style={{ left: cx * 2 + PULL, height: NAME_ROW, transform: `translateY(${tops[i] + p.depth / 2 - NAME_ROW / 2}px)` }}
              >
                {p.row(() => open(p))}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
