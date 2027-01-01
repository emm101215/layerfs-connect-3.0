import type { SandboxInfo, WorkspaceInfo } from '@shared/host-api'

export type SandboxReadState = 'loading' | 'ready' | 'error'

export interface SandboxEntry {
  sandbox: SandboxInfo
  readState: SandboxReadState
  error: Error | null
}

export interface WorkspaceRecord {
  workspaceRef: string
  name: string
  projectId: string
  sessionId: string | null
  sandboxName: string
  runtimeId: string | null
  runtimeStatus: string
  operation: string | null
  branch: string
  mountPath: string
  createdAt: number | null
  lastUpdated: number | null
  revision: number | null
  root: string | null
  base: string | null
  baseLayer: string | null
  workspace: WorkspaceInfo
  sandbox: SandboxInfo
}

export interface UnmountSnapshot {
  workspaceRef: string
  sandboxName: string
  runtimeId: string | null
  revision: number | null
  path: string
  branch: string
  root: string | null
  name: string | null
  base: string | null
  baseLayer: string | null
}

export type TerminalConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error'
export type TerminalExecutionStatus = 'idle' | 'executing' | 'interrupted' | 'error'
export type TerminalCommandStatus = 'executing' | 'completed' | 'failed' | 'interrupted' | 'not-executed'

export interface TerminalSession {
  id: string
  workspaceRef: string
  connectionStatus: TerminalConnectionStatus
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
  execute(session: TerminalSession, input: TerminalExecutionInput): Promise<TerminalCommand>
  interrupt(session: TerminalSession): Promise<void>
  disconnect(session: TerminalSession): Promise<void>
}
