// What the pages read of saved versions: folders, files and comparisons. Each names the version
// it is read from, so everything on screen can come from the same one (see data/saved-reads.ts).
import type { CommitDiffFile, CommitDiffLine } from '@shared/connect-data'
import type { FsEntry } from '@shared/host-api'

import { type FileText, unreadText, withWindow } from '@/data/file-text'
import { onceAtATime, type Paged, type Unfinished, unread } from '@/data/paged'
import { type Resource, SavedReads } from '@/data/saved-reads'
import { host, HostError, onHostEvent, type VersionPage } from '@/host/client'
import { onReadable } from '@/host/start'

export const savedReads = new SavedReads()

/** What the reader asks for: the next page, also after one that failed; or as many as it takes until `enough`. */
export function readMore<List extends Unfinished<unknown>>(resource: Resource<List>, enough?: (list: List) => boolean) {
  const from = JSON.stringify(savedReads.get(resource).next)
  void savedReads.until(resource, enough ?? ((list) => JSON.stringify(list.next) !== from))
}

/** Refusals that say nothing about what was asked for: the Host was away, or an operation held the Store. */
export const passes = (error: Error) => !(error instanceof HostError) || [0, 502, 503].includes(error.status) || error.code === 'Busy'

/** A saved version of a Branch. */
export interface SavedVersion {
  branch: string
  id: string
}

// ---------- folders and files ----------

export type Folder = Paged<FsEntry, number | string>

export const folderOf = (project: string, { branch, id }: SavedVersion, path: string): Resource<Folder> => ({
  key: `folder:${project}:${id}:${path}`,
  start: unread(0),
  step: async (folder) => {
    const page = await host.list(project, branch, path, { pin: id, pos: folder.next || undefined })
    return { ...folder, items: [...folder.items, ...page.items], next: page.next ?? null }
  },
})

const looking = new Map<string, Promise<SavedVersion>>()

/** A Branch's newest saved version, as the first look at its files says: what is read after it is read from that one. */
export const newestVersion = (project: string, branch: string): Promise<SavedVersion> => onceAtATime(looking, `${project}:${branch}`, async () => {
  const page = await host.list(project, branch, '/')
  if (!page.at?.id) throw new Error(`LayerFS did not say which saved version of ${branch} it read.`)
  const version = { branch, id: page.at.id }
  const root = folderOf(project, version, '/')
  if (savedReads.get(root).next === root.start.next) savedReads.put(root, { ...root.start, items: page.items, next: page.next ?? null })
  return version
})

export const textOf = (project: string, { branch, id }: SavedVersion, path: string): Resource<FileText> => ({
  key: `text:${project}:${id}:${path}`,
  start: unreadText,
  step: async (file) => withWindow(file, await host.file(project, branch, path, { pin: id, line: file.next ?? undefined })),
})

// ---------- comparisons ----------

/** What a comparison says it left out, in its own words; null when it is whole. */
function leftOut(answer: Record<string, unknown>): string | null {
  for (const coverage of [answer.content_coverage, answer.coverage] as ({ complete?: boolean; status?: string; reason?: string; reasons?: string[] } | null | undefined)[]) {
    if (!coverage || (coverage.complete !== false && (coverage.status ?? 'complete') === 'complete')) continue
    return coverage.reason ?? (coverage.reasons?.length ? coverage.reasons.join(', ') : coverage.status ?? 'incomplete')
  }
  return null
}

interface QueryPlace {
  size: number
  page: number
  continuation?: string
}

/** Where a saved-file query goes on: its own token when it gives one, else the next page by number. */
const nextPlace = (answer: Record<string, unknown>, { size, page }: QueryPlace): QueryPlace | null =>
  typeof answer.continuation === 'string' && answer.continuation ? { size, page: page + 1, continuation: answer.continuation } : answer.has_more === true ? { size, page: page + 1 } : null

const pageOf = ({ size, page, continuation }: QueryPlace) => (continuation ? { size, continuation } : { size, page })

const rows = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]) : [])

export type ChangeKind = 'added' | 'removed' | 'modified'

const kindOf = (value: unknown): ChangeKind => {
  const word = String(value ?? 'modified').toLowerCase()
  return ['a', 'add', 'added'].includes(word) ? 'added' : ['d', 'delete', 'deleted', 'remove', 'removed'].includes(word) ? 'removed' : 'modified'
}

/** The same file, last written by someone else: nothing in it changed. */
const onlyAttribution = (changes: unknown) => {
  const { content, metadata, identity, attribution } = (changes ?? {}) as Record<string, unknown>
  return attribution === true && !content && !metadata && !identity
}

