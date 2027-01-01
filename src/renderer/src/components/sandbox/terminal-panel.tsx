import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, Ban, Box, Check, CircleAlert, Copy, Eraser, LoaderCircle, Play, PlugZap, Settings2, Square, TerminalSquare, Unplug } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/i18n'
import { terminalAdapter } from './terminal-adapter'
import type { TerminalCommand, TerminalSession, WorkspaceRecord } from './types'

const localId = () => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `local-${Date.now()}-${Math.random().toString(36).slice(2)}`

function commandText(command: TerminalCommand): string {
  const output = [`$ ${command.command}`]
  if (command.stdout) output.push(command.stdout)
  if (command.stderr) output.push(command.stderr)
  if (command.status === 'not-executed') output.push('[Not executed]')
  if (command.exitCode !== null) output.push(`[exit ${command.exitCode}]`)
  return output.join('\n')
}

interface TerminalToolbarProps {
  record: WorkspaceRecord
  session: TerminalSession | null
  executing: boolean
  copied: boolean
  copyFailed: boolean
  hasCommands: boolean
  autoScroll: boolean
  onAutoScrollChange: (value: boolean) => void
  onClear: () => void
  onCopy: () => void
  onInterrupt: () => void
}

export function TerminalToolbar({ record, session, executing, copied, copyFailed, hasCommands, autoScroll, onAutoScrollChange, onClear, onCopy, onInterrupt }: TerminalToolbarProps) {
  const { t } = useI18n()
  const connection = session?.connectionStatus ?? 'connecting'
  return (
    <CardHeader className="border-b gap-2 px-4 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <TerminalSquare aria-hidden="true" className="size-4 text-muted-foreground" />
        <CardTitle className="min-w-0 truncate">{record.sandboxName}</CardTitle>
        <Badge variant="outline" className="font-normal">
          {connection === 'connected' ? <PlugZap aria-hidden="true" /> : connection === 'connecting' ? <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : connection === 'error' ? <CircleAlert aria-hidden="true" /> : <Unplug aria-hidden="true" />}
          {t(connection === 'connected' ? 'Connected' : connection === 'connecting' ? 'Connecting' : connection === 'error' ? 'Error' : 'Disconnected')}
        </Badge>
        <Badge variant="outline" className="font-normal"><Box aria-hidden="true" />{t(record.runtimeStatus || 'Unknown')}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t('Clear terminal')} title={t('Clear terminal')} disabled={!hasCommands} onClick={onClear}>
          <Eraser />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={copyFailed ? t('Copy failed') : t('Copy terminal output')} title={copyFailed ? t('Copy failed') : t('Copy terminal output')} disabled={!hasCommands} onClick={onCopy}>
          {copyFailed ? <CircleAlert /> : copied ? <Check /> : <Copy />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('Interrupt command')}
          title={t('Interrupt command')}
          disabled={!terminalAdapter.interruptSupported || !executing}
          onClick={onInterrupt}
        >
          <Square />
        </Button>
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t('Terminal settings')} title={t('Terminal settings')}>
              <Settings2 />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end">
            <PopoverHeader>
              <PopoverTitle>{t('Terminal settings')}</PopoverTitle>
              <PopoverDescription>{t('Real shell and PTY settings become available with a terminal Host API.')}</PopoverDescription>
            </PopoverHeader>
            <label className="flex items-center justify-between gap-3 rounded-lg px-1 py-2 text-sm">
              <span>{t('Auto-scroll output')}</span>
              <Switch checked={autoScroll} onCheckedChange={onAutoScrollChange} aria-label={t('Auto-scroll output')} />
            </label>
          </PopoverContent>
        </Popover>
      </div>
      <div className="col-span-full flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="min-w-0 truncate font-mono" title={session?.workingDirectory ?? undefined}>
          {t('Working directory')}: {session?.workingDirectory ?? t('Unavailable')}
        </span>
        <span>{t(executing ? 'Executing' : session?.executionStatus === 'interrupted' ? 'Interrupted' : session?.executionStatus === 'error' ? 'Error' : 'Idle')}</span>
      </div>
    </CardHeader>
  )
}

interface TerminalOutputProps {
  commands: TerminalCommand[]
  autoScroll: boolean
  onAutoScrollChange: (value: boolean) => void
}

