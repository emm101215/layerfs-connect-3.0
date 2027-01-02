// The Connect host's HTTP API (host/README.md), typed by @shared/host-api.
import type { CommitInfo, DoctorReport, FileWindow, FsPage, HostCapabilities, HostEvent, HostStatus, MachinesView, NewProjectInput, ProjectInitJob, ProjectState, ProjectSummary, RefusalDetail, SandboxInfo, SandboxRecord, StorageJob, StorageView, TracePage } from '@shared/host-api'
import type { BridgeRequest, HostBridgeState } from '@shared/connect-bridge'
import type { CommitDiffPage, JournalPage, JournalRow, SessionOperationDetail, VersionLinksResult } from '@shared/connect-data'
import type { SessionRecordDetail, SessionRecordSummary } from '@shared/session-api'

export interface PortableSession {
  session_id: string
  branch: string
  head: string | null
  valid: boolean
  problem: string | null
  local: boolean
  manifest?: { title?: string; created_at?: string } | null
}

/** A refused call: LayerFS's code, its text (naming any status or clearing call) and its detail (entity, phase, op, related). */
export class HostError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly detail: RefusalDetail | null = null,
    /** A layout 2 home's conversion refusal: the app shows the upgrade screen. */
    readonly conversion = false,
  ) {
    super(message)
  }
}

/** It never left the window: the Host is away, and is started again only when the reader says so. */
export class NotSent extends HostError {}

/** True when the Host itself could not be reached, not when it refused. */
export const unreachable = (error: Error): boolean =>
  (error instanceof HostError && (error.code === 'no-host' || error.code === 'host-offline' || error.status === 0)) || error instanceof TypeError

/** It says nothing of LayerFS: the Host could not be reached, or did not let this window in. */
export const lostHost = (error: Error): boolean => unreachable(error) || (error instanceof HostError && error.status === 401)

const UNANSWERED = new Set(['Unknown', 'Unresolved', 'Timeout', 'no-host', 'host-offline'])
/** A change that failed may have happened on LayerFS all the same: its answer was lost, or it was sent and nothing settled it (`attempted`). */
export function uncertainError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || error instanceof NotSent) return false
  const { status, code, detail } = error as Partial<HostError>
  return status === 0 || UNANSWERED.has(String(code)) || detail?.attempted === true
}

/** Fires with a layout 2 home's conversion refusal, from whichever call met it first. */
const conversionEvents = new EventTarget()
let lastConversion: HostError | null = null
export function onConversion(listener: (refusal: HostError | null) => void): () => void {
  const on = () => listener(lastConversion)
  conversionEvents.addEventListener('change', on)
  return () => conversionEvents.removeEventListener('change', on)
}
export const conversionNow = () => lastConversion
/** Marks the conversion done (a check answered) or still needed. */
export function setConversion(refusal: HostError | null) {
  if (refusal === lastConversion) return
  lastConversion = refusal
  conversionEvents.dispatchEvent(new Event('change'))
}

/**
 * A read of one address in flight, or queued behind the one in flight.
 * Reads of an address go one at a time: callers while one runs share the next
 * (it starts when that one ends, so it sees what changed meanwhile). A read the
 * host is slow to answer (a project's state under load can take 45 s) then
 * holds one of the browser's six connections to the host, not all of them,
 * and every other call is not left waiting behind them.
 */
interface Flight {
  promise: Promise<unknown>
  started: boolean
}
const flights = new Map<string, Flight>()

function oneAtATime<T>(path: string, run: () => Promise<T>): Promise<T> {
  const last = flights.get(path)
  if (last && !last.started) return last.promise as Promise<T>
  const flight: Flight = { promise: Promise.resolve(), started: false }
  const begin = () => {
    flight.started = true
    return run()
  }
  flight.promise = (last ? last.promise.catch(() => undefined).then(begin) : begin()).finally(() => {
    if (flights.get(path) === flight) flights.delete(path)
  })
  flights.set(path, flight)
  return flight.promise as Promise<T>
}

export function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  return method === 'GET' ? oneAtATime(path, () => send<T>(method, path)) : send<T>(method, path, body)
}

