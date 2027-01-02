// Lists set as plain lines: a heading that stays beside its lines, and lines that say one thing
// each. Pressing a line opens the rest in place, under the words that were pressed, or goes to
// the page the line is about.
import { createContext, Fragment, type ReactNode, type Ref, useContext, useId } from 'react'

import { Collapse } from '@/components/motion/collapse'
import { type FactItem, saidOf } from '@/components/shared/facts-button'
import { useKept } from '@/lib/use-kept'
import { cn } from '@/lib/utils'

/** The heading's column: a day is short, a Session's title is not. */
const ASIDE = {
  narrow: '@min-[44rem]/lines:grid-cols-[6rem_minmax(0,1fr)]',
  wide: '@min-[44rem]/lines:grid-cols-[11rem_minmax(0,1fr)]',
}

export function Lines({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('@container/lines flex min-w-0 flex-col gap-12', className)}>{children}</div>
}

interface LineGroupProps {
  heading?: ReactNode
  aside?: keyof typeof ASIDE
  label?: string
  /** The list itself, whose lines may move (see useFlip). */
  list?: Ref<HTMLUListElement>
  children: ReactNode
}

export function LineGroup({ heading, aside = 'narrow', label, list: ref, children }: LineGroupProps) {
  const list = <ul ref={ref} aria-label={label} className="relative -mx-4 flex min-w-0 flex-col">{children}</ul>
  if (!heading) return list
  return (
    <section className={cn('grid min-w-0 gap-x-6 gap-y-3', ASIDE[aside])}>
      <h2 className="min-w-0 self-start text-lg leading-7 font-semibold break-words break-keep @min-[44rem]/lines:sticky @min-[44rem]/lines:top-20 @min-[44rem]/lines:py-2">{heading}</h2>
      {list}
    </section>
  )
}

const LineContext = createContext<{ id: string; open: boolean; toggle: () => void } | null>(null)

interface LineProps {
  /** An id that stays this line's: it is found open again, and moves when the list changes (see useFlip). */
  id: string
  /** The grid the cells sit in; one of them is a LineName. */
  columns: string
  children: ReactNode
  /** What it opens to; left out for a line that leads to a page. */
  details?: ReactNode
  /** Where the details start: the grid cell under the line's name. */
  inset?: string
}

export function Line({ id: line, columns, children, details, inset }: LineProps) {
  const id = useId()
  const [open, setOpen] = useKept(`line:${line}`, false)
  return (
    <LineContext value={{ id, open, toggle: () => setOpen(!open) }}>
      {/* A log holds thousands of these. A closed one that is out of sight is not laid out, so that another opens as smoothly as in a short list; an open one is, for its height is its own. */}
      <li data-flip={line} className={cn('reveal-host min-w-0 rounded-2xl transition-colors hover:bg-surface-soft', open ? 'bg-surface-soft' : '[contain-intrinsic-block-size:auto_2.75rem] [content-visibility:auto]')}>
        <div className={cn('relative grid min-h-11 items-center gap-x-6 px-4', columns)}>{children}</div>
        {details !== undefined && (
          <Collapse open={open} id={id} appear={false}>
            <div className={cn('grid gap-x-6 px-4 pt-1 pb-6', columns)}>
              <div className={cn('flex min-w-0 flex-col gap-4 text-sm leading-6', inset)}>{details}</div>
            </div>
          </Collapse>
        )}
      </li>
    </LineContext>
  )
}

interface LineNameProps {
  children: ReactNode
  className?: string
  title?: string
  /** Where the line leads; without it the line opens in place. */
  onGo?: () => void
}

/** The words a line is pressed by. Its button covers the line; anything else to press sits above it (`relative z-10`). */
export function LineName({ children, className, title, onGo }: LineNameProps) {
  const line = useContext(LineContext)
  if (!line) throw new Error('A LineName stands in a Line')
  return (
    <button
      type="button"
      title={title}
      {...(!onGo && { 'aria-expanded': line.open, 'aria-controls': line.id })}
      onClick={onGo ?? line.toggle}
      className={cn('truncate text-left text-base font-medium outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset', className)}
    >
      {children}
    </button>
  )
}

/** What is known, in two columns where there is room. */
export function LineFacts({ facts }: { facts: readonly FactItem[] }) {
  return (
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 @min-[52rem]/lines:grid-cols-[max-content_minmax(0,1fr)_max-content_minmax(0,1fr)]">
      {saidOf(facts).map((fact) => (
        <Fragment key={fact.label}>
          <dt className="text-muted-foreground">{fact.label}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere] *:align-top">{fact.value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

/** A fact that leads somewhere. */
export function FactLink({ onClick, title, mono, children }: { onClick: () => void; title?: string; mono?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={title} onClick={onClick} className={cn('max-w-full truncate rounded-md text-left text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring', mono && 'font-mono')}>
      {children}
    </button>
  )
}
