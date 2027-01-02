// One header for every page: an optional row above (a back link, a
// breadcrumb), the title with badges beside it, a line of description or
// facts, actions on the right, then anything else (an alert) and the page's
// tabs. `sticky` pins it to the top of its scroller, frosting once content
// scrolls under it; put it as a direct child of the scroller. A hero header
// adds an `icon` tile before the title; `back` puts a back button before that,
// in the title row, so going back costs no row of its own; `live` runs a line
// of brand light along its bottom edge.
import { ChevronLeft } from '@/components/icons'
import { type CSSProperties, type ReactNode, useEffect, useRef } from 'react'

import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'


interface PageHeaderProps {
  /** A row above the title: <BackLink>, a breadcrumb. With no title it is the header's one row, beside the actions. */
  eyebrow?: ReactNode
  /** The page's h1. Omit when the page names itself elsewhere (the Session page's breadcrumb). */
  title?: ReactNode
  /** Beside the title: chips, a live badge. */
  badges?: ReactNode
  /** One line under the title: what the page is, or its facts. */
  description?: ReactNode
  /** Before the title block: the page's mark in a lit tile (<HeroTile>). */
  icon?: ReactNode
  /** A back button at the start of the title row; `label` (where it goes) is its tooltip. */
  back?: { label: string; onBack: () => void; carry?: string }
  /** Marks the title as one that carries over from the page before (see viewTransition). */
  carry?: string
  /** Something is playing: a slim animated line of brand light runs under the header. */
  live?: boolean
  /** Right side: buttons, a search box. */
  actions?: ReactNode
  /** Under everything: the page's <TabBar>. */
  tabs?: ReactNode
  /** Between the title row and the tabs: alerts. */
  children?: ReactNode
  /**
   * 'lg' for top-level pages (Projects, Storage, Compute), 'md' for a session; 'sm' for a project:
   * one thin row (back, eyebrow / title, the facts, actions) over line tabs, to give the page its height.
   */
  size?: 'lg' | 'md' | 'sm'
  /** Turn off entrance effects on data-heavy project pages. */
  motion?: boolean
  sticky?: boolean
  /** The inner width, to line up with the page body: 'max-w-6xl', … Full width when absent. */
  width?: string
  className?: string
}

export function PageHeader({ eyebrow, title, carry, badges, description, icon, back, live, actions, tabs, children, size = 'lg', motion = true, sticky, width, className }: PageHeaderProps) {
  const sentinel = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLElement>(null)
  useEffect(() => {
    const s = sentinel.current
    if (!sticky || !s) return
    const io = new IntersectionObserver(([e]) => header.current?.toggleAttribute('data-stuck', !e.isIntersecting))
    io.observe(s)
    return () => io.disconnect()
  }, [sticky])

  return (
    <>
      {sticky && <div ref={sentinel} aria-hidden="true" className="h-px shrink-0" />}
      <header
        ref={header}
        data-live={live || undefined}
        data-size={size}
        className={cn(
          'page-header @container/page-header relative z-20 shrink-0 app-drag',
          sticky && 'sticky -top-4 -mt-px',
          className
        )}
      >
        <div className={cn('mx-auto flex w-full min-w-0 flex-col px-8 @min-[56rem]/workspace:px-12 app-no-drag', width, size === 'lg' ? 'gap-2 pt-5' : size === 'md' ? 'gap-2 pt-4' : 'pt-2', !tabs && (size === 'lg' ? 'pb-4' : size === 'md' ? 'pb-4' : 'pb-2'))}>
          {size === 'sm' ? (
            <div className="flex min-h-10 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              {back && <BackButton {...back} small />}
              {icon && <div className="shrink-0">{icon}</div>}
              <div className="flex min-w-0 shrink items-center gap-1 text-sm @max-[46rem]/page-header:flex-1 @max-[46rem]/page-header:basis-0">
                {eyebrow}
                {eyebrow && title && <span aria-hidden="true" className="shrink-0 text-faint">/</span>}
                {title && <h1 data-carry={carry} title={typeof title === 'string' ? title : undefined} className="truncate px-1 text-lg leading-7 font-semibold tracking-normal">{title}</h1>}
                {badges}
              </div>
              {description && (
                <div className="ml-1 flex min-w-0 flex-1 items-center truncate text-sm text-muted-foreground tabular-nums @max-[46rem]/page-header:order-last @max-[46rem]/page-header:ml-0 @max-[46rem]/page-header:basis-full">
                  {description}
                </div>
              )}
              {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
            </div>
          ) : eyebrow && !title ? (
            <div className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-4 gap-y-3">
              <div className="flex min-w-0 flex-1 items-center gap-1 text-sm">{eyebrow}</div>
              {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
            </div>
          ) : (
            <>
              {eyebrow && <div className={cn('flex min-w-0 items-center', motion && 'reveal')}>{eyebrow}</div>}
              <div className={cn('flex min-w-0 flex-wrap gap-x-5 gap-y-4', 'items-center')}>
                {(icon || back) && (
                  <div className="flex shrink-0 items-center gap-1">
                    {back && <BackButton {...back} />}
                    {icon && <div className={cn('shrink-0', motion && 'reveal-scale')}>{icon}</div>}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className={cn('flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2', motion && 'reveal')}>
                    {title && (
                      <h1 data-carry={carry} title={typeof title === 'string' ? title : undefined} className="truncate text-lg leading-7 font-semibold tracking-normal">{title}</h1>
                    )}
                    {badges}
                  </div>
                  {description && (
                    <div
                      className={cn('text-muted-foreground', motion && 'reveal', size === 'lg' ? 'mt-1 max-w-2xl text-sm leading-relaxed text-pretty' : 'mt-1 flex min-w-0 flex-wrap items-center text-sm tabular-nums')}
                      style={{ '--i': 1 } as CSSProperties}
                    >
                      {description}
                    </div>
                  )}
                </div>
                {actions && (
                  <div className={cn('flex max-w-full flex-wrap items-center gap-2 @max-[46rem]/page-header:ml-auto', motion && 'reveal')} style={{ '--i': 2 } as CSSProperties}>
                    {actions}
                  </div>
                )}
              </div>
            </>
          )}
          {children}
          {tabs && <div className={cn('min-w-0', size === 'lg' ? 'mt-4' : size === 'sm' ? 'mt-1' : icon ? 'mt-3' : 'mt-1')}>{tabs}</div>}
        </div>
        {live && <span aria-hidden="true" className="live-line" />}
      </header>
    </>
  )
}

/** Where the reader came from: that page's title, made into the button that goes back. */
function BackButton({ label, onBack, carry, small }: { label: string; onBack: () => void; carry?: string; small?: boolean }) {
  const name = t('Back to {value1}', { value1: label })
  return (
    <Button variant="ghost" size={small ? 'sm' : 'default'} aria-label={name} title={name} onClick={onBack} className="-ml-2 gap-1 px-2 font-normal text-muted-foreground hover:text-foreground">
      <ChevronLeft aria-hidden="true" />
      <span data-carry={carry} className="max-w-32 truncate @max-[52rem]/page-header:sr-only">{label}</span>
    </Button>
  )
}
