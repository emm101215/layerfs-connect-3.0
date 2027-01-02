// What Projects shows of each project beyond the catalog: the newest versions on its main Branch.
// Read a few projects at a time. Each answer is kept for the project's own page, which opens on
// it while it reads afresh, so a stack that was pressed never leaves the screen. Each time the
// catalog is read again the projects' accounts are too; versions only where one was saved since.
import { useEffect, useState } from 'react'
import { projectKey, type ProjectSummary } from '@shared/host-api'

import { asError, onceAtATime } from '@/data/paged'
import { host } from '@/host/client'
import { keepAnswer } from '@/host/use-host'
import { beginHistory } from '@/host/use-project-history'

export interface ProjectVersion {
  id: string
  message: string
  at: number | null
}

export interface ProjectDetail {
  state: 'loading' | 'loaded' | 'error'
  branch: string | null
  /** Newest first: the first page LayerFS returns. */
  versions: ProjectVersion[]
  /** LayerFS has older versions than these. */
  moreVersions: boolean
  error?: Error
  /** Its versions were refused. They are asked for again when the reader says so, not before. */
  refused?: boolean
}

export const UNREAD: ProjectDetail = { state: 'loading', branch: null, versions: [], moreVersions: false }

const AT_ONCE = 4

/** As last read, so coming back to Projects finds every stack where it was. */
let seen: Readonly<Record<string, ProjectDetail>> = {}
/** Projects that were refused and that the reader asked for again. */
const asked = new Set<string>()

/** The next reading asks again for the versions that were refused. */
export function askAgain() {
  for (const [key, { refused }] of Object.entries(seen)) if (refused) asked.add(key)
}

const reading = new Map<string, Promise<ProjectDetail>>()

async function readNow(key: string, before: ProjectDetail): Promise<ProjectDetail> {
  const state = await host.project(key)
  keepAnswer(`project:${key}`, state)
  const { refusal } = state.project
  // Its Branches were refused, not gone: the versions read before stay.
  if (refusal) return { ...before, state: refusal.code === 'Busy' ? before.state : 'error' }
  const branch = state.branches.find((b) => b.name === 'main') ?? state.branches[0]
  if (!branch) return { state: 'loaded', branch: null, versions: [], moreVersions: false }
  if (before.refused && !asked.delete(key)) return { ...before, state: 'error' }
  if (!before.refused && before.versions.length > 0 && before.versions[0].id === branch.head) return { ...before, state: 'loaded', error: undefined }
  try {
    const page = await host.history(key, branch.name)
    const items = page.items ?? []
    if (branch.name === 'main') beginHistory(key, state, page)
    return { state: 'loaded', branch: branch.name, versions: items.map((item) => ({ id: item.id, message: item.message ?? '', at: item.at })), moreVersions: !!page.next }
  } catch (reason) {
    return { ...before, state: 'error', branch: branch.name, error: asError(reason), refused: true }
  }
}

/** One project as it is now, as far as it may be asked for. */
export const readDetail = (key: string): Promise<ProjectDetail> => onceAtATime(reading, key, async () => {
  const before = seen[key] ?? UNREAD
  const detail = await readNow(key, before).catch((reason: unknown): ProjectDetail => ({ ...before, state: 'error', error: asError(reason) }))
  seen = { ...seen, [key]: detail }
  return detail
})

export function useProjectDetails(projects: readonly ProjectSummary[] | undefined): Readonly<Record<string, ProjectDetail>> {
  const [details, setDetails] = useState(seen)
  useEffect(() => {
    if (!projects) return
    let dropped = false
    let next = 0
    const worker = async () => {
      while (next < projects.length && !dropped) {
        await readDetail(projectKey(projects[next++]))
        if (!dropped) setDetails(seen)
      }
    }
    void Promise.all(Array.from({ length: AT_ONCE }, worker))
    return () => { dropped = true }
  }, [projects])
  return details
}
