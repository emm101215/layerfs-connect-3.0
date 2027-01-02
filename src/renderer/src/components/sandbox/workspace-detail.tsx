import { useRef, useState } from 'react'
import { Box, Check, CircleAlert, Copy, ExternalLink, LoaderCircle, PlugZap, Unplug } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { when } from '@/data/format'
import { useI18n } from '@/i18n'
import { sandboxCanUnmount } from './use-sandbox-workspaces'
import type { WorkspaceRecord } from './types'

function Fact({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <>
      <dt className="min-w-0 text-muted-foreground">{label}</dt>
      <dd className={mono ? 'min-w-0 break-all font-mono text-sm' : 'min-w-0 break-words font-sans text-sm'}>{value}</dd>
    </>
  )
}

function CopyValue({ value, label }: { value: string; label: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="px-2 font-normal text-muted-foreground hover:text-foreground"
      aria-label={failed ? t('Copy failed') : copied ? t('Copied') : label}
      title={failed ? t('Copy failed') : copied ? t('Copied') : label}
      onClick={() => {
        setFailed(false)
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1500)
        }).catch(() => {
          setCopied(false)
          setFailed(true)
        })
      }}
    >
      {failed ? <CircleAlert data-icon="inline-start" className="text-destructive" /> : copied ? <Check data-icon="inline-start" className="text-success" /> : <Copy data-icon="inline-start" />}
      <span>{failed ? t('Copy failed') : copied ? t('Copied') : label}</span>
    </Button>
  )
}

interface WorkspaceDetailPanelProps {
  record: WorkspaceRecord | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenProject: (id: string) => void
  onOpenSession: (id: string) => void
  onUnmount: (record: WorkspaceRecord) => void
  mutationPending?: boolean
}

export function WorkspaceDetailPanel({ record, open, onOpenChange, onOpenProject, onOpenSession, onUnmount, mutationPending = false }: WorkspaceDetailPanelProps) {
  const { t } = useI18n()
  const openerRef = useRef<HTMLElement | null>(null)
  const canUnmount = record ? sandboxCanUnmount(record.sandbox) : false
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="w-full overflow-y-auto sm:max-w-lg"
        aria-describedby="workspace-detail-description"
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
        {record && (
          <>
            <SheetHeader className="border-b">
              <SheetTitle>{record.name}</SheetTitle>
              <SheetDescription id="workspace-detail-description">
                {t('A LayerFS Workspace mounted in Sandbox {name}.', { name: record.sandboxName })}
              </SheetDescription>
              <div className="flex flex-wrap gap-2 pt-2">
                <Badge variant="outline"><PlugZap aria-hidden="true" />{t('Mounted')}</Badge>
                <Badge variant="outline"><Box aria-hidden="true" />{t(record.runtimeStatus || 'Unknown')}</Badge>
                {record.operation && <Badge variant="outline" className="text-warning"><LoaderCircle aria-hidden="true" />{t('Busy')}</Badge>}
              </div>
            </SheetHeader>
            <div className="flex flex-col gap-4 overflow-y-auto px-4">
              <dl className="grid min-w-0 grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 rounded-xl bg-muted/30 p-3.5 text-sm">
                <Fact label={t('Project')} value={record.projectId} mono />
                <Fact label={t('Sandbox')} value={record.sandboxName} mono />
                <Fact label={t('Runtime state')} value={t(record.runtimeStatus || 'Unknown')} />
                <Fact label={t('Runtime ID')} value={record.runtimeId ?? t('Not reported')} mono />
                <Fact label={t('Session')} value={record.sessionId ?? t('Not reported')} mono={record.sessionId !== null} />
                <Fact label={t('Branch')} value={record.branch || t('Not reported')} mono />
                <Fact label={t('Mount path')} value={record.mountPath} mono />
                <Fact label={t('Workspace ref')} value={record.workspaceRef} mono />
                <Fact label={t('Revision')} value={record.revision === null ? t('Not reported') : String(record.revision)} mono />
                <Fact label={t('Root')} value={record.root ?? t('Not reported')} mono />
                <Fact label={t('Created')} value={when(record.createdAt)} />
                <Fact label={t('Last updated')} value={record.lastUpdated === null ? t('Not reported') : when(record.lastUpdated)} />
                {record.operation && <Fact label={t('Operation')} value={record.operation} />}
              </dl>
              <div className="flex flex-wrap items-center gap-1.5">
                <CopyValue value={record.mountPath} label={t('Copy mount path')} />
                <CopyValue value={record.workspaceRef} label={t('Copy Workspace ref')} />
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenProject(record.projectId)}>
                  <ExternalLink data-icon="inline-start" />{t('Open Project')}
                </Button>
                {record.sessionId && (
                  <Button type="button" variant="outline" size="sm" onClick={() => onOpenSession(record.sessionId!)}>
                    <ExternalLink data-icon="inline-start" />{t('Open Session')}
                  </Button>
                )}
              </div>
              {!canUnmount && (
                <p className="rounded-xl bg-muted/30 p-3 text-sm text-muted-foreground">
                  {t('Unmount is disabled until LayerFS confirms an idle Sandbox and readable Workspace details. Busy and Unknown states are not treated as idle.')}
                </p>
              )}
            </div>
            <SheetFooter className="flex-row justify-end border-t">
              <Button type="button" variant="outline" disabled={!canUnmount || mutationPending} onClick={() => onUnmount(record)}>
                <Unplug data-icon="inline-start" />{t('Unmount Workspace')}
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
