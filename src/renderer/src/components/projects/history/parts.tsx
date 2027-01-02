import { t, useI18n } from '@/i18n'
// Small parts the History and Files panes share: a pane header, a search
// field with a clear button, and the id chip.
import './history.css'

import { Search, X } from '@/components/icons'

import { Input } from '@/components/ui/input'
import { shortId } from '@/data/format'
import { cn } from '@/lib/utils'

interface SearchFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  className?: string
}

/** A search box: an icon, the field, and a clear button (Escape clears too). */
export function SearchField({ label, value, onChange, className }: SearchFieldProps) {
  useI18n()
  return (
    <div className={cn('relative', className)}>
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
      <Input
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault()
            onChange('')
          }
        }}
        className="pr-10 pl-10"
      />
      {value && (
        <button
          type="button"
          aria-label={t("Clear")}
          onClick={() => onChange('')}
          className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X />
        </button>
      )}
    </div>
  )
}

/** A Commit or Layer id, short, the full id on hover. */
export function HashChip({ id, on, dim, className }: { id: string; on?: boolean; dim?: boolean; className?: string }) {
  useI18n()
  return (
    <code title={id} data-on={on} className={cn('hash-chip', dim ? 'text-faint' : 'text-foreground/85', className)}>
      {shortId(id)}
    </code>
  )
}
