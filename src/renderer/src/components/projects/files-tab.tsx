// A Branch's files: the tree on the left, the open ones on the right, each as its content or as
// what changed. The Branch, a search field and one menu sit over the tree. All of it is from one
// saved version: the Branch may move on, what is open does not until the reader asks for more.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowsRotate, ChevronRight, FileError, FileText, Folder4, FolderOpen, Link2, X } from '@/components/icons'
import type { BranchInfo, FsEntry } from '@shared/host-api'
import { Collapse } from '@/components/motion/collapse'
import { useIndicator } from '@/components/motion/indicator'
import { prefersReducedMotion } from '@/components/motion/reduced-motion'
import { Segmented } from '@/components/motion/tabs'
import { CodeView } from '@/components/projects/code-view'
import { SearchField } from '@/components/projects/history/parts'
import { Empty, LoadError, Loading } from '@/components/projects/states'
import { refusalOf } from '@/components/refusal'
import { FileDiffSection } from '@/components/shared/commit-diff-view'
import { FactsButton } from '@/components/shared/facts-button'
import { FactLink } from '@/components/shared/lines'
import { ReadOn } from '@/components/shared/read-on'
import { StatusWord } from '@/components/shared/status-word'
import { ViewMenu } from '@/components/shared/view-menu'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import type { FileText as SavedText } from '@/data/file-text'
import { shortId, bytes } from '@/data/format'
import { asError, eachOf } from '@/data/paged'
import { type ChangeKind, type Changes, changesOf, type Folder, folderOf, type LastChange, lastChangeOf, newestVersion, readMore, readSmaller, type SavedVersion, savedReads, textOf, tooBig } from '@/host/saved-files'
import { useStart } from '@/host/start'
import { useSavedRead, useSavedReads } from '@/host/use-saved-read'
import { useI18n } from '@/i18n'
import { useKept } from '@/lib/use-kept'
import { cn } from '@/lib/utils'
import '@/components/projects/history/history.css'
type FileStatus = ChangeKind | 'clean' | 'unknown'
type FileFilter = 'all' | 'changed' | 'folders'

/** A folder is read on by itself up to this many entries, and the list of changed files up to this many. */
const FOLDER_AT_ONCE = 2000
const CHANGES_AT_ONCE = 5000
/** How many files a search lists. */
const MATCHES = 200
/** Scans for a file's last change before it is said not to be known. */
const SCANS = 8
/** Pages of one thing a newer version waits for, however much of it was on screen. */
const PAGES = 10
/** How long a newer version waits for its marks of changed files, so that all of it shows at once. */
const MARKS_MS = 600

const enoughFolder = (folder: Folder) => folder.items.length >= FOLDER_AT_ONCE
const enoughChanges = (changes: Changes) => changes.items.length >= CHANGES_AT_ONCE
const enoughScans = (last: LastChange) => last.scans >= SCANS
const started = (file: SavedText) => file.next !== 1
/** The same, but not past so many pages. */
const within = <List,>(enough: (list: List) => boolean) => {
  let pages = 0
  return (list: List) => pages++ >= PAGES || enough(list)
}

/** What the tab shows. */
interface View {
  /** Every folder and file is read from this version. */
  version: SavedVersion
  /** What changed files are compared with; null on main. */
  base: SavedVersion | null
  /** The Branch's newest version, as the project had it when this one was opened. */
  head: string | null
}

const parentOf = (path: string) => {
  const at = path.lastIndexOf('/')
  return at <= 0 ? '/' : path.slice(0, at)
}
const STATUS: Record<FileStatus, string> = { added: 'Added', removed: 'Removed', modified: 'Modified', clean: 'Clean', unknown: 'Status unknown' }
const FILTERS = [
  { value: 'all', label: 'All files and folders' },
  { value: 'changed', label: 'Changed files only' },
  { value: 'folders', label: 'Folders only' },
]
const FileIcon = ({ kind }: { kind: string }) => kind === 'symlink'
  ? <Link2 aria-hidden="true" className="shrink-0 text-muted-foreground" />
  : <FileText aria-hidden="true" className="shrink-0 text-muted-foreground" />
