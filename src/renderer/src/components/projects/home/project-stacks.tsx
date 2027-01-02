// The Projects page as a shelf of stacks: one stack per project, one plate per saved version on
// its Branch. The stack being pointed at opens and names its newest versions; with nothing pointed
// at, the first project's stack stays open.
import { type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import type { ProjectSummary } from '@shared/host-api'

import { Trash2 } from '@/components/icons'
import { ProjectRowStatus, projectReady, type ProjectRowData } from '@/components/projects/home/project-list'
import { useFlip } from '@/components/motion/flip'
import { prefersReducedMotion } from '@/components/motion/reduced-motion'
import { flyFrom, type PlateSpot, spotOf, takePlates, useLeavePlates } from '@/components/strata/flight'
import { Slab, slabHalfWidth } from '@/components/strata/slab'
import { Button } from '@/components/ui/button'
import { platesFor } from '@/data/strata'
import type { ProjectVersion } from '@/host/use-project-details'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

/** Every plate is drawn at this size and scaled, so a stack can change size without being redrawn. */
const EDGE = 128
const DEPTH = 6
/** The room a stack opens into, the gap between its open plates, and its scale. */
const SIZES = {
  featured: { scale: 1, stage: 424, gap: 32 },
  shelf: { scale: 0.75, stage: 344, gap: 24 },
}
const CELL = 208
/** Plates that open and get a name. */
const NAMED = 8
const GAP_CLOSED = 12
const GAP_BURIED = 8
/** Room a name needs beside its stack. */
const NAME_ROOM = 184

interface StackProps {
  versions: ProjectVersion[]
  height: number
  open: boolean
  size: keyof typeof SIZES
  side: 'left' | 'right'
}

/** Drawn up from the ground it stands on, so its name stays put whatever its height. */
function Stack({ versions, height, open, size, side }: StackProps) {
  const { scale, stage, gap } = SIZES[size]
  const { t } = useI18n()
  const plates = versions.slice(0, height)
  const buried = Math.max(0, plates.length - NAMED)
  const base = -(EDGE * scale) / 2 - 8
  const yOf = (i: number) => {
    const up = plates.length - 1 - i
    if (!open) return base - up * GAP_CLOSED
    return base - (up < buried ? up * GAP_BURIED : buried * GAP_BURIED + (up - buried) * gap)
  }
  const reach = slabHalfWidth(EDGE) * scale + 8
  return (
    <div aria-hidden="true" className="relative" style={{ width: CELL, height: stage }}>
      <svg width={CELL} height={stage} viewBox={`${-CELL / 2} ${-stage} ${CELL} ${stage}`} className="block overflow-visible">
        {plates.length === 0 && <Slab at={{ x: 0, y: base, scale }} edge={EDGE} depth={0} tone="future" />}
        {plates.map((_, i) => i).reverse().map((i) => (
          <Slab key={plates[i].id} data-version={plates[i].id} at={{ x: 0, y: yOf(i), scale }} edge={EDGE} depth={DEPTH} tone={open && i === 0 ? 'accent' : 'plain'} />
        ))}
      </svg>
      {plates.slice(0, NAMED).map((v, i) => (
        <span
          key={v.id}
          data-side={side}
          data-on={i === 0}
          className="stratum-label pointer-events-none absolute bottom-0 flex h-5 items-center text-sm whitespace-nowrap"
          style={{
            [side === 'right' ? 'left' : 'right']: CELL / 2 + reach,
            transform: `translateY(${yOf(i) + 10}px)`,
            opacity: open ? 1 : 0,
          }}
        >
          <span className="max-w-36 truncate">{v.message || t('(no message)')}</span>
        </span>
      ))}
    </div>
  )
}

interface ProjectStacksProps {
  rows: ProjectRowData[]
  onOpen: (key: string) => void
  onDeleteProject: (project: ProjectSummary) => void
  heading?: ReactNode
  /** Give the first project room to stay open. */
  feature: boolean
}

export function ProjectStacks({ rows, onOpen, onDeleteProject, heading, feature }: ProjectStacksProps) {
  const { t } = useI18n()
  const [pointed, setPointed] = useState<{ key: string; side: 'left' | 'right'; hides: string | null } | null>(null)
  const featured = feature ? rows[0]?.project.key : undefined
  const most = Math.max(...rows.map((row) => row.detail.versions.length))
  const openKey = pointed?.key ?? featured
  const shelf = useRef<HTMLUListElement>(null)
  useFlip(shelf, { leave: true })

  // Coming back from a project: its plates return from where they were on its page.
  useLayoutEffect(() => {
    const from = takePlates()
    if (!from || !shelf.current || prefersReducedMotion()) return
    const moved = new Set<SVGSVGElement>()
    for (const el of shelf.current.querySelectorAll<SVGGElement>('[data-version]')) {
      const spot = from.get(el.dataset.version!)
      const svg = el.ownerSVGElement
      if (!spot || !svg) continue
      const stage = svg.getBoundingClientRect()
      flyFrom(el, spot, { x: stage.left + CELL / 2, y: stage.bottom }, EDGE)
      moved.add(svg)
    }
    // The page around them fades in; they are already here.
    const svg = [...moved][0]
    if (!svg) return
    svg.style.viewTransitionName = 'strata'
    const timer = setTimeout(() => { svg.style.viewTransitionName = '' }, 700)
    return () => clearTimeout(timer)
  }, [])
  useLeavePlates(() => {
    const spots = new Map<string, PlateSpot>()
    for (const cell of shelf.current?.querySelectorAll<HTMLElement>('[data-project]') ?? []) {
      const edge = EDGE * SIZES[cell.dataset.project === featured ? 'featured' : 'shelf'].scale
      for (const el of cell.querySelectorAll<SVGGElement>('[data-version]')) spots.set(el.dataset.version!, spotOf(el, edge))
    }
    return spots
  })
  const open = (event: MouseEvent<HTMLElement>, key: string) => {
    // History draws these plates from here on.
    const svg = event.currentTarget.querySelector('svg')
    if (svg) svg.style.viewTransitionName = 'strata'
    onOpen(key)
  }

  const point = (event: PointerEvent<HTMLElement> | FocusEvent<HTMLElement>, key: string) => {
    const cell = event.currentTarget
    const row = cell.parentElement
    if (!row) throw new Error('A project stack is not on a shelf')
    const side = key === featured || row.getBoundingClientRect().right - cell.getBoundingClientRect().left >= CELL + NAME_ROOM ? 'right' : 'left'
    const next = (side === 'right' ? cell.nextElementSibling : cell.previousElementSibling) as HTMLElement | null
    const neighbour = next && next.offsetTop === cell.offsetTop ? next.dataset.project ?? null : null
    // The featured stack closes when another opens, and its cell has room for that one's names.
    setPointed({ key, side, hides: key === featured || neighbour === featured ? null : neighbour })
  }

  return (
    <section aria-label={heading ? undefined : t('Projects')} className="flex min-w-0 flex-col gap-6 overflow-x-clip">
      {heading && <h2 className="flex flex-wrap items-center gap-3 text-lg leading-7 font-semibold">{heading}</h2>}
      <ul ref={shelf} className="relative grid grid-cols-[repeat(auto-fill,minmax(208px,1fr))] items-end gap-y-16" onPointerLeave={() => setPointed(null)}>
        {rows.map((row) => {
          const { project, detail } = row
          const key = project.key
          const count = detail.versions.length
          const size = key === featured ? 'featured' : 'shelf'
          const total = detail.moreVersions ? `${count}+` : String(count)
          return (
            <li
              key={key}
              data-project={key}
              data-flip={key}
              onPointerEnter={(event) => point(event, key)}
              onFocus={(event) => point(event, key)}
              onBlur={() => setPointed(null)}
              className={cn('reveal-host relative flex min-w-0 flex-col items-start', key === featured && 'col-span-2')}
            >
              <button
                type="button"
                onClick={(event) => open(event, key)}
                className="flex flex-col items-center gap-4 rounded-2xl pb-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{ width: CELL }}
              >
                <span className={cn('block transition-opacity duration-(--dur-base)', pointed?.hides === key && 'opacity-0')}>
                  <Stack versions={detail.versions} height={platesFor(count, most)} open={openKey === key} size={size} side={pointed?.key === key ? pointed.side : 'right'} />
                </span>
                <span className="flex w-full flex-col items-center gap-1 px-10">
                  <span data-carry={`title:${key}`} className="max-w-full truncate text-base font-medium" title={key}>{project.name}</span>
                  {projectReady(row)
                    ? <span className="text-sm text-muted-foreground tabular-nums">{t('{n} versions', { n: total })}</span>
                    : <ProjectRowStatus row={row} />}
                </span>
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('Delete project {name}', { name: project.name })}
                title={t('Delete project')}
                onClick={() => onDeleteProject(project)}
                className="reveal-action absolute text-muted-foreground hover:text-destructive"
                style={{ top: SIZES[size].stage + 12, left: CELL - 36 }}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
