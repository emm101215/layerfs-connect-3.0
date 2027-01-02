// Which Sessions made a saved version: the journal's links for it, each with the attribution it
// supports, and the operation behind the first of them.
import type { SessionOperationDetail, VersionLink } from '@shared/connect-data'

import { type LinkAttribution, linkAttribution } from '@/components/shared/attribution-utils'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { t } from '@/i18n'

export interface Producer {
  link: VersionLink
  attribution: LinkAttribution
}

const reconciledIn = ({ reconciliation }: Pick<SessionOperationDetail, 'reconciliation'>) => Array.isArray(reconciliation) && reconciliation.length > 0

/** The Sessions a version is linked to, first the one it was made in. `detail` is that one's operation, which tells more than the catalog of an older Host. */
export function producersOf(links: readonly VersionLink[], detail?: Pick<SessionOperationDetail, 'reconciliation'> | null): Producer[] {
  const linked = links.map((link) => ({ link, attribution: linkAttribution(link) }))
  const first = linked.find(({ attribution }) => attribution.type === 'direct') ?? linked[0]
  if (!first) return []
  const others = linked.filter((producer) => producer !== first)
  return [detail ? { ...first, attribution: linkAttribution(first.link, { reconciled: reconciledIn(detail) }) } : first, ...others]
}

export function useVersionLinks(project: string, id: string) {
  const fullHex = /^[0-9a-f]{40,66}$/i.test(id)
  const canLookup = fullHex && project.includes('/')

  const linksQ = useHostQuery(
    async () => {
      if (!canLookup) return null
      const links = (await host.versionLinks(project, id)).producers
      const first = producersOf(links)[0]?.link
      if (!first) return { links, detail: null, detailError: null }
      try {
        return { links, detail: await host.operationDetail(first.session_id, first.operation_id), detailError: null }
      } catch (reason) {
        return { links, detail: null, detailError: reason instanceof Error ? reason.message : String(reason) }
      }
    },
    [project, id, canLookup],
    canLookup ? `version-links:${project}:${id}` : undefined,
  )

  const detail = linksQ.data?.detail ?? null
  const producers = producersOf(linksQ.data?.links ?? [], detail)
  const first = producers[0]
  const sessionId = first?.link.session_id || null
  const none = linkAttribution({ session_id: '', operation_id: '', commit_id: id })
  const why = linksQ.error
    ? t('Version link read failed: {error}', { error: linksQ.error.message })
    : canLookup
      ? t('No producing Session operation was found in the local journal catalog for this saved version')
      : t('Full saved-version id or <store>/<project> key is required to look up Session links')

  return {
    fullHex,
    linksQ,
    first,
    /** Other Sessions it is linked to, each once. */
    others: producers.filter(({ link }, i) => link.session_id !== sessionId && producers.findIndex((p) => p.link.session_id === link.session_id) === i),
    detail,
    sessionId,
    sessionTitle: first?.link.title ?? null,
    toolCallId: first?.link.tool_call_id ?? null,
    attribution: first?.attribution ?? { ...none, evidence: [...none.evidence, why] },
  }
}
