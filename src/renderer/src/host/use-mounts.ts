// What is mounted for a project right now. Listing its Sandboxes asks none of them: each is then
// asked once, by itself, what is mounted in it, and a Workspace for its changes where its row leaves
// them open. What was refused stays unknown, with the reason, until the reader asks again, and the
// other Sandboxes show meanwhile. Every answer is kept under the instance it was asked for.
import { useSyncExternalStore } from 'react'
import type { SandboxInfo, WorkspaceInfo } from '@shared/host-api'

import { asError, eachOf, onceAtATime } from '@/data/paged'
import { addressOf, canForce, type Changed, changedIn, isSameSandbox, isUnsaved, isUnsettled, needsStatus, refusedBy, sandboxKey, tellsMounts, unsavedOf, workspaceKey } from '@/data/workspaces'
import { host, HostError, uncertainError } from '@/host/client'

/** The Sandbox that was listed is not there any more; another may have its name by now. */
export class Gone extends Error {}

/** LayerFS's codes for a Sandbox or a mount that is not there. */
const ABSENT = new Set(['NotFound', 'NoSuchSandbox', 'NoSuchWorkspace', 'NotMounted'])
const isAbsent = (reason: unknown) => reason instanceof HostError && ABSENT.has(reason.code)
/** It is unmounted: only the cleanup after that failed. */
const isUnclean = (reason: unknown) => reason instanceof HostError && reason.code === 'WorkspaceUnmounted'

export interface SandboxState {
  /** The instance that was listed. */
  key: string
  listed: SandboxInfo
  /** What it said of itself when it was last asked; the list's row until then. Its state is `unknown` when it did not say. */
  sandbox: SandboxInfo
  /** What was mounted in it when it last said so; null while it never did. */
  mounts: readonly WorkspaceInfo[] | null
  reading: boolean
  /** Why it did not say when it was last asked. Stays while it is asked again. */
  error: Error | null
}

/** A mount that ended while the cleanup after it failed. */
interface Unclean {
  ws: WorkspaceInfo
  in: SandboxState
  /** Where it was among the mounts of its Sandbox. */
  place: number
  error: Error
  /** The reader put the reason away. */
  seen: boolean
}

export interface Mounts {
  /** Null until the project's Sandboxes were listed. */
  sandboxes: readonly SandboxState[] | null
  listing: boolean
  /** Why they could not be listed the last time. */
  error: Error | null
  /** What a Workspace's own status said, or why it did not, by the mount. */
  statuses: Readonly<Record<string, { data?: Record<string, unknown>; error?: Error }>>
  /** Mounts that were to end and did not, or not for certain, and why. */
  kept: Readonly<Record<string, Error>>
  /** Mounts that ended, and why something of them was left behind. Nothing is asked of them any more, listed or not. */
  unclean: Readonly<Record<string, Unclean>>
}

const NOTHING: Mounts = { sandboxes: null, listing: false, error: null, statuses: {}, kept: {}, unclean: {} }

const projects = new Map<string, Mounts>()
const listeners = new Set<() => void>()

/** Questions about a project, or about one of its Sandboxes, by number: only the newest has a say. */
const questions = new Map<string, number>()
const sameQuestion = (about: string) => { const now = questions.get(about); return () => questions.get(about) === now }
const newQuestion = (about: string) => { questions.set(about, (questions.get(about) ?? 0) + 1); return sameQuestion(about) }

