import { t, useI18n } from '@/i18n'
import { AlertCircle, Crosshairs, X } from '@/components/icons'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ProjectState } from '@shared/host-api'

import { Glide } from '@/components/motion/glide'
import { Segmented } from '@/components/motion/tabs'
import { barBranches, BranchBar } from '@/components/projects/history/branch-bar'
import { type BranchFilter, BranchTree } from '@/components/projects/history/branch-tree'
import { CommitDetail } from '@/components/projects/history/commit-detail'
import { HashChip, SearchField } from '@/components/projects/history/parts'
import { StrataView } from '@/components/projects/history/strata-view'
import { Timeline } from '@/components/projects/history/timeline'
import { VersionSummary } from '@/components/projects/history/version-summary'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { refusedWords } from '@/components/refusal'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { isLayerId } from '@/host/saved-files'
import { lostHost } from '@/host/client'
import { useStart } from '@/host/start'
import { useHostQuery } from '@/host/use-host'
import { findVersion, type ProjectHistory, readOlder, refreshHistory, treeOf, useProjectHistory } from '@/host/use-project-history'
import { type ForkTree, ancestry } from '@/data/forks'
import { ago, shortId, when } from '@/data/format'
import { carryIndex, type HistoryItem, strataOf, timelineOf } from '@/data/strata'
import { sortByLabelLength } from '@/lib/utils'

const FILTERS: { id: BranchFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open branches' },
  { id: 'done', label: 'Finished branches' },
]

/** How close to the last version that was read the reader comes before the ones under it are read too. */
const NEAR = 4

interface HistoryTabProps {
  project: string
  /** As it was last read: each time it is read again, what was saved since is read too. */
  state?: ProjectState
  /** Goes up when the reader asks for what is newest. */
  asks?: number
  initialBranch?: string
  branch?: string
  onBranchChange?: (name: string) => void
  initialItem?: HistoryItem
  onOpenSession?: (sessionId: string, title?: string) => void
  onItemChange?: (item?: HistoryItem) => void
}

export function HistoryTab({ project, state: given, asks = 0, onOpenSession, ...rest }: HistoryTabProps) {
  const { locale } = useI18n()
  // It opens on what is known of it: main's stack, which the reader just pressed on the page before.
  const history = useProjectHistory(project)
  const [tries, setTries] = useState(0)
  const retry = () => setTries((n) => n + 1)
  const { away } = useStart()
  // What was refused is asked for again only when one of the two went up.
  const heard = useRef(asks + tries)
  const q = useHostQuery(() => {
    const asked = heard.current !== asks + tries
    heard.current = asks + tries
    return refreshHistory(project, given, asked)
  }, [project, given, asks, tries])
  // The tree holds words ("3 h ago") in the chosen language.
  const tree = useMemo(() => history && treeOf(history), [history, locale])

  if (!history || !tree) {
    if (q.error) return <LoadError error={q.error} what={t("this project's history")} onRetry={retry} retrying={q.loading} />
    return <Loading label={t('Reading Branches and Commits')} />
  }
  if (tree.layers.length === 0 && tree.commits.size === 0) {
    if (history.refused.main) return <LoadError error={history.refused.main} what={t("this project's history")} onRetry={retry} retrying={q.loading} />
    // The page says above why the Store cannot be read. Once it can, this opens by itself: nothing was asked for yet.
    return history.state.project.refusal ? null : <Empty icon={Crosshairs} title={t('No history yet')} />
  }
  // That the Host is away is said once, over the page.
  const refused = refusedWords(Object.entries(history.refused).filter(([, error]) => !(away && lostHost(error))))
  return (
    <HistoryBody
      key={`${project}:${rest.initialItem?.id ?? ''}`}
      project={project}
      tree={tree}
      lines={history.lines}
      opening={history.opening}
      {...rest}
      notice={refused && <AsyncBanner kind="partial" detail={refused} action={<Button type="button" variant="outline" size="sm" disabled={q.loading} onClick={retry}>{t('Retry')}</Button>} />}
      onRetry={retry}
      onOpenSession={onOpenSession}
    />
  )
}

