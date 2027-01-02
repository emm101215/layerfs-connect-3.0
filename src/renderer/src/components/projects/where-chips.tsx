// Where a project runs: the machines its Sandboxes are on. A project lives in one Store but may
// run in any number of Sandboxes on any machines, a PostgreSQL Store's projects especially, so a
// machine is never drawn as the Store's child.
import { useEffect } from 'react'

import { host, onProjectsChanged } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import type { MachineSandbox, MachinesView } from '@shared/host-api'

/** One machine a project runs on, and how many of its Sandboxes are there. */
export interface RunsOn {
  machine: string
  sandboxes: number
}

/** A project's Sandboxes by machine: those that still exist, the most Sandboxes first. */
export function runsOn(sandboxes: readonly { machine: string | null; state?: string | null }[] | undefined): RunsOn[] {
  const by = new Map<string, number>()
  for (const b of sandboxes ?? []) if (b.machine && b.state !== 'gone') by.set(b.machine, (by.get(b.machine) ?? 0) + 1)
  return [...by].map(([machine, n]) => ({ machine, sandboxes: n })).sort((a, b) => b.sandboxes - a.sandboxes || a.machine.localeCompare(b.machine))
}

/** sandbox.list by project key; null when the machines were not read (1.x, refused, not yet). */
export function sandboxesByProject(view: MachinesView | null | undefined): Map<string, MachineSandbox[]> | null {
  if (!view?.available) return null
  const by = new Map<string, MachineSandbox[]>()
  for (const b of view.sandboxes) if (b.project) by.set(b.project, [...(by.get(b.project) ?? []), b])
  return by
}

/**
 * The host's machines (for where each project runs), read on mount, when
 * `tick` changes and when projects change.
 */
export function useMachinesView(tick = 0): MachinesView | null | undefined {
  const read = useHostQuery(() => host.machines(), [tick], 'machines')
  const { reload } = read
  useEffect(() => onProjectsChanged(reload), [reload])
  return read.data
}
