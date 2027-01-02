// A Branch's stack, opened: the version being shown is drawn out in the accent colour, what it was
// built on lies under it, and anything newer is an outline above. Everything here is a function of
// one position in the stack, drawn afresh each frame, so wheel, drag and keys move one thing.
import { t, useI18n } from '@/i18n'
import { type KeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { Glide } from '@/components/motion/glide'
import { type PlateSpot, spotOf, takePlates, useLeavePlates } from '@/components/strata/flight'
import { Slab, slabHalfWidth } from '@/components/strata/slab'
import { ReadOn } from '@/components/shared/read-on'
import type { Line } from '@/data/history-lines'
import type { Stratum } from '@/data/strata'
import { ago, when } from '@/data/format'

const GAP = 44
const DEPTH = 10
/** Newer versions kept in view above the one being shown. */
const ABOVE = 2
const NAMES = 248
/** Rows kept ready beyond each end, so a quick spin never finds one missing. */
const SPARE = 3
/** Wheel travel per version. */
const TRAVEL = 72
/** The wheel has stopped once it has been still this long; the stack then settles on a version. */
const STILL_MS = 110
/** Where the changed files sit on the face, as shares of the edge: x, y, width, height. */
const TILES = [[-0.41, 0.13, 0.82, 0.28], [-0.13, -0.15, 0.54, 0.22], [-0.41, -0.15, 0.24, 0.22], [-0.41, -0.41, 0.38, 0.2], [0.02, -0.41, 0.39, 0.2]]

interface FlightSpot extends PlateSpot {
  /** The height its name was at. */
  nameY?: number
  /** How much of it showed, in this stack; from another page a plate comes whole. */
  seen?: number
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const smooth = (n: number) => n * n * (3 - 2 * n)

/** Versions that were not read yet, and the way to them. */
export interface Older {
  line: Line
  onRead: () => void
}

interface StrataViewProps {
  /** The plate this whole stack is one page up. */
  whole: string
  items: readonly Stratum[]
  /** Where the stack has versions that were not read: under `at` of its items. They take one row, whatever their number. */
  older: (Older & { at: number }) | null
  /** The place in the stack everything follows; whole numbers are versions. */
  position: Glide
  /** The version nearest to it. */
  index: number
}

export function StrataView({ whole, items, older, position, index }: StrataViewProps) {
  useI18n()
  const box = useRef<HTMLDivElement>(null)
  const plates = useRef(new Map<string, SVGGElement>())
  const labels = useRef(new Map<string, HTMLLIElement>())
  const under = useRef<HTMLDivElement>(null)
  const byKeys = useRef(false)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])

  const gap = older?.at ?? Infinity
  const count = items.length + (older ? 1 : 0)
  /** The row a place in the stack is on: what lies under the unread versions is one row further down. */
  const rowOf = useCallback((at: number) => at + clamp(at - gap + 1, 0, 1), [gap])

  const { edge, cx, names, pull, rows, top } = useMemo(() => {
    const edge = Math.round(clamp(Math.min(size.h * 0.46, (size.w - NAMES - 48) / 2.1), 112, 256) / 4) * 4
    const pull = edge * 0.36
    const rows = Math.max(1, Math.floor((size.h - edge - DEPTH - 8) / GAP) + 1)
    const spare = Math.max(0, size.h - edge - DEPTH - (Math.min(rows, count) - 1) * GAP)
    const cx = slabHalfWidth(edge) + 4
    return { edge, pull, rows, cx, top: edge / 2 + Math.min(spare / 2, 48), names: cx * 2 + pull * 0.866 + 32 }
  }, [size, count])
  const lowest = Math.max(0, count - rows)
  const startAt = useCallback((at: number) => clamp(rowOf(at) - ABOVE, 0, lowest), [rowOf, lowest])
  const [first, setFirst] = useState(() => Math.floor(startAt(position.value)))
  const seen = items.slice(Math.max(0, first - SPARE), first + rows + SPARE)

  // Plates in flight: from where the page before had them, or from where they stood before the
  // stack was given other room. `named` is how far their names were in as they set off.
  const flight = useRef<{ from: Map<string, FlightSpot>; named: number; glide: Glide } | null>(null)
  /** Where everything was last drawn, from the box's corner. */
  const drawn = useRef(new Map<string, FlightSpot>())

  const draw = useCallback(() => {
    const at = position.value
    const start = startAt(at)
    const lead = Math.floor(start)
    setFirst((now) => (now === lead ? now : lead))
    const air = flight.current
    const away = air ? 1 - air.glide.value : 0
    const named = air ? 1 - (1 - air.named) * away : 1
    drawn.current.clear()
    const frame = air && box.current ? box.current.getBoundingClientRect() : null
    const shownAt = (row: number) => clamp(1 - Math.max(-row, row - (rows - 1)), 0, 1)
    if (under.current) {
      // Out of sight it waits just past the last row: further down it would make the page longer.
      const row = clamp(gap - start, -1, rows)
      under.current.style.transform = `translateY(${top + row * GAP - 16}px)`
      under.current.style.opacity = String(shownAt(row) * named * (1 - away))
      under.current.style.visibility = shownAt(row) > 0 ? '' : 'hidden'
    }
    const from = Math.max(0, lead - SPARE)
    items.slice(from, lead + rows + SPARE).forEach((s, k) => {
      const i = from + k
      const row = rowOf(i) - start
      const near = smooth(Math.max(0, 1 - Math.abs(i - at)))
      const shown = shownAt(row)
      let x = cx + pull * 0.866 * near
      let y = top + row * GAP + pull * 0.5 * near
      let scale = 1
      const spot = air?.from.get(s.id) ?? air?.from.get(whole)
      if (spot && frame) {
        x += (spot.x - frame.left - x) * away
        y += (spot.y - frame.top - y) * away
        scale += (spot.edge / edge - 1) * away
      }
      const plate = plates.current.get(s.id)
      const seen = spot ? shown + ((spot.seen ?? 1) - shown) * away : shown * (1 - away)
      if (plate) {
        plate.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
        plate.style.opacity = String(seen)
        plate.style.setProperty('--accent-on', String(near))
        plate.style.setProperty('--solid', String(1 - clamp(at - i, 0, 1)))
      }
      const label = labels.current.get(s.id)
      let nameY = top + row * GAP
      if (label) {
        if (spot?.nameY !== undefined && frame) nameY += (spot.nameY - frame.top - nameY) * away
        label.style.transform = `translateY(${nameY - 16}px)`
        label.style.opacity = String(spot && spot.seen === undefined ? shown * named : seen * named)
        label.style.setProperty('--near', String(near))
      }
      drawn.current.set(s.id, { x, y, edge: edge * scale, nameY, seen })
    })
  }, [position, startAt, rowOf, gap, items, rows, cx, pull, top, edge, whole])

  const setOff = (from: Map<string, FlightSpot>, named: number, pace: number) => {
    flight.current?.glide.stop()
    const glide = new Glide(0, 11, pace)
    flight.current = { from, named, glide }
    glide.onMove(() => drawNow.current())
    glide.onRest(() => { flight.current = null; drawNow.current() })
    glide.to(1)
  }
  const laid = useRef<{ edge: number; top: number; items: readonly Stratum[] } | null>(null)
  useLayoutEffect(() => {
    if (size.w === 0 || !box.current) return
    const was = laid.current
    laid.current = { edge, top, items }
    if (!was) {
      const from = takePlates()
      if (from) setOff(from, 0, 0)
      return
    }
    // Older versions came in under it: they fade in, and a stack that stood on its floor makes way.
    const grown = was.items.length < items.length && was.items.every((s, i) => s.id === items[i].id)
    if (was.edge === edge && was.top === top && !grown) return
    const frame = box.current.getBoundingClientRect()
    const from = new Map([...drawn.current].map(([id, { nameY = 0, ...spot }]) => [id, { ...spot, x: frame.left + spot.x, y: frame.top + spot.y, nameY: frame.top + nameY }]))
    const air = flight.current
    const done = air?.glide.value ?? 1
    setOff(from, air ? 1 - (1 - air.named) * (1 - done) : 1, air && done < 1 ? air.glide.pace / (1 - done) : 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, edge, top, items])
  const drawNow = useRef(draw)
  drawNow.current = draw
  useLayoutEffect(draw)
  useEffect(() => position.onMove(() => drawNow.current()), [position])

  useLeavePlates(() => {
    const spots = new Map<string, PlateSpot>()
    for (const [id, el] of plates.current) if (Number(el.style.opacity) > 0.5) spots.set(id, spotOf(el, edge))
    const shown = spots.get(items[index]?.id ?? '')
    if (shown) {
      shown.accent = true
      spots.set(whole, shown)
    }
    return spots
  })
  useEffect(() => () => flight.current?.glide.stop(), [])

  const last = useRef(items.length - 1)
  last.current = items.length - 1
  useEffect(() => {
    const el = box.current
    if (!el) return
    let still: ReturnType<typeof setTimeout> | undefined
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      const by = (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY) / TRAVEL
      const to = clamp(position.target + by, 0, last.current)
      // At either end the page scrolls on.
      if (to === position.target && Math.abs(position.value - to) < 0.01) return
      event.preventDefault()
      byKeys.current = false
      position.to(to)
      clearTimeout(still)
      still = setTimeout(() => position.to(Math.round(position.target)), STILL_MS)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => { clearTimeout(still); el.removeEventListener('wheel', onWheel) }
  }, [position])

  useLayoutEffect(() => {
    if (byKeys.current) box.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: true })
  }, [index, first])
  const onKeyDown = (event: KeyboardEvent) => {
    const at = Math.round(position.target)
    const to = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : null
    if (to === null) return
    event.preventDefault()
    byKeys.current = true
    position.to(clamp(to, 0, items.length - 1))
  }
  const pick = (id: string) => {
    byKeys.current = false
    position.to(items.findIndex((s) => s.id === id))
  }
  const keep = <E,>(map: Map<string, E>, id: string) => (el: E | null) => { if (el) map.set(id, el); else map.delete(id) }

  return (
    <div ref={box} className="strata-view relative min-h-0 min-w-0">
      {size.w > 0 && (
        <>
          <svg aria-hidden="true" width={size.w} height={size.h} className="absolute inset-0 block overflow-visible">
            {[...seen].reverse().map((s) => (
              <Slab key={s.id} ref={keep(plates.current, s.id)} edge={edge} depth={DEPTH} tone="plain" onClick={() => pick(s.id)} className="cursor-pointer">
                {TILES.slice(0, s.changes).map(([x, y, w, h]) => (
                  <rect key={`${x},${y}`} x={x * edge} y={y * edge} width={w * edge} height={h * edge} rx={8} className="slab-tile" />
                ))}
              </Slab>
            ))}
          </svg>
          <ol aria-label={t('Versions, newest first')} onKeyDown={onKeyDown} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) byKeys.current = false }}>
            {seen.map((s) => {
              const on = s.id === items[index]?.id
              return (
                <li key={s.id} ref={keep(labels.current, s.id)} className="stratum-label absolute top-0 flex h-8 items-center" style={{ left: names - 28, right: 0 }}>
                  <button
                    type="button"
                    tabIndex={on ? 0 : -1}
                    aria-current={on}
                    onClick={() => pick(s.id)}
                    title={s.at > 0 ? `${s.message} · ${when(s.at)}` : s.message}
                    className="flex h-8 min-w-0 items-baseline gap-3 rounded-md text-left text-sm leading-8 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="truncate">{s.message}</span>
                    {s.at > 0 && <span className="shrink-0 font-normal text-muted-foreground tabular-nums">{ago(s.at)}</span>}
                  </button>
                </li>
              )
            })}
          </ol>
          {older && (
            <div ref={under} className="absolute top-0 right-0" style={{ left: names }}>
              <ReadOn list={older.line} onMore={older.onRead} label={t('Earlier versions')} />
            </div>
          )}
        </>
      )}
    </div>
  )
}
