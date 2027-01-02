// What a page is about, in facts: one quiet icon in its header that opens them.
import { Fragment, type ReactNode } from 'react'

import { InfoCircle } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export interface FactItem {
  label: string
  value: ReactNode
}

/** Those that say something: a fact with nothing to say is left out. */
export const saidOf = (facts: readonly FactItem[]) => facts.filter(({ value }) => value !== null && value !== undefined && value !== false && value !== '')

export function FactsButton({ label, facts }: { label: string; facts: readonly FactItem[] }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={label} title={label}>
          <InfoCircle aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={label} className="w-80 p-6">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
          {saidOf(facts).map((fact) => (
            <Fragment key={fact.label}>
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">{fact.value}</dd>
            </Fragment>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  )
}
