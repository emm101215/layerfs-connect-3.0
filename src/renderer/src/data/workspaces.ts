// What a project's Sandboxes, and the Workspaces mounted in them, say of themselves. Names and drive
// letters are used again, so each is known by the instance it is; and what was not read, or was
// refused, is unknown: not empty, not saved, and nothing to be forced.
import type { SandboxInfo, WorkspaceInfo } from '@shared/host-api'

import { type Exact, exactOf } from '@/data/exact'

// ---------- which one it is ----------

const parts = (...values: readonly unknown[]) => JSON.stringify(values.map((value) => value ?? null))

/** A Sandbox, by the instance that was listed. */
export const sandboxKey = ({ name, created, runtimeId }: SandboxInfo): string => parts(name, created, runtimeId)

/** What LayerFS calls a Workspace: `<sandbox>:<name>`, or its path for one without a name. */
export const handleOf = (ws: WorkspaceInfo): string => ws.ws || ws.workspace || ws.name || ws.branch

/** A mount, by its own reference; a Host that gives none leaves what it was mounted as and from. */
export const workspaceKey = (sandbox: string, ws: WorkspaceInfo): string =>
  ws.workspaceRef ? parts(sandbox, 'ref', ws.workspaceRef) : parts(sandbox, handleOf(ws), ws.branch, ws.path, ws.base, ws.baseLayer)

/** What only one of the two answers says tells nothing; a time may come as an object (`data/exact.ts`). */
const agree = (a: unknown, b: unknown) => a === null || a === undefined || b === null || b === undefined || parts(a) === parts(b)

/** `detail` is of the Sandbox that was listed: not one that took its name since, nor another project's. */
export const isSameSandbox = (listed: SandboxInfo, detail: SandboxInfo, project: string): boolean =>
  detail.name === listed.name && agree(detail.project, listed.project ?? project) && agree(detail.created, listed.created) && agree(detail.runtimeId, listed.runtimeId)

/** The bridge lets no backslash or control character through, and a drive letter is not a name. */
const IN_PATH = /^[^\u0000-\u001f\u007f\\]+$/
const DRIVE = /(^|:)[A-Za-z]:/

/**
 * What a request about this very mount names it by; null when it cannot be named in one. With a
 * reference it is only ever that: by now its handle may be another mount's.
 */
export function addressOf(ws: WorkspaceInfo): string | null {
  if (ws.workspaceRef) return IN_PATH.test(ws.workspaceRef) ? ws.workspaceRef : null
  const handle = ws.ws || ws.workspace
  return handle && IN_PATH.test(handle) && !DRIVE.test(handle) ? handle : null
}

/** What a link names it by: its own reference where it has one. */
export const referenceOf = (ws: WorkspaceInfo): string => ws.workspaceRef || handleOf(ws)

/** Those that go by a name, looked for from the one that tells them apart best to the one that tells them apart least. More than one is no answer. */
export function mountsCalled<Mount>(mounts: readonly Mount[], name: string, of: (mount: Mount) => WorkspaceInfo): Mount[] {
  for (const by of [(ws: WorkspaceInfo) => ws.workspaceRef, handleOf, (ws: WorkspaceInfo) => ws.path, (ws: WorkspaceInfo) => ws.name]) {
    const found = mounts.filter((mount) => by(of(mount)) === name)
    if (found.length > 0) return found
  }
  return []
}

// ---------- what is mounted in a Sandbox ----------

/** An operation on it was started and nobody knows how it ended: something may be mounted that it does not list. */
export const isUnsettled = ({ state, op }: SandboxInfo): boolean => state === 'unresolved' || op?.uncertain === true

/** Why LayerFS could not tell what is mounted in it; null when it was not asked, or told. */
export const refusedBy = ({ refusal, downReason }: SandboxInfo): { code: string; message: string } | null =>
  refusal ? { code: refusal.code, message: refusal.message } : downReason ? { code: 'Unavailable', message: downReason } : null

/** The answer tells what is mounted in it, if only that nothing is. */
export const tellsMounts = (sandbox: SandboxInfo): boolean => !refusedBy(sandbox) && sandbox.unread !== true && Array.isArray(sandbox.workspaces)

// ---------- what is not saved ----------

/** Files written to, and names that came, went or moved; null for a count that was not said. */
export interface Unsaved {
  inodes: bigint | null
  entries: bigint | null
  /** Both together, where only that was said. */
  all?: bigint
}

