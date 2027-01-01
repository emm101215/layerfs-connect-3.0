import type { JournalRow } from '@shared/connect-data'

import { toMs } from '@/data/format'

import { LOG_CATEGORIES, type LogCategory, type LogEvent, type LogFilters } from './types'

const text = (value: string | null | undefined): string | null => {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

const finite = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const isCategory = (value: string): value is LogCategory =>
  (LOG_CATEGORIES as readonly string[]).includes(value)

export function journalCategory(row: JournalRow): LogCategory {
  const operation = row.operation.toLowerCase()
  if (operation.startsWith('session.') || operation.startsWith('conversation.')) return 'session'
  if (operation.startsWith('terminal.') || operation.startsWith('shell.')) return 'terminal'
  if (operation.startsWith('system.') || operation.startsWith('coverage.') || operation.startsWith('migration.')) return 'system'
  return isCategory(row.category) ? row.category : 'other'
}

export function journalToLogEvent(row: JournalRow): LogEvent {
  const projectId = text(row.projectKey) ?? text(row.project)
  const sessionId = text(row.sessionId)
  const operationId = text(row.operationId) ?? text(row.id) ?? 'unrecorded-operation'
  const timestamp = toMs(row.timestamp ?? row.startedAt)
  const filePaths = row.changedFiles.filter((path) => Boolean(text(path)))
  const raw: Record<string, unknown> = {
    id: row.id,
    operationId: row.operationId,
    sessionId,
    turnId: text(row.turnId),
    toolCallId: text(row.toolCallId),
    agentId: text(row.agentId),
    parentAgentId: text(row.parentAgentId),
    caller: row.caller,
    origin: text(row.origin),
    cause: text(row.cause),
    operation: row.operation,
    category: row.category,
    project: text(row.project),
    projectKey: projectId,
    branch: text(row.branch),
    workspace: text(row.workspace),
    outcome: row.outcome,
    status: row.status,
    commitId: text(row.commitId),
    changedFiles: filePaths,
    duration: finite(row.duration),
    startedAt: toMs(row.startedAt),
    finishedAt: toMs(row.finishedAt),
    timestamp,
    errorCode: text(row.errorCode),
    errorMessage: text(row.errorMessage),
    reconciled: row.reconciled,
    manualBinding: row.manualBinding === true,
    source: row.source,
    sessionTitle: text(row.agentTitle),
  }
  return {
    id: `journal:${sessionId ?? 'unknown-session'}:${row.id}`,
    operationId,
    type: journalCategory(row),
    title: text(row.operation) ?? operationId,
    description: text(row.errorMessage) ?? text(row.cause),
    timestamp,
    projectId,
    sessionId,
    sessionTitle: text(row.agentTitle),
    agentId: text(row.agentId),
    branchId: text(row.branch),
    commitId: text(row.commitId),
    workspaceRef: text(row.workspace),
    filePaths,
    source: text(row.origin) ?? text(row.caller) ?? row.source,
    outcome: text(row.outcome) ?? 'unknown',
    status: text(row.status) ?? 'unknown',
    duration: finite(row.duration),
    errorCode: text(row.errorCode),
    errorMessage: text(row.errorMessage),
    raw,
  }
}

const RANGE_MS = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
} as const

function searchable(event: LogEvent): string {
  return [
    event.title,
    event.description,
    event.operationId,
    event.projectId,
    event.sessionId,
    event.sessionTitle,
    event.agentId,
    event.branchId,
    event.commitId,
    event.workspaceRef,
    event.source,
    event.outcome,
    event.status,
    event.errorCode,
    event.errorMessage,
    ...event.filePaths,
  ].filter(Boolean).join(' ').toLowerCase()
}

export function filterLogEvents(events: readonly LogEvent[], filters: LogFilters, now = Date.now()): LogEvent[] {
  const needle = filters.search.trim().toLowerCase()
  const range = filters.timeRange === 'all' ? null : RANGE_MS[filters.timeRange]
  return events.filter((event) => {
    if (filters.project !== 'all' && event.projectId !== filters.project) return false
    if (filters.category !== 'all' && event.type !== filters.category) return false
    if (range !== null && (event.timestamp === null || event.timestamp < now - range)) return false
    if (needle && !searchable(event).includes(needle)) return false
    return true
  }).sort((left, right) => {
    if (left.timestamp === null && right.timestamp === null) return left.title.localeCompare(right.title)
    if (left.timestamp === null) return 1
    if (right.timestamp === null) return -1
    return filters.sort === 'newest' ? right.timestamp - left.timestamp : left.timestamp - right.timestamp
  })
}

export function logFocusProject(focus: string | undefined): string | undefined {
  if (!focus?.startsWith('project:')) return undefined
  return text(focus.slice('project:'.length)) ?? undefined
}

export function logCategoryLabel(category: LogCategory): string {
  const labels: Record<LogCategory, string> = {
    project: 'Project',
    session: 'Session',
    commit: 'Commit',
    branch: 'Branch',
    workspace: 'Workspace',
    file: 'File',
    sandbox: 'Sandbox',
    terminal: 'Terminal',
    system: 'System',
    other: 'Other',
  }
  return labels[category]
}
