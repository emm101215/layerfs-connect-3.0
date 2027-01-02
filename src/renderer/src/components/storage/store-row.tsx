// One Store as Storage lists it: its name, what is wrong or under way with it if anything is, how
// many projects it holds and its size. Its actions are in a menu that shows once the row is
// pointed at; everything else is on its page.
import {
  AlertCircle,
  AlertTriangle,
  ArrowsRotate,
  ArrowSwapHorizontal,
  Download,
  FolderPlus,
  HelpCircle,
  type IconType,
  LinkBroken,
  MoreH,
  Power,
  Trash2,
  Upload,
} from '@/components/icons'
import { type StatusTone, StatusWord } from '@/components/shared/status-word'
import { StrataName } from '@/components/strata/strata-column'
import { JobMark, opDoing } from '@/components/storage/job-progress'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { allBytes, bytes } from '@/data/format'
import { stateLook } from '@/data/states'
import { isFree, isHeld, keptBy, statusUnread } from '@/data/store-status'
import { t, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { StorageJob, StorageView, StoreRow as Store } from '@shared/host-api'

export interface StoreActions {
  push: () => void
  pull: () => void
  move: () => void
  remove: () => void
  disconnect: () => void
  start: () => void
  addProject?: () => void
  retry?: (job: StorageJob) => void
}

type Machine = StorageView['machines'][number]

/** States that need no word: the Store is there and answers. */
const CALM = new Set(['idle', 'in_use', 'ready'])

export const inHome = (s: Store) => s.kind === 'sqlite' && s.machine === 'native'

export const canAddProject = (s: Store, on: StoreActions) => !!on.addProject && !isHeld(s) && (s.kind === 'postgresql' || s.state !== 'down')

/** A Store's size, or its family when LayerFS does not measure it. */
export const sizeWords = (s: Store) => (s.kind === 'postgresql' ? 'PostgreSQL' : s.size ? bytes(s.size.bytes) : t('size unknown'))

const LOW_SPACE_CODES = new Set(['NoSpace', 'InsufficientSpace', 'InsufficientStorage', 'DiskFull', 'StorageFull', 'QuotaExceeded', 'ENOSPC'])
function lowSpaceEvidence({ refusal }: Store): string | null {
  if (!refusal) return null
  const low = LOW_SPACE_CODES.has(refusal.code) || /ENOSPC|no space left|not enough (disk )?space|disk full|insufficient (disk )?space/i.test(refusal.message ?? '')
  return low ? `${refusal.code}: ${refusal.message}` : null
}

interface Word {
  tone: StatusTone
  icon: IconType
  text: string
  why?: string
}

function wordOf(s: Store, machine: Machine | undefined): Word | null {
  if (s.op) return { tone: 'quiet', icon: ArrowsRotate, text: opDoing(s.op) }
  if (!CALM.has(s.state)) {
    const look = stateLook('store', s.state)
    return { tone: look.tone === 'danger' ? 'danger' : 'warning', icon: look.tone === 'danger' ? AlertCircle : HelpCircle, text: t(look.label), why: s.down ?? undefined }
  }
  if (machine?.state === 'stopped') return { tone: 'warning', icon: LinkBroken, text: t('Connection lost'), why: t('{machine} is stopped, so this Store cannot be reached.', { machine: s.machine ?? '' }) }
  if (s.postgresql?.reachable === false) return { tone: 'warning', icon: LinkBroken, text: t('Connection lost'), why: s.postgresql.error ?? t('The PostgreSQL server did not answer store.status.') }
  const lowSpace = lowSpaceEvidence(s)
  if (lowSpace) return { tone: 'warning', icon: AlertTriangle, text: t('Low space reported'), why: lowSpace }
  // Its record says it is calm; its status, which would know better, was not read.
  const unread = statusUnread(s)
  return unread ? { tone: 'warning', icon: HelpCircle, text: t(isHeld(s) ? 'Busy' : 'Status unknown'), why: unread } : null
}

/** What is wrong or under way with a Store, as an icon and words; nothing while it simply answers. */
export function StoreWord({ store, machine, job }: { store: Store; machine: Machine | undefined; job: StorageJob | undefined }) {
  useI18n()
  if (job) return <JobMark job={job} />
  const word = wordOf(store, machine)
  return word && <StatusWord tone={word.tone} icon={word.icon} title={word.why}>{word.text}</StatusWord>
}

interface StoreRowProps {
  store: Store
  machine: Machine | undefined
  job: StorageJob | undefined
  on: StoreActions
  onOpen: () => void
}

export function StoreRow({ store: s, machine, job, on, onOpen }: StoreRowProps) {
  useI18n()
  return (
    <div className="flex min-w-0 flex-1 items-center gap-6">
      <span className="flex min-w-0 flex-1 items-center gap-4">
        <StrataName onOpen={onOpen} title={t('Open {name}', { name: s.name })}><span data-carry={`title:store/${s.name}`}>{s.name}</span></StrataName>
        {s.kind === 'sqlite' && !inHome(s) && <span className="truncate text-sm text-muted-foreground">{s.machine ?? t('Unknown')}</span>}
        <StoreWord store={s} machine={machine} job={job} />
        <StoreMenu store={s} machine={machine} on={on} className="reveal-action relative z-10 -ml-2" />
      </span>
      <span className="w-20 shrink-0 text-right text-sm text-muted-foreground tabular-nums">{t(s.projects.length === 1 ? '{count} project' : '{count} projects', { count: s.projects.length })}</span>
      <span className="w-20 shrink-0 text-right text-sm text-foreground tabular-nums" title={allBytes(s.size?.bytes)}>{sizeWords(s)}</span>
    </div>
  )
}

interface StoreMenuProps {
  store: Store
  machine: Machine | undefined
  on: StoreActions
  className?: string
}

export function StoreMenu({ store: s, machine, on, className }: StoreMenuProps) {
  useI18n()
  const pg = s.kind === 'postgresql'
  const busy = isHeld(s)
  const kept = keptBy(s)
  const label = t('{store}’s actions', { store: s.name })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} title={label} className={cn('text-muted-foreground', className)}><MoreH aria-hidden="true" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60">
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={on.addProject} disabled={!canAddProject(s, on)}><FolderPlus /> {t('Add project')}</DropdownMenuItem>
          {machine?.state === 'stopped' && <DropdownMenuItem onSelect={on.start}><Power /> {t('Start {machine}', { machine: s.machine ?? '' })}</DropdownMenuItem>}
          {!pg && (inHome(s) ? (
            <DropdownMenuItem onSelect={on.push} disabled={!isFree(s)}><Upload /> {t('Push to…')}{kept && <span className="ml-auto pl-4">{t(kept)}</span>}</DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem onSelect={on.pull} disabled={busy}><Download /> {t('Pull to home')}</DropdownMenuItem>
              <DropdownMenuItem onSelect={on.move} disabled={busy}><ArrowSwapHorizontal /> {t('Move to another machine…')}</DropdownMenuItem>
            </>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {pg
            ? <DropdownMenuItem variant="destructive" onSelect={on.disconnect}><LinkBroken /> {t('Disconnect…')}</DropdownMenuItem>
            : <DropdownMenuItem variant="destructive" onSelect={on.remove}><Trash2 /> {t('Remove…')}</DropdownMenuItem>}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
