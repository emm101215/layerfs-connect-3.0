import { useEffect, useMemo, useRef, useState } from 'react'
import { Bot, Check, ChevronDown, Copy, FolderClosed, FolderTree, GitCommitHorizontal, TriangleAlert } from 'lucide-react'

import { normalizeOutcome, OutcomeBadge } from '@/components/shared/outcome-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { durationLabel } from '@/components/shared/attribution-utils'
import { when } from '@/data/format'
import { useI18n } from '@/i18n'

import { logCategoryLabel } from './log-model'
import type { LogEvent } from './types'

interface LogDetailPanelProps {
  event: LogEvent | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenProject: (id: string) => void
  onOpenSession: (id: string) => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
  onOpenWorkspace: (project: string, workspaceRef: string) => void
}

export function LogDetailPanel({ event, open, onOpenChange, onOpenProject, onOpenSession, onOpenCommit, onOpenWorkspace }: LogDetailPanelProps) {
  const { t } = useI18n()
  const [rawOpen, setRawOpen] = useState(false)
  const [copyState, setCopyState] = useState<{ message: string; success: boolean } | null>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const rawJson = useMemo(() => JSON.stringify(event?.raw ?? {}, null, 2), [event])

  useEffect(() => {
    setCopyState(null)
    setRawOpen(false)
  }, [event?.id])

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopyState({ message: t('{label} copied.', { label }), success: true })
    } catch {
      setCopyState({ message: t('Copy failed. Select and copy the value manually.'), success: false })
    }
  }

  const navigate = (action: () => void) => {
    onOpenChange(false)
    action()
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {event && (
        <SheetContent
          side="right"
          className="w-full max-w-none overflow-y-auto sm:max-w-xl"
          onOpenAutoFocus={() => {
            if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) openerRef.current = document.activeElement
          }}
          onCloseAutoFocus={(event) => {
            const opener = openerRef.current
            if (opener && opener.isConnected) {
              event.preventDefault()
              opener.focus({ preventScroll: true })
            }
          }}
        >
          <SheetHeader className="pr-12">
            <div className="flex flex-wrap items-center gap-2 pb-1">
              <Badge variant="outline" className="font-normal">{t(logCategoryLabel(event.type))}</Badge>
              <OutcomeBadge outcome={event.outcome} errorCode={event.errorCode === 'Unknown' ? null : event.errorCode} />
            </div>
            <SheetTitle className="font-mono break-all">{event.title}</SheetTitle>
            <SheetDescription className="font-sans text-sm leading-relaxed">
              {event.description ?? t('LayerFS operation recorded in the Session journal.')}
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-4 px-4 pb-6 font-sans text-sm">
            {(event.errorMessage || (event.errorCode && normalizeOutcome(event.outcome, event.errorCode) !== 'success')) && (
              <Alert variant={['failed', 'refused'].includes(normalizeOutcome(event.outcome, event.errorCode)) ? 'destructive' : 'default'} className="rounded-xl font-sans">
                <TriangleAlert aria-hidden="true" />
                <AlertTitle className="flex flex-wrap items-center gap-2 font-sans text-sm font-medium">
                  <span>{t('Operation error or refusal')}</span>
                  {event.errorCode && <Badge variant="outline" className="font-sans font-normal">{event.errorCode}</Badge>}
                </AlertTitle>
                <AlertDescription className="font-sans text-sm leading-relaxed break-words">
                  {event.errorMessage ?? t('No error message was recorded; the outcome is not shown as success.')}
                </AlertDescription>
              </Alert>
            )}

            <section className="flex flex-col gap-2.5 border-t pt-4">
              <h3 className="text-sm font-medium text-foreground">{t('Event context')}</h3>
              <dl className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-2 rounded-xl bg-muted/30 p-3.5 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
                <Fact label={t('Timestamp')} value={event.timestamp === null ? null : when(event.timestamp)} />
                <Fact label={t('Project')} value={event.projectId} mono />
                <Fact label={t('Session')} value={event.sessionId} mono />
                <Fact label={t('Branch')} value={event.branchId} mono />
                <Fact label={t('Commit')} value={event.commitId} mono />
                <Fact label={t('Workspace')} value={event.workspaceRef} mono />
                <Fact label={t('Operation ID')} value={event.operationId} mono />
                <Fact label={t('Agent')} value={event.agentId} mono />
                <Fact label={t('Operation source')} value={event.source} mono />
                <Fact label={t('Execution result')} value={event.outcome} />
                <Fact label={t('Recorded status')} value={event.status} />
                <Fact label={t('Duration')} value={durationLabel(event.duration)} mono />
              </dl>
            </section>

            <section className="flex flex-col gap-2 border-t pt-4">
              <h3 className="text-sm font-medium text-foreground">{t('Recorded file paths')}</h3>
              {event.filePaths.length > 0 ? (
                <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto rounded-xl bg-muted/30 p-2">
                  {event.filePaths.map((path) => (
                    <li key={path} className="flex min-w-0 items-start gap-1 rounded-lg px-2 py-1">
                      <code className="min-w-0 flex-1 font-mono text-sm break-all">{path}</code>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t('Copy file path: {path}', { path })} onClick={() => void copy(path, t('File path'))}>
                        <Copy aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-muted-foreground">{t('No file paths were recorded for this operation.')}</p>}
            </section>

            <section className="flex flex-col gap-2 border-t pt-4">
              <h3 className="text-sm font-medium text-foreground">{t('Related objects')}</h3>
              <div className="flex flex-wrap gap-2">
                {event.projectId && <Button size="sm" variant="outline" onClick={() => navigate(() => onOpenProject(event.projectId!))}><FolderClosed data-icon="inline-start" />{t('Open Project')}</Button>}
                {event.sessionId && <Button size="sm" variant="outline" onClick={() => navigate(() => onOpenSession(event.sessionId!))}><Bot data-icon="inline-start" />{t('Open Session page')}</Button>}
                {event.projectId && event.commitId && <Button size="sm" variant="outline" onClick={() => navigate(() => onOpenCommit(event.projectId!, event.branchId ?? undefined, event.commitId!))}><GitCommitHorizontal data-icon="inline-start" />{t('Open Commit in History')}</Button>}
                {event.projectId && event.workspaceRef && <Button size="sm" variant="outline" onClick={() => navigate(() => onOpenWorkspace(event.projectId!, event.workspaceRef!))}><FolderTree data-icon="inline-start" />{t('Open Workspace')}</Button>}
                {event.commitId && <Button size="sm" variant="ghost" onClick={() => void copy(event.commitId!, t('Commit ID'))}><Copy data-icon="inline-start" />{t('Copy Commit ID')}</Button>}
              </div>
              <p aria-live="polite" className="min-h-6 text-sm text-muted-foreground">
                {copyState && (
                  <span className="inline-flex items-center gap-1.5">
                    {copyState.success ? <Check aria-hidden="true" className="size-4" /> : <TriangleAlert aria-hidden="true" className="size-4 text-warning" />}
                    {copyState.message}
                  </span>
                )}
              </p>
            </section>

            <section className="border-t pt-4">
              <Collapsible open={rawOpen} onOpenChange={setRawOpen}>
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="w-full justify-between">
                    {t('Raw event data (JSON)')}
                    <ChevronDown aria-hidden="true" className={rawOpen ? 'rotate-180 transition-transform motion-reduce:transition-none' : 'transition-transform motion-reduce:transition-none'} />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-2">
                  <pre className="max-h-96 overflow-auto rounded-xl bg-code-background p-3.5 font-mono text-sm whitespace-pre-wrap break-all text-foreground">{rawJson}</pre>
                </CollapsibleContent>
              </Collapsible>
            </section>
          </div>
        </SheetContent>
      )}
    </Sheet>
  )
}

function Fact({ label, value, mono = false }: { label: string; value: string | null; mono?: boolean }) {
  return (
    <>
      <dt className="min-w-0 text-muted-foreground">{label}</dt>
      <dd className={mono ? 'min-w-0 break-all font-mono text-sm' : 'min-w-0 break-words font-sans text-sm'}>{value ?? '—'}</dd>
    </>
  )
}
