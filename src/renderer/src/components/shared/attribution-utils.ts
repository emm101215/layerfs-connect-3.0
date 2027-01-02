// How a version is linked to a Session, for every page that says so. What the Host says of a link
// stands, also that it does not know. A Host that says nothing of it is gone by what it recorded, in
// the order of the shared rules. What is missing of a call stays missing: no page fills it in.
import { classifyAttribution, type AttributionType, type ConnectSource } from '@shared/connect-contracts'
import type { JournalRow, StatedLink, VersionLink } from '@shared/connect-data'

import { t } from '@/i18n'

export interface LinkAttribution {
  type: AttributionType
  source: ConnectSource
  /** What it rests on, in words. The first line only spells out the type. */
  evidence: string[]
}

export const ATTRIBUTION_LABEL: Readonly<Record<AttributionType, string>> = { direct: 'Direct', reconciled: 'Reconciled', imported: 'Imported', manual: 'Manual', unknown: 'Unknown' }
const RULE: Readonly<Record<AttributionType, string>> = {
  direct: 'session + tool call + commit on one unreconciled operation',
  reconciled: 'linked through reconciliation',
  imported: 'imported or legacy session record',
  manual: 'explicit user binding',
  unknown: 'required session/tool/commit link is incomplete',
}

/** What the Host calls its evidence, in words. The ids stand for themselves. */
const EVIDENCE: Readonly<Record<string, string | null>> = {
  'invocation-identity': null,
  'commit-id': null,
  'layerfs-call-log': 'Found in the LayerFS call log',
  'legacy-receipt': 'Comes from an imported or older record',
  'manual-binding': 'Manual project/session binding recorded',
}
/** How older Hosts put it. */
const CALL_LOG = 'LayerFS call-log reconciliation record attached'
const INHERITED = 'Inherited from earlier operation '

const SOURCES = new Set<string>(['layerfs-connect', 'local-agent', 'imported-session', 'reconciliation', 'legacy-harness'])
const isSource = (source: unknown): source is ConnectSource => typeof source === 'string' && SOURCES.has(source)
const isType = (type: string): type is AttributionType => Object.hasOwn(ATTRIBUTION_LABEL, type)

interface Known {
  sessionId: string | null | undefined
  toolCallId: string | null | undefined
  commitId: string | null | undefined
  stated: StatedLink
  /** The Session it is in came from another installation. */
  imported: boolean
  reconciled: boolean
  manualBinding: boolean
  /** It was made in another Session, which this one is a copy of. */
  inherited: boolean
  hints: readonly string[]
}

function attributionOf(known: Known): LinkAttribution {
  const { stated, reconciled, manualBinding, inherited } = known
  const given = isSource(stated.source) ? stated.source : 'layerfs-connect'
  const source = stated.attributionType ? given : reconciled ? 'reconciliation' : known.imported ? 'imported-session' : given === 'reconciliation' ? 'layerfs-connect' : given
  const ruled = classifyAttribution({ sessionId: known.sessionId, toolCallId: known.toolCallId, commitId: known.commitId, source, reconciled, manualBinding, evidence: stated.evidence ?? [] })
  const type = stated.attributionType ? (isType(stated.attributionType) ? stated.attributionType : 'unknown')
    // Nobody called this one here, and that it was inherited proves no reconciliation either.
    : ruled === 'direct' && inherited ? 'unknown' : ruled
  return { type, source, evidence: evidenceOf(type, source, known) }
}

function evidenceOf(type: AttributionType, source: ConnectSource, { sessionId, toolCallId, commitId, stated, reconciled, manualBinding, inherited, hints }: Known): string[] {
  const facts = [
    ...(stated.evidence ?? []),
    ...(reconciled ? ['layerfs-call-log'] : []),
    ...(source === 'imported-session' || source === 'legacy-harness' ? ['legacy-receipt'] : []),
    ...(manualBinding ? ['manual-binding'] : []),
  ].map((fact) => (Object.hasOwn(EVIDENCE, fact) ? EVIDENCE[fact] : fact))
  const words = [
    t('Rule: {rule}', { rule: t(RULE[type]) }),
    sessionId ? t('Session recorded: {id}', { id: sessionId }) : t('Session missing'),
    toolCallId ? t('Tool call recorded: {id}', { id: toolCallId }) : t('Tool call missing (not a direct tool invocation)'),
    commitId && t('Commit recorded: {id}', { id: commitId }),
    ...facts.map((fact) => fact && t(fact)),
    inherited && t('Inherited from a forked session copy (inherited_from)'),
    ...hints.map((hint) => (hint.startsWith(INHERITED) ? t('Inherited from earlier operation {id}', { id: hint.slice(INHERITED.length) }) : t(hint))),
    commitId && firstReceipt(stated.original),
  ]
  return [...new Set(words.filter((line): line is string => !!line))]
}

/** What the receipt said before the version was found, when it named none. */
function firstReceipt(original: StatedLink['original']): string | null {
  if (!original || !('commitId' in original) || original.commitId) return null
  return t(original.outcome === 'unknown' ? 'The first receipt named no version; its result was unknown' : 'The first receipt named no version')
}

/** `imported`: the Session it is in came from another installation, which older Hosts say only of the Session. */
export function journalAttribution(row: JournalRow, imported = false): LinkAttribution {
  const hints = row.evidenceHint ?? []
  const inherited = hints.some((hint) => hint.startsWith(INHERITED))
  return attributionOf({
    sessionId: row.sessionId,
    toolCallId: row.toolCallId,
    commitId: row.commitId,
    stated: row,
    imported,
    // Older Hosts call a record reconciled as well that was only inherited: what proves it is the entry in the call log.
    reconciled: (row.reconciled || row.source === 'reconciliation') && (!inherited || hints.includes(CALL_LOG)),
    manualBinding: row.manualBinding === true,
    inherited,
    hints,
  })
}

/** `reconciled`: the operation itself says so, which the version catalog of an older Host does not. */
export const linkAttribution = (link: VersionLink, { imported = false, reconciled = false } = {}): LinkAttribution => attributionOf({
  sessionId: link.session_id,
  toolCallId: link.tool_call_id,
  commitId: link.commit_id,
  stated: link,
  imported,
  reconciled: reconciled || link.source === 'reconciliation',
  manualBinding: !!link.bound_from,
  inherited: !!link.inherited_from,
  hints: [],
})

/** The order of the shared rules: a link is direct only when nothing else is known of it. */
const ORDER: readonly AttributionType[] = ['manual', 'reconciled', 'imported', 'unknown', 'direct']
/** Of what two records say of the same operation, what goes first. */
export const weightier = (a: LinkAttribution, b: LinkAttribution): LinkAttribution => (ORDER.indexOf(b.type) < ORDER.indexOf(a.type) ? b : a)

export const durationLabel = (ms: number | null | undefined): string => {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`
}

export const shortRef = (value: string | null | undefined, head = 12): string => {
  if (!value) return '—'
  return value.length > head ? value.slice(0, head) : value
}