/** What happened to a file on this Branch, as one letter; nothing when it did not change. */
function StatusMark({ status }: { status: ChangeKind | undefined }) {
  const { t } = useI18n()
  if (!status) return null
  return (
    <span title={t(STATUS[status])} aria-label={t(STATUS[status])} className={cn('shrink-0 font-mono text-sm', status === 'added' ? 'text-diff-add' : status === 'removed' ? 'text-diff-del' : 'text-warning')}>
      {status === 'added' ? 'A' : status === 'removed' ? 'D' : 'M'}
    </span>
  )
}
/** The list of changed files was refused, so the letters in the tree are not all there. It stays until they are. */
function MarksMissing({ changes: { error, reading }, again, onMore }: { changes: Changes; again?: string; onMore: () => void }) {
  const { t } = useI18n()
  const { away } = useStart()
  const open = useRef(false)
  /** What it said last: it goes on saying it while the list is read again, and on its way out. */
  const said = useRef({ code: '', message: '', again })
  if (error) said.current = { ...refusalOf(error), again }
  if (error || !reading) open.current = !!error
  const { code, message, again: label } = said.current
  return (
    <Collapse open={open.current}>
      <div role="status" className="flex flex-col items-start px-2 pb-4">
        <StatusWord tone="warning" icon={AlertTriangle} title={`${code}: ${message}`}>{t('Marks missing')} · {code}</StatusWord>
        <Button type="button" variant="ghost" size="sm" disabled={reading || away} onClick={onMore} className="ml-4">{reading && <Spinner data-icon="inline-start" aria-hidden="true" className="motion-reduce:animate-none" />}{label ?? t('Try again')}</Button>
      </div>
    </Collapse>
  )
}
const byKind = (a: FsEntry, b: FsEntry) =>
  Number(b.kind === 'dir') - Number(a.kind === 'dir') || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