const ROUTE_LABELS: [RegExp, string][] = [
  [/^\/api\/projects\/[^/]+\/close-sandboxes/, 'Close sandboxes'],
  [/^\/api\/projects\/[^/]+\/sandboxes/, 'Create sandbox'],
  [/^\/api\/projects\/[^/]+$/, 'Project change'],
  [/^\/api\/workspaces\//, 'Workspace unmount'],
  [/^\/api\/sandboxes\//, 'Sandbox change'],
  [/^\/api\/machines/, 'Machine change'],
  [/^\/api\/home\//, 'Initialize LayerFS'],
  [/^\/api\/stores/, 'Store change'],
  [/^\/api\/storage/, 'Storage operation'],
  [/^\/api\/sessions\//, 'Session journal'],
]

function actionFor(method: string, path: string): BridgeRequest['action'] | undefined {
  if (method === 'GET') return undefined
  const targetMatch = /^\/api\/(?:projects|sandboxes|stores|machines|workspaces)\/([^/?]+)/.exec(path)
  let target: string | undefined
  try { target = targetMatch ? decodeURIComponent(targetMatch[1]) : undefined } catch { target = undefined }
  const label = ROUTE_LABELS.find(([pattern]) => pattern.test(path))?.[1] ?? `${method} ${path.split('?')[0]}`
  const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `req-${Date.now()}-${Math.random().toString(36).slice(2)}`
  return { id, name: label.toLowerCase().replace(/\s+/g, '.'), label: `${label} (${method})`, target, page: typeof window !== 'undefined' ? window.location.hash.slice(1, 100) || undefined : undefined, origin: 'user', caller: 'layerfs-connect-ui' }
}

/** What is asked before it is known whether there is a home to read. */
const FIRST = new Set(['/api/capabilities', '/api/status', '/api/home/initialize'])
let held: Promise<void> | null = null
/** Every other read waits for `known`, and fails with it; null lets them go (host/start.ts). */
export const holdRequests = (known: Promise<void> | null): void => { held = known }
let foundEmpty = () => {}
/** Calls `listener` each time something is refused because the home is empty (host/start.ts). */
export const onEmptyHome = (listener: () => void): void => { foundEmpty = listener }

/** Since the bridge said that the Host is offline, and until it is connected again, whatever is tried meanwhile. */
let away = false
/** What the Host said last as it went away: every request is answered with it until it is back. */
let lastWords: HostError | null = null
const notSent = () => new NotSent(lastWords?.code ?? 'host-offline', lastWords?.message ?? bridgeState.lastError ?? 'The Connect host is offline.', 0)

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const bridge = typeof window !== 'undefined' ? window.connect : undefined
  if (!bridge || typeof bridge.request !== 'function') throw new HostError('no-bridge', 'The Connect host bridge is unavailable.', 0)
  if (held && !FIRST.has(path)) {
    // A change does not wait: it would go out later than the reader meant it.
    if (method !== 'GET') throw notSent()
    await held
  }
  if (away) throw notSent()
  const reply = await bridge.request({ method: method as BridgeRequest['method'], path, ...(body === undefined ? {} : { body }), ...(actionFor(method, path) ? { action: actionFor(method, path) } : {}) })
  if (!reply.ok) {
    const error = new HostError(reply.error.code || 'failed', reply.error.message || `${method} ${path}: ${reply.error.status}`, reply.error.status, (reply.error.detail as RefusalDetail | null) ?? null, reply.error.conversion === true)
    if (error.conversion) setConversion(error)
    if (lostHost(error)) lastWords = error
    if (error.code === 'HomeUninitialized') foundEmpty()
    throw error
  }
  return reply.data as T
}

const q = (params: Record<string, string | number | null | undefined>) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null) as [string, string][]).toString()
  return s ? `?${s}` : ''
}
const enc = encodeURIComponent
/** A project key's route: `<store>/<project>` as one encoded segment. */
const at = (project: string) => `/api/projects/${enc(project)}`

/** Fires when the LayerFS projects change from this app: an Init ended, a project or Store was removed, a sync job ended. */
const projectsEvents = new EventTarget()
export function onProjectsChanged(listener: () => void): () => void {
  projectsEvents.addEventListener('change', listener)
  return () => projectsEvents.removeEventListener('change', listener)
}
const projectsChanged = <T>(value: T): T => {
  projectsEvents.dispatchEvent(new Event('change'))
  return value
}

export interface HistoryPage {
  items?: CommitInfo[]
  head?: string | null
  next?: string | null
}

export interface VersionPage {
  item?: CommitInfo & { base?: string | null }
  changes?: { path: string; kind: string }[] | null
  nextChanges?: string | null
  from?: string | null
}

