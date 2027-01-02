// Saved Sessions in this project's Store, to bring onto this host and read.
import { useState } from 'react'

import { LoadError, Loading } from '@/components/projects/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { useI18n } from '@/i18n'

interface ImportSessionDialogProps {
  project: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: (sessionId: string) => void
}

export function ImportSessionDialog({ project, open, onOpenChange, onImported }: ImportSessionDialogProps) {
  const { t } = useI18n()
  const query = useHostQuery(() => (open ? host.portableSessions(project) : Promise.resolve([])), [project, open])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [importError, setImportError] = useState<Error | null>(null)

  const importOne = async (sessionId: string) => {
    setBusyId(sessionId)
    setImportError(null)
    try {
      const result = await host.importSession({ project, sessionId })
      onImported(result.session.id)
    } catch (reason) {
      setImportError(reason instanceof Error ? reason : new Error(String(reason)))
      query.reload()
    } finally {
      setBusyId(null)
    }
  }

  const items = query.data ?? []
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Import session')}</DialogTitle>
          <DialogDescription className="sr-only">{t('Import a saved session branch from this project’s LayerFS session store to inspect its turns, tool calls and Commit attribution.')}</DialogDescription>
        </DialogHeader>
        {importError && <LoadError error={importError} what={t('Import session')} mutation />}
        {!query.data ? (
          query.error ? <LoadError error={query.error} what={t('Sessions')} onRetry={query.reload} /> : <Loading label={t('Loading…')} />
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('No saved session branches found in this project')}</p>
        ) : (
          <ul className="flex max-h-[24rem] min-w-0 flex-col gap-4 overflow-y-auto">
            {items.map((item) => (
              <li key={item.session_id} className="flex min-w-0 items-center gap-4">
                <div className="min-w-0 flex-1" title={`${item.session_id} · ${item.branch}`}>
                  <p className="truncate text-base font-medium">{item.manifest?.title || item.session_id}</p>
                  {!item.valid && item.problem ? <p className="text-sm text-destructive">{item.problem}</p> : <p className="truncate text-sm text-muted-foreground">{item.branch}</p>}
                </div>
                {item.local ? (
                  <Button type="button" variant="ghost" onClick={() => onImported(item.session_id)}>{t('Open')}</Button>
                ) : (
                  <Button type="button" variant="outline" disabled={!item.valid || busyId !== null} onClick={() => void importOne(item.session_id)}>
                    {busyId === item.session_id && <Spinner data-icon="inline-start" className="motion-reduce:animate-none" />}
                    {t('Import')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
