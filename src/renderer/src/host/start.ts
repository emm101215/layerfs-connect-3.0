// What comes before anything is read: a Host that answers, and a home in it.
//
// While the Host is away nothing is sent to it, not even by a poll, and only the reader has it
// started again. The home is what it is asked for first: until it said that there is one, reads
// wait, and of one that is empty nothing is read at all. It is initialized when the reader says so,
// and that is sent once: if the answer is lost, all that goes out after it is the question how
// things stand. Once something can be read that could not be before, what is on screen is read
// again, and nothing else: no change that was asked for earlier is ever sent then.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { HostBridgeState } from '@shared/connect-bridge'

import { type Home, homeIn, type Why } from '@/data/home'
import { asError } from '@/data/paged'
import { holdRequests, host, HostError, onEmptyHome, onHostBridgeState, restartHostBridge, uncertainError } from '@/host/client'

/** A home with nothing in it yet. */
export interface EmptyHome {
  /** What Workspaces are going to be mounted with. */
  kernel: string | null
  /** Why it cannot be initialized here; null when it can. */
  blocked: Why | null
  busy: 'initializing' | 'looking' | null
  /** Why the last try failed; `unsure` when it may have worked all the same. */
  failed: { error: Error; unsure: boolean } | null
  /** It was initialized just now, and can be read. */
  made: boolean
}

export interface Start {
  /** Nothing can be asked of the Host: it is offline, or being started again. */
  away: boolean
  restarting: boolean
  /** It was to be started again, and was not. */
  failed: boolean
  /** It comes back by itself. */
  reconnecting: boolean
  /** Why it is away, in the bridge's words. */
  reason: string | null
  /** Whether there is a home to read; an empty one is described. */
  home: 'asking' | 'open' | EmptyHome
}