export const host = {
  status: () => call<HostStatus>('GET', '/api/status'),
  /** What the Host can do, and whether it has a home. Asked before anything else; older Hosts answer 404. */
  capabilities: () => call<HostCapabilities>('GET', '/api/capabilities'),
  /** Makes the LayerFS home, to be mounted with `kernel`. */
  initializeHome: (kernel: string) => call<{ home: string; machine?: string; kernel?: string }>('POST', '/api/home/initialize', { kernel }),
  /** Machines visible to LayerFS (used to locate Stores and Workspaces; `available: false` on a LayerFS with none). */
  machines: () => call<MachinesView>('GET', '/api/machines'),
  /** Starts a Store's machine so its Store can be reached (nothing else starts one, #535 D11). */
  startMachine: (name: string) => call<unknown>('POST', `/api/machines/${enc(name)}/start`),
  projects: () => call<ProjectSummary[]>('GET', '/api/projects'),
  /** A new project: Init from `input.source` (absolute) or empty; into the existing Store `input.store` when given, else a new Store (layerfs#506). */
  createProject: (input: NewProjectInput) => call<ProjectInitJob>('POST', '/api/projects', input),
  projectInit: (id: string) =>
    call<ProjectInitJob>('GET', `/api/project-inits/${enc(id)}`).then((job) => (job.ended ? projectsChanged(job) : job)),
  // `project` below is a project key (ProjectSummary.key, else its name): `store/name` sends ?store= (layerfs#506)
  project: (project: string) => call<ProjectState>('GET', `${at(project)}`),
  branches: (project: string, query: Record<string, string | number | undefined> = {}) =>
    call<{ items: { name: string; head: string | null; parent: string | null; forkedFrom: string | null; state: string; commits: number | null }[]; next: number | null }>('GET', `${at(project)}/branches${q(query)}`),
  /** A page of a Branch's own versions, newest first. Later pages are asked for with the first one's `head`, at the `next` of the page before. */
  history: (project: string, branch: string, { head, at: from }: { head?: string | null; at?: string | null } = {}) =>
    call<HistoryPage>('GET', `${at(project)}/history${q({ branch, head, at: from })}`),
  /** One version by its id, with a page of the files it changed. Later pages are asked for with the `from` it was compared with. */
  version: (project: string, branch: string, commit: string, { from, cursor }: { from?: string | null; cursor?: string | null } = {}) =>
    call<VersionPage>('GET', `${at(project)}/history${q({ branch, commit, from, cursor })}`),
  fileQuery: (project: string, params: Record<string, string | number | null | undefined>) =>
    call<Record<string, unknown>>('GET', `${at(project)}/file-query${q(params)}`),
  commitDiff: (project: string, branch: string, commit: string, { from, cursor }: { from?: string | null; cursor?: string | null } = {}) =>
    call<CommitDiffPage>('GET', `${at(project)}/commit-diff${q({ branch, commit, from, cursor })}`),
  workspaceStatus: (ws: string) => call<Record<string, unknown>>('GET', `/api/workspaces/${enc(ws)}/status`),
  versionLinks: (project: string, commit: string) =>
    call<VersionLinksResult>('GET', `/api/sessions/versions${q({ project, commit })}`),
  sessions: () => call<SessionRecordSummary[]>('GET', '/api/sessions'),
  session: (id: string) => call<SessionRecordDetail>('GET', `/api/sessions/${enc(id)}`),
  sessionTrace: (id: string, o: { before?: number; limit?: number } = {}) =>
    call<TracePage>('GET', `/api/sessions/${enc(id)}/trace${q(o)}`),
  portableSessions: (project: string) => call<PortableSession[]>('GET', `/api/sessions/portable${q({ project })}`),
  importSession: (input: { project: string; sessionId: string; binding?: { from: string; to: string } | null }) =>
    call<{ session: SessionRecordDetail; missingArtifacts: unknown[]; binding: { from: string; to: string } | null }>('POST', '/api/sessions/import', input),
  sessionOperations: (id: string, params: Record<string, string | number | undefined> = {}) =>
    call<{ items: Record<string, unknown>[]; total: number; from: number; counts?: { operations: number; links: number; unknown: number } }>('GET', `/api/sessions/${enc(id)}/operations${q(params)}`),
  operationDetail: (id: string, opId: string) =>
    call<SessionOperationDetail>('GET', `/api/sessions/${enc(id)}/operations/${enc(opId)}`),
  sessionPersistence: (id: string) =>
    call<SessionPersistence>('GET', `/api/sessions/${enc(id)}/persistence`),
  sessionPersistenceAction: (id: string, action: KeepAction) =>
    call<SessionPersistence>('POST', `/api/sessions/${enc(id)}/persistence`, { action }),
  /** A page of the Sessions' operations, newest first. Later pages are asked for with the same words, and `after` what the page before gave as `next`. */
  journal: ({ project, session, limit, outcome, category, caller, after }: { project?: string; session?: string; limit?: number; outcome?: string; category?: string; caller?: string; after?: string | null } = {}) =>
    call<JournalPage>('GET', `/api/sessions/journal${q({ project, session, limit, outcome, category, caller, after })}`),
  /** A page of the actions that called the LayerFS CLI, newest first; the next one is asked for with `before` what this one gave as `next`. */
  cliActivity: (params: { origin?: string; status?: string; search?: string; limit?: number; before?: string | null } = {}) =>
    call<{ items: CliActivityAction[]; next: string | null; warning: string | null; cleared?: boolean }>('GET', `/api/cli-activity?summary=1&${new URLSearchParams({ origin: params.origin ?? 'all', status: params.status ?? 'all', search: params.search ?? '', ...(params.limit ? { limit: String(params.limit) } : {}), ...(params.before ? { before: params.before } : {}) }).toString()}`),
  cliActivityInvocations: (actionId: string, limit = 100, after?: string) =>
    call<{ items: CliActivityInvocation[]; total: number; next: string | null }>('GET', `/api/cli-activity/${enc(actionId)}/invocations${q({ limit, after })}`),
  /** The project's Sandboxes with their mounted Workspaces: the one project read that asks Sandbox daemons. */
  projectSandboxes: (project: string) => call<SandboxInfo[]>('GET', `${at(project)}/sandboxes`),
  /** A new Sandbox on `platform` (layerfs#529 sandbox.create({ platform })); left out, the home's default. */
  createSandbox: (project: string, input: { name: string; image?: string; machine?: string }) => call<SandboxRecord>('POST', `${at(project)}/sandboxes`, input),
  /** sandbox.close; `force` closes it with Workspaces whose state LayerFS cannot learn (listed in `unknown`). */
  closeSandbox: (name: string, force = false) => call<{ kind: string; closed: string; unknown: string[] }>('DELETE', `/api/sandboxes/${enc(name)}${q({ force: force ? '1' : undefined })}`),
  /** One Sandbox with its Workspaces (sandbox.get). */
  sandbox: (name: string) => call<SandboxInfo>('GET', `/api/sandboxes/${enc(name)}`),
  /** A Workspace in a Sandbox: a side Branch (D14), forked from main first when `fork`; `name` names it (<sandbox>:<name>). */
  mountWorkspace: (sandbox: string, input: { branch: string; fork?: boolean; name?: string }) => call<{ ws: string; name: string | null; path: string; branch: string }>('POST', `/api/sandboxes/${enc(sandbox)}/workspaces`, input),
  /** workspace.unmount; `discard` drops changes not committed. */
  unmountWorkspace: (ws: string, discard = false) => call<unknown>('DELETE', `/api/workspaces/${enc(ws)}${q({ discard: discard ? '1' : undefined })}`),
  /** Closes every Sandbox of the project (Delete's "Close N Sandboxes and delete"). */
  closeSandboxes: (project: string, force = false) => call<{ kind: string; closed: string; unknown: string[] }[]>('POST', `${at(project)}/close-sandboxes`, force ? { force: true } : {}),
  commits: (project: string, branch: string, limit = 200) =>
    call<CommitInfo[]>('GET', `${at(project)}/commits${q({ branch, limit })}`),
  /** Several Branches' Commits in one call (a Branch gone meanwhile is left out; main's are []). */
  branchCommits: (project: string, branches: string[]) =>
    call<Record<string, CommitInfo[]>>(
      'GET',
      `${at(project)}/branch-commits?${new URLSearchParams(branches.map((b) => ['branch', b])).toString()}`,
    ),
  /** A page of a folder. Without a `pin` it is the Branch's newest version, and the answer's `at` says which one that is. */
  list: (project: string, branch: string, path: string, { pin, pos }: { pin?: string | null; pos?: number | string } = {}) =>
    call<FsPage>('GET', `${at(project)}/fs${q({ branch, path, pin, pos })}`),
  /** A window of a file's lines, from `line` on. */
  file: (project: string, branch: string, path: string, { pin, line }: { pin?: string | null; line?: number } = {}) =>
    call<FileWindow>('GET', `${at(project)}/file${q({ branch, path, pin, line })}`),
  removeProject: (project: string) =>
    call<{ removed: true }>('DELETE', `${at(project)}`).then(projectsChanged),

  // ---------- Storage (LayerFS 2.0) ----------

  /** Stores by machine, PostgreSQL Stores and this host's jobs. */
  storage: () => call<StorageView>('GET', '/api/storage'),
  /** `layerfs doctor` on the home: report-only (#537 §8.7). */
  doctor: () => call<DoctorReport>('GET', '/api/doctor'),
  /** A new, empty sqlite Store on native. */
  createStore: (name: string) => call<StorageView>('POST', '/api/stores', { name }).then(projectsChanged),
  /** Removes a Store and every project in it; `confirm` is the Store's name. */
  removeStore: (name: string, confirm: string) => call<StorageView>('DELETE', `/api/stores/${enc(name)}${q({ confirm })}`).then(projectsChanged),
  /** A PostgreSQL database as a Store: the URL holds no password; `password` is a reference (env:LAYERFS_… or file:/path). */
  connectPostgresql: (input: { name: string; url: string; password: string; synchronousCommit?: string }) => call<StorageView>('POST', '/api/stores/postgresql', input).then(projectsChanged),
  disconnectStore: (name: string) => call<StorageView>('POST', `/api/stores/${enc(name)}/disconnect`).then(projectsChanged),
  /** store.push: a sqlite Store on native to `machine`: a job. */
  pushStore: (store: string, machine: string) => call<StorageJob>('POST', `/api/stores/${enc(store)}/push`, { machine }),
  /** store.pull: a sqlite Store on a machine back to native: a job. */
  pullStore: (store: string) => call<StorageJob>('POST', `/api/stores/${enc(store)}/pull`),
  /** Between two machines: pull, then push, one job with two halves (#537 U5). */
  moveStore: (store: string, machine: string) => call<StorageJob>('POST', `/api/stores/${enc(store)}/move`, { machine }),
  storageJob: (id: string) => call<StorageJob>('GET', `/api/storage-jobs/${enc(id)}`).then((job) => (job.ended ? projectsChanged(job) : job)),
}

