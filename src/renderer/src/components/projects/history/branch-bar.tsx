// The project's Branches as pills, the chosen one filled. The rest of them, with search and the
// fork tree, are behind the last button.
import { useI18n } from '@/i18n'
import { type ReactNode, useState } from 'react'

import { useIndicator } from '@/components/motion/indicator'
import { Hierarchy2 } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { ForkTree } from '@/data/forks'
import { cn } from '@/lib/utils'

const SHOWN = 5

/** The chosen Branch, main, then the Branches worked on most recently, in a steady order. */
export function barBranches(tree: ForkTree, focus: string): string[] {
  const latest = (name: string) => tree.branches.get(name)?.commits[0]?.at ?? 0
  const recent = tree.order.filter((name) => name !== 'main').sort((a, b) => latest(b) - latest(a))
  const names = ['main', ...recent].slice(0, SHOWN)
  return names.includes(focus) ? names : [...names.slice(0, SHOWN - 1), focus]
}

interface BranchBarProps {
  tree: ForkTree
  /** The Branches to show, in order. */
  names: readonly string[]
  focus: string
  onFocus: (name: string) => void
  children: (close: () => void) => ReactNode
}

export function BranchBar({ tree, names, focus, onFocus, children }: BranchBarProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const { container, indicator } = useIndicator<HTMLDivElement>({ selector: '[aria-pressed="true"]' })
  if (tree.order.length < 2) return null
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-1">
      <div ref={container} role="group" aria-label={t('Branches')} className="no-scrollbar relative isolate flex min-w-0 items-center gap-1 overflow-x-auto p-1 -m-1">
        <span ref={indicator} aria-hidden="true" className="indicator -z-10 rounded-full bg-muted" />
        {names.map((name) => (
          <Button
            key={name}
            type="button"
            variant="ghost"
            aria-pressed={name === focus}
            title={name}
            onClick={() => onFocus(name)}
            className={cn('settle-in max-w-52', name === focus ? 'text-foreground hover:bg-transparent' : 'text-muted-foreground')}
          >
            <span className="truncate">{name}</span>
          </Button>
        ))}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="icon" aria-label={t('All Branches')} title={t('All Branches')} className="text-muted-foreground">
            <Hierarchy2 aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" aria-label={t('All Branches')} className="flex max-h-(--radix-popover-content-available-height) w-80 flex-col gap-3 p-4">
          {children(() => setOpen(false))}
        </PopoverContent>
      </Popover>
    </div>
  )
}