let start: Start = { away: false, restarting: false, failed: false, reconnecting: false, reason: null, home: 'asking' }
const listeners = new Set<() => void>()
function put(change: Partial<Start>) {
  start = { ...start, ...change }
  for (const listener of [...listeners]) listener()
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const startNow = (): Start => start
export const useStart = (): Start => useSyncExternalStore(subscribe, startNow)

const readers = new Set<() => void>()
/** Calls `listener` each time something can be read that could not be before: the Host is back, or has a home now. */
export function onReadable(listener: () => void): () => void {
  readers.add(listener)
  return () => { readers.delete(listener) }
}
/** The same for what is on screen. */
export function useReadable(listener: () => void) {
  const latest = useRef(listener)
  latest.current = listener
  useEffect(() => onReadable(() => latest.current()), [])
}

// ---------- the home ----------

/** The home that is empty so far, if it is. */
const emptyNow = (): EmptyHome | null => (typeof start.home === 'object' && !start.home.made ? start.home : null)
const putEmpty = (change: Partial<EmptyHome>) => { const home = emptyNow(); if (home) put({ home: { ...home, ...change } }) }
const asFound = ({ kernel, blocked }: Exclude<Home, { ready: true }>): EmptyHome => ({ kernel, blocked, busy: null, failed: null, made: false })

/** Reads wait here while it is not known whether there is a home, and are turned away when it is empty. */
let door: { open: () => void; refuse: (why: Error) => void } | null = null
function shut() {
  if (door) return
  let open!: () => void
  let refuse!: (why: Error) => void
  const known = new Promise<void>((yes, no) => { open = yes; refuse = no })
  // Nobody may be waiting.
  known.catch(() => {})
  holdRequests(known)
  door = { open, refuse }
}
function unshut() {
  const at = door
  door = null
  if (emptyNow()) return at?.refuse(new HostError('HomeUninitialized', 'The LayerFS home is not initialized yet.', 409))
  holdRequests(null)
  at?.open()
}

/** How the home stands. Where the Host does not say why it cannot be initialized, LayerFS is asked how it is. */
async function ask(): Promise<Home> {
  const home = homeIn(await host.capabilities(), window.connect.platform)
  if (home.ready || !home.blocked || home.blocked.code || home.blocked.message) return home
  const why = await host.status().then(() => null, asError)
  // That it is empty is known already, and no reason.
  return why instanceof HostError && why.code !== 'HomeUninitialized' ? { ...home, blocked: { code: why.code, message: why.message } } : home
}

/** There is a home where there was none: LayerFS is asked how it is, and the app may go in. */
async function welcome() {
  // If it is refused, the pages say so themselves.
  await host.status().catch(() => null)
  putEmpty({ blocked: null, busy: null, failed: null, made: true })
  unshut()
}

const tell = () => { for (const reader of [...readers]) reader() }

let turn = 0
/** Asks for the home while everything else waits. Of several that overlap the last has the say. */
async function enter(again: boolean) {
  const mine = ++turn
  shut()
  // A Host that has no account of itself, or cannot give it now: what is read next says what is wrong.
  const home = await ask().catch(() => null)
  if (mine !== turn) return
  if (home && !home.ready) put({ home: asFound(home) })
  else if (!emptyNow()) put({ home: 'open' })
  else if (home) await welcome()
  unshut()
  if (!again) return
  put({ away: false, restarting: false, failed: false, reason: null })
  if (!emptyNow()) tell()
}

let looking: Promise<void> | null = null
/** Something was refused because the home is empty: it was emptied since, or nobody could say how it stands as the window opened. */
function turnedOutEmpty() {
  if (start.home === 'open') looking ??= enter(false).finally(() => { looking = null })
}

/** Initializes the home, when the reader says so. What was tried is not tried again before it was looked at how things stand. */
export async function initializeHome(): Promise<void> {
  const home = emptyNow()
  if (!home?.kernel || home.busy || home.blocked || home.failed) return
  putEmpty({ busy: 'initializing' })
  try {
    await host.initializeHome(home.kernel)
  } catch (reason) {
    return putEmpty({ busy: null, failed: { error: asError(reason), unsure: uncertainError(reason) } })
  }
  // It said that it is done. Whether it is, is looked at before anything relies on it.
  const found = await ask().catch(asError)
  if (found instanceof Error || !found.ready) return putEmpty({ busy: null, failed: { error: found instanceof Error ? found : new Error('The Host said that it was done, and still reports an empty home.'), unsure: true } })
  await welcome()
  tell()
}

/** Looks at how the home stands. It sends nothing but that question. */
export async function lookAgain(): Promise<void> {
  const home = emptyNow()
  if (!home || home.busy) return
  putEmpty({ busy: 'looking' })
  const found = await ask().catch(asError)
  // It is not known any better than before.
  if (found instanceof Error) return putEmpty({ busy: null, ...(home.failed ? { failed: { ...home.failed, error: found } } : { blocked: { code: found instanceof HostError ? found.code : null, message: found.message } }) })
  if (!found.ready) return put({ home: asFound(found) })
  await welcome()
  tell()
}

/** The app goes in, once the reader has seen that the home was made. */
export const enterHome = (): void => { if (typeof start.home === 'object' && start.home.made) put({ home: 'open' }) }

// ---------- the Host ----------

let wasAway = false
/** The last time the home was asked for because the Host was back. */
let entering: Promise<void> = Promise.resolve()
function hear({ state, lastError }: HostBridgeState) {
  const back = wasAway && state === 'connected'
  // It is away until it is connected again, whatever the bridge tries meanwhile, and what was said of it stays.
  wasAway = state === 'offline' || (wasAway && !back)
  const away = wasAway || start.restarting
  put({ away, reconnecting: state === 'reconnecting' && !away, ...(state === 'offline' ? { reason: lastError } : !away && { reason: null, failed: false }) })
  if (back) entering = enter(true)
}

let restarting: Promise<void> | null = null
/** Has the Host started again, once however often that is pressed. It is over when something can be read again, or with the reason why not. */
export function restartHost(): Promise<void> {
  restarting ??= restart().finally(() => { restarting = null })
  return restarting
}
async function restart() {
  wasAway = true
  put({ away: true, restarting: true, failed: false })
  shut()
  let reason: string | null
  try {
    const { state, lastError } = await restartHostBridge()
    if (state === 'connected') return await entering
    reason = lastError
  } catch (error) {
    reason = asError(error).message
  }
  put({ restarting: false, failed: true, reason })
  unshut()
}

let begun = false
/** The window opens: from here on it follows the Host, and asks for the home before anything else. */
export function begin() {
  if (begun) return
  begun = true
  onHostBridgeState(hear)
  onEmptyHome(turnedOutEmpty)
  void enter(false)
}
