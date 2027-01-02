// A mount's terminal. What was typed stays where it was typed, and what comes back opens under it; the
// next command is typed below that. On a Host that runs nothing it says so once, at the top, and each
// command is written down as not executed.
import { type KeyboardEvent, type MouseEvent, useLayoutEffect, useRef, useState } from 'react'

import { ArrowDown, ArrowsRotate, Eraser, ForbiddenCircle, LinkOff, MinusCircle, XCircle } from '@/components/icons'
import { durationLabel } from '@/components/shared/attribution-utils'
import { CopyButton } from '@/components/shared/copy-button'
import { StatusWord } from '@/components/shared/status-word'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { when } from '@/data/format'
import { outputOf, type TerminalCommand, type TerminalSession } from '@/data/terminal'
import { terminalAdapter } from '@/host/terminal-adapter'
import { terminals, useTerminal } from '@/host/use-terminal'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

/** The sign, the words, and at the end of the line what can be done with them or became of them: the same for what is being typed, so nothing moves when it is sent. */
const LINE = 'grid grid-cols-[1.5rem_minmax(0,1fr)_8rem] gap-x-2'
const SIGN = 'text-center font-mono text-sm leading-6 text-muted-foreground select-none'
const WORDS = 'min-w-0 font-mono text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]'
/** This near to the end is at the end. */
const NEAR = 24
const HINTS = {
  run: { first: 'Type a command, {send} to run it', more: 'Type a command, {send} to run it, {earlier} for the last one' },
  write: { first: 'Type a command, {send} to write it down', more: 'Type a command, {send} to write it down, {earlier} for the last one' },
}

/** `id` is the mount's own, and `reference` what it is asked for by. */
export function Terminal({ id, reference }: { id: string; reference: string }) {
  const { t } = useI18n()
  const { session, commands, draft, running } = useTerminal(id, reference)
  const scroller = useRef<HTMLDivElement>(null)
  const prompt = useRef<HTMLTextAreaElement>(null)
  /** Its end is in sight, and stays so whatever comes. */
  const [following, setFollowing] = useState(true)
  useLayoutEffect(() => {
    if (following && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [following, commands, draft, running])

  const isMac = window.connect.platform === 'darwin'
  const keys = isMac ? { send: '⌘ Enter', earlier: '⌥ ↑' } : { send: 'Ctrl+Enter', earlier: 'Alt+↑' }
  const runs = terminalAdapter.executionSupported
  const send = () => {
    terminals.submit(id)
    setFollowing(true)
    prompt.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const act = (does: () => void) => { event.preventDefault(); does() }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) act(send)
    else if (event.altKey && event.key === 'ArrowUp') act(() => terminals.recall(id, -1))
    else if (event.altKey && event.key === 'ArrowDown') act(() => terminals.recall(id, 1))
    // Where something is selected these keys copy it.
    else if (event.ctrlKey && event.key.toLowerCase() === 'c' && running !== null && !window.getSelection()?.toString()) act(() => terminals.interrupt(id))
  }
  /** Pressed anywhere, it is ready to be typed in; but not when words in it were selected. */
  const onClick = ({ target }: MouseEvent) => {
    if (!(target as HTMLElement).closest('button, textarea') && !window.getSelection()?.toString()) prompt.current?.focus({ preventScroll: true })
  }
  const label = t(runs ? 'Run' : 'Record draft')
  return (
    <section aria-label={t('Terminal')} onClick={onClick} className="relative flex min-h-0 min-w-0 flex-1 cursor-text flex-col rounded-2xl bg-surface-soft">
      <div className="flex min-h-14 shrink-0 items-center gap-1 py-2 pr-4 pl-6">
        <div className="min-w-0 flex-1"><Connection session={session} onAgain={() => terminals.reconnect(id)} /></div>
        {commands.length > 0 && (
          <div className="settle-in flex shrink-0 items-center gap-1">
            <CopyButton size="icon" text={() => outputOf(commands)} label={t('Copy terminal output')} />
            <Button type="button" variant="ghost" size="icon" aria-label={t('Clear terminal')} title={t('Clear terminal')} onClick={() => { terminals.clear(id); prompt.current?.focus() }} className="text-muted-foreground"><Eraser aria-hidden="true" /></Button>
          </div>
        )}
      </div>
      <div
        ref={scroller}
        onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => setFollowing(scrollHeight - scrollTop - clientHeight < NEAR)}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6"
      >
        {commands.length > 0 && (
          <div role="log" aria-label={t('Terminal output')} className="flex flex-col gap-4">
            {commands.map((command) => <Command key={command.id} command={command} onInterrupt={() => { terminals.interrupt(id); prompt.current?.focus() }} />)}
          </div>
        )}
        {/* While something runs the keys still go here. */}
        <div className={cn(LINE, 'group/prompt', running !== null && 'opacity-0')}>
          <span aria-hidden="true" className={cn(SIGN, 'transition-colors group-focus-within/prompt:text-primary')}>$</span>
          <Textarea
            ref={prompt}
            rows={1}
            value={draft}
            readOnly={running !== null}
            spellCheck={false}
            autoCapitalize="off"
            aria-label={t('Command')}
            placeholder={t(HINTS[runs ? 'run' : 'write'][commands.length > 0 ? 'more' : 'first'], keys)}
            onChange={(event) => terminals.write(id, event.target.value)}
            onKeyDown={onKeyDown}
            className={cn(WORDS, 'min-h-6 resize-none rounded-none border-0 bg-transparent p-0 focus-visible:ring-0')}
          />
          <span className="flex justify-end">
            {draft.trim() && session && running === null && <Button type="button" size="sm" title={`${label} (${keys.send})`} onClick={send} className="settle-in -my-1">{label}</Button>}
          </span>
        </div>
      </div>
      {!following && (
        <Button type="button" variant="outline" size="sm" onClick={() => { setFollowing(true); prompt.current?.focus({ preventScroll: true }) }} className="settle-in absolute right-4 bottom-4">
          <ArrowDown data-icon="inline-start" aria-hidden="true" />{t('Follow output')}
        </Button>
      )}
    </section>
  )
}