export interface CliActivityInvocation {
  id: string
  at: number
  status: string
  durationMs?: number
  started?: number
  ended?: number
  exit_code?: number
  code?: string | null
  message?: string
  argv?: string[]
  binary?: string
  project?: string
  sandbox?: string
  shared?: boolean
  branch?: string
  workspace?: string
  sessionId?: string
  turnId?: string
  toolCallId?: string
  agentId?: string
  commitId?: string
  caller?: string
}

export interface CliActivityAction {
  id: string
  name: string
  label: string
  target?: string
  origin: 'user' | 'background' | string
  at: number
  status: 'running' | 'failed' | 'success' | 'no-cli' | string
  outcome?: string
  errorCode?: string | null
  invocationCount?: number
  sessionId?: string
  turnId?: string
  toolCallId?: string
  agentId?: string
  branch?: string
  workspace?: string
  commitId?: string
  caller?: string
  projects?: string[]
}

/** All that is ever done to keep a Session's record. */
export type KeepAction = 'save' | 'reconcile'

export interface SessionPersistence {
  state: 'conflict' | 'save-unknown' | 'saving' | 'failed' | 'local' | 'saved' | string
  last_seq: number
  saved_through: number
  pending: number
  /** It can be kept on a Branch of its project. That says nothing of who may write there. */
  portable: boolean
  /** A copy of a record that another installation writes. Older Hosts leave it out. */
  readOnly?: boolean
  local_only: string | null
  branch: string | null
  store?: { branch?: string; head?: string | null } | null
  flush?: { status?: string; error?: unknown } | null
  error?: string | { code?: string; message?: string } | null
  conflict?: unknown
}