export interface Changes extends Paged<{ path: string; kind: ChangeKind }, QueryPlace> {
  /** What LayerFS left out of the comparison, in its words. */
  leftOut: string | null
}

/** Page sizes of the list of changed files. Going on to a smaller one is the reader's choice. */
const SIZES = [1000, 200, 50]

/** The files that differ between two saved versions: what `to` has of them, against `from`. */
export const changesOf = (project: string, from: SavedVersion, to: SavedVersion): Resource<Changes> => ({
  key: `changes:${project}:${from.id}:${to.id}`,
  start: { ...unread({ size: SIZES[0], page: 1 }), leftOut: null },
  step: async (list) => {
    const place = list.next!
    const answer = await host.fileQuery(project, { kind: 'branch-diff', branch: to.branch, rightBranch: from.branch, path: '/', left: from.id, pin: to.id, ...pageOf(place) })
    const known = new Set(list.items.map((file) => file.path))
    const items = rows(answer.items).flatMap((item) => {
      const name = item.path ?? item.file ?? item.name
      if (typeof name !== 'string' || !name || onlyAttribution(item.changes)) return []
      const path = name.startsWith('/') ? name : `/${name}`
      return known.has(path) ? [] : [{ path, kind: kindOf(item.kind ?? item.status ?? item.type) }]
    })
    return { ...list, items: [...list.items, ...items], next: nextPlace(answer, place), leftOut: leftOut(answer) ?? list.leftOut }
  },
})

/** The next smaller page, after LayerFS said that its answer cannot hold one this big; null when that is not why it stopped. */
const smallerPage = ({ next, error }: Changes): number | null =>
  (error instanceof HostError && error.code === 'Capacity' && next && SIZES.find((size) => size < next.size)) || null

export const tooBig = (list: Changes): boolean => smallerPage(list) !== null

/**
 * The reader's answer to a page that was too big: the same two versions compared again from the
 * first page, in smaller ones. Neither a page number nor a continuation holds for another size.
 * What was read stays, and the pages that bring it again add nothing.
 */
export function readSmaller(resource: Resource<Changes>, enough: (list: Changes) => boolean) {
  const list = savedReads.get(resource)
  const size = smallerPage(list)
  if (size === null) throw new Error('There is no smaller page to read.')
  savedReads.put(resource, { ...list, next: { size, page: 1 }, error: null, leftOut: null })
  readMore(resource, enough)
}

/** One file's lines on two sides. */
export interface FileDiff extends Paged<CommitDiffLine, QueryPlace> {
  kind: string
  /** Why lines are missing, in LayerFS's word. */
  omitted: string | null
}

export const fileDiffOf = (project: string, from: SavedVersion, to: SavedVersion, path: string): Resource<FileDiff> => ({
  key: `file-diff:${project}:${from.id}:${to.id}:${path}`,
  start: { ...unread({ size: 200, page: 1 }), kind: 'Modified', omitted: null },
  step: async (diff) => {
    const answer = await host.fileQuery(project, { kind: 'compare', branch: to.branch, path, pin: to.id, left: from.id, rightBranch: from.branch, ...pageOf(diff.next!) })
    const number = (value: unknown) => (typeof value === 'number' ? value : null)
    const lines = rows(answer.rows).map((row): CommitDiffLine => ({ op: row.op === '+' || row.op === '-' ? row.op : ' ', text: String(row.text ?? ''), left: number(row.left_line), right: number(row.right_line) }))
    return {
      ...diff,
      items: [...diff.items, ...lines],
      next: nextPlace(answer, diff.next!),
      kind: typeof answer.change_kind === 'string' ? answer.change_kind : diff.kind,
      omitted: (typeof answer.omission_reason === 'string' && answer.omission_reason) || leftOut(answer) || diff.omitted,
    }
  },
})

/** The newest version that changed a file, and the one it changed it from; it may take LayerFS a few scans to find. */
export interface LastChange extends Unfinished<{ continuation: string | null }> {
  id: string | null
  before: SavedVersion | null
  scans: number
}

const asBranch = (value: unknown, otherwise: string) => (typeof value === 'string' && value ? value : otherwise)

