// Where a terminal meets the Host. This Host has no terminal to offer: nothing is connected, nothing
// runs, and no output is made up. One that has gets an adapter of its own here.
import type { TerminalAdapter, TerminalCommand, TerminalSession } from '@/data/terminal'

const unsupported = (): Error => Object.assign(new Error('Running a command takes a Host with a terminal.'), { code: 'Unsupported' })

export class DisconnectedTerminalAdapter implements TerminalAdapter {
  readonly executionSupported = false
  readonly interruptSupported = false

  async connect(workspaceRef: string): Promise<TerminalSession> {
    return { id: `disconnected:${workspaceRef}`, workspaceRef, connectionStatus: 'disconnected', workingDirectory: null, executionStatus: 'idle', createdAt: Date.now(), error: null }
  }

  async execute(): Promise<TerminalCommand> {
    throw unsupported()
  }

  async interrupt(): Promise<void> {
    throw unsupported()
  }

  async disconnect(): Promise<void> {}
}

export const terminalAdapter: TerminalAdapter = new DisconnectedTerminalAdapter()
