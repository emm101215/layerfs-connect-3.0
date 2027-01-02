// Every Branch over time, with a dot on the version shown and its time under it. They and the stack
// above follow one position: dragging here moves the stack, scrolling the stack moves the dot, and
// what was saved later is pale.
import { t, useI18n } from '@/i18n'
import { type KeyboardEvent, type PointerEvent, memo, useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { AlertTriangle } from '@/components/icons'
import { Glide } from '@/components/motion/glide'
import { packLanes, spanOf, type Lanes } from '@/components/projects/history/lanes'
import type { Older } from '@/components/projects/history/strata-view'
import { useTravel } from '@/components/projects/history/use-travel'
import { refusalOf } from '@/components/refusal'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { ForkTree } from '@/data/forks'
import { indexAt, placeAt, type Stratum, type TimelineEvent } from '@/data/strata'
import { cn } from '@/lib/utils'
import { localeTag } from '@/i18n'

const PAD_LEFT = 24
const PAD_RIGHT = 40
const PAD_Y = 36
const LANE_GAP = 36
const STEP_MIN = 12
const STEP_MAX = 72
const DATES = 40
const PILL = 128
const TIP = 20
/** Between the way to earlier versions and the first one: the dots stand in it. */
const LEAD = 48
/** How near a version the pointer must land to pick it on another Branch. */
const REACH = 12

const nameWidth = (name: string) => 24 + [...name].reduce((w, c) => w + (/[\u2e80-\u9fff]/.test(c) ? 14 : 8), 0)

/** Where everything stands. */
interface Layout {
  lanes: Lanes
  /** Each version's place, oldest first; between two places while the timeline makes room. */
  order: ReadonlyMap<string, number>
  step: number
  /** The first place. What was not read lies before it. */
  left: number
  width: number
}

const xOf = ({ order, step, left }: Layout, id: string) => left + order.get(id)! * step

interface LinesProps {
  tree: ForkTree
  layout: Layout
  end: number
  focus: string
  /** Everything in one pale tone: what the playhead has not reached. */
  pale: boolean
}

/** Versions are missing here: dots instead of a line. */
const UNREAD = { strokeWidth: 4, strokeDasharray: '0 12' }

const Lines = memo(function Lines({ tree, layout, end, focus, pale }: LinesProps) {
  const { lanes, order, step, left } = layout
  const known = (id: string) => order.has(id)
  const x = (id: string) => xOf(layout, id)
  /** Where a Branch's unbroken line ends; what is before it was not read, or by its id alone. */
  const brokenAt = (name: string) => { const oldest = tree.unread.get(name); return oldest === undefined ? null : oldest === null ? end : x(oldest) }
  const bend = Math.max(step * 1.4, 32)
  const tone = (name: string) => (pale ? 'var(--timeline-pale)' : name === focus ? 'var(--primary)' : name === 'main' ? 'var(--foreground)' : 'var(--timeline-quiet)')
  const curve = (x1: number, y1: number, x2: number, y2: number) => `C${x1 + (x2 - x1) * 0.55} ${y1} ${x1 + (x2 - x1) * 0.45} ${y2} ${x2} ${y2}`
  // main last but for the chosen Branch, so the spine covers the joins.
  const drawn = [...lanes.lanes.values()].sort((a, b) => rank(a.branch.name) - rank(b.branch.name))
  function rank(name: string) { return name === focus ? 2 : name === 'main' ? 1 : 0 }
  return (
    <g fill="none" strokeWidth={8} strokeLinecap="round">
      {drawn.map(({ branch, y }) => {
        const color = tone(branch.name)
        const broken = brokenAt(branch.name)
        if (branch.name === 'main')
          return (
            <g key="main">
              {broken !== null && <path d={`M${broken - 16} ${y}H${Math.min(broken, left) - 40}`} stroke={color} {...UNREAD} />}
              <path d={`M${broken ?? left - 12} ${y}H${end}`} stroke={color} />
              {[...tree.layers, ...branch.commits].map((v) => {
                const alone = broken !== null && x(v.id) < broken
                return <circle key={v.id} cx={x(v.id)} cy={y} r={alone ? 4 : 2.5} fill={alone ? color : 'var(--background)'} />
              })}
            </g>
          )
        const parent = lanes.lanes.get(branch.parent ?? 'main')
        if (!parent) throw new Error(`Branch ${branch.name} has no lane to leave from`)
        const { from, to } = spanOf(branch, { x, bend }, known)
        const back = branch.publishedAs && known(branch.publishedAs) ? x(branch.publishedAs) : null
        const away = `M${from} ${parent.y}${curve(from, parent.y, from + bend, y)}`
        return (
          <g key={branch.name}>
            {broken !== null && <path d={`${away}H${Math.max(from + bend, broken)}`} stroke={color} {...UNREAD} />}
            <path d={`${broken === null ? away : `M${broken} ${y}`}H${to}${back !== null && back > to ? curve(to, y, back, lanes.mainY) : ''}`} stroke={color} />
            {branch.commits.map((c) => <circle key={c.id} cx={x(c.id)} cy={y} r={2.5} fill="var(--background)" />)}
          </g>
        )
      })}
    </g>
  )
})

interface TimelineProps {
  tree: ForkTree
  /** Its Branches are still being read: it keeps its room and comes in once they are. */
  waiting: boolean
  events: readonly TimelineEvent[]
  order: ReadonlyMap<string, number>
  focus: string
  /** The chosen Branch's stack, and the place in it the playhead follows. */
  items: readonly Stratum[]
  position: Glide
  /** The version nearest to the playhead. */
  chosen: Stratum
  /** main's versions before the first one here, when they were not read. */
  older: Older | null
  onPick: (event: TimelineEvent) => void
  onFocusBranch: (name: string) => void
}

const mix = (a: number, b: number, share: number) => a + (b - a) * share

/** A layout on its way from one to another, every version straight to where it goes. One that is new comes in beside the nearest that was there. */
function between(from: Layout, to: Layout, share: number): Layout {
  const step = mix(from.step, to.step, share)
  const left = mix(from.left, to.left, share)
  const order = new Map<string, number>()
  const put = (id: string, away: number) => order.set(id, (xOf(to, id) + away * (1 - share) - left) / step)
  const early: string[] = []
  let away: number | null = null
  for (const id of to.order.keys()) {
    if (from.order.has(id)) {
      away = xOf(from, id) - xOf(to, id)
      for (const before of early.splice(0)) put(before, away)
    }
    if (away === null) early.push(id)
    else put(id, away)
  }
  for (const id of early) put(id, 0)
  const lanes = new Map([...to.lanes.lanes].map(([name, lane]) => [name, { ...lane, y: mix(from.lanes.lanes.get(name)?.y ?? lane.y, lane.y, share) }]))
  return {
    order,
    lanes: { lanes, mainY: mix(from.lanes.mainY, to.lanes.mainY, share), height: to.lanes.height },
    step,
    left,
    width: mix(from.width, to.width, share),
  }
}

export function Timeline({ tree, waiting, events, order, focus, items, position, chosen, older, onPick, onFocusBranch }: TimelineProps) {
  const { locale } = useI18n()
  const clip = useId()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    setWidth(el.clientWidth)
    return () => observer.disconnect()
  }, [])

  const last = events.length - 1
  const nameRoom = useMemo(() => Math.max(0, ...[...tree.branches.values()].filter((b) => b.name !== 'main').map((b) => nameWidth(b.name))), [tree])
  const earlier = t('Earlier')
  // The way to what was not read stands before the first version, with a few dots between them.
  const left = PAD_LEFT + (older ? nameWidth(earlier) + LEAD : 0)
  const target = useMemo((): Layout => {
    const step = last > 0 ? Math.min(STEP_MAX, Math.max(STEP_MIN, (width - left - PAD_RIGHT - nameRoom) / last)) : STEP_MIN
    const lanes = packLanes(tree, { x: (id) => left + order.get(id)! * step, bend: Math.max(step * 1.4, 32), nameWidth, gap: LANE_GAP, pad: PAD_Y }, (id) => order.has(id))
    return { lanes, order, step, left, width: Math.max(width, left + last * step + nameRoom + PAD_RIGHT) }
  }, [tree, order, width, left, last, nameRoom])
  const layout = useTravel(target, between, (from, to) => waiting || from.width === 0 || from.order === to.order)
  const { lanes, step, width: drawWidth } = layout
  const end = Math.max(...events.slice(-1).map((e) => xOf(layout, e.id)), 0) + 12
  const height = lanes.height + DATES

  // Which versions have their day written under them is a matter of the room there will be.
  const dates = useMemo(() => {
    const day = new Intl.DateTimeFormat(localeTag(), { month: 'short', day: 'numeric' })
    const marks: { key: string; id: string; x: number; label: string }[] = []
    let shown = ''
    for (const e of events) {
      if (e.at === 0) continue
      const label = day.format(e.at)
      const x = xOf(target, e.id)
      if (label === shown || (marks.length > 0 && x - marks[marks.length - 1].x < 96)) continue
      shown = label
      marks.push({ key: `${label}:${marks.filter((mark) => mark.label === label).length}`, id: e.id, x, label })
    }
    return marks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, target, locale])
  const moment = chosen.at > 0 ? new Intl.DateTimeFormat(localeTag(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(chosen.at) : t('unknown time')

  const past = useRef<SVGRectElement>(null)
  const next = useRef<SVGRectElement>(null)
  const ring = useRef<SVGCircleElement>(null)
  const tip = useRef<SVGSVGElement>(null)
  const pill = useRef<HTMLDivElement>(null)
  const days = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  /** Where the dot was drawn last; and where it sets off from, once another Branch was chosen. */
  const spot = useRef<{ x: number; y: number } | null>(null)
  const travel = useRef<{ from: { x: number; y: number }; glide: Glide } | null>(null)

  const draw = useCallback(() => {
    const el = box.current
    if (!el || !past.current || !next.current || !ring.current || !tip.current || !pill.current || !days.current) return
    const at = Math.min(items.length - 1, Math.max(0, position.value))
    const laneOf = (s: Stratum) => lanes.lanes.get(s.branch)!.y
    const { from = null, glide } = travel.current ?? {}
    const share = glide?.value ?? 1
    const place = {
      x: layout.left + placeAt(items, layout.order, position.value) * step,
      y: mix(laneOf(items[Math.floor(at)]), laneOf(items[Math.ceil(at)]), at - Math.floor(at)),
    }
    const { x, y } = from ? { x: mix(from.x, place.x, share), y: mix(from.y, place.y, share) } : place
    spot.current = { x, y }
    const middle = Math.min(Math.max(x, PILL / 2), drawWidth - PILL / 2)
    past.current.setAttribute('width', String(x))
    next.current.setAttribute('x', String(x))
    next.current.setAttribute('width', String(Math.max(0, drawWidth - x)))
    ring.current.style.transform = `translate(${x}px, ${y}px)`
    tip.current.style.transform = `translateX(${x - TIP / 2}px)`
    pill.current.style.transform = `translateX(${middle - PILL / 2}px)`
    // A date gives way as the pill nears it.
    for (const day of days.current.children as HTMLCollectionOf<HTMLElement>)
      day.style.opacity = String(Math.min(1, Math.max(0, (Math.abs(Number(day.dataset.x) + 24 - middle) - PILL / 2 - 32) / 24)))
    if (drawWidth <= el.clientWidth) return
    // At the first version the way to earlier ones is in sight too.
    const before = Math.max(PILL / 2 + 16, layout.left)
    // Room for the Branch names that follow the newest versions.
    const after = Math.min(nameRoom + PAD_RIGHT, el.clientWidth / 2)
    if (x - el.scrollLeft < before) el.scrollLeft = x - before
    else if (x - el.scrollLeft > el.clientWidth - after) el.scrollLeft = x - el.clientWidth + after
  }, [items, position, layout, step, lanes, drawWidth, nameRoom])
  const drawNow = useRef(draw)
  drawNow.current = draw
  // On another Branch the dot goes over to it from where it is, and the time with it.
  const shownBranch = useRef(focus)
  useLayoutEffect(() => {
    if (shownBranch.current === focus) return
    shownBranch.current = focus
    if (!spot.current) return
    travel.current?.glide.stop()
    const glide = new Glide(0, 16)
    travel.current = { from: spot.current, glide }
    glide.onMove(() => drawNow.current())
    glide.onRest(() => { travel.current = null })
    glide.to(1)
  }, [focus])
  useLayoutEffect(() => () => travel.current?.glide.stop(), [])
  useLayoutEffect(draw)
  // In place before the page puts the position where another Branch has it: that move is drawn for this Branch, not for the one before.
  useLayoutEffect(() => position.onMove(draw), [position, draw])

  const placeOf = (event: PointerEvent<HTMLElement>) => {
    const corner = event.currentTarget.getBoundingClientRect().left
    return (event.clientX - corner - layout.left) / step
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return
    const rect = event.currentTarget.getBoundingClientRect()
    const px = event.clientX - rect.left
    const py = event.clientY - rect.top
    const hit = events.find((e) => Math.hypot(xOf(layout, e.id) - px, (lanes.lanes.get(e.branch)?.y ?? Infinity) - py) <= REACH)
    if (hit && !items.some((s) => s.id === hit.id)) return onPick(hit)
    event.currentTarget.setPointerCapture(event.pointerId)
    dragging.current = true
    // A press travels to the pointer; from there on the playhead is under it.
    position.to(indexAt(items, layout.order, placeOf(event)))
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) position.to(indexAt(items, layout.order, placeOf(event)))
  }
  const release = () => {
    if (!dragging.current) return
    dragging.current = false
    position.to(Math.round(position.target))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const at = Math.round(position.target)
    const older = event.key === 'ArrowLeft' || event.key === 'ArrowDown'
    const newer = event.key === 'ArrowRight' || event.key === 'ArrowUp'
    const to = older ? at + 1 : newer ? at - 1 : event.key === 'Home' ? items.length - 1 : event.key === 'End' ? 0 : null
    if (to === null) return
    event.preventDefault()
    position.to(Math.min(items.length - 1, Math.max(0, to)))
  }
  // A Branch that went back to main keeps its name off that curve, on the outer side of its line.
  const nameAt = (name: string) => {
    const lane = lanes.lanes.get(name)!
    const { from, to } = spanOf(lane.branch, { x: (id) => xOf(layout, id), bend: Math.max(step * 1.4, 32) }, (id) => layout.order.has(id))
    if (!lane.branch.publishedAs) return { left: to + 12, top: lane.y - 12 }
    return { left: from + Math.max(step * 1.4, 32) - 4, top: lane.y < lanes.mainY ? lane.y - 32 : lane.y + 8 }
  }
  const shared = { tree, layout, end, focus }
  const refusal = older?.line.error && refusalOf(older.line.error)

  return (
    <div ref={box} inert={waiting} className={cn('timeline-box no-scrollbar -mb-1 shrink-0 overflow-x-auto overflow-y-hidden pb-1 transition-opacity duration-(--dur-slow)', waiting && 'opacity-0')}>
      {width > 0 && last >= 0 && (
        <div
          className="relative cursor-ew-resize touch-pan-y select-none active:cursor-grabbing"
          style={{ width: drawWidth, height }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <svg aria-hidden="true" width={drawWidth} height={lanes.height} className="absolute inset-0 block">
            <defs>
              <clipPath id={`${clip}-past`}><rect ref={past} x={0} y={0} height={lanes.height} /></clipPath>
              <clipPath id={`${clip}-next`}><rect ref={next} y={0} height={lanes.height} /></clipPath>
            </defs>
            <g clipPath={`url(#${clip}-next)`}><Lines {...shared} pale /></g>
            <g clipPath={`url(#${clip}-past)`}><Lines {...shared} pale={false} /></g>
            <circle ref={ring} r={8} fill="var(--background)" stroke="var(--primary)" strokeWidth={4} />
          </svg>
          {older && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={older.line.reading}
              title={refusal ? `${refusal.code}: ${refusal.message}` : t('Earlier versions')}
              onClick={older.onRead}
              className="absolute left-0 z-10 cursor-pointer text-muted-foreground disabled:opacity-100"
              style={{ top: lanes.mainY - 16 }}
            >
              {older.line.reading ? <Spinner data-icon="inline-start" aria-hidden="true" className="motion-reduce:animate-none" /> : refusal && <AlertTriangle data-icon="inline-start" aria-hidden="true" className="text-warning" />}
              {earlier}
            </Button>
          )}
          {[...lanes.lanes.values()].filter(({ branch }) => branch.name !== 'main').map(({ branch }) => (
            <button
              key={branch.name}
              type="button"
              tabIndex={-1}
              data-branch-name={branch.name}
              onClick={() => onFocusBranch(branch.name)}
              className={cn('absolute z-10 h-6 cursor-pointer rounded-md bg-background px-1 text-sm whitespace-nowrap outline-none', branch.name === focus ? 'font-medium text-primary' : 'text-muted-foreground hover:text-foreground')}
              style={nameAt(branch.name)}
            >
              {branch.name}
            </button>
          ))}
          <div ref={days}>
            {dates.map(({ key, id, label }) => {
              const x = xOf(layout, id)
              return <span key={key} data-x={x} className="absolute text-sm text-muted-foreground tabular-nums" style={{ left: x, bottom: 8 }}>{label}</span>
            })}
          </div>
          {/* The time points up at its version: a line to it would run through the Branch names. Its foot stands behind the pill. */}
          <svg ref={tip} aria-hidden="true" width={TIP} height={12} className="pointer-events-none absolute bottom-8 left-0 fill-primary"><path d="M0 8C5 8 6.5 0 10 0S15 8 20 8V12H0Z" /></svg>
          <div
            ref={pill}
            role="slider"
            tabIndex={0}
            aria-label={t('Time shown')}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={order.get(chosen.id)}
            aria-valuetext={moment}
            onKeyDown={onKeyDown}
            className="absolute bottom-0 left-0 flex h-9 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            style={{ width: PILL }}
          >
            {moment}
          </div>
        </div>
      )}
    </div>
  )
}
