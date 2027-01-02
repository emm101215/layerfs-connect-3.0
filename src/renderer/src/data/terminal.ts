// A mount's terminal: what was typed, what came back, and what is being typed now. Each mount has its
// own, and keeps it while the window is open. What runs a command is behind a `TerminalAdapter`.
// Where there is none, a command is written down as not executed, and nothing is sent anywhere.

export type TerminalConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error'
export type TerminalExecutionStatus = 'idle' | 'executing' | 'interrupted' | 'error'
export type TerminalCommandStatus = 'executing' | 'completed' | 'failed' | 'interrupted' | 'not-executed'

export interface TerminalSession {
  id: string
  workspaceRef: string
  connectionStatus: TerminalConnectionStatus
  /** Where its shell is; null when it does not say. */
  workingDirectory: string | null
  executionStatus: TerminalExecutionStatus
  createdAt: number
  error: string | null
}

export interface TerminalCommand {
  id: string
  command: string
  stdout: string
  stderr: string
  exitCode: number | null
  startedAt: number
  completedAt: number | null
  durationMs: number | null
  status: TerminalCommandStatus
}

export interface TerminalExecutionInput {
  command: string
  onStdout?: (chunk: string) => void
  onStderr?: (chunk: string) => void
}

export interface TerminalAdapter {
  readonly executionSupported: boolean
  readonly interruptSupported: boolean
  connect(workspaceRef: string): Promise<TerminalSession>
  /** Gives the command as it ended, with all that came back of it. */
  execute(session: TerminalSession, input: TerminalExecutionInput): Promise<TerminalCommand>
  interrupt(session: TerminalSession): Promise<void>
  disconnect(session: TerminalSession): Promise<void>
}

export interface TerminalView {
  /** Null while it is being connected. */
  session: TerminalSession | null
  /** The oldest first. */
  commands: readonly TerminalCommand[]
  draft: string
  /** The command that runs now, by its id. */
  running: string | null
}

const NEW: TerminalView = { session: null, commands: [], draft: '', running: null }

interface Entry {
  view: TerminalView
  /** The earlier command the draft was taken from; null for one that is being written. */
  at: number | null
  /** What was being written before an earlier command was taken. */
  own: string
  /** Each time it is connected, or left, is another turn: what was begun in an earlier one has no say in it. */
  turn: number
  workspaceRef: string
  listeners: Set<() => void>
}

const wordsOf = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason))

export class Terminals {
  private readonly entries = new Map<string, Entry>()
  private made = 0

  constructor(private readonly adapter: TerminalAdapter) {}

  private entryOf(id: string): Entry {
    const entry = this.entries.get(id) ?? { view: NEW, at: null, own: '', turn: 0, workspaceRef: '', listeners: new Set() }
    this.entries.set(id, entry)
    return entry
  }

  private show(entry: Entry, change: Partial<TerminalView>) {
    const next = { ...entry.view, ...change }
    if ((Object.keys(next) as (keyof TerminalView)[]).every((key) => next[key] === entry.view[key])) return
    entry.view = next
    for (const listener of [...entry.listeners]) listener()
  }

  /** What becomes of a command is told to its own entry, whatever is on show by then. */
  private change(entry: Entry, id: string, change: (command: TerminalCommand) => TerminalCommand) {
    this.show(entry, { commands: entry.view.commands.map((command) => (command.id === id ? change(command) : command)) })
  }

  view(id: string): TerminalView {
    return this.entryOf(id).view
  }