const normItem = (tree: ForkTree, item: HistoryItem): HistoryItem =>
  item.kind === 'layer' || tree.layers.some((l) => l.id === item.id) ? { kind: 'layer', id: item.id } : { kind: 'commit', id: item.id }

function branchOf(tree: ForkTree, item?: HistoryItem): string | null {
  if (!item) return null
  const norm = normItem(tree, item)
  if (norm.kind === 'layer') return tree.layers.some((l) => l.id === norm.id) ? 'main' : null
  return tree.commits.get(norm.id)?.branch ?? null
}

interface HistoryBodyProps {
  project: string
  tree: ForkTree
  /** What was read of each Branch. */
  lines: ProjectHistory['lines']
  /** Only main is known yet: the other Branches and the timeline wait. */
  opening: boolean
  branch?: string
  onBranchChange?: (name: string) => void
  onItemChange?: (item?: HistoryItem) => void
  initialBranch?: string
  initialItem?: HistoryItem
  /** Which Branches were refused, and why. */
  notice: ReactNode
  /** Asks for them again. */
  onRetry: () => void
  onOpenSession?: (sessionId: string, title?: string) => void
}

function HistoryBody({ project, tree, lines, opening, branch, onBranchChange, onItemChange, initialBranch, initialItem, notice, onRetry, onOpenSession }: HistoryBodyProps) {
  const { t } = useI18n()
  const firstFocus = () => {
    const at = branchOf(tree, initialItem)
    if (at) return at
    const wanted = branch ?? initialBranch
    return wanted && tree.branches.has(wanted) ? wanted : 'main'
  }
  const [focusState, setFocusState] = useState(firstFocus)
  const focus = tree.branches.has(focusState) ? focusState : 'main'
  const [picked, setPicked] = useState<HistoryItem | undefined>(() => (branchOf(tree, initialItem) && initialItem ? normItem(tree, initialItem) : undefined))
  const [missing, setMissing] = useState<HistoryItem | undefined>(() => (initialItem && !branchOf(tree, initialItem) ? initialItem : undefined))
  const [missingBusy, setMissingBusy] = useState(false)
  const [missingError, setMissingError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<BranchFilter>('all')
  const [detailOpen, setDetailOpen] = useState(false)
  const detailsButton = useRef<HTMLButtonElement>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    const keep = new Set(ancestry(tree, focus).map((b) => b.name))
    return new Set(tree.order.filter((n) => tree.branches.get(n)?.state === 'merged' && !keep.has(n)))
  })
  const expanded = useMemo(() => new Set(tree.order.filter((n) => !collapsed.has(n))), [tree, collapsed])

  const { items, unread } = useMemo(() => strataOf(tree, focus), [tree, focus])
  const events = useMemo(() => timelineOf(tree), [tree])
  const order = useMemo(() => new Map(events.map((e, i) => [e.id, i])), [events])

  // One place in the stack that the plates, the playhead and the summary all follow.
  const [position] = useState(() => new Glide(Math.max(0, items.findIndex((s) => s.id === picked?.id)), 20))
  const [index, setIndex] = useState(() => Math.round(position.value))
  const chosen = items[Math.min(index, items.length - 1)]
  const latest = useRef({ items, picked })
  latest.current = { items, picked }
  useEffect(() => position.onMove((value) => setIndex(Math.min(latest.current.items.length - 1, Math.max(0, Math.round(value))))), [position])

  // Another Branch, or versions saved meanwhile: what both stacks hold stays where it is on
  // screen, and the stack then travels to the version to show.
  const before = useRef(items)
  useLayoutEffect(() => {
    const was = before.current
    before.current = items
    if (was === items || items.length === 0) return
    // Older versions came in under it: whatever moves goes on moving.
    if (was.length > 0 && was.length < items.length && was.every((s, i) => s.id === items[i].id)) return
    const moving = position.target - position.value
    const same = carryIndex(was, items, position.value)
    position.hold(same ?? 0)
    const wanted = items.findIndex((s) => s.id === picked?.id)
    if (was.length === items.length && was.every((s, i) => s.id === items[i].id)) position.to(position.value + moving)
    else position.to(Math.max(0, wanted))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  // Under the last version that was read there are others. They are read as the reader nears them,
  // once for each place the reader stops at, or when asked for.
  const line = unread && lines[unread.branch]
  const fork = unread && ancestry(tree, focus).find((b) => b.parent === unread.branch)?.forkedFrom?.id
  const wanted = fork && !line?.items.some((c) => c.id === fork) ? fork : undefined
  const readUnder = (name: string) => void readOlder(project, name, name === unread?.branch ? wanted : undefined)
  const place = unread && index >= unread.at - NEAR ? `${focus}:${unread.at}:${index}` : null
  const asked = useRef<string | null>(null)
  useEffect(() => {
    if (!place || opening || !unread || !line || line.reading || line.error || asked.current === place) return
    asked.current = place
    readUnder(unread.branch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, opening, line])

  const choose = (item?: HistoryItem) => {
    setPicked(item)
    setMissing(undefined)
    setMissingError(null)
    onItemChange?.(item)
  }
  const settle = useRef(choose)
  settle.current = choose
  useEffect(() => position.onRest((value) => {
    const { items, picked } = latest.current
    const at = items[Math.round(value)]
    // At the newest version nothing is pinned, so versions saved later show by themselves.
    if (at && at.id !== (picked?.id ?? items[0]?.id)) settle.current({ kind: at.kind, id: at.id })
  }), [position])
  const showBranch = (name: string) => {
    setFocusState(name)
    setCollapsed((all) => {
      const next = new Set(all)
      for (const b of ancestry(tree, name)) next.delete(b.name)
      return next
    })
  }
  const setFocus = (name: string, item?: HistoryItem) => {
    showBranch(name)
    onBranchChange?.(name)
    choose(item)
  }

  // The page moved to another Branch: follow it, and leave the address to whoever moved it.
  const prevBranchProp = useRef(branch)
  useEffect(() => {
    if (!branch || branch === prevBranchProp.current) return
    prevBranchProp.current = branch
    if (!tree.branches.has(branch) || branch === focus) return
    showBranch(branch)
    setPicked(undefined)
    setMissing(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch, tree])

  const found = branchOf(tree, missing)
  useEffect(() => {
    if (!found || !missing) return
    const item = normItem(tree, missing)
    setFocus(found, item)
    // It came in under the stack on show, which has no reason of its own to move.
    if (found === focus) position.to(items.findIndex((s) => s.id === item.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found])

  const readMissingById = async () => {
    if (!missing || missingBusy) return
    setMissingBusy(true)
    setMissingError(null)
    try {
      const on = isLayerId(missing.id) ? 'main' : focus
      if (!(await findVersion(project, on, missing.id))) throw new Error(t('LayerFS returned no Commit for this id on Branch {branch}.', { branch: on }))
    } catch (err) {
      setMissingError(err instanceof Error ? err.message : String(err))
    } finally {
      setMissingBusy(false)
    }
  }

  const filters = sortByLabelLength(FILTERS.map((f) => ({ value: f.id, label: t(f.label) })))
  return (
    <div className="@container/history flex min-h-0 flex-1 flex-col gap-4">
      {(chosen || !line?.error) && notice}
      <BranchBar tree={tree} names={opening ? [focus] : barBranches(tree, focus)} focus={focus} onFocus={(name) => setFocus(name)}>
        {(close) => (
          <>
            <SearchField label={t('Search branches or commits')} value={query} onChange={setQuery} />
            <Segmented aria-label={t('Show Branches')} value={filter} onChange={setFilter} options={filters} className="w-full" />
            <BranchTree
              tree={tree}
              focus={focus}
              onFocus={(name) => { setFocus(name); close() }}
              expanded={expanded}
              onToggle={(name, to) =>
                setCollapsed((all) => {
                  const next = new Set(all)
                  if (to ?? next.has(name)) next.delete(name)
                  else next.add(name)
                  return next
                })
              }
              query={query}
              filter={filter}
              onClear={() => {
                setQuery('')
                setFilter('all')
              }}
            />
          </>
        )}
      </BranchBar>
      {missing && !opening && (
        <MissingNote
          item={missing}
          busy={missingBusy}
          error={missingError}
          readLabel={missingBusy ? t('Reading…') : t('Read Commit by id on {branch}', { branch: isLayerId(missing.id) ? 'main' : focus })}
          onRead={() => void readMissingById()}
          onDismiss={() => choose(undefined)}
        />
      )}
      {!chosen ? (
        line?.error ? <LoadError error={line.error} what={t("this project's history")} onRetry={onRetry} />
          : unread ? <Loading label={t('Reading Branches and Commits')} />
            : <Empty icon={Crosshairs} title={t('No versions on this Branch')} />
      ) : (
        <>
          <div className="grid min-h-56 flex-1 grid-cols-[minmax(0,1fr)_15rem] gap-8 @min-[56rem]/history:grid-cols-[minmax(0,1fr)_20rem] @min-[56rem]/history:gap-12">
            <StrataView whole={`project:${project}`} items={items} older={unread && line ? { at: unread.at, line, onRead: () => readUnder(unread.branch) } : null} position={position} index={index} />
            <section aria-label={t('{value1} detail', { value1: t(chosen.kind === 'layer' ? 'Layer' : 'Commit') })} className="no-scrollbar -mx-1 min-h-0 overflow-y-auto px-1 py-4">
              {(!missing || opening) && (
                <VersionSummary
                  project={project}
                  tree={tree}
                  items={items}
                  position={position}
                  index={index}
                  detailsRef={detailsButton}
                  onDetails={() => setDetailOpen(true)}
                  onOpenSession={onOpenSession}
                />
              )}
            </section>
          </div>
          <Timeline
            waiting={opening}
            tree={tree}
            events={events}
            order={order}
            focus={focus}
            items={items}
            position={position}
            chosen={chosen}
            older={tree.unread.has('main') && lines.main ? { line: lines.main, onRead: () => readUnder('main') } : null}
            onPick={(event) => setFocus(event.branch, { kind: event.kind, id: event.id })}
            onFocusBranch={(name) => setFocus(name)}
          />
        </>
      )}

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent side="right" className="w-full max-w-none gap-0 overflow-hidden sm:max-w-2xl" onCloseAutoFocus={(e) => { e.preventDefault(); detailsButton.current?.focus() }}>
          <SheetHeader className="shrink-0 px-8 pt-8 pr-12">
            <SheetTitle>{chosen?.message ?? t('Commit details')}</SheetTitle>
            <SheetDescription className="flex gap-4 text-sm tabular-nums"><code title={chosen?.id}>{shortId(chosen?.id)}</code>{chosen && chosen.at > 0 && <span title={when(chosen.at)}>{ago(chosen.at)}</span>}</SheetDescription>
          </SheetHeader>
          {detailOpen && (
            <div className="@container/cdetail min-h-0 flex-1 overflow-y-auto">
              <CommitDetail tree={tree} project={project} item={chosen} onFocus={(name, item) => { setDetailOpen(false); setFocus(name, item) }} onOpenSession={onOpenSession} />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

interface MissingNoteProps {
  item: HistoryItem
  busy: boolean
  error: string | null
  readLabel: string
  onRead: () => void
  onDismiss: () => void
}

/** A linked version outside the loaded history: said plainly, never swapped for another one. */
function MissingNote({ item, busy, error, readLabel, onRead, onDismiss }: MissingNoteProps) {
  useI18n()
  return (
    <Alert role="status" className="flex flex-row flex-wrap items-center gap-3 border-0 bg-transparent p-0 text-sm">
      <AlertCircle aria-hidden="true" className="shrink-0 text-warning" />
      <AlertDescription className="min-w-0 text-sm text-foreground">
        {t(item.kind === 'layer' ? 'Layer' : 'Commit')} <HashChip id={item.id} className="mx-1" />{t('is not available in this history.')}
        {error && <span className="ml-2 break-words text-destructive">{error}</span>}
      </AlertDescription>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRead}>{readLabel}</Button>
      <Button type="button" variant="ghost" size="icon-sm" onClick={onDismiss} aria-label={t('Dismiss')}>
        <X aria-hidden="true" />
      </Button>
    </Alert>
  )
}