interface FlatNode { path: string; kind: string; parent: string }
function collectTreeNodes(folders: ReadonlyMap<string, Folder>, open: ReadonlySet<string>, onlyDirs: boolean, at = '/'): FlatNode[] {
  const out: FlatNode[] = []
  for (const n of [...(folders.get(at)?.items ?? [])].sort(byKind)) {
    if (onlyDirs && n.kind !== 'dir') continue
    out.push({ path: n.path, kind: n.kind, parent: at || '/' })
    if (n.kind === 'dir' && open.has(n.path)) out.push(...collectTreeNodes(folders, open, onlyDirs, n.path))
  }
  return out
}
interface TreeProps {
  path: string
  depth: number
  folders: ReadonlyMap<string, Folder>
  open: ReadonlySet<string>
  selected?: string
  onlyDirs: boolean
  focusPath?: string
  statuses: ReadonlyMap<string, ChangeKind>
  buttonRefs: React.MutableRefObject<Map<string, HTMLButtonElement>>
  onFocusPath: (path: string) => void
  onToggle: (path: string) => void
  onOpenFile: (entry: FsEntry) => void
  onNodeKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>, path: string) => void
  onReadOn: (path: string) => void
}
function Tree(props: TreeProps) {
  const { t } = useI18n()
  const { path, depth, folders, open, selected, onlyDirs } = props
  const folder = folders.get(path)
  const pad = { paddingLeft: `${0.5 + depth * 0.9}rem` }
  if (!folder || (folder.next === 0 && !folder.error))
    return <p role="status" style={pad} className="flex items-center gap-2 py-2 pr-3 font-sans text-sm text-muted-foreground">{t('Reading…')}</p>
  if (folder.next === 0 && folder.error)
    return <div style={pad} className="min-w-0 py-2 pr-3"><LoadError error={folder.error} what={t('this folder')} onRetry={() => props.onReadOn(path)} className="px-3 py-3" /></div>
  const nodes = [...folder.items].sort(byKind).filter((n) => !onlyDirs || n.kind === 'dir')
  if (nodes.length === 0 && folder.next === null)
    return <p style={pad} className="py-1 pr-2 font-sans text-sm text-muted-foreground italic">{onlyDirs ? t('No subfolders') : t('Empty folder')}</p>
  return (
    <ul role={depth === 0 ? 'tree' : 'group'} aria-label={depth === 0 ? t('Files') : undefined}>
      {nodes.map((n) => {
        const expanded = open.has(n.path)
        const on = n.path === selected
        const focusable = props.focusPath === n.path
        return (
          <li key={n.path} role="treeitem" aria-expanded={n.kind === 'dir' ? expanded : undefined} aria-selected={on}>
            <button
              ref={(el) => {
                if (el) props.buttonRefs.current.set(n.path, el)
                else props.buttonRefs.current.delete(n.path)
              }}
              type="button"
              tabIndex={focusable ? 0 : -1}
              data-active={on}
              onFocus={() => props.onFocusPath(n.path)}
              onKeyDown={(e) => props.onNodeKeyDown(e, n.path)}
              onClick={() => (n.kind === 'dir' ? props.onToggle(n.path) : props.onOpenFile(n))}
              title={n.kind === 'dir' ? n.path : `${n.path} · ${bytes(n.size)}`}
              style={{ paddingLeft: `${0.5 + depth * 0.9}rem` }}
              className={cn(
                'flex h-8 w-full min-w-0 items-center gap-2 rounded-lg pr-3 text-left font-sans text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                on ? 'bg-accent font-medium text-accent-foreground' : 'hover:bg-surface-soft',
              )}
            >
              {n.kind === 'dir' ? (
                <>
                  <ChevronRight aria-hidden="true" className={cn('shrink-0 text-muted-foreground transition-transform duration-150', expanded && 'rotate-90')} />
                  {expanded ? <FolderOpen aria-hidden="true" className="shrink-0 text-muted-foreground" /> : <Folder4 aria-hidden="true" className="shrink-0 text-muted-foreground" />}
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="w-6 shrink-0" />
                  <FileIcon kind={n.kind} />
                </>
              )}
              <span className="min-w-0 flex-1 truncate">{n.name}</span>
              <StatusMark status={props.statuses.get(n.path)} />
            </button>
            {n.kind === 'dir' && expanded && <Tree {...props} path={n.path} depth={depth + 1} />}
          </li>
        )
      })}
      {folder.next !== null && (
        <li role="none" style={{ paddingLeft: `${2 + depth * 0.9}rem` }}>
          <ReadOn list={folder} onMore={() => props.onReadOn(path)}><span className="shrink-0 tabular-nums">{t('{n} read so far', { n: folder.items.length })}</span></ReadOn>
        </li>
      )}
    </ul>
  )
}
interface FileBodyProps {
  project: string
  view: View
  path: string
  status: FileStatus | null
  onOpenCommit?: (branch: string, commitId: string) => void
  children: React.ReactNode
}