const NOTE = 'flex items-start gap-2 text-sm leading-6 text-muted-foreground'

/** Where it stands, or why nothing typed here is run. */
function Connection({ session, onAgain }: { session: TerminalSession | null; onAgain: () => void }) {
  const { t } = useI18n()
  if (!session) return <p role="status" className={NOTE}><ArrowsRotate aria-hidden="true" className="motion-safe:animate-spin" />{t('Connecting…')}</p>
  const { connectionStatus, workingDirectory, error } = session
  if (connectionStatus === 'connected') return workingDirectory && <p title={workingDirectory} className="truncate font-mono text-sm leading-6 text-muted-foreground">{workingDirectory}</p>
  if (connectionStatus === 'disconnected' && !terminalAdapter.executionSupported) return <p role="status" className={NOTE}><LinkOff aria-hidden="true" /><span>{t('No terminal on this Host yet: nothing is run.')}</span></p>
  return (
    <div className="flex min-w-0 items-center gap-4">
      <StatusWord tone="danger" icon={LinkOff} title={error ?? undefined}>{[t(error ? 'Could not connect' : 'Disconnected'), error].filter(Boolean).join(' · ')}</StatusWord>
      <Button type="button" variant="ghost" size="sm" onClick={onAgain} className="-my-1">{t('Connect again')}</Button>
    </div>
  )
}

function Command({ command: { command, stdout, stderr, status, exitCode, startedAt, durationMs }, onInterrupt }: { command: TerminalCommand; onInterrupt: () => void }) {
  const { t } = useI18n()
  const end = status === 'executing'
    ? terminalAdapter.interruptSupported
      ? <Button type="button" variant="outline" size="sm" title={`${t('Interrupt')} (Ctrl+C)`} onClick={onInterrupt} className="-my-1">{t('Interrupt')}</Button>
      : <StatusWord tone="info" icon={ArrowsRotate} spin>{t('Executing')}</StatusWord>
    : status === 'not-executed' ? <StatusWord tone="quiet" icon={ForbiddenCircle}>{t('Not executed')}</StatusWord>
      : status === 'interrupted' ? <StatusWord tone="warning" icon={MinusCircle}>{t('Interrupted')}</StatusWord>
        : status === 'failed' ? <StatusWord tone="danger" icon={XCircle}>{t('Failed')}</StatusWord>
          : exitCode !== null && exitCode !== 0 && <StatusWord tone="danger" icon={XCircle}>{t('Exit code {n}', { n: exitCode })}</StatusWord>
  return (
    <div className={LINE} title={[when(startedAt), durationMs !== null && durationLabel(durationMs)].filter(Boolean).join(' · ')}>
      <span aria-hidden="true" className={SIGN}>$</span>
      <pre className={WORDS}>{command}</pre>
      {/* While it runs the way to stop it stays in sight, however much comes back. */}
      <span className={cn('col-start-3 row-start-1 flex h-6 items-center justify-end select-none', status === 'executing' && 'sticky top-0 z-10 row-span-3')}>{end}</span>
      {stdout && <pre className={cn(WORDS, 'col-span-2 col-start-2 row-start-2 text-muted-foreground')}>{stdout.replace(/\n$/, '')}</pre>}
      {stderr && <pre className={cn(WORDS, 'col-span-2 col-start-2 row-start-3 text-destructive')}>{stderr.replace(/\n$/, '')}</pre>}
    </div>
  )
}
