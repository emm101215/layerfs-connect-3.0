import { Activity, Bot, Box, FileText, FolderClosed, FolderTree, GitBranch, GitCommitHorizontal, Settings2, Terminal, type LucideIcon } from 'lucide-react'

import { OutcomeBadge } from '@/components/shared/outcome-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ago, shortId, when } from '@/data/format'
import { useI18n } from '@/i18n'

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

export function LogItem({ event, onSelect, onOpenProject, onOpenSession, onOpenCommit, onOpenWorkspace }: LogItemProps) {
  const { t } = useI18n()
  const Icon = CATEGORY_ICONS[event.type]
  const hasContext = Boolean(event.projectId || event.sessionId || event.branchId || event.commitId || event.workspaceRef)

  return (
    <article className="grid min-w-0 grid-cols-[2rem_minmax(0,1fr)] gap-3">
      <div className="flex flex-col items-center" aria-hidden="true">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground">
          <Icon className="size-4" />
        </span>
        <span className="mt-2 w-px min-h-4 flex-1 bg-border" />
      </div>

      <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
        <Button
          type="button"
          variant="ghost"
          onClick={() => onSelect(event)}
          className="h-auto w-full items-start justify-start rounded-none px-4 py-3.5 text-left whitespace-normal"
          aria-label={t('Open log event: {operation}', { operation: event.title })}
        >
          <span className="flex w-full min-w-0 flex-col gap-2">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-normal">
                <Icon aria-hidden="true" />{t(logCategoryLabel(event.type))}
              </Badge>
              <OutcomeBadge outcome={event.outcome} errorCode={event.errorCode} />
              <span className="ml-auto font-sans text-sm font-normal text-muted-foreground tabular-nums" title={when(event.timestamp)}>
                {ago(event.timestamp)}
              </span>
            </span>
            <code className="font-mono text-sm font-medium break-all text-foreground">{event.title}</code>
            <span className="font-sans text-sm font-normal leading-relaxed break-words text-muted-foreground">
              {event.description ?? t('LayerFS operation recorded in the Session journal.')}
            </span>
          </span>
        </Button>

        {hasContext && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2.5">
            {event.projectId && (
              <Button type="button" variant="link" size="sm" onClick={() => onOpenProject(event.projectId!)} className="h-auto max-w-full justify-start px-0 font-mono font-normal" title={event.projectId}>
                <FolderClosed data-icon="inline-start" /><span className="truncate">{event.projectId}</span>
              </Button>
            )}
            {event.sessionId && (
              <Button type="button" variant="link" size="sm" onClick={() => onOpenSession(event.sessionId!)} className="h-auto max-w-full justify-start px-0 font-mono font-normal" title={event.sessionTitle ?? event.sessionId}>
                <Bot data-icon="inline-start" /><span className="truncate">{event.sessionTitle ?? event.sessionId}</span>
              </Button>
            )}
            {event.branchId && (
              <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground" title={event.branchId}>
                <GitBranch aria-hidden="true" className="size-3.5 shrink-0" /><code className="truncate font-mono text-foreground">{event.branchId}</code>
              </span>
            )}
            {event.commitId && (event.projectId ? (
              <Button type="button" variant="link" size="sm" onClick={() => onOpenCommit(event.projectId!, event.branchId ?? undefined, event.commitId!)} className="h-auto px-0 font-mono font-normal" title={`${event.commitId} · ${t('Open Commit in History')}`}>
                <GitCommitHorizontal data-icon="inline-start" />{shortId(event.commitId)}
              </Button>
            ) : <code className="font-mono text-sm" title={event.commitId}>{shortId(event.commitId)}</code>)}
            {event.workspaceRef && (event.projectId ? (
              <Button type="button" variant="link" size="sm" onClick={() => onOpenWorkspace(event.projectId!, event.workspaceRef!)} className="h-auto max-w-full justify-start px-0 font-mono font-normal" title={event.workspaceRef}>
                <FolderTree data-icon="inline-start" /><span className="truncate">{event.workspaceRef}</span>
              </Button>
            ) : <code className="font-mono text-sm break-all">{event.workspaceRef}</code>)}
          </div>
        )}
      </div>
    </article>
  )
}
