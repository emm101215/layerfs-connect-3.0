import { Activity, Bot, Box, FileText, FolderClosed, FolderTree, GitBranch, GitCommitHorizontal, Settings2, Terminal, type LucideIcon } from 'lucide-react'

import { OutcomeBadge } from '@/components/shared/outcome-badge'
import { durationLabel } from '@/components/shared/attribution-utils'
import { Button } from '@/components/ui/button'
import { shortId, when } from '@/data/format'
import { localeTag, useI18n } from '@/i18n'

import { logCategoryLabel } from './log-model'
import type { LogCategory, LogEvent } from './types'

const CATEGORY_ICONS: Record<LogCategory, LucideIcon> = {
  project: FolderClosed,
  session: Bot,
  commit: GitCommitHorizontal,
  branch: GitBranch,
  workspace: FolderTree,
  file: FileText,
  sandbox: Box,
  terminal: Terminal,
  system: Settings2,
  other: Activity,
}

interface LogItemProps {
  event: LogEvent
  onSelect: (event: LogEvent) => void
  onOpenProject: (id: string) => void
  onOpenSession: (id: string) => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
  onOpenWorkspace: (project: string, workspaceRef: string) => void
}

const timeOfDay = (timestamp: number) =>
  new Intl.DateTimeFormat(localeTag(), { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(timestamp))

export function LogItem({ event, onSelect, onOpenProject, onOpenSession, onOpenCommit, onOpenWorkspace }: LogItemProps) {
  const { t } = useI18n()
  const Icon = CATEGORY_ICONS[event.type]
  const hasContext = Boolean(event.projectId || event.sessionId || event.branchId || event.commitId || event.workspaceRef)

  return (
    <article className="min-w-0 px-4 py-3 transition-colors duration-150 hover:bg-muted/35 focus-within:bg-muted/30 motion-reduce:transition-none @min-[56rem]/workspace:px-5">
      <div className="grid min-w-0 grid-cols-[4.75rem_minmax(0,1fr)] items-start gap-3">
        <time
          className="pt-0.5 font-mono text-sm leading-6 whitespace-nowrap text-muted-foreground tabular-nums"
          dateTime={event.timestamp === null ? undefined : new Date(event.timestamp).toISOString()}
          title={event.timestamp === null ? t('Time not recorded') : when(event.timestamp)}
        >
          {event.timestamp === null ? '—' : timeOfDay(event.timestamp)}
        </time>

        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onSelect(event)}
              className="h-auto min-h-6 min-w-0 shrink justify-start rounded-md px-0 py-0 text-left whitespace-normal hover:bg-transparent focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={t('Open log event: {operation}', { operation: event.title })}
            >
              <span className="min-w-0 break-all font-mono text-sm font-medium text-foreground underline-offset-4 group-hover/button:underline">{event.title}</span>
            </Button>
            <OutcomeBadge
              outcome={event.outcome}
              errorCode={event.errorCode === 'Unknown' ? null : event.errorCode}
              className="ml-auto shrink-0"
            />
          </div>

          {event.description && (
            <p className="min-w-0 break-words font-sans text-sm leading-relaxed text-muted-foreground">{event.description}</p>
          )}

          <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex shrink-0 items-center gap-1.5 pr-0.5">
              <Icon aria-hidden="true" className="size-3.5" />
              {t(logCategoryLabel(event.type))}
            </span>
            {event.duration !== null && (
              <span className="shrink-0 pr-0.5 font-mono text-sm tabular-nums" title={t('Duration')}>
                {durationLabel(event.duration)}
              </span>
            )}
            {hasContext && <span aria-hidden="true" className="mx-0.5 h-3.5 w-px shrink-0 bg-border" />}
            {hasContext && (
              <>
              {event.projectId && (
                <Button type="button" variant="ghost" size="xs" onClick={() => onOpenProject(event.projectId!)} className="h-7 min-w-0 max-w-full px-1 font-normal text-muted-foreground hover:text-foreground" title={event.projectId}>
                  <FolderClosed data-icon="inline-start" aria-hidden="true" />
                  <span className="truncate font-mono">{event.projectId}</span>
                </Button>
              )}
              {event.sessionId && (
                <Button type="button" variant="ghost" size="xs" onClick={() => onOpenSession(event.sessionId!)} className="h-7 min-w-0 max-w-full px-1 font-normal text-muted-foreground hover:text-foreground" title={event.sessionTitle ? `${event.sessionTitle} · ${event.sessionId}` : event.sessionId}>
                  <Bot data-icon="inline-start" aria-hidden="true" />
                  <span className="truncate font-sans">{event.sessionTitle ?? event.sessionId}</span>
                </Button>
              )}
              {event.branchId && (
                <span className="inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 px-1 text-muted-foreground" title={event.branchId}>
                  <GitBranch aria-hidden="true" className="size-3.5 shrink-0" />
                  <code className="truncate font-mono text-foreground">{event.branchId}</code>
                </span>
              )}
              {event.commitId && (event.projectId ? (
                <Button type="button" variant="ghost" size="xs" onClick={() => onOpenCommit(event.projectId!, event.branchId ?? undefined, event.commitId!)} className="h-7 min-w-0 max-w-full px-1 font-normal text-muted-foreground hover:text-foreground" title={`${event.commitId} · ${t('Open Commit in History')}`}>
                  <GitCommitHorizontal data-icon="inline-start" aria-hidden="true" />
                  <span className="font-mono">{shortId(event.commitId)}</span>
                </Button>
              ) : <code className="px-1 font-mono text-sm text-foreground" title={event.commitId}>{shortId(event.commitId)}</code>)}
              {event.workspaceRef && (event.projectId ? (
                <Button type="button" variant="ghost" size="xs" onClick={() => onOpenWorkspace(event.projectId!, event.workspaceRef!)} className="h-7 min-w-0 max-w-full px-1 font-normal text-muted-foreground hover:text-foreground" title={event.workspaceRef}>
                  <FolderTree data-icon="inline-start" aria-hidden="true" />
                  <span className="truncate font-mono">{event.workspaceRef}</span>
                </Button>
              ) : <code className="min-w-0 break-all px-1 font-mono text-sm text-foreground" title={event.workspaceRef}>{event.workspaceRef}</code>)}
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
