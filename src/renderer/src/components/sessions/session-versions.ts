// The versions a Session is linked to, and how each link is known. They come from three places:
// the operations in its journal, the writes in its trace, and the head of its Workspace. The
// Store's version catalog then says which Session made each one; a link it does not confirm is
// never shown as Direct.
import { useMemo } from 'react'

import type { JournalRow, VersionLink, VersionLinksResult } from '@shared/connect-data'
import type { TraceRecord } from '@shared/host-api'
import type { SessionRecordDetail } from '@shared/session-api'

import { ATTRIBUTION_LABEL, journalAttribution, type LinkAttribution, linkAttribution, weightier } from '@/components/shared/attribution-utils'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { t } from '@/i18n'

interface LinkedVersion {
  id: string
  branch: string | null
  project: string | null
  workspace: string | null
  at: number | null
  methods: string[]
  outcome: string | null
  errorCode: string | null
  paths: string[]
  headOnly: boolean
  /** The operations of this Session's journal that name it, the newest first. */
  rows: JournalRow[]
}

type LinkLookup = ReadonlyMap<string, { ok: true; value: VersionLinksResult } | { ok: false; error: Error }>
type Relation = 'created' | 'referenced' | 'reported' | 'workspace-head'

export function outcomeOfTrace(status: string, outcome?: string | null): string {
  if (outcome) return outcome === 'ok' || outcome === 'succeeded' ? 'success' : outcome
  if (status === 'ok') return 'success'
  if (status === 'running' || status === 'starting') return 'running'
  if (status === 'failed') return 'failed'
  return 'unknown'
}

const isFullId = (id: string) => /^[0-9a-f]{40,66}$/i.test(id)
/** The version catalog is asked about the newest versions, this many at most. */
const LOOKED_UP = 40