export const lastChangeOf = (project: string, { branch, id }: SavedVersion, path: string): Resource<LastChange> => ({
  key: `last-change:${project}:${id}:${path}`,
  start: { id: null, before: null, scans: 0, next: { continuation: null }, reading: false, error: null },
  step: async (last) => {
    const answer = await host.fileQuery(project, { kind: 'revisions', branch, path, size: 1, pin: id, continuation: last.next?.continuation })
    const scans = last.scans + 1
    const [found] = rows(answer.items)
    // A scan that found nothing and has more to look at is not an answer yet.
    if (!found) return { ...last, scans, next: typeof answer.continuation === 'string' && answer.continuation ? { continuation: answer.continuation } : null }
    const ref = (found.ref ?? found.commit ?? found) as { id?: unknown }
    const before = (typeof found.compared_to === 'string' ? { id: found.compared_to } : found.compared_to ?? {}) as { id?: unknown; branch?: unknown }
    return {
      ...last,
      scans,
      next: null,
      id: typeof ref.id === 'string' ? ref.id : typeof found.commit_id === 'string' ? found.commit_id : null,
      before: typeof before.id === 'string' && before.id ? { id: before.id, branch: asBranch(before.branch, branch) } : null,
    }
  },
})

// ---------- a version against the one before it ----------

interface DiffPlace {
  cursor: string | null
  /** The version compared with: null on the first page, when LayerFS finds it; every later page names it. */
  from: string | null
}

export interface VersionDiff extends Paged<CommitDiffFile, DiffPlace> {
  /** The version it is compared with; null when there is none before it, undefined until LayerFS said. */
  from: string | null | undefined
  /** There is more, and LayerFS gave no place to read on from. */
  cutShort: boolean
}

export const isLayerId = (id: string) => id.startsWith('32')

/** LayerFS cannot make this comparison at all, whatever version is asked for; anything else it refuses is about this one. */
export const cannotCompare = (error: Error): boolean =>
  error instanceof HostError && (['Unsupported', 'CliIncompatible', 'UnknownMethod'].includes(error.code) || /takes two saved Commits/i.test(error.message))

/** Once LayerFS said that it does not compare versions of main, asking about the next one would only fail again. */
let layersRefused: Error | null = null
let watching = false
function refuseLayers(error: Error) {
  // Another LayerFS may answer once the Host is back.
  const forget = () => { layersRefused = null }
  if (!watching) { onHostEvent(() => {}, forget); onReadable(forget) }
  watching = true
  layersRefused = error
}

async function diffPage(project: string, { branch, id }: SavedVersion, place: DiffPlace) {
  if (!isLayerId(id)) return host.commitDiff(project, branch, id, place)
  if (layersRefused) throw layersRefused
  try {
    return await host.commitDiff(project, branch, id, place)
  } catch (error) {
    if (error instanceof Error && cannotCompare(error)) refuseLayers(error)
    throw error
  }
}

/** What a version changed: its files with their lines, against the version before it. */
export const versionDiffOf = (project: string, version: SavedVersion): Resource<VersionDiff> => ({
  key: `diff:${project}:${version.id}`,
  start: { ...unread({ cursor: null, from: null }), from: undefined, cutShort: false },
  step: async (diff) => {
    const page = await diffPage(project, version, diff.next!)
    const known = new Set(diff.items.map((file) => file.path))
    return {
      ...diff,
      items: [...diff.items, ...page.items.filter((file) => !known.has(file.path))],
      from: page.from,
      next: page.nextCursor === null ? null : { cursor: page.nextCursor, from: page.from },
      cutShort: page.hasMore && page.nextCursor === null,
    }
  },
})

export interface ChangedPaths extends Paged<{ path: string; kind: string }, DiffPlace> {
  from: string | null | undefined
}

function withPaths(list: ChangedPaths, page: VersionPage): ChangedPaths {
  const from = page.from ?? list.next?.from ?? page.item?.parent ?? page.item?.base ?? null
  return { ...list, items: [...list.items, ...(page.changes ?? [])], from, next: page.nextChanges ? { cursor: page.nextChanges, from } : null }
}

/** Only the names of the files a version changed: far less to read than their lines. */
export const changedPathsOf = (project: string, { branch, id }: SavedVersion): Resource<ChangedPaths> => ({
  key: `paths:${project}:${id}`,
  start: { ...unread({ cursor: null, from: null }), from: undefined },
  step: async (list) => withPaths(list, await host.version(project, branch, id, list.next!)),
})

/** One version by its id. The names that came with it are kept as the start of that list. */
export async function versionById(project: string, version: SavedVersion): Promise<VersionPage> {
  const page = await host.version(project, version.branch, version.id)
  const paths = changedPathsOf(project, version)
  savedReads.put(paths, withPaths(paths.start, page))
  return page
}