  subscribe(id: string, listener: () => void): () => void {
    const { listeners } = this.entryOf(id)
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  private end(session: TerminalSession | null) {
    if (session?.connectionStatus === 'connected') void this.adapter.disconnect(session).catch(() => {})
  }

  private connect(entry: Entry) {
    const turn = ++entry.turn
    this.end(entry.view.session)
    this.show(entry, { session: null, running: null })
    this.adapter.connect(entry.workspaceRef).then(
      (session) => (entry.turn === turn ? this.show(entry, { session }) : this.end(session)),
      (reason: unknown) => {
        if (entry.turn !== turn) return
        this.show(entry, { session: { id: `failed-${turn}`, workspaceRef: entry.workspaceRef, connectionStatus: 'error', workingDirectory: null, executionStatus: 'error', createdAt: Date.now(), error: wordsOf(reason) } })
      },
    )
  }

  /** Connects it for as long as it is on show; gives what ends that. */
  open(id: string, workspaceRef: string): () => void {
    const entry = this.entryOf(id)
    entry.workspaceRef = workspaceRef
    this.connect(entry)
    return () => {
      entry.turn++
      this.end(entry.view.session)
      this.show(entry, { session: null, running: null })
    }
  }

  /** The reader has it connected once more after that failed. */
  reconnect(id: string) {
    this.connect(this.entryOf(id))
  }

  write(id: string, draft: string) {
    this.show(this.entryOf(id), { draft })
  }

  /** Runs what is written, or writes it down as not executed. One at a time, and not before it is known which of the two it is. */
  submit(id: string) {
    const entry = this.entryOf(id)
    const { session, commands, running, draft } = entry.view
    const command = draft.trim()
    if (!command || !session || running !== null) return
    entry.at = null
    const now: TerminalCommand = { id: `c${++this.made}`, command, stdout: '', stderr: '', exitCode: null, startedAt: Date.now(), completedAt: null, durationMs: null, status: 'executing' }
    if (!this.adapter.executionSupported || session.connectionStatus !== 'connected') return this.show(entry, { draft: '', commands: [...commands, { ...now, status: 'not-executed' }] })

    const { turn } = entry
    this.show(entry, { draft: '', running: now.id, commands: [...commands, now] })
    const over = (executionStatus: TerminalExecutionStatus) => {
      if (entry.turn === turn && entry.view.running === now.id) this.show(entry, { running: null, session: { ...session, executionStatus } })
    }
    this.adapter.execute(session, {
      command,
      onStdout: (chunk) => this.change(entry, now.id, (one) => ({ ...one, stdout: one.stdout + chunk })),
      onStderr: (chunk) => this.change(entry, now.id, (one) => ({ ...one, stderr: one.stderr + chunk })),
    }).then(
      (result) => {
        // What was stopped stays stopped, with what it had said until then.
        this.change(entry, now.id, (one) => ({ ...result, id: one.id, command, ...(one.status === 'interrupted' && { status: one.status }) }))
        over('idle')
      },
      (reason: unknown) => {
        const completedAt = Date.now()
        this.change(entry, now.id, (one) => ({ ...one, stderr: [one.stderr, wordsOf(reason)].filter(Boolean).join('\n'), completedAt, durationMs: completedAt - one.startedAt, status: 'failed' }))
        over('error')
      },
    )
  }

  /** Takes an earlier command (-1), or a later one (1); past the last one comes what was being written. */
  recall(id: string, step: -1 | 1) {
    const entry = this.entryOf(id)
    const { commands, draft } = entry.view
    if (commands.length === 0 || (entry.at === null && step > 0)) return
    if (entry.at === null) entry.own = draft
    const at = Math.max(0, (entry.at ?? commands.length) + step)
    entry.at = at < commands.length ? at : null
    this.show(entry, { draft: entry.at === null ? entry.own : commands[at].command })
  }

  /** Stops what is running, where that can be done. */
  interrupt(id: string) {
    const entry = this.entryOf(id)
    const { session, running } = entry.view
    if (!session || running === null || !this.adapter.interruptSupported) return
    const { turn } = entry
    this.adapter.interrupt(session).then(
      () => {
        const completedAt = Date.now()
        this.change(entry, running, (one) => (one.status === 'executing' ? { ...one, completedAt, durationMs: completedAt - one.startedAt, status: 'interrupted' } : one))
        if (entry.turn === turn && entry.view.running === running) this.show(entry, { running: null, session: { ...session, executionStatus: 'interrupted' } })
      },
      () => { if (entry.turn === turn) this.show(entry, { session: { ...session, executionStatus: 'error' } }) },
    )
  }

  /** Empties it, but for the command that runs. */
  clear(id: string) {
    const entry = this.entryOf(id)
    entry.at = null
    this.show(entry, { commands: entry.view.commands.filter((command) => command.id === entry.view.running) })
  }
}

/** All of it as text, to be copied: what was typed, what came back, and how each ended where that was told. */
export const outputOf = (commands: readonly TerminalCommand[]): string => commands.map(({ command, stdout, stderr, status, exitCode }) => [
  `$ ${command}`,
  stdout.replace(/\n$/, ''),
  stderr.replace(/\n$/, ''),
  status === 'not-executed' && '[Not executed]',
  exitCode !== null && `[exit ${exitCode}]`,
].filter(Boolean).join('\n')).join('\n\n')
