// A project's history as far as it was read: for each Branch one unbroken line of its versions,
// from the newest down. It is kept while the window is open. Reading it again puts what was saved
// since on top; older versions come a page at a time, when the reader gets there. A Branch that was
// refused keeps what was read of it, and is asked for again only when the reader says so.
import { useSyncExternalStore } from 'react'
import type { BranchInfo, CommitInfo, ProjectState } from '@shared/host-api'

import { buildForkTree, type ForkTree } from '@/data/forks'
import { toMs } from '@/data/format'
import { joinLines, type Line, olderThan, unreadLine, type Version, withOlder } from '@/data/history-lines'
import { asError, eachOf } from '@/data/paged'
import { type HistoryPage, host, HostError } from '@/host/client'
import { isLayerId, passes, versionById } from '@/host/saved-files'

export interface ProjectHistory {
  state: ProjectState
  lines: Readonly<Record<string, Line>>
  /** Each Branch's newest version, by the project's account, when it was last asked for. */
  heads: Readonly<Record<string, string | null>>
  /** Versions read by their id, which no line has come down to yet. */
  found: readonly Version[]
  /** Branches whose newest versions were refused, and why. What was read of them before is still here. */
  refused: Readonly<Record<string, Error>>
  /** Only main's newest versions are known yet. */
  opening: boolean
}

/** Pages read to meet what was read before, so the reader keeps their place; past these a line starts over. */
const CATCH_UP = 5
/** Pages read at once to reach a version that is wanted. */
const REACH = 10

const histories = new Map<string, ProjectHistory>()
const listeners = new Set<() => void>()
/** A project's readings, by number as they start. One that took longer does not put back what a later one brought. */
interface Readings {
  started: number
  /** The one that gave the project's state, and the one that gave each line. */
  state: number
  lines: Map<string, number>
  /** The Branches being asked for, each with the newest version it is asked for. */
  asking: Map<string, string | null>
}
const readings = new Map<string, Readings>()

function update(project: string, change: (now: ProjectHistory | undefined) => ProjectHistory | undefined) {
  const now = histories.get(project)
  const next = change(now)
  if (!next || (now && same(now, next))) return
  histories.set(project, next)
  for (const listener of [...listeners]) listener()
}