const listeners = new Set<(event: HostEvent) => void>()
const connections = new Map<(event: HostEvent) => void, () => void>()
export type HostConnection = 'connecting' | 'connected' | 'reconnecting'
let connection: HostConnection = 'connecting'
const connectionListeners = new Set<(state: HostConnection) => void>()
const bridgeStateListeners = new Set<(state: HostBridgeState) => void>()
let bridgeState: HostBridgeState = { state: 'starting', lastError: null }
/** States the bridge told by itself. */
let told = 0
let unsubscribeEvents: (() => void) | null = null
let unsubscribeState: (() => void) | null = null

function setConnection(next: HostConnection) {
  if (connection !== next) {
    connection = next
    for (const listener of [...connectionListeners]) listener(next)
  }
}

function notifyConnected() {
  for (const connected of connections.values()) connected()
}

function applyBridgeState(next: HostBridgeState) {
  const previous = bridgeState.state
  const wasAway = away
  bridgeState = next
  away = next.state === 'offline' || (away && next.state !== 'connected')
  if (next.state === 'connected') lastWords = null
  for (const listener of [...bridgeStateListeners]) listener(next)
  if (next.state === 'connected') {
    setConnection('connected')
    // Of one that was away host/start.ts tells, once it can be read.
    if (previous !== 'connected' && !wasAway) notifyConnected()
  } else {
    setConnection(next.state === 'starting' && previous !== 'connected' ? 'connecting' : 'reconnecting')
  }
}

