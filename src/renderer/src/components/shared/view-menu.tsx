// How a list is filtered, grouped and sorted, and its refresh: one icon at the end of a toolbar.
// Each choice sits in its own submenu with what is chosen beside it, so the bar stays empty until
// it is wanted. The icon takes the accent while something is narrowed.
import { ArrowsRotate, Filter, X } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/i18n'

export interface MenuPart {
  label: string
  value: string
  /** `named`: its label is the name of something, and stands as it is. */
  options: readonly { value: string; label: string; named?: boolean }[]
  onChange: (value: string) => void
}

interface ViewMenuProps {
  /** The control's name: what it changes. */
  label: string
  parts: MenuPart[]
  narrowed: boolean
  loading: boolean
  onRefresh: () => void
  /** Takes back at once whatever was narrowed here. */
  onClear?: () => void
}

export function ViewMenu({ label, parts, narrowed, loading, onRefresh, onClear }: ViewMenuProps) {
  const { t } = useI18n()
  const wordsOf = ({ label, named }: MenuPart['options'][number]) => (named ? label : t(label))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} title={label} className={narrowed ? 'text-primary' : 'text-muted-foreground'}>
          <Filter aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          {parts.map((part) => {
            const chosen = part.options.find((o) => o.value === part.value)
            return (
              <DropdownMenuSub key={part.label}>
                <DropdownMenuSubTrigger>
                  <span className="flex-1">{part.label}</span>
                  <span className="truncate text-muted-foreground">{chosen ? wordsOf(chosen) : part.value}</span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="min-w-44">
                  <DropdownMenuRadioGroup value={part.value} onValueChange={part.onChange}>
                    {part.options.map((o) => <DropdownMenuRadioItem key={o.value} value={o.value}>{wordsOf(o)}</DropdownMenuRadioItem>)}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {onClear && <DropdownMenuItem onSelect={onClear}><X aria-hidden="true" />{t('Clear filters')}</DropdownMenuItem>}
          <DropdownMenuItem disabled={loading} onSelect={onRefresh}><ArrowsRotate aria-hidden="true" />{t('Refresh')}</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
