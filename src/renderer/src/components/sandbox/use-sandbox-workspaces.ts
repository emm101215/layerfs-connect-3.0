import { useCallback, useEffect, useRef, useState } from 'react'
import type { SandboxInfo } from '@shared/host-api'

import { host } from '@/host/client'
import type { SandboxEntry, UnmountSnapshot, WorkspaceRecord } from './types'

const asError = (cause: unknown) => cause instanceof Error ? cause : new Error(String(cause))

export function workspaceRecords(entries: SandboxEntry[], projectId: string): WorkspaceRecord[] {
  return entries.flatMap((entry) => {
    if (entry.readState !== 'ready') return []
    return entry.sandbox.workspaces.map((workspace) => ({
      workspaceRef: workspace.ws,
      name: workspace.name || workspace.ws,
      projectId,
      sessionId: null,
      sandboxName: entry.sandbox.name,
      runtimeId: entry.sandbox.runtimeId ?? null,
      runtimeStatus: entry.sandbox.state || 'unknown',
      operation: entry.sandbox.op ? [entry.sandbox.op.name, entry.sandbox.op.phase].filter(Boolean).join(' · ') : null,
      branch: workspace.branch,
      mountPath: workspace.path,
      createdAt: entry.sandbox.created ?? null,
      lastUpdated: null,
      revision: workspace.revision ?? null,
      root: workspace.root ?? null,
      base: workspace.base ?? null,
      baseLayer: workspace.baseLayer ?? null,
      workspace,
      sandbox: entry.sandbox,
    }))
  })
}

export function captureUnmountSnapshot(record: WorkspaceRecord): UnmountSnapshot {
  return {
    workspaceRef: record.workspaceRef,
    sandboxName: record.sandboxName,
    runtimeId: record.runtimeId,
    revision: record.revision,
    path: record.mountPath,
    branch: record.branch,
    root: record.root,
    name: record.workspace.name ?? null,
    base: record.base,
    baseLayer: record.baseLayer,
  }
}

export function sandboxCanUnmount(sandbox: SandboxInfo): boolean {
  return ['running', 'ready', 'mounted', 'open'].includes(sandbox.state) && !sandbox.op && !sandbox.refusal
}

export function snapshotMatchesSandbox(snapshot: UnmountSnapshot, sandbox: SandboxInfo): boolean {
  if (!sandboxCanUnmount(sandbox) || (sandbox.runtimeId ?? null) !== snapshot.runtimeId) return false
  const workspace = sandbox.workspaces.find((item) => item.ws === snapshot.workspaceRef)
  if (!workspace) return false
  return workspace.path === snapshot.path
    && workspace.branch === snapshot.branch
    && (workspace.root ?? null) === snapshot.root
    && (workspace.revision ?? null) === snapshot.revision
    && (workspace.name ?? null) === snapshot.name
    && (workspace.base ?? null) === snapshot.base
    && (workspace.baseLayer ?? null) === snapshot.baseLayer
}

export function useSandboxWorkspaces(project: string | null) {
  const [entries, setEntries] = useState<SandboxEntry[] | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)
  const generation = useRef(0)
  const entriesProject = useRef<string | null>(null)

  const reload = useCallback(() => setRevision((value) => value + 1), [])

  useEffect(() => {
    const current = ++generation.current
    const projectChanged = entriesProject.current !== project
    entriesProject.current = project
    let cancelled = false
    if (!project) {
      setEntries(null)
      setError(null)
      setLoading(false)
      return () => { cancelled = true }
    }

    setEntries((currentEntries) => projectChanged
      ? null
      : currentEntries?.map((entry) => ({ ...entry, readState: 'loading', error: null })) ?? null)
    setError(null)
    setLoading(true)

    const update = (name: string, value: Partial<SandboxEntry>) => {
      if (cancelled || generation.current !== current) return
      setEntries((items) => items?.map((entry) => entry.sandbox.name === name ? { ...entry, ...value } : entry) ?? null)
    }

    const read = async () => {
      try {
        const listed = await host.projectSandboxes(project)
        if (cancelled || generation.current !== current) return
        setEntries(listed.map((sandbox) => ({
          sandbox,
          readState: sandbox.unread ? 'loading' : 'ready',
          error: null,
        })))

        const queue = listed.filter((sandbox) => sandbox.unread)
        let cursor = 0
        const worker = async () => {
          while (cursor < queue.length) {
            const record = queue[cursor++]
            try {
              const detail = await host.sandbox(record.name)
              update(record.name, { sandbox: detail, readState: 'ready', error: null })
            } catch (cause) {
              update(record.name, { readState: 'error', error: asError(cause) })
            }
          }
        }
        await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker))
        if (!cancelled && generation.current === current) setLoading(false)
      } catch (cause) {
        if (!cancelled && generation.current === current) {
          const failure = asError(cause)
          setError(failure)
          setEntries((currentEntries) => projectChanged
            ? null
            : currentEntries?.map((entry) => ({ ...entry, readState: 'error', error: failure })) ?? null)
          setLoading(false)
        }
      }
    }

    void read()
    return () => { cancelled = true }
  }, [project, revision])

  return { entries: entriesProject.current === project ? entries : null, error, loading, reload }
}
