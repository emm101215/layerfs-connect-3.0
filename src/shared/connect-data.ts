import type { AttributionType, ConnectSource, InvocationOutcome } from './connect-contracts'

/** What the Host itself says of how a record is linked to a version. Older Hosts leave it out. */
export interface StatedLink {
  attributionType?: AttributionType | null
  source?: ConnectSource | null
  evidence?: string[] | null
  /** The record as it was first written, which a reconciliation leaves as it was. */
  original?: Record<string, unknown> | null
}

export interface JournalRow extends StatedLink {
  id: string
  operationId: string
  sessionId: string
  turnId: string | null
  toolCallId: string | null
  agentId: string
  parentAgentId: string | null
  caller: 'agent' | 'host' | 'background' | string
  origin: string | null
  cause: string | null
  operation: string
  category: 'file' | 'branch' | 'commit' | 'workspace' | 'sandbox' | 'project' | 'other' | string
  project: string
  projectKey: string | null
  branch: string | null
  workspace: string | null
  outcome: InvocationOutcome | string
  status: string
  commitId: string | null
  changedFiles: string[]
  duration: number | null
  startedAt: number | null
  finishedAt: number | null
  timestamp: number | null
  errorCode: string | null
  errorMessage: string | null
  unresolved: unknown
  reconciled: boolean
  manualBinding?: boolean
  source: ConnectSource
  agentTitle?: string
  model?: string | null
  evidenceHint?: string[]
}

export interface JournalPage {
  /** The newest first. */
  items: JournalRow[]
  total: number
  /** Where the next page starts, to be given back as it is; null after the last one. Older Hosts leave it out. */
  next?: string | null
  errors: { sessionId: string; code: string }[]
}

export interface CommitDiffLine {
  op: '+' | '-' | ' '
  text: string
  /** Its line number on each side, when LayerFS says. */
  left?: number | null
  right?: number | null
}

export interface CommitDiffFile {
  path: string
  kind: string
  type?: string | null
  hunksOmitted: boolean
  /** Why its lines were left out, in LayerFS's word, when it says. */
  omitted?: string | null
  lines: CommitDiffLine[]
}

export interface CommitDiffPage {
  commit: { id: string; branch: string; message?: string; at?: number | null }
  /** The version it was compared with, which every later page is asked for with; null when there is none before it. */
  from: string | null
  items: CommitDiffFile[]
  hasMore: boolean
  nextCursor: string | null
}

export interface VersionLink extends StatedLink {
  session_id: string
  operation_id: string
  agent_id?: string | null
  method?: string | null
  status?: string | null
  tool_call_id?: string | null
  role?: string | null
  effect?: string | null
  branch_id?: string | null
  commit_id?: string | null
  started_at?: number | string | null
  inherited_from?: string | null
  bound_from?: string | null
  title?: string | null
}

export interface VersionLinksResult {
  producers: VersionLink[]
  references: VersionLink[]
  backend: string | null
}

export interface SessionOperationDetail {
  operation_id: string
  session_id: string | null
  entry_id: string | null
  tool_call_id: string | null
  agent_id: string | null
  method: string
  status: string
  outcome: string | null
  origin?: string | null
  cause?: string | null
  unresolved?: string | null
  started_at: string | null
  ended_at: string | null
  ms: number | null
  error?: { code?: string; message?: string } | null
  arguments?: Record<string, unknown>
  full_arguments?: Record<string, unknown> | null
  mount_facts?: { project?: string; branch?: string; workspace?: string; [key: string]: unknown } | null
  checkpoints?: { effect?: string; ref?: { commit_id?: string; branch_id?: string } }[]
  reconciliation?: unknown
  inherited_from?: string | null
}

export interface ActivityAttributionInput {
  sessionId?: string | null
  turnId?: string | null
  toolCallId?: string | null
  commitId?: string | null
  source?: ConnectSource
  reconciled?: boolean
  manualBinding?: boolean
  evidence?: string[]
  attributionType?: AttributionType
}