export function TerminalOutput({ commands, autoScroll, onAutoScrollChange }: TerminalOutputProps) {
  const { t } = useI18n()
  const viewport = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (autoScroll && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight
  }, [commands, autoScroll])

  return (
    <div
      ref={viewport}
      role="log"
      tabIndex={0}
      aria-label={t('Terminal output')}
      onScroll={(event) => {
        const element = event.currentTarget
        onAutoScrollChange(element.scrollHeight - element.scrollTop - element.clientHeight < 24)
      }}
      className="min-h-64 flex-1 overflow-auto bg-terminal-background p-4 font-mono text-sm text-terminal-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-terminal-muted"
    >
      {commands.length === 0 ? (
        <Empty className="min-h-56 border-0 bg-transparent text-terminal-foreground">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="border-terminal-border bg-transparent text-terminal-muted">
              <TerminalSquare aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle className="text-terminal-foreground">{t('Terminal disconnected')}</EmptyTitle>
            <EmptyDescription className="max-w-lg font-sans text-sm text-terminal-muted">
              {t('This Host has no terminal or PTY API. Drafts can be recorded locally as Not executed; no command is sent to LayerFS.')}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-4">
          {commands.map((command) => (
            <article key={command.id} className="flex flex-col gap-2 border-b border-terminal-border pb-4 last:border-0">
              <div className="flex items-start gap-2">
                <span aria-hidden="true" className="shrink-0 text-terminal-success">$</span>
                <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-sm">{command.command}</pre>
              </div>
              {command.stdout && <pre className="whitespace-pre-wrap break-words font-mono text-sm text-terminal-foreground">{command.stdout}</pre>}
              {command.stderr && <pre className="whitespace-pre-wrap break-words font-mono text-sm text-terminal-error">{command.stderr}</pre>}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-sm text-terminal-muted">
                {command.status === 'not-executed' && (
                  <span className="inline-flex items-center gap-1.5">
                    <Ban aria-hidden="true" className="size-3.5" />
                    {t('Not executed — no command was sent')}
                  </span>
                )}
                {command.status === 'executing' && <span>{t('Executing')}</span>}
                {command.status === 'interrupted' && <span>{t('Interrupted')}</span>}
                {command.exitCode !== null && <span className="tabular-nums">{t('Exit code')}: {command.exitCode}</span>}
                {command.durationMs !== null && <span className="tabular-nums">{command.durationMs} ms</span>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

interface TerminalInputProps {
  draft: string
  disabled: boolean
  executing: boolean
  workingDirectory: string | null
  interruptSupported: boolean
  onDraftChange: (value: string) => void
  onSubmit: () => void
  onPrevious: () => void
  onNext: () => void
  onInterrupt: () => void
}

export function TerminalInput({ draft, disabled, executing, workingDirectory, interruptSupported, onDraftChange, onSubmit, onPrevious, onNext, onInterrupt }: TerminalInputProps) {
  const { t } = useI18n()
  return (
    <div className="shrink-0 border-t border-terminal-border bg-terminal-background p-3 text-terminal-foreground">
      <div className="mb-2 flex min-w-0 items-center gap-2 text-sm text-terminal-muted">
        <span className="shrink-0">{t('Working directory')}</span>
        <span className="truncate font-mono" title={workingDirectory ?? undefined}>{workingDirectory ?? t('Unavailable')}</span>
      </div>
      <div className="flex items-end gap-2">
        <Textarea
          value={draft}
          disabled={disabled || executing}
          aria-label={t('Command draft')}
          placeholder={t('Write a multiline command draft. It will not execute without a real terminal adapter.')}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.ctrlKey && event.key.toLowerCase() === 'c' && executing && interruptSupported) {
              event.preventDefault()
              onInterrupt()
            } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              onSubmit()
            } else if (event.altKey && event.key === 'ArrowUp') {
              event.preventDefault()
              onPrevious()
            } else if (event.altKey && event.key === 'ArrowDown') {
              event.preventDefault()
              onNext()
            }
          }}
          className="max-h-40 min-h-20 resize-y rounded-xl border-terminal-border bg-transparent font-mono text-sm text-terminal-foreground placeholder:text-terminal-muted focus-visible:border-terminal-muted focus-visible:ring-terminal-muted/30"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || executing || !draft.trim()}
          className="border-terminal-border bg-transparent text-terminal-foreground hover:bg-terminal-border/40 hover:text-terminal-foreground"
          title={terminalAdapter.executionSupported ? t('Execute command') : t('Record locally without executing')}
          onClick={onSubmit}
        >
          <Play data-icon="inline-start" />
          {terminalAdapter.executionSupported ? t('Run') : t('Record draft')}
        </Button>
      </div>
      <p className="mt-2 font-sans text-sm text-terminal-muted">{t('Ctrl+Enter records the draft · Alt+Up/Down browses command history · Ctrl+C interruption requires a real adapter')}</p>
    </div>
  )
}

export function TerminalStatusBar({ session, commandCount }: { session: TerminalSession | null; commandCount: number }) {
  const { t } = useI18n()
  return (
    <div className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-2 border-t bg-card px-4 py-2 text-sm text-muted-foreground">
      <span>{t(session?.connectionStatus === 'connected' ? 'Connected' : session?.connectionStatus === 'connecting' ? 'Connecting' : session?.connectionStatus === 'error' ? 'Error' : 'Disconnected')}</span>
      <span className="tabular-nums">{t('{n} local entries', { n: commandCount })}</span>
    </div>
  )
}

export function TerminalPanel({ record }: { record: WorkspaceRecord | null }) {
  const { t } = useI18n()
  const [session, setSession] = useState<TerminalSession | null>(null)
  const [histories, setHistories] = useState<Record<string, TerminalCommand[]>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [historyIndex, setHistoryIndex] = useState<number | null>(null)
  const [autoScroll, setAutoScroll] = useState(true)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const [executing, setExecuting] = useState(false)
  const sessionGeneration = useRef(0)
  const sessionRef = useRef<TerminalSession | null>(null)
  const workspaceRef = record?.workspaceRef ?? null
  const mountIdentity = workspaceRef ? JSON.stringify([
    record?.runtimeId ?? null,
    record?.revision ?? null,
    record?.root ?? null,
    record?.baseLayer ?? null,
  ]) : null
  const commands = workspaceRef ? histories[workspaceRef] ?? [] : []
  const draft = workspaceRef ? drafts[workspaceRef] ?? '' : ''
  const submitted = useMemo(() => commands.map((command) => command.command), [commands])

  useEffect(() => {
    const generation = ++sessionGeneration.current
    let disposed = false
    let ownedSession: TerminalSession | null = null
    const disconnect = (candidate: TerminalSession) => {
      if (candidate.connectionStatus !== 'connected' && candidate.connectionStatus !== 'error') return
      void terminalAdapter.disconnect(candidate).catch(() => undefined)
    }
    sessionRef.current = null
    setSession(null)
    setHistoryIndex(null)
    setExecuting(false)
    if (!workspaceRef) {
      return () => {
        disposed = true
        if (sessionGeneration.current === generation) sessionGeneration.current += 1
      }
    }
    void terminalAdapter.connect(workspaceRef).then((next) => {
      if (disposed || sessionGeneration.current !== generation) {
        disconnect(next)
        return
      }
      ownedSession = next
      sessionRef.current = next
      setSession(next)
    }).catch((cause: unknown) => {
      if (disposed || sessionGeneration.current !== generation) return
      const failedSession: TerminalSession = {
        id: localId(),
        workspaceRef,
        connectionStatus: 'error',
        workingDirectory: null,
        executionStatus: 'error',
        createdAt: Date.now(),
        error: cause instanceof Error ? cause.message : String(cause),
      }
      ownedSession = failedSession
      sessionRef.current = failedSession
      setSession(failedSession)
    })
    return () => {
      disposed = true
      if (sessionGeneration.current === generation) sessionGeneration.current += 1
      if (ownedSession) {
        disconnect(ownedSession)
        ownedSession = null
      }
      sessionRef.current = null
    }
  }, [workspaceRef, mountIdentity])

  if (!record) {
    return (
      <Card className="min-h-[28rem] min-w-0 flex-1 items-center justify-center">
        <Empty className="border-0">
          <EmptyHeader>
            <EmptyMedia variant="icon"><TerminalSquare aria-hidden="true" /></EmptyMedia>
            <EmptyTitle>{t('Select a Workspace')}</EmptyTitle>
            <EmptyDescription className="text-sm">{t('The terminal keeps a separate local draft and history for each Workspace.')}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Card>
    )
  }

  const updateCommands = (update: (current: TerminalCommand[]) => TerminalCommand[]) => {
    setHistories((current) => ({ ...current, [record.workspaceRef]: update(current[record.workspaceRef] ?? []) }))
  }

  const submit = () => {
    const command = draft.trim()
    if (!command || executing) return
    if (!terminalAdapter.executionSupported || !session || session.connectionStatus !== 'connected') {
      updateCommands((current) => [...current, {
        id: localId(),
        command,
        stdout: '',
        stderr: '',
        exitCode: null,
        startedAt: Date.now(),
        completedAt: null,
        durationMs: null,
        status: 'not-executed',
      }])
      setDrafts((current) => ({ ...current, [record.workspaceRef]: '' }))
      setHistoryIndex(null)
      return
    }

    const id = localId()
    const startedAt = Date.now()
    const generation = sessionGeneration.current
    const sessionId = session.id
    const isCurrentSession = () => sessionGeneration.current === generation && sessionRef.current?.id === sessionId
    setExecuting(true)
    updateCommands((current) => [...current, { id, command, stdout: '', stderr: '', exitCode: null, startedAt, completedAt: null, durationMs: null, status: 'executing' }])
    setDrafts((current) => ({ ...current, [record.workspaceRef]: '' }))
    void terminalAdapter.execute(session, {
      command,
      onStdout: (chunk) => updateCommands((current) => current.map((item) => item.id === id ? { ...item, stdout: item.stdout + chunk } : item)),
      onStderr: (chunk) => updateCommands((current) => current.map((item) => item.id === id ? { ...item, stderr: item.stderr + chunk } : item)),
    }).then((result) => {
      updateCommands((current) => current.map((item) => item.id === id ? { ...result, id, command } : item))
      if (isCurrentSession()) setSession((current) => current?.id === sessionId ? { ...current, executionStatus: 'idle' } : current)
    }).catch((cause: unknown) => {
      updateCommands((current) => current.map((item) => item.id === id ? { ...item, stderr: cause instanceof Error ? cause.message : String(cause), completedAt: Date.now(), durationMs: Date.now() - startedAt, status: 'failed' } : item))
      if (isCurrentSession()) setSession((current) => current?.id === sessionId ? { ...current, executionStatus: 'error' } : current)
    }).finally(() => {
      if (isCurrentSession()) setExecuting(false)
    })
  }

  const previous = () => {
    if (!submitted.length) return
    const index = historyIndex === null ? submitted.length - 1 : Math.max(0, historyIndex - 1)
    setHistoryIndex(index)
    setDrafts((current) => ({ ...current, [record.workspaceRef]: submitted[index] }))
  }

  const next = () => {
    if (historyIndex === null) return
    const index = historyIndex + 1
    if (index >= submitted.length) {
      setHistoryIndex(null)
      setDrafts((current) => ({ ...current, [record.workspaceRef]: '' }))
    } else {
      setHistoryIndex(index)
      setDrafts((current) => ({ ...current, [record.workspaceRef]: submitted[index] }))
    }
  }

  const interrupt = () => {
    if (!session || !terminalAdapter.interruptSupported || !executing) return
    const generation = sessionGeneration.current
    const sessionId = session.id
    const commandId = commands.find((command) => command.status === 'executing')?.id
    const isCurrentSession = () => sessionGeneration.current === generation && sessionRef.current?.id === sessionId
    void terminalAdapter.interrupt(session).then(() => {
      const completedAt = Date.now()
      updateCommands((current) => current.map((item) => item.id === commandId ? { ...item, completedAt, durationMs: completedAt - item.startedAt, status: 'interrupted' } : item))
      if (isCurrentSession()) {
        setSession((current) => current?.id === sessionId ? { ...current, executionStatus: 'interrupted' } : current)
        setExecuting(false)
      }
    }).catch(() => {
      if (isCurrentSession()) setSession((current) => current?.id === sessionId ? { ...current, executionStatus: 'error' } : current)
    })
  }

  return (
    <Card className="relative min-h-[32rem] min-w-0 flex-1 gap-0 overflow-hidden py-0">
      <TerminalToolbar
        record={record}
        session={session}
        executing={executing}
        copied={copied}
        copyFailed={copyFailed}
        hasCommands={commands.length > 0}
        autoScroll={autoScroll}
        onAutoScrollChange={setAutoScroll}
        onClear={() => updateCommands(() => [])}
        onCopy={() => {
          setCopyFailed(false)
          void navigator.clipboard.writeText(commands.map(commandText).join('\n\n')).then(() => {
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1500)
          }).catch(() => {
            setCopied(false)
            setCopyFailed(true)
          })
        }}
        onInterrupt={interrupt}
      />
      <CardContent className="flex min-h-0 flex-1 flex-col p-0">
        {session?.error && (
          <div className="flex items-start gap-2 border-b border-terminal-border bg-terminal-background px-4 py-3 text-sm text-terminal-muted">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{session.error}</span>
          </div>
        )}
        <TerminalOutput commands={commands} autoScroll={autoScroll} onAutoScrollChange={setAutoScroll} />
        <TerminalInput
          draft={draft}
          disabled={!session}
          executing={executing}
          workingDirectory={session?.workingDirectory ?? null}
          interruptSupported={terminalAdapter.interruptSupported}
          onDraftChange={(value) => setDrafts((current) => ({ ...current, [record.workspaceRef]: value }))}
          onSubmit={submit}
          onPrevious={previous}
          onNext={next}
          onInterrupt={interrupt}
        />
      </CardContent>
      <TerminalStatusBar session={session} commandCount={commands.length} />
      {!autoScroll && (
        <Button type="button" variant="outline" size="sm" className="absolute right-4 bottom-24" onClick={() => setAutoScroll(true)}>
          <ArrowDown data-icon="inline-start" />{t('Follow output')}
        </Button>
      )}
    </Card>
  )
}