/** One open file; `children` are the open files' tabs, at the start of its bar. */
function FileBody({ project, view: { version, base }, path, status, onOpenCommit, children }: FileBodyProps) {
  const { t } = useI18n()
  // A file that was removed is only on the side it was removed from.
  const removed = status === 'removed' && base
  const source = removed || version
  const resource = textOf(project, source, path)
  const file = useSavedRead(resource, started)
  const [view, setView] = useState<'content' | 'diff'>('content')
  const unshown = file?.stopped?.line === 1 ? file.stopped : null
  const effView = unshown ? 'content' : view
  const change = removed ? null : lastChangeOf(project, version, path)
  const last = useSavedRead(change, enoughScans)
  const readOn = () => readMore(resource)
  const link = (branch: string, id: string) => (onOpenCommit ? <FactLink mono title={id} onClick={() => onOpenCommit(branch, id)}>{shortId(id)}</FactLink> : <code title={id}>{shortId(id)}</code>)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
      <div className="flex min-w-0 items-center gap-4">
        {children}
        <FactsButton
          label={t('File facts')}
          facts={[
            { label: t('Path'), value: <code>{path}</code> },
            ...(last ? [{ label: t('Last change'), value: last.id ? link(version.branch, last.id) : last.next === null ? '—' : t(last.reading ? 'Reading…' : 'Unknown') }] : []),
            { label: t('Saved version'), value: link(source.branch, source.id) },
            ...(status ? [{ label: t('Status'), value: t(STATUS[status]) }] : []),
            ...(file && started(file) ? [{ label: t('Size'), value: bytes(file.size) }] : []),
          ]}
        />
        <Segmented
          aria-label={t('File view')}
          value={effView}
          onChange={setView}
          options={[{ value: 'content', label: t('Content') }, { value: 'diff', label: t('Diff'), disabled: !!unshown }]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {effView === 'diff' ? (
          <div className="h-full overflow-y-auto">
            {!change || !last || last.next === null
              ? <FileDiffSection project={project} path={path} from={removed || last?.before || null} to={version} />
              : last.error ? <LoadError error={last.error} what={t('File diff')} onRetry={() => readMore(change, enoughScans)} />
                : enoughScans(last) ? <ReadOn list={last} onMore={() => readMore(change)}><span>{t('LayerFS has not found this file’s last change yet.')}</span></ReadOn>
                  : <Loading label={t('Reading…')} />}
          </div>
        ) : !file || !started(file) ? (
          file?.error ? <LoadError error={file.error} what={path} onRetry={readOn} /> : <Loading label={t('Reading the file')} />
        ) : unshown ? (
          <Empty icon={FileError} title={unshown.binary ? t('A binary file') : t('Too large to show')} />
        ) : (
          <div className="flex h-full min-h-0 flex-col gap-2">
            {removed && <p className="shrink-0 text-sm text-muted-foreground">{t('{branch} no longer has this file. This is how {base} has it.', { branch: version.branch, base: removed.branch })}</p>}
            <div className="min-h-0 flex-1"><CodeView key={path} path={path} text={file.text} onNearEnd={() => { if (file.next !== null && !file.reading && !file.error) readOn() }} /></div>
            <TextEnd file={file} onMore={readOn} />
          </div>
        )}
      </div>
    </div>
  )
}

/** What is not in the text above: lines that were cut, and everything still to be read. It keeps its room, so the text never moves. */
function TextEnd({ file, onMore }: { file: SavedText; onMore: () => void }) {
  const { t } = useI18n()
  const { cut, stopped } = file
  const missing = [
    cut.length > 0 && t(cut.length === 1 ? 'Line {lines} is too long: only its beginning is here' : 'Lines {lines} are too long: only their beginnings are here', { lines: cut.length > 5 ? `${cut.slice(0, 5).join(', ')}…` : cut.join(', ') }),
    stopped && t(stopped.binary ? 'From line {n} on this is not text' : 'From line {n} on LayerFS does not show it', { n: stopped.line }),
  ].filter((words): words is string => !!words)
  return (
    <div className="flex h-8 shrink-0 items-center gap-6 text-sm">
      {missing.length > 0 && <StatusWord tone="warning" icon={AlertTriangle} title={missing.join(' · ')}>{missing.join(' · ')}</StatusWord>}
      <ReadOn list={file} onMore={onMore}><span className="truncate tabular-nums">{t('Read to line {n}. The whole file is {size}.', { n: (file.next ?? 1) - 1, size: bytes(file.size) })}</span></ReadOn>
    </div>
  )
}