type Answer = Readonly<Record<string, unknown>>
const isAnswer = (value: unknown): value is Answer => typeof value === 'object' && value !== null && !Array.isArray(value)

function count(value: unknown): bigint | null {
  const exact = exactOf(value as Exact | null | undefined)
  return exact !== null && exact >= 0n ? exact : null
}

const together = (all: bigint | null): Unsaved | null => (all === null ? null : { inodes: null, entries: null, all })

const counted = (counts: unknown): Unsaved | null => {
  if (!isAnswer(counts)) return together(count(counts))
  const unsaved = { inodes: count(counts.inodes ?? counts.inode_count), entries: count(counts.entries ?? counts.entry_count) }
  return unsaved.inodes === null && unsaved.entries === null ? null : unsaved
}

/** LayerFS's own list of changes. One that was cut short and holds nothing says nothing. */
const listed = ({ changes, changes_count, partial }: Answer): Unsaved | null => {
  if (!Array.isArray(changes)) return null
  const all = count(changes_count) ?? BigInt(changes.length)
  return all === 0n && partial === true ? null : together(all)
}

/** The counts in a Workspace's row or in its status, in any of the shapes they come in; null when there are none. Where two do not agree, the one with something to lose counts. */
export function unsavedOf(answer: Answer | null | undefined): Unsaved | null {
  if (!answer) return null
  const said = [counted(answer.overlay), counted(answer.dirty), listed(answer)].filter((unsaved) => unsaved !== null)
  return said.find((unsaved) => isUnsaved(unsaved)) ?? said[0] ?? null
}

/** Something is not saved as soon as one count says so; nothing is, only when both do. Null when that is not known. */
export function isUnsaved(unsaved: Unsaved | null): boolean | null {
  if (!unsaved) return null
  const { inodes, entries, all } = unsaved
  return [inodes, entries, all].some((n) => n != null && n > 0n) ? true : all === 0n || (inodes === 0n && entries === 0n) ? false : null
}

const flag = (...values: readonly unknown[]) => values.find((value): value is boolean => typeof value === 'boolean') ?? null

/** A merge waits in it; null when that was not said. */
export const pendingMergeOf = (answer: Answer | null | undefined): boolean | null => {
  const overlay = isAnswer(answer?.overlay) ? answer.overlay : {}
  return flag(overlay.pending_merge, overlay.pendingMerge, answer?.pendingMerge, answer?.pending_merge)
}

export interface Changed {
  unsaved: Unsaved | null
  pendingMerge: boolean | null
}

/** What a Workspace holds that no version does, by its row and by its status, which was read after it. */
export function changedIn(ws: WorkspaceInfo, status?: Answer | null): Changed {
  if (ws.readOnly) return { unsaved: { inodes: 0n, entries: 0n }, pendingMerge: false }
  const [row, later] = [unsavedOf(ws as unknown as Answer), unsavedOf(status)]
  return {
    // One that leaves a count open is completed from the row.
    unsaved: later && isUnsaved(later) === null ? { inodes: later.inodes ?? row?.inodes ?? null, entries: later.entries ?? row?.entries ?? null } : later ?? row,
    pendingMerge: pendingMergeOf(status) ?? pendingMergeOf(ws as unknown as Answer),
  }
}

/** Its row leaves something open. One that reads as saved is asked too: writes may still be on their way to LayerFS. */
export function needsStatus(ws: WorkspaceInfo): boolean {
  const { unsaved, pendingMerge } = changedIn(ws)
  return !ws.readOnly && !(isUnsaved(unsaved) === true && pendingMerge !== null)
}

/** The version it was mounted at, or saved last. Not the digest of its content, and not where its Branch is by now. */
export const mountedAt = (ws: WorkspaceInfo): string | null => ws.base || ws.baseLayer || null

// ---------- what may be done to it ----------

/** Mounts LayerFS can end by force, dropping what is not saved. WinFsp is not one of them, and one that is not named may be that. */
const FORCEFUL = new Set(['fuse', 'nfs'])

/** Discarding, and closing by force, are offered only where LayerFS can do them and knows what it would end. */
export const canForce = (sandbox: SandboxInfo, ws?: WorkspaceInfo): boolean => FORCEFUL.has(ws?.route ?? sandbox.route ?? '') && !isUnsettled(sandbox)
