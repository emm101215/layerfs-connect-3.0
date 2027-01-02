import type { SessionRecordDetail } from '@shared/session-api'
import type { TracePage } from '@shared/host-api'

export interface SessionMetrics {
  turns: number
  toolCalls: number
  turnsSource: 'trace' | 'execution' | 'trace-window' | 'none'
  toolCallsSource: 'trace' | 'usage' | 'execution' | 'trace-window' | 'none'
}

/** Who ran the Session, as far as that was recorded. */
export const agentOf = (session: SessionRecordDetail, trace?: TracePage): string | null =>
  [session.provider, session.modelId].filter(Boolean).join(' ') || trace?.agents?.find(({ parent }) => parent === null)?.name || null

/** Session summary counts: only a complete Trace page supplies session-wide trace totals. */
export function sessionMetrics(session: SessionRecordDetail, trace?: TracePage): SessionMetrics {
  const records = trace?.records ?? []
  const traceComplete = Boolean(trace && trace.from === 0 && trace.records.length >= trace.total)
  const traceTurns = records.filter((row) => row.kind === 'user' && row.opens !== false).length
  const traceToolCalls = records.filter((row) => row.kind === 'tool' || row.kind === 'subagent').length
  const execTurns = session.execution?.turns
  const usageTools = session.usage?.toolCalls
  const execTools = session.execution?.toolCalls

  const turnsSource: SessionMetrics['turnsSource'] = traceComplete
    ? 'trace'
    : execTurns !== undefined
      ? 'execution'
      : trace
        ? 'trace-window'
        : 'none'
  const toolCallsSource: SessionMetrics['toolCallsSource'] = traceComplete
    ? 'trace'
    : usageTools !== undefined
      ? 'usage'
      : execTools !== undefined
        ? 'execution'
        : trace
          ? 'trace-window'
          : 'none'

  const turns = turnsSource === 'trace' ? traceTurns : turnsSource === 'execution' ? (execTurns ?? 0) : turnsSource === 'trace-window' ? traceTurns : 0
  const toolCalls = toolCallsSource === 'trace'
    ? traceToolCalls
    : toolCallsSource === 'usage'
      ? (usageTools ?? 0)
      : toolCallsSource === 'execution'
        ? (execTools ?? 0)
        : toolCallsSource === 'trace-window'
          ? traceToolCalls
          : 0

  return { turns, toolCalls, turnsSource, toolCallsSource }
}
