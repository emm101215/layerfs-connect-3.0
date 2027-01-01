import { AlertCircle, Box, FolderTree, GitBranch, Info, LoaderCircle, PlugZap, RefreshCw } from 'lucide-react'

import { Empty } from '@/components/projects/states'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { workspaceRecords } from './use-sandbox-workspaces'
import type { SandboxEntry, WorkspaceRecord } from './types'

interface WorkspaceItemProps {
  record: WorkspaceRecord
  selected: boolean
  onSelect: () => void
  onDetails: () => void
}

export function WorkspaceItem({ record, selected, onSelect, onDetails }: WorkspaceItemProps) {
  const { t } = useI18n()
  return (
    <div className={cn('flex items-start gap-1 rounded-xl border border-transparent px-2 py-2', selected ? 'border-primary/25 bg-primary/[0.06]' : 'hover:bg-muted/50')}>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className="min-w-0 flex-1 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex min-w-0 items-center gap-2">
          <FolderTree aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium" title={record.workspaceRef}>{record.name}</span>
        </span>
        <span className="mt-1.5 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <GitBranch aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="truncate font-mono" title={record.branch}>{record.branch || t('Not reported')}</span>
        </span>
        <span className="mt-1 block truncate pl-5 font-mono text-sm text-muted-foreground" title={record.mountPath}>{record.mountPath}</span>
      </button>
      <Button type="button" variant="ghost" size="icon-xs" aria-label={t('Workspace details')} title={t('Workspace details')} onClick={onDetails}>
        <Info />
      </Button>
    </div>
  )
}

interface WorkspaceSidebarProps {
  entries: SandboxEntry[]
  projectId: string
  selectedWorkspaceRef: string | null
  onSelect: (workspaceRef: string) => void
  onDetails: (record: WorkspaceRecord) => void
  onRetry: () => void
}

export function WorkspaceSidebar({ entries, projectId, selectedWorkspaceRef, onSelect, onDetails, onRetry }: WorkspaceSidebarProps) {
  const { t } = useI18n()
  const records = workspaceRecords(entries, projectId)

  return (
    <Card className="min-h-56 min-w-0 flex-1 gap-0 overflow-hidden py-0">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle className="flex items-center gap-2">
          {t('Workspaces')}
          {entries.length > 0 && entries.every((entry) => entry.readState === 'ready') && (
            <Badge variant="secondary" className="font-normal tabular-nums">{records.length}</Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="min-h-0 flex-1 overflow-y-auto p-2">
        {entries.length === 0 ? (
          <Empty icon={FolderTree} title={t('No Sandboxes for this project')} className="min-h-48 rounded-none bg-transparent ring-0">
            {t('A Workspace appears after LayerFS mounts a side Branch in a Sandbox.')}
          </Empty>
        ) : (
          <div className="flex flex-col gap-2">
            {entries.map((entry) => {
              const itemRecords = records.filter((record) => record.sandboxName === entry.sandbox.name)
              return (
                <section key={entry.sandbox.id} className="rounded-xl bg-muted/20 p-2" aria-label={entry.sandbox.name}>
                  <header className="flex min-w-0 flex-wrap items-center gap-2 px-1 py-1">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium" title={entry.sandbox.name}>{entry.sandbox.name}</span>
                    <Badge variant="outline" className="max-w-full font-normal">
                      {entry.readState === 'loading' ? <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : entry.readState === 'error' ? <AlertCircle aria-hidden="true" /> : <Box aria-hidden="true" />}
                      <span className="truncate">{t(entry.sandbox.state || 'Unknown')}</span>
                    </Badge>
                  </header>
                  {entry.sandbox.op && (
                    <Badge variant="outline" className="mx-1 mb-1 max-w-full font-normal text-warning"><LoaderCircle aria-hidden="true" />{t('Busy')}: {[entry.sandbox.op.name, entry.sandbox.op.phase].filter(Boolean).join(' · ')}</Badge>
                  )}
                  {entry.readState === 'loading' ? (
                    <div role="status" className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                      {t('Reading Workspace details…')}
                    </div>
                  ) : entry.readState === 'error' ? (
                    <Alert variant="destructive" className="rounded-xl bg-card">
                      <AlertCircle aria-hidden="true" />
                      <AlertTitle>{t('Workspace details unavailable')}</AlertTitle>
                      <AlertDescription className="break-words font-sans text-sm">
                        {entry.error?.message || t('Unknown error')}
                        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onRetry}>
                          <RefreshCw data-icon="inline-start" />{t('Retry')}
                        </Button>
                      </AlertDescription>
                    </Alert>
                  ) : itemRecords.length === 0 ? (
                    <p className="px-3 py-3 text-sm text-muted-foreground">{t('No Workspace mounted')}</p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      <div className="px-3 pt-1"><Badge variant="outline" className="font-normal"><PlugZap aria-hidden="true" />{t('Mounted')}</Badge></div>
                      {itemRecords.map((record) => (
                        <WorkspaceItem
                          key={record.workspaceRef}
                          record={record}
                          selected={selectedWorkspaceRef === record.workspaceRef}
                          onSelect={() => onSelect(record.workspaceRef)}
                          onDetails={() => onDetails(record)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function WorkspaceList(props: WorkspaceSidebarProps) {
  return <WorkspaceSidebar {...props} />
}