function update(project: string, change: (now: Mounts) => Mounts) {
  const now = projects.get(project) ?? NOTHING
  const next = change(now)
  if (next === now) return
  projects.set(project, next)
  for (const listener of [...listeners]) listener()
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const mountsNow = (project: string): Mounts | undefined => projects.get(project)
export const useMounts = (project: string): Mounts | undefined => useSyncExternalStore(subscribe, () => mountsNow(project))

const isOpen = ({ state }: SandboxInfo) => state !== 'gone'

function refusalIn(sandbox: SandboxInfo): HostError | null {
  const why = refusedBy(sandbox)
  return why && new HostError(why.code, why.message, 409)
}

/** A Sandbox as a list has it: what is mounted in it only when the list says so. */
const listedState = (sandbox: SandboxInfo): SandboxState =>
  ({ key: sandboxKey(sandbox), listed: sandbox, sandbox, mounts: tellsMounts(sandbox) ? sandbox.workspaces : null, reading: false, error: refusalIn(sandbox) })

/** Nothing is mounted in it, and it said so itself. */
export const isEmpty = ({ sandbox, mounts, error }: SandboxState): boolean => mounts?.length === 0 && !error && !isUnsettled(sandbox)

/** It is being asked what is mounted in it, and never said so before. */
export const isFirstRead = ({ mounts, reading, error }: SandboxState): boolean => reading && !error && mounts === null

/** The Sandboxes in a project's own answer, which asks none of them, with what is mounted in each as it said when it was last asked. */
export const knownOf = (listed: readonly SandboxInfo[], asked: Mounts | undefined): SandboxState[] =>
  listed.filter(isOpen).map((sandbox) => {
    const state = asked?.sandboxes?.find((s) => s.key === sandboxKey(sandbox))
    return state ? { ...state, mounts: state.mounts?.filter((ws) => !asked?.unclean[workspaceKey(state.key, ws)]) ?? null } : listedState(sandbox)
  })

/** A mount as its line shows it: what is known of it, and what may be done to it now. */
export interface MountRow extends Changed {
  id: string
  ws: WorkspaceInfo
  in: SandboxState
  /** Something in it is not saved; null when that is not known. */
  dirty: boolean | null
  /** Why its status did not say so. */
  unread: Error | undefined
  /** Why it is still here after it was to be unmounted. */
  kept: Error | undefined
  /** Nobody knows whether it was unmounted: that comes before anything else is done to it. */
  unsure: boolean
  /** It is not mounted any more, and this is why something of it was left behind. */
  unclean: Error | undefined
  /** What its Sandbox does not answer for is not ended unseen. Forcing is offered only where LayerFS can, and only for changes that are known to be there. */
  may: { check: boolean; unmount: boolean; discard: boolean; dismiss: boolean }
}

/** One that ended: its Sandbox may list it still, and then it is the Sandbox that is asked again. */
const endedRow = (state: SandboxState, ws: WorkspaceInfo, unclean: Error, isListed: boolean): MountRow => ({
  id: workspaceKey(state.key, ws), ws, in: state, unsaved: null, pendingMerge: false, dirty: false, unread: undefined, kept: undefined, unsure: false, unclean,
  may: { check: isListed, unmount: false, discard: false, dismiss: !isListed && !state.reading },
})

function rowOf(state: SandboxState, ws: WorkspaceInfo, { statuses, kept, unclean }: Mounts): MountRow {
  const id = workspaceKey(state.key, ws)
  if (unclean[id]) return endedRow(state, ws, unclean[id].error, true)
  const [status, why] = [statuses[id], kept[id]]
  const { unsaved, pendingMerge } = changedIn(ws, status?.data)
  // LayerFS refuses so only what it found unsaved itself, whatever was counted before.
  const found = why instanceof HostError && why.code === 'Dirty' && isUnsaved(unsaved) !== true
  const dirty = found || isUnsaved(unsaved)
  const unsure = uncertainError(why)
  const named = addressOf(ws) !== null
  const unknown = !!status?.error && (dirty === null || pendingMerge === null)
  const unmount = named && !unsure && !state.error
  return {
    id, ws, in: state, unsaved: found ? null : unsaved, pendingMerge, dirty, unread: status?.error, kept: why, unsure, unclean: undefined,
    may: { check: named && (unsure || unknown), unmount, discard: unmount && (dirty === true || pendingMerge === true) && canForce(state.sandbox, ws), dismiss: false },
  }
}

/** Every mount, and in their places those that ended with something left behind, until the reader has seen why. */
export function rowsOf(mounts: Mounts): MountRow[] {
  const states = mounts.sandboxes ?? []
  const ended = Object.values(mounts.unclean).filter(({ seen }) => !seen).sort((a, b) => a.place - b.place)
  const rows = states.flatMap((state) => {
    const here = (state.mounts ?? []).map((ws) => rowOf(state, ws, mounts))
    for (const { in: of, ws, place, error } of ended) if (of.key === state.key && !here.some((row) => row.id === workspaceKey(of.key, ws))) here.splice(place, 0, endedRow(state, ws, error, false))
    return here
  })
  return [...rows, ...ended.filter(({ in: of }) => !states.some((state) => state.key === of.key)).map(({ in: of, ws, error }) => endedRow({ ...of, reading: false }, ws, error, false))]
}

/** The first one in the list, as soon as every Sandbox before it said what is mounted in it: which of them answers first does not matter. */
export function firstRow(mounts: Mounts): MountRow | undefined {
  const rows = rowsOf(mounts)
  for (const state of mounts.sandboxes ?? []) {
    if (isFirstRead(state)) return undefined
    const row = rows.find((row) => row.in.key === state.key)
    if (row) return row
  }
  return rows[0]
}

/** A mount that is listed and did not end. */
const find = (project: string, id: string): { in: SandboxState; ws: WorkspaceInfo } | null => {
  const now = mountsNow(project)
  if (now?.unclean[id]) return null
  for (const state of now?.sandboxes ?? []) for (const ws of state.mounts ?? []) if (workspaceKey(state.key, ws) === id) return { in: state, ws }
  return null
}

const keep = <T,>(of: Readonly<Record<string, T>>, which: (id: string) => boolean) => Object.fromEntries(Object.entries(of).filter(([id]) => which(id)))

/**
 * After what is mounted was read again: nothing stays of a mount that is gone. In the Sandboxes
 * that `told` of their mounts just now, a row is newer than the status read before it, and it is
 * seen what became of a mount that was to end, if that was so when they were `asked`. Without a
 * reference, one that is listed after such an end cannot be told from it, and counts as mounted.
 */
function settled(now: Mounts, told: readonly string[] = [], asked: Mounts = now): Mounts {
  const mounts = new Map((now.sandboxes ?? []).flatMap((s) => (s.mounts ?? []).map((ws) => [workspaceKey(s.key, ws), { ws, told: told.includes(s.key) }] as const)))
  return {
    ...now,
    statuses: keep(now.statuses, (id) => { const mount = mounts.get(id); return !!mount && !(mount.told && isUnsaved(unsavedOf({ ...mount.ws })) !== null) }),
    kept: keep(now.kept, (id) => { const mount = mounts.get(id); return !!mount && !(mount.told && now.kept[id] === asked.kept[id]) }),
    unclean: keep(now.unclean, (id) => { const mount = mounts.get(id); return !(mount?.told && !mount.ws.workspaceRef && now.unclean[id] === asked.unclean[id]) }),
  }
}

const NO_NAME = 'This Host gives no reference for this mount, and its handle cannot be sent in a request.'

/** Asks each Workspace of a Sandbox for the changes its row does not tell. */
async function askStatuses(project: string, key: string, current: () => boolean) {
  const mounts = mountsNow(project)?.sandboxes?.find((s) => s.key === key)?.mounts ?? []
  for (const ws of mounts.filter(needsStatus)) {
    if (!current()) return
    const id = workspaceKey(key, ws)
    if (!find(project, id)) continue
    const to = addressOf(ws)
    const said = to
      ? await host.workspaceStatus(to).then((data) => ({ data }), (reason: unknown) => ({ error: asError(reason) }))
      : isUnsaved(unsavedOf({ ...ws })) === null ? { error: new Error(NO_NAME) } : {}
    if (current() && find(project, id)) update(project, (now) => ({ ...now, statuses: { ...now.statuses, [id]: said } }))
  }
}

/** Asks one Sandbox what is mounted in it, and takes the answer only for the instance that was `listing`'s. */
async function askSandbox(project: string, key: string, listing: () => boolean) {
  const asked = mountsNow(project)
  const state = asked?.sandboxes?.find((s) => s.key === key)
  if (!state) return
  const { listed } = state
  const newest = newQuestion(`${project} ${key}`)
  const current = () => listing() && newest()
  const put = (change: Partial<SandboxState>, told: string[] = []) => update(project, (now) => settled({ ...now, sandboxes: now.sandboxes?.map((s) => (s.key === key ? { ...s, ...change } : s)) ?? null }, told, asked))
  put({ reading: true })
  try {
    const detail = await host.sandbox(listed.name)
    if (!current()) return
    if (!isSameSandbox(listed, detail, project)) throw new Gone(`Another Sandbox is called ${listed.name} by now.`)
    // It may tell its state and why it does not tell its mounts.
    if (!tellsMounts(detail)) return put({ sandbox: detail, reading: false, error: refusalIn(detail) ?? new Error('The Host did not say what is mounted in it.') })
    put({ sandbox: detail, mounts: detail.workspaces, reading: false, error: null }, [key])
  } catch (reason) {
    if (!current()) return
    const error = isAbsent(reason) ? new Gone(asError(reason).message) : asError(reason)
    // A name is free only once its Sandbox is closed: nothing in it is mounted then, and what its mounts were called may be another's.
    return put({ sandbox: { ...state.sandbox, state: 'unknown' }, reading: false, error, ...(error instanceof Gone && { mounts: null }) })
  }
  await askStatuses(project, key, current)
}

/** Lists the project's Sandboxes and asks each of them. What they said before stays until they say something else. */
export async function readMounts(project: string): Promise<void> {
  const current = newQuestion(project)
  const asked = mountsNow(project)
  update(project, (now) => ({ ...now, listing: true }))
  let listed: SandboxInfo[]
  try {
    listed = await host.projectSandboxes(project)
  } catch (reason) {
    if (current()) update(project, (now) => ({ ...now, listing: false, error: asError(reason) }))
    return
  }
  if (!current()) return
  update(project, (now) => settled({
    ...now,
    listing: false,
    error: null,
    sandboxes: listed.filter(isOpen).map((sandbox) => {
      const state = listedState(sandbox)
      const last = now.sandboxes?.find((s) => s.key === state.key)
      if (state.mounts || state.error) return { ...state, mounts: state.mounts ?? last?.mounts ?? null }
      return { ...state, ...last, listed: sandbox, reading: true }
    }),
  }, listed.filter(tellsMounts).map(sandboxKey), asked))
  await eachOf(mountsNow(project)?.sandboxes ?? [], ({ key, reading }) => (reading ? askSandbox : askStatuses)(project, key, current))
}

const opening = new Map<string, Promise<void>>()
/** The page was opened: it reads, unless it is at it already. */
export const openMounts = (project: string): Promise<void> => onceAtATime(opening, project, () => readMounts(project))

/** The reader asks a Sandbox again that did not say what is mounted in it. For one that is not there any more, the project lists those that are. */
export async function askAgain(project: string, key: string): Promise<void> {
  const state = mountsNow(project)?.sandboxes?.find((s) => s.key === key)
  if (!state || state.error instanceof Gone) return readMounts(project)
  await askSandbox(project, key, sameQuestion(project))
}

/** LayerFS said itself that it is not mounted any more: it leaves, and its Sandbox, no other, is asked what is left. Why the cleanup after it failed stays in its place. */
function ended(project: string, { in: state, ws }: { in: SandboxState; ws: WorkspaceInfo }, unclean: Error | null = null) {
  const { key } = state
  const id = workspaceKey(key, ws)
  const isOther = (one: WorkspaceInfo) => workspaceKey(key, one) !== id
  update(project, (now) => settled({
    ...now,
    sandboxes: now.sandboxes?.map((s) => (s.key === key ? { ...s, mounts: s.mounts?.filter(isOther) ?? null } : s)) ?? null,
    ...(unclean && { unclean: { ...now.unclean, [id]: { ws, in: state, place: (state.mounts ?? []).findIndex((one) => !isOther(one)), error: unclean, seen: false } } }),
  }))
  void askAgain(project, key)
}

/** The reader has seen what was left behind of a mount that ended. */
export const dismiss = (project: string, id: string): void => update(project, (now) => (now.unclean[id] ? { ...now, unclean: { ...now.unclean, [id]: { ...now.unclean[id], seen: true } } } : now))

/**
 * Ends one mount, by what names it and no other. It is sent once: refused, or without an answer, the
 * mount stays listed as it was, with the reason, and nothing stronger is tried. Not every failure is
 * a refusal: it may have ended before, or only the cleanup after it failed.
 */
export async function unmount(project: string, id: string, discard = false): Promise<void> {
  const found = find(project, id)
  if (!found) throw new Error('This mount is not there any more.')
  const to = addressOf(found.ws)
  if (!to) throw new Error(NO_NAME)
  try {
    await host.unmountWorkspace(to, discard)
  } catch (reason) {
    const error = asError(reason)
    if (isAbsent(error) || isUnclean(error)) ended(project, found, isUnclean(error) ? error : null)
    else update(project, (now) => ({ ...now, kept: { ...now.kept, [id]: error } }))
    throw error
  }
  ended(project, found)
}
