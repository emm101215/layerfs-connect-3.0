import type { TerminalAdapter, TerminalExecutionInput, TerminalSession, TerminalCommand } from './types'

const unsupported = (): Error => Object.assign(new Error('Real terminal execution requires a LayerFS terminal Host API.'), { code: 'Unsupported' })

export class DisconnectedTerminalAdapter implements TerminalAdapter {
  readonly executionSupported = false
  readonly interruptSupported = false

  async connect(workspaceRef: string): Promise<TerminalSession> {
    return {
      id: `disconnected:${workspaceRef}`,
      workspaceRef,
      connectionStatus: 'disconnected',
      workingDirectory: null,
      executionStatus: 'idle',
      createdAt: Date.now(),
      error: null,
    }
  }

  async execute(_session: TerminalSession, _input: TerminalExecutionInput): Promise<TerminalCommand> {
    throw unsupported()
  }

  async interrupt(_session: TerminalSession): Promise<void> {
    throw unsupported()
  }

  async disconnect(_session: TerminalSession): Promise<void> {}
}

export const terminalAdapter: TerminalAdapter = new DisconnectedTerminalAdapter()