function syncBridgeSubscriptions() {
  const needed = listeners.size > 0 || connectionListeners.size > 0 || bridgeStateListeners.size > 0
  if (needed && !unsubscribeEvents && typeof window !== 'undefined' && window.connect) {
    unsubscribeEvents = window.connect.onEvent((value) => {
      if (!value || typeof value !== 'object') return
      for (const listener of [...listeners]) listener(value as HostEvent)
    })
    unsubscribeState = window.connect.onHostState((state) => { told++; applyBridgeState(state) })
    const asked = told
    // An answer that comes after the bridge told of a change is older than that.
    void window.connect.getHostState().then((state) => { if (unsubscribeState && told === asked) applyBridgeState(state) }).catch(() => {})
  } else if (!needed && unsubscribeEvents) {
    unsubscribeEvents()
    unsubscribeState?.()
    unsubscribeEvents = null
    unsubscribeState = null
    bridgeState = { state: 'starting', lastError: null }
    setConnection('connecting')
  }
}

export function onHostBridgeState(listener: (state: HostBridgeState) => void): () => void {
  bridgeStateListeners.add(listener)
  listener(bridgeState)
  syncBridgeSubscriptions()
  return () => { bridgeStateListeners.delete(listener); syncBridgeSubscriptions() }
}
export const hostBridgeStateNow = (): HostBridgeState => ({ ...bridgeState })
const isOver = ({ state }: HostBridgeState) => state === 'connected' || state === 'offline' || state === 'stopped'
/** Has the bridge start the Host again, and gives how that ended. The desktop app answers once it is over, the web preview as it begins: then the states that follow tell. */
export async function restartHostBridge(): Promise<HostBridgeState> {
  await window.connect.restartHost()
  const now = await window.connect.getHostState()
  applyBridgeState(now)
  if (isOver(now)) return now
  return new Promise((resolve) => {
    const stop = onHostBridgeState((state) => {
      if (!isOver(state)) return
      resolve(state)
      queueMicrotask(() => stop())
    })
  })
}

export function onHostConnection(listener: (state: HostConnection) => void): () => void {
  connectionListeners.add(listener)
  listener(connection)
  syncBridgeSubscriptions()
  return () => { connectionListeners.delete(listener); syncBridgeSubscriptions() }
}

/** Subscribes to Host events (session journal, Storage, Doctor and CLI activity); answers the unsubscribe. */
export function onHostEvent(listener: (event: HostEvent) => void, onConnect?: () => void): () => void {
  listeners.add(listener)
  if (onConnect) connections.set(listener, onConnect)
  syncBridgeSubscriptions()
  if (onConnect && bridgeState.state === 'connected') onConnect()
  return () => {
    listeners.delete(listener)
    connections.delete(listener)
    syncBridgeSubscriptions()
  }
}

/** The event stream is open now; while it is not, callers fall back to polling (storage-redesign §8.4). */
export function hostEventsOpen(): boolean {
  return bridgeState.state === 'connected' && (unsubscribeEvents !== null)
}

export type { JournalRow }