function linkedVersions(session: SessionRecordDetail, project: string | null, records: readonly TraceRecord[], rows: readonly JournalRow[]): LinkedVersion[] {
  const branch = session.workspace?.branch ?? null
  const byId = new Map<string, LinkedVersion>()
  for (const row of rows) {
    if (!row.commitId) continue
    const existing = byId.get(row.commitId)
    if (existing) {
      if (!existing.methods.includes(row.operation)) existing.methods.push(row.operation)
      existing.at = Math.max(existing.at ?? 0, row.timestamp ?? 0) || existing.at
      existing.branch ??= row.branch
      existing.project ??= row.projectKey || row.project || null
      existing.paths = [...new Set([...existing.paths, ...row.changedFiles])]
      existing.rows.push(row)
      continue
    }
    byId.set(row.commitId, {
      id: row.commitId,
      branch: row.branch,
      project: row.projectKey || row.project || null,
      workspace: row.workspace,
      at: row.timestamp ?? row.startedAt,
      methods: [row.operation],
      outcome: null,
      errorCode: null,
      paths: [...row.changedFiles],
      headOnly: false,
      rows: [row],
    })
  }
  for (const record of records) {
    for (const write of record.writes ?? []) {
      if (!write.commit) continue
      const existing = byId.get(write.commit)
      if (existing) {
        if (!existing.methods.includes(write.method)) existing.methods.push(write.method)
        if (!existing.branch && write.branch) existing.branch = write.branch
        continue
      }
      byId.set(write.commit, {
        id: write.commit,
        branch: write.branch ?? branch,
        project,
        workspace: write.workspace ?? session.workspace?.path ?? null,
        at: write.start ?? record.start,
        methods: [write.method],
        outcome: outcomeOfTrace(write.status, write.outcome),
        errorCode: null,
        paths: write.path ? [write.path] : [],
        headOnly: false,
        rows: [],
      })
    }
  }
  const head = session.workspace?.head
  if (head && !byId.has(head)) {
    byId.set(head, {
      id: head,
      branch,
      project,
      workspace: session.workspace?.path ?? null,
      at: session.workspace?.lastSaved ?? null,
      methods: [],
      outcome: null,
      errorCode: null,
      paths: [],
      headOnly: true,
      rows: [],
    })
  }
  return [...byId.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
}

/** The Session's versions, newest first, each with how it is linked; `failures` counts the ones the catalog could not be asked about. */
export function useSessionVersions(session: SessionRecordDetail, project: string | null, records: readonly TraceRecord[], rows: readonly JournalRow[]) {
  const linked = useMemo(() => linkedVersions(session, project, records, rows), [session, project, records, rows])
  const asked = useMemo(() => linked.filter(({ id }) => isFullId(id)).slice(0, LOOKED_UP), [linked])
  // Asked again when there is another version, or when the journal says something else of one.
  const sig = JSON.stringify([project, asked.map(({ id, rows: of }) => [id, of.map((row) => [row.operationId, row.status, row.reconciled, row.attributionType])])])
  const query = useHostQuery(async () => {
    const lookup = new Map<string, { ok: true; value: VersionLinksResult } | { ok: false; error: Error }>()
    if (!project?.includes('/')) return { project, lookup }
    for (let offset = 0; offset < asked.length; offset += 4) {
      const chunk = asked.slice(offset, offset + 4)
      const settled = await Promise.allSettled(chunk.map(({ id }) => host.versionLinks(project, id)))
      settled.forEach((result, index) => {
        lookup.set(chunk[index].id, result.status === 'fulfilled' ? { ok: true, value: result.value } : { ok: false, error: result.reason instanceof Error ? result.reason : new Error(String(result.reason)) })
      })
    }
    return { project, lookup }
  }, [sig])
  // What the catalog said before stands until it was asked again.
  const lookup = query.data?.project === project ? query.data?.lookup : undefined
  const versions = useMemo(() => linked.map((version) => withLink(version, session, lookup)), [linked, session, lookup])
  return { versions, error: query.error, failures: lookup ? [...lookup.values()].filter((entry) => !entry.ok).length : 0 }
}

/** The same from what was read already. */
export const sessionVersions = (session: SessionRecordDetail, project: string | null, records: readonly TraceRecord[], rows: readonly JournalRow[], lookup?: LinkLookup): SessionVersion[] =>
  linkedVersions(session, project, records, rows).map((version) => withLink(version, session, lookup))

export interface SessionVersion extends LinkedVersion {
  /** What the version catalog says this Session had to do with it; null when it was not asked. */
  relation: Relation | null
  attribution: LinkAttribution
  producerSessionId: string | null
  toolCallId: string | null
}

/** The operation that made it: the one the catalog names, else the first one that names it. */
const makerOf = (rows: readonly JournalRow[], link?: VersionLink): JournalRow | undefined => rows.find((row) => row.operationId === link?.operation_id) ?? rows.at(-1)

function withLink(version: LinkedVersion, session: SessionRecordDetail, lookup?: LinkLookup): SessionVersion {
  const entry = lookup?.get(version.id)
  const links = entry?.ok ? entry.value : undefined
  const ownProducer = links?.producers.find((link) => link.session_id === session.id)
  const ownReference = links?.references.find((link) => link.session_id === session.id)
  const otherProducer = links?.producers.find((link) => link.session_id !== session.id)
  const imported = !!session.imported
  const maker = makerOf(version.rows, ownProducer)
  const recorded = maker && journalAttribution(maker, imported)
  const notAsked = entry && !entry.ok ? [t('Version-link lookup failed: {error}', { error: entry.error.message })] : []
  const found = { ...version, outcome: maker?.outcome ?? version.outcome, errorCode: maker?.errorCode ?? null }

  if (version.headOnly && !ownProducer && !ownReference) {
    return {
      ...found,
      relation: 'workspace-head',
      producerSessionId: otherProducer?.session_id ?? null,
      toolCallId: otherProducer?.tool_call_id ?? null,
      attribution: {
        type: 'unknown',
        source: 'layerfs-connect',
        evidence: [
          t('Commit is the current Workspace head reported by the Session.'),
          otherProducer
            ? t('Producer link recorded for Session {session}; Workspace head alone does not prove this Session created it.', { session: otherProducer.session_id })
            : t('Workspace head has no producer link in the Session version catalog; not Direct.'),
          ...notAsked,
        ],
      },
    }
  }

  if (ownProducer) {
    const linked = linkAttribution(ownProducer, { imported })
    const attribution = recorded ? weightier(linked, recorded) : linked
    return {
      ...found,
      relation: 'created',
      producerSessionId: ownProducer.session_id,
      toolCallId: ownProducer.tool_call_id ?? null,
      attribution: { ...attribution, evidence: [...attribution.evidence, t('Version catalog records this Session as a producer of this Commit.')] },
    }
  }

  if (recorded) {
    const reference = ownReference && (otherProducer
      ? t('This Commit is linked to this Session as a reference; producer is Session {session}, not confirmed as its producer.', { session: otherProducer.session_id })
      : t('This Commit is linked to this Session as a reference, not confirmed as its producer.'))
    return {
      ...found,
      relation: ownReference ? 'referenced' : links ? 'reported' : null,
      producerSessionId: otherProducer?.session_id ?? null,
      toolCallId: maker.toolCallId,
      attribution: { ...recorded, evidence: [...recorded.evidence, ...(reference ? [reference] : []), ...notAsked] },
    }
  }

  if (ownReference) {
    const linked = linkAttribution(ownReference, { imported })
    return {
      ...found,
      relation: 'referenced',
      producerSessionId: otherProducer?.session_id ?? null,
      toolCallId: ownReference.tool_call_id ?? null,
      attribution: { ...linked, evidence: [...linked.evidence, otherProducer ? t('Reference link to this Session; produced by Session {session}.', { session: otherProducer.session_id }) : t('Reference link to this Session.')] },
    }
  }

  if (otherProducer) {
    const linked = linkAttribution(otherProducer)
    return {
      ...found,
      relation: 'referenced',
      producerSessionId: otherProducer.session_id,
      toolCallId: otherProducer.tool_call_id ?? null,
      attribution: {
        type: 'unknown',
        source: linked.source,
        evidence: [
          t('Version catalog producer of this Commit is another Session ({session}); attribution to this Session is Unknown, not Direct.', { session: otherProducer.session_id }),
          t('Producer link attribution (other Session): {type}.', { type: t(ATTRIBUTION_LABEL[linked.type]) }),
        ],
      },
    }
  }

  return {
    ...found,
    relation: links ? 'reported' : null,
    producerSessionId: null,
    toolCallId: null,
    attribution: {
      type: 'unknown',
      source: 'layerfs-connect',
      evidence: [
        t('Commit id appears in trace/journal, but no Session + tool call + Commit producer link was verified.'),
        ...(links ? [t('No matching version-catalog link for this Session.')] : notAsked),
      ],
    },
  }
}
