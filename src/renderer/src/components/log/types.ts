export const LOG_CATEGORIES = [
  'project',
  'session',
  'commit',
  'branch',
  'workspace',
  'file',
  'sandbox',
  'terminal',
  'system',
  'other',
] as const

export type LogCategory = (typeof LOG_CATEGORIES)[number]
export type LogTimeRange = 'all' | '24h' | '7d' | '30d'
export type LogSortOrder = 'newest' | 'oldest'

export interface LogEvent {
  id: string
  operationId: string
  type: LogCategory
  title: string
  description: string | null
  timestamp: number | null
  projectId: string | null
  sessionId: string | null
  sessionTitle: string | null
  agentId: string | null
  branchId: string | null
  commitId: string | null
  workspaceRef: string | null
  filePaths: string[]
  source: string
  outcome: string
  status: string
  duration: number | null
  errorCode: string | null
  errorMessage: string | null
  raw: Readonly<Record<string, unknown>>
}

export interface LogFilters {
  search: string
  timeRange: LogTimeRange
  category: LogCategory | 'all'
  project: string | 'all'
  sort: LogSortOrder
}

export interface LogProjectOption {
  value: string
  label: string
}

export interface LogPageData {
  project: string | null
  events: LogEvent[]
  total: number
  errors: string[]
  limit: number
}

export const DEFAULT_LOG_FILTERS: LogFilters = {
  search: '',
  timeRange: 'all',
  category: 'all',
  project: 'all',
  sort: 'newest',
}
