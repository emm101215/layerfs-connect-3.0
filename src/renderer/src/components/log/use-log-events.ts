import { useCallback, useEffect, useState } from 'react'

import { host } from '@/host/client'
import { useHostQuery, usePoll } from '@/host/use-host'

import { journalToLogEvent } from './log-model'
import type { LogPageData } from './types'

export const INITIAL_LOG_LIMIT = 100
export const LOG_LIMIT_STEP = 100
export const HOST_LOG_LIMIT = 1000

export function useLogEvents(project: string | undefined) {
  const [limit, setLimit] = useState(INITIAL_LOG_LIMIT)
  const context = project ?? null

  useEffect(() => setLimit(INITIAL_LOG_LIMIT), [project])

  const query = useHostQuery(async (): Promise<LogPageData> => {
    const result = await host.journal({ project, limit })
    return {
      project: context,
      events: result.items.map(journalToLogEvent),
      total: result.total,
      errors: result.errors.map((error) => `${error.sessionId}: ${error.code}`),
      limit,
    }
  }, [project, limit, context])

  usePoll(query.reload, 10000, !query.error)

  const data = query.data?.project === context ? query.data : undefined
  const hasMore = Boolean(data && data.events.length < data.total && data.limit < HOST_LOG_LIMIT)
  const atHostLimit = Boolean(data && data.events.length < data.total && data.limit >= HOST_LOG_LIMIT)
  const loadMore = useCallback(() => {
    setLimit((current) => Math.min(HOST_LOG_LIMIT, current + LOG_LIMIT_STEP))
  }, [])

  return {
    data,
    error: query.error,
    loading: query.loading,
    reload: query.reload,
    hasMore,
    atHostLimit,
    loadMore,
  }
}
