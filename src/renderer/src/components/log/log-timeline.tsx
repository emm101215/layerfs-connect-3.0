import { useMemo } from 'react'

import { localeTag, useI18n } from '@/i18n'

import { LogItem } from './log-item'
import type { LogEvent } from './types'

interface LogTimelineProps {
  events: LogEvent[]
  onSelect: (event: LogEvent) => void
  onOpenProject: (id: string) => void
  onOpenSession: (id: string) => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
  onOpenWorkspace: (project: string, workspaceRef: string) => void
}

export function LogTimeline({ events, onSelect, onOpenProject, onOpenSession, onOpenCommit, onOpenWorkspace }: LogTimelineProps) {
  const { t } = useI18n()
  const groups = useMemo(() => {
    const result: { key: string; label: string; events: LogEvent[] }[] = []
    const indexes = new Map<string, number>()
    for (const event of events) {
      const date = event.timestamp === null ? null : new Date(event.timestamp)
      const key = date ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : 'unknown'
      const label = date
        ? date.toLocaleDateString(localeTag(), { dateStyle: 'full' })
        : t('Time not recorded')
      const index = indexes.get(key)
      if (index === undefined) {
        indexes.set(key, result.length)
        result.push({ key, label, events: [event] })
      } else {
        result[index].events.push(event)
      }
    }
    return result
  }, [events, t])

  return (
    <ol className="flex min-w-0 flex-col" aria-label={t('LayerFS operation timeline')}>
      {groups.map((group) => (
        <li key={group.key} className="flex min-w-0 flex-col border-t first:border-t-0">
          <h2 className="flex min-w-0 items-center justify-between gap-3 border-b bg-muted/50 px-4 py-2 text-sm font-medium text-muted-foreground @min-[56rem]/workspace:px-5">
            <span className="min-w-0 truncate">{group.label}</span>
            <span className="shrink-0 tabular-nums">{group.events.length}</span>
          </h2>
          <ol className="flex min-w-0 flex-col divide-y divide-border">
            {group.events.map((event) => (
              <li key={event.id} className="min-w-0">
                <LogItem
                  event={event}
                  onSelect={onSelect}
                  onOpenProject={onOpenProject}
                  onOpenSession={onOpenSession}
                  onOpenCommit={onOpenCommit}
                  onOpenWorkspace={onOpenWorkspace}
                />
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ol>
  )
}