interface FilesTabProps {
  project: string
  branches: BranchInfo[]
  /** The Store refuses to be read, and the page says why: the first look at the files waits until it does not. */
  closed?: boolean
  /** Goes up when the reader asks for what is newest. */
  asks?: number
  initialBranch?: string
  branch?: string
  onBranchChange?: (branch: string) => void
  onOpenCommit?: (branch: string, commitId: string) => void
}
/** Mounted with its Branch as its key: each Branch keeps its own version, folders and open files. */
export function FilesTab({ project, branches, closed = false, asks = 0, initialBranch, branch: controlledBranch, onBranchChange, onOpenCommit }: FilesTabProps) {
  const { t } = useI18n()
  const [ownRef, setOwnRef] = useState(() => (initialBranch ? initialBranch : 'main'))
  const ref = controlledBranch ?? ownRef
  const setBranch = (next: string) => { setOwnRef(next); onBranchChange?.(next) }
  const place = `files:${project}:${ref}`
  const [view, setView] = useKept<View | null>(`${place}:view`, null)
  const [open, setOpen] = useKept<ReadonlySet<string>>(`${place}:folders`, () => new Set())
  const [tabs, setTabs] = useKept<string[]>(`${place}:open`, [])
  const [active, setActive] = useKept<string | undefined>(`${place}:shown`, undefined)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FileFilter>('all')
  const [focusPath, setFocusPath] = useState<string | undefined>()
  const [opening, setOpening] = useState(false)
  const [refused, setRefused] = useState<Error | null>(null)
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const branch = branches.find((b) => b.name === ref)
  const head = branch?.head ?? null
  const parent = ref === 'main' ? undefined : branches.find((b) => b.name === (branch?.parent ?? 'main')) ?? branches.find((b) => b.name === 'main')
  const base: SavedVersion | null = parent?.head ? { branch: parent.name, id: parent.head } : null
  const now = useRef({ view, open, active, head, base })
  now.current = { view, open, active, head, base }

  const turns = useRef(0)
  const looked = useRef(false)
  const openNewest = useCallback(async () => {
    const turn = ++turns.current
    looked.current = true
    setOpening(true)
    setRefused(null)
    try {
      const { head, base } = now.current
      const next: View = { version: await newestVersion(project, ref), base, head }
      // As much as is on screen is read from the new version first: then all of it changes at once.
      const { view: old, open, active } = now.current
      const shownOf = (path: string) => (old ? savedReads.get(folderOf(project, old.version, path)).items.length : 0)
      await eachOf(['/', ...open], (path) => savedReads.until(folderOf(project, next.version, path), within((folder) => folder.next !== 0 && folder.items.length >= shownOf(path))))
      if (active) {
        const shown = old ? savedReads.get(textOf(project, old.version, active)).next ?? Infinity : 1
        await savedReads.until(textOf(project, next.version, active), within((file) => started(file) && file.next! >= shown))
      }
      if (next.base) await Promise.race([savedReads.until(changesOf(project, next.base, next.version), enoughChanges), new Promise((done) => setTimeout(done, MARKS_MS))])
      if (turn === turns.current) setView(next)
    } catch (reason) {
      if (turn === turns.current) setRefused(asError(reason))
    } finally {
      if (turn === turns.current) setOpening(false)
    }
  }, [project, ref, setView])
  useEffect(() => {
    if (!closed && !looked.current && !now.current.view) void openNewest()
  }, [openNewest, closed])
  useEffect(() => () => { turns.current++; looked.current = false }, [openNewest])
  const asked = useRef(asks)
  useEffect(() => {
    if (asks === asked.current) return
    asked.current = asks
    void openNewest()
  }, [asks, openNewest])

  const paths = useMemo(() => ['/', ...open], [open])
  const lists = useSavedReads(useMemo(() => (view ? paths.map((path) => folderOf(project, view.version, path)) : []), [project, view, paths]), enoughFolder)
  const folders = useMemo(() => new Map(lists.map((folder, i) => [paths[i], folder])), [lists, paths])
  const comparison = view?.base ? changesOf(project, view.base, view.version) : null
  const changes = useSavedRead(comparison, enoughChanges)
  const statuses = useMemo(() => new Map(changes?.items.map((file) => [file.path, file.kind])), [changes])
  // Asked to go on, after a failure too, both go as far as they would have by themselves. Nothing
  // here is asked for again until then: a refusal stays, with what was read before it.
  const readFolderOn = (path: string) => {
    if (!view) return
    const had = folders.get(path)?.items.length ?? 0
    readMore(folderOf(project, view.version, path), (folder) => folder.items.length > had && enoughFolder(folder))
  }
  const readChangesOn = () => {
    if (!comparison || !changes) return
    const had = changes.items.length
    const read = tooBig(changes) ? readSmaller : readMore
    read(comparison, (list: Changes) => list.items.length > had && enoughChanges(list))
  }
  const changesAgain = changes && tooBig(changes) ? t('Read in smaller pages') : undefined

  const root = folders.get('/')
  const greeted = useRef(false)
  useEffect(() => {
    if (greeted.current || !root) return
    const readme = root.items.find((e) => e.kind === 'file' && /^readme(\.md|\.txt)?$/i.test(e.name))
    // It may be on a page that is still to come.
    if (!readme && root.next !== null && !root.error) return
    greeted.current = true
    if (readme && tabs.length === 0) openFile(readme)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root])
  const toggleDir = (path: string) => setOpen((open) => {
    const next = new Set(open)
    if (!next.delete(path)) next.add(path)
    return next
  })
  const openFile = (entry: Pick<FsEntry, 'path'>) => {
    setTabs((all) => (all.includes(entry.path) ? all : [...all, entry.path]))
    setActive(entry.path)
  }
  const closeFile = (path: string) => {
    const next = tabs.filter((p) => p !== path)
    setTabs(next)
    if (active === path) setActive(next[next.length - 1])
  }
  const q = query.trim().toLowerCase()
  const onlyDirs = filter === 'folders' && !q
  const found = q ? [...folders.values()].flatMap((folder) => folder.items).filter((n) => n.kind !== 'dir' && n.path.toLowerCase().includes(q)) : []
  const matches = found.slice(0, MATCHES)
  const changedEntries: FsEntry[] = (changes?.items ?? []).filter((c) => !q || c.path.toLowerCase().includes(q)).map((c) => ({ name: c.path.split('/').pop() ?? c.path, path: c.path, kind: 'file', size: null }))
  const activeNodes: FlatNode[] = q || filter === 'changed'
    ? (q ? matches : changedEntries).map((n) => ({ path: n.path, kind: n.kind, parent: parentOf(n.path) }))
    : collectTreeNodes(folders, open, onlyDirs)
  const effectiveFocus = focusPath && activeNodes.some((n) => n.path === focusPath) ? focusPath : activeNodes[0]?.path
  const focusAt = (path: string) => {
    if (!path) return
    setFocusPath(path)
    requestAnimationFrame(() => buttonRefs.current.get(path)?.focus())
  }
  const onNodeKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, path: string) => {
    const index = activeNodes.findIndex((n) => n.path === path)
    if (index < 0) return
    const node = activeNodes[index]
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      const next = activeNodes[Math.min(activeNodes.length - 1, index + 1)]
      if (next) focusAt(next.path)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      const prev = activeNodes[Math.max(0, index - 1)]
      if (prev) focusAt(prev.path)
    } else if (event.key === 'Home') {
      event.preventDefault()
      if (activeNodes[0]) focusAt(activeNodes[0].path)
    } else if (event.key === 'End') {
      event.preventDefault()
      const last = activeNodes[activeNodes.length - 1]
      if (last) focusAt(last.path)
    } else if (event.key === 'ArrowRight' && node.kind === 'dir') {
      event.preventDefault()
      if (!open.has(node.path)) toggleDir(node.path)
      else {
        const child = activeNodes[index + 1]
        if (child && child.parent === node.path) focusAt(child.path)
      }
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      if (node.kind === 'dir' && open.has(node.path)) toggleDir(node.path)
      else {
        const parentNode = activeNodes.find((n) => n.path === node.parent)
        if (parentNode && node.parent !== '/') focusAt(parentNode.path)
      }
    }
  }
  /** A file not among the changed ones is the same only once all of them are known. */
  const statusOfPath = (path: string): FileStatus | null =>
    !changes ? null : statuses.get(path) ?? (changes.next === null && changes.leftOut === null ? 'clean' : 'unknown')
  const renderFlatList = (list: readonly FsEntry[], label: string) => (
    <ul role="tree" aria-label={label} className="flex flex-col gap-1 py-1">
      {list.map((n) => {
        const on = n.path === active
        return (
          <li key={n.path} role="treeitem" aria-selected={on}>
            <button
              ref={(el) => {
                if (el) buttonRefs.current.set(n.path, el)
                else buttonRefs.current.delete(n.path)
              }}
              type="button"
              tabIndex={effectiveFocus === n.path ? 0 : -1}
              onFocus={() => setFocusPath(n.path)}
              onKeyDown={(e) => onNodeKeyDown(e, n.path)}
              onClick={() => openFile(n)}
              title={n.path}
              className={cn('flex h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left font-sans text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', on ? 'bg-accent text-accent-foreground' : 'hover:bg-surface-soft')}
            >
              <FileIcon kind={n.kind} />
              <span className="min-w-0 flex-1 truncate">{n.path.replace(/^\//, '')}</span>
              <StatusMark status={statuses.get(n.path)} />
            </button>
          </li>
        )
      })}
    </ul>
  )
  const names = [...branches.map((b) => b.name), ...(branches.some((b) => b.name === ref) ? [] : [ref])]
  // Something was saved since: the project's account of the Branch moved on from both the version shown and what it said then.
  const newer = !!view && !!head && head !== view.version.id && head !== view.head
  const note = 'px-3 py-2 font-sans text-sm text-muted-foreground'
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="grid h-0 min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-8 overflow-hidden sm:grid-cols-[14rem_minmax(0,1fr)] sm:grid-rows-[minmax(0,1fr)] lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12">
        <aside aria-label={t('Files')} className="flex min-h-0 flex-col gap-4 p-1 -m-1">
          <div className="flex min-w-0 items-center gap-1">
            <Select value={ref} onValueChange={setBranch}>
              <SelectTrigger aria-label={t('Branch')} className="min-w-0 rounded-full border-0 bg-muted pl-4 font-medium"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup>{names.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectGroup>
              </SelectContent>
            </Select>
            {newer && (
              <Button type="button" variant="ghost" size="sm" disabled={opening} onClick={() => void openNewest()} className="settle-in text-primary hover:text-primary">
                <ArrowsRotate data-icon="inline-start" aria-hidden="true" className={opening ? 'motion-safe:animate-spin' : undefined} />{t('Newer version')}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-1">
            <SearchField label={t('Find in opened folders')} value={query} onChange={setQuery} className="min-w-0 flex-1" />
            <ViewMenu
              label={t('Filter files')}
              narrowed={filter !== 'all'}
              parts={[{ label: t('Show'), value: filter, options: FILTERS, onChange: (value) => setFilter(value as FileFilter) }]}
              loading={opening}
              onRefresh={() => void openNewest()}
            />
          </div>
          {view && refused && <LoadError error={refused} what={ref} title={t('Could not open the newest version')} onRetry={() => void openNewest()} />}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {!view ? (
              refused ? <LoadError error={refused} what={t('this folder')} onRetry={() => void openNewest()} className="px-3 py-3" /> : (opening || !closed) && <p role="status" className={note}>{t('Reading…')}</p>
            ) : q ? (
              <>
                {matches.length > 0 && renderFlatList(matches, t('Matching files'))}
                {found.length > MATCHES && <p className={note}>{t('The first {n} are listed. Type more to find the rest.', { n: MATCHES })}</p>}
                {[...folders.values()].some((folder) => folder.next !== null)
                  ? <p className={note}>{t('Not every open folder was read to its end, so files may be missing here.')}</p>
                  : found.length === 0 && <p className={note}>{t('No file in the opened folders matches.')}</p>}
              </>
            ) : filter === 'changed' ? (
              !changes ? (
                <p className={note}>{t('{branch} is not compared with another Branch.', { branch: ref })}</p>
              ) : (
                <>
                  {changedEntries.length > 0 && renderFlatList(changedEntries, t('Changed files'))}
                  {changes.leftOut !== null && <p className={note}>{t('LayerFS left something out of this comparison: {reason}', { reason: changes.leftOut })}</p>}
                  {changes.next === null && changes.leftOut === null && changedEntries.length === 0 && <p className={note}>{t('No changed files against the base Commit.')}</p>}
                  <ReadOn list={changes} onMore={readChangesOn} again={changesAgain} className={cn('flex-wrap px-2', changes.error && '[&>button]:ml-4')}>{changes.items.length > 0 && <span className="shrink-0 tabular-nums">{t('{n} read so far', { n: changes.items.length })}</span>}</ReadOn>
                </>
              )
            ) : (
              <>
                {changes && <MarksMissing changes={changes} again={changesAgain} onMore={readChangesOn} />}
                <Tree path="/" depth={0} folders={folders} open={open} selected={active} onlyDirs={onlyDirs} focusPath={effectiveFocus} statuses={statuses} buttonRefs={buttonRefs} onFocusPath={setFocusPath} onToggle={toggleDir} onOpenFile={openFile} onNodeKeyDown={onNodeKeyDown} onReadOn={readFolderOn} />
              </>
            )}
          </div>
        </aside>
        <section className="flex min-h-0 min-w-0 flex-col">
          {view && active ? (
            <FileBody project={project} view={view} path={active} status={statusOfPath(active)} onOpenCommit={onOpenCommit}>
              <OpenFiles paths={tabs} active={active} onChoose={setActive} onClose={closeFile} />
            </FileBody>
          ) : (
            view && !active && <Empty icon={FileText} title={t('Open a file from the tree')} />
          )}
        </section>
      </div>
    </div>
  )
}

interface OpenFilesProps {
  paths: readonly string[]
  active: string
  onChoose: (path: string) => void
  onClose: (path: string) => void
}

/** The open files as tabs, the chosen one in the capsule that moves between them. */
function OpenFiles({ paths, active, onChoose, onClose }: OpenFilesProps) {
  const { t } = useI18n()
  const { container, indicator } = useIndicator<HTMLDivElement>()
  const settled = useRef(false)
  // However many are open, the chosen one's tab is in sight.
  useLayoutEffect(() => {
    const bar = container.current
    const tab = bar?.querySelector<HTMLElement>('[data-active="true"]')
    if (!bar || !tab) return
    const from = tab.offsetLeft
    const to = from + tab.offsetWidth
    const left = from < bar.scrollLeft ? from : to > bar.scrollLeft + bar.clientWidth ? Math.min(from, to - bar.clientWidth) : null
    if (left !== null) bar.scrollTo({ left, behavior: settled.current && !prefersReducedMotion() ? 'smooth' : 'instant' })
    settled.current = true
  }, [active, paths, container])
  const onKeyDown = (event: React.KeyboardEvent) => {
    const at = paths.indexOf(active)
    const to = event.key === 'ArrowRight' ? (at + 1) % paths.length : event.key === 'ArrowLeft' ? (at - 1 + paths.length) % paths.length : event.key === 'Home' ? 0 : event.key === 'End' ? paths.length - 1 : null
    if (to === null) return
    event.preventDefault()
    onChoose(paths[to])
    container.current?.querySelector<HTMLButtonElement>(`[data-path="${CSS.escape(paths[to])}"]`)?.focus()
  }
  return (
    <div ref={container} role="tablist" aria-label={t('Open files')} onKeyDown={onKeyDown} className="no-scrollbar relative isolate flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
      <span ref={indicator} aria-hidden="true" className="indicator -z-10 rounded-full bg-muted" />
      {paths.map((path) => {
        const name = path.slice(path.lastIndexOf('/') + 1)
        const on = path === active
        return (
          <div key={path} role="presentation" data-active={on} className="reveal-host relative flex shrink-0 rounded-full">
            <button
              type="button"
              role="tab"
              data-path={path}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              title={path}
              onClick={() => onChoose(path)}
              className={cn('h-9 rounded-full px-8 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              {name}
            </button>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={t('Close {path}', { path })} onClick={() => onClose(path)} className="reveal-action absolute inset-y-0 right-1 my-auto rounded-full text-muted-foreground"><X aria-hidden="true" /></Button>
          </div>
        )
      })}
    </div>
  )
}