/** Nothing in it is new: what was drawn from it can stay. */
function same(a: ProjectHistory, b: ProjectHistory): boolean {
  if (a === b) return true
  const names = Object.keys(b.lines)
  const reasons = ({ refused }: ProjectHistory) => JSON.stringify(Object.entries(refused).map(([name, error]) => [name, error.message]))
  return a.opening === b.opening && a.found.length === b.found.length && names.length === Object.keys(a.lines).length && names.every((name) => a.lines[name] === b.lines[name])
    && reasons(a) === reasons(b) && JSON.stringify([a.state, a.heads]) === JSON.stringify([b.state, b.heads])
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const historyNow = (project: string): ProjectHistory | undefined => histories.get(project)
export const useProjectHistory = (project: string): ProjectHistory | undefined => useSyncExternalStore(subscribe, () => historyNow(project))

const pageOf = ({ items = [], head = null, next = null }: HistoryPage) => ({ items, head, next })

/** A Branch's newest versions, down to what `before` holds of it. */
async function newestLine(project: string, branch: string, before?: Line): Promise<Line> {
  let line = withOlder(unreadLine(), pageOf(await host.history(project, branch)))
  for (let page = 0; before && page < CATCH_UP; page++) {
    const joined = joinLines(line, before)
    if (joined) return joined
    line = withOlder(line, pageOf(await host.history(project, branch, line.next!)))
  }
  return line
}

/** The whole Store or its Host does not answer: asking for one Branch at a time would meet the same. */
const forAll = (error: Error) => passes(error) || (error instanceof HostError && ['Unresolved', 'CliIncompatible', 'Unsupported'].includes(error.code))

/** What these Branches hold, each with its versions or the reason there are none. Each is asked for by itself, and once: one that is refused takes no other with it. */
async function readLines(project: string, branches: readonly Pick<BranchInfo, 'name' | 'head' | 'forkedFrom'>[], before?: ProjectHistory): Promise<Map<string, Line | Error>> {
  const out = new Map<string, Line | Error>()
  const lists: Record<string, CommitInfo[]> = {}
  let closed: Error | null = null
  await eachOf(branches, async ({ name }) => {
    // The ones after it would be refused the same way.
    if (closed) return void out.set(name, closed)
    const was = before?.refused[name]
    try {
      // main is read a page at a time. So is a Branch that was too much to answer at once: what can be read of it is.
      if (name === 'main' || (was instanceof HostError && was.code === 'Capacity')) out.set(name, await newestLine(project, name, before?.lines[name]))
      else Object.assign(lists, await host.branchCommits(project, [name]))
    } catch (reason) {
      const error = asError(reason)
      if (forAll(error)) closed = error
      out.set(name, error)
    }
  })
  const owner = new Map(Object.entries(lists).flatMap(([name, commits]) => commits.map((c) => [c.id, name] as const)))
  for (const { name, head, forkedFrom } of branches) {
    const items = lists[name]
    if (!items) continue
    const at = olderThan(items, forkedFrom, (id) => isLayerId(id) || (owner.get(id) ?? name) !== name)
    out.set(name, { ...unreadLine(), items, next: at === null ? null : { head, at } })
  }
  return out
}

/** A Branch's newest versions are to be read: none were yet, or the project names another one by now. After a refusal that is for the reader to say. */
const isDue = (name: string, head: string | null, before: ProjectHistory | undefined, asked: boolean): boolean =>
  before?.refused[name] ? asked : !before?.lines[name] || head === null || before.heads[name] !== head

/**
 * Reads what was saved since the last time, by the project's account in `given`. It runs each time
 * the project was read again, so it asks for nothing that did not change or is on its way, and
 * never again for a Branch that was refused; `asked` says that the reader wants those too.
 */
export async function refreshHistory(project: string, given?: ProjectState, asked = false): Promise<void> {
  const reading = readings.get(project) ?? { started: 0, state: 0, lines: new Map(), asking: new Map() }
  readings.set(project, reading)
  const mine = ++reading.started
  const state = given ?? (await host.project(project))
  const before = histories.get(project)
  /** Its Branches were refused, not gone. */
  const closed = !!state.project.refusal && state.branches.length === 0
  const main = state.branches.find((b) => b.name === 'main') ?? { name: 'main', head: null, forkedFrom: null }
  const due = closed ? [] : [main, ...state.branches.filter((b) => b !== main)].filter(({ name, head }) => isDue(name, head, before, asked) && reading.asking.get(name) !== head)
  for (const { name, head } of due) reading.asking.set(name, head)
  const read = await readLines(project, due, before)
  for (const { name, head } of due) if (reading.asking.get(name) === head) reading.asking.delete(name)

  update(project, (now) => {
    // Nothing is known of it yet, and the reading before this one is still to come.
    if (!now && !closed && due.length === 0) return now
    const last = mine > reading.state
    if (last) reading.state = mine
    const account = now && !last ? now.state : closed ? { ...state, branches: now?.state.branches ?? [], layers: now?.state.layers ?? [] } : state
    const lines: Record<string, Line> = {}
    const heads: Record<string, string | null> = { ...now?.heads }
    const refused: Record<string, Error> = {}
    for (const name of new Set(['main', ...account.branches.map((b) => b.name)])) {
      const old = now?.lines[name]
      const branch = due.find((b) => b.name === name)
      const told = branch && (reading.lines.get(name) ?? 0) < mine
      const fresh = told ? read.get(name) : undefined
      if (told) {
        reading.lines.set(name, mine)
        heads[name] = branch.head
      } else if (now?.refused[name]) refused[name] = now.refused[name]
      if (fresh instanceof Error) {
        refused[name] = fresh
        const had = old && old.next?.at !== null
        // Of main the project itself names the newest version.
        lines[name] = had ? old : { ...unreadLine(), items: name === 'main' ? state.layers.map((l): CommitInfo => ({ ...l, branch: 'main', savedKind: 'layer', parent: null })) : [], error: fresh }
      } else lines[name] = fresh ? (old && joinLines(fresh, old)) ?? fresh : old ?? unreadLine()
    }
    const reached = new Set(Object.values(lines).flatMap((line) => line.items.map((c) => c.id)))
    return { state: account, lines, heads, refused, found: (now?.found ?? []).filter((v) => !reached.has(v.id)), opening: (now?.opening ?? true) && reading.asking.size > 0 }
  })
}

const without = (refused: ProjectHistory['refused'], name: string) => Object.fromEntries(Object.entries(refused).filter(([other]) => other !== name))

/** What another page read of a project opens its history at once. */
export function beginHistory(project: string, state: ProjectState, main: HistoryPage) {
  const line = withOlder(unreadLine(), pageOf(main))
  update(project, (now) => ({
    state, found: [], opening: true, ...now,
    lines: { ...now?.lines, main: (now?.lines.main && joinLines(line, now.lines.main)) ?? line },
    heads: { ...now?.heads, main: state.branches.find((b) => b.name === 'main')?.head ?? null },
    refused: without(now?.refused ?? {}, 'main'),
  }))
}

/** Reads the versions under those a Branch's line holds: a page, or as many as it takes to reach `wanted`. */
export async function readOlder(project: string, branch: string, wanted?: string): Promise<void> {
  const lineNow = () => histories.get(project)?.lines[branch]
  const change = (line: Line) => update(project, (now) => now && { ...now, lines: { ...now.lines, [branch]: line } })
  for (let page = 0; page < (wanted ? REACH : 1); page++) {
    const line = lineNow()
    if (!line?.next || line.reading) return
    const place = line.next
    change({ ...line, reading: true, error: null })
    const answer = await host.history(project, branch, place).then(pageOf, asError)
    const now = lineNow()
    // Newer versions may have come on top meanwhile; if the line was started over, this page is not its next.
    if (!now || now.next?.at !== place.at) return
    if (answer instanceof Error) return change({ ...now, reading: false, error: answer })
    if (answer.next !== null && answer.next === place.at) return change({ ...now, reading: false, error: new Error('The next page starts where this one did.') })
    const longer = { ...withOlder(now, answer), reading: false }
    change(longer)
    // The first page of a Branch that was refused before.
    if (place.at === null) update(project, (now) => now && { ...now, refused: without(now.refused, branch) })
    if (!wanted || longer.items.some((c) => c.id === wanted)) return
  }
}

/** Reads one version by its id, wherever it lies under those that were read. */
export async function findVersion(project: string, branch: string, id: string): Promise<boolean> {
  const page = await versionById(project, { branch, id })
  const { item } = page
  if (!item) return false
  const version: Version = { ...item, branch: item.branch || branch, changes: page.changes ?? [], moreChanges: !!page.nextChanges }
  update(project, (now) => now && { ...now, found: [...now.found.filter((v) => v.id !== id), version] })
  return true
}

const isLayer = (v: Version) => v.savedKind === 'layer' || v.ref?.kind === 'Layer' || isLayerId(v.id)

/** The lines as one tree, with what was found by id under the line it belongs to. */
export function treeOf({ state, lines, found }: ProjectHistory): ForkTree {
  const commits: Record<string, readonly Version[]> = {}
  const unread = new Map<string, string | null>()
  let layers: Version[] = []
  for (const [name, line] of Object.entries(lines)) {
    const below = found.filter((v) => (isLayer(v) || !lines[v.branch] ? 'main' : v.branch) === name && !line.items.some((c) => c.id === v.id))
    const versions = [...line.items, ...below.sort((a, b) => (toMs(b.at) ?? 0) - (toMs(a.at) ?? 0))]
    if (line.next !== null) unread.set(name, line.items.at(-1)?.id ?? null)
    commits[name] = versions.filter((v) => !isLayer(v))
    if (name === 'main') layers = versions.filter(isLayer)
  }
  return buildForkTree({ ...state, layers: layers.map(({ id, message, at, parent, sourceBranch }) => ({ id, message, at, parent, from: sourceBranch ?? null })) }, commits, unread)
}
