import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SessionRecordSummary } from '@shared/session-api'

import { host, onHostEvent } from '@/host/client'
import { onReadable } from '@/host/start'
import { keepAnswer, lastAnswer } from '@/host/use-host'

const KEY = 'sessions'

export const sessionProject = (session: SessionRecordSummary): string | null =>
  session.project ?? session.scenario?.project ?? null

/** Recorded session summaries from the local journal store; never starts a session. */
export function useSessionRecords(tick?: unknown) {
  // What was last read shows at once, so a list ordered by it does not reorder as a page opens.
  const [sessions, setSessions] = useState(() => lastAnswer<SessionRecordSummary[]>(KEY))
  const [error, setError] = useState<Error | undefined>()
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false
    host.sessions()
      .then((list) => { keepAnswer(KEY, list); if (!cancelled) { setSessions(list); setError(undefined) } })
      .catch((reason: unknown) => { if (!cancelled) setError(reason instanceof Error ? reason : new Error(String(reason))) })
    return () => { cancelled = true }
  }, [tick, version])

  useEffect(() => onHostEvent((event) => {
    if (event.type === 'session-journal') reload()
  }), [reload])
  useEffect(() => onReadable(reload), [reload])

  return { sessions, error, reload }
}

/** The Sessions that came from another installation, by id. An older Host says so of the Session, and not of what was done in it. */
export function useImportedSessions(): ReadonlySet<string> {
  const { sessions } = useSessionRecords()
  return useMemo(() => new Set((sessions ?? []).filter(({ imported }) => imported).map(({ id }) => id)), [sessions])
}
