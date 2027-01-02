// Everything recorded about one version: the files it changed, then its facts. A fact LayerFS did
// not record is left out; the links lead to the version, Branch or Session they name.
import type { ReactNode } from 'react'
import type { SessionOperationDetail } from '@shared/connect-data'

import { AlertCircle, AlertTriangle, Crosshairs } from '@/components/icons'
import { useVersionLinks } from '@/components/projects/history/use-version-links'
import { Empty, LoadError } from '@/components/projects/states'
import { Attribution, AttributionBadge } from '@/components/shared/attribution-badge'
import { CommitDiffSection } from '@/components/shared/commit-diff-view'
import { FactLink, LineFacts, Lines } from '@/components/shared/lines'
import { Notice } from '@/components/shared/notice'
import { normalizeOutcome, OutcomeBadge } from '@/components/shared/outcome-badge'
import type { ForkTree } from '@/data/forks'
import type { HistoryItem } from '@/data/strata'
import { shortId, when } from '@/data/format'
import { isLayerId } from '@/host/saved-files'
import { t, useI18n } from '@/i18n'

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null)

function operationOutcome(detail: SessionOperationDetail | null, fallback?: string | null): string {
  const status = detail?.status ?? fallback ?? ''
  const code = detail?.error?.code ?? null
  if (status === 'failed' && code && ['Denied', 'Forbidden', 'PermissionDenied'].includes(code)) return 'refused'
  return status || 'unknown'
}

interface CommitDetailProps {
  tree: ForkTree
  project: string
  item?: HistoryItem
  onFocus: (name: string, item?: HistoryItem) => void
  onOpenSession?: (sessionId: string, title?: string) => void
}

export function CommitDetail({ tree, project, item, onFocus, onOpenSession }: CommitDetailProps) {
  useI18n()
  const commit = item?.kind === 'commit' ? tree.commits.get(item.id) : undefined
  const layer = item?.kind === 'layer' ? tree.layers.find((l) => l.id === item.id) : undefined
  if (!commit && !layer)
    return <Empty icon={Crosshairs} title={t('Select a commit to view details')} />
  return <CommitFacts key={item!.id} tree={tree} project={project} commit={commit} layer={layer} onFocus={onFocus} onOpenSession={onOpenSession} />
}

function CommitFacts({ tree, project, commit, layer, onFocus, onOpenSession }: {
  tree: ForkTree
  project: string
  commit: ReturnType<ForkTree['commits']['get']>
  layer: ForkTree['layers'][number] | undefined
  onFocus: (name: string, item?: HistoryItem) => void
  onOpenSession?: (sessionId: string, title?: string) => void
}) {
  useI18n()
  const version = commit ?? layer
  if (!version) throw new Error('A version is a Commit or a Layer')
  const branchName = commit?.branch ?? 'main'
  const forks = [...tree.branches.values()].filter((b) => b.forkedFrom?.id === version.id)
  const { fullHex, linksQ, detail, sessionId, sessionTitle, toolCallId, first, others, attribution } = useVersionLinks(project, version.id)
  const outcome = detail || first ? operationOutcome(detail, first?.link.status) : null

  const versionLink = (id: string | null | undefined): ReactNode => {
    if (!id) return null
    const target = tree.commits.get(id)
    const onMain = tree.layers.find((l) => l.id === id)
    return (
      <FactLink title={id} onClick={() => onFocus(target?.branch ?? 'main', { kind: !target && (onMain || isLayerId(id)) ? 'layer' : 'commit', id })}>
        <span className="font-mono">{shortId(id)}</span> {(target ?? onMain)?.message}
      </FactLink>
    )
  }
  const sessionLink = (id: string, title: string | null | undefined) => (onOpenSession ? <FactLink title={id} onClick={() => onOpenSession(id, title ?? undefined)}>{title || id}</FactLink> : title || id)
  const branchLink = (name: string) => <FactLink key={name} onClick={() => onFocus(name)}>{name}</FactLink>

  return (
    <Lines className="gap-10 px-8 pt-2 pb-12">
      <div className="flex flex-col gap-4 empty:hidden">
        {linksQ.error && <LoadError error={linksQ.error} what={t('Session attribution')} onRetry={linksQ.reload} title={t('Could not read Session attribution')} />}
        {linksQ.data?.detailError && <Notice tone="warning" icon={AlertTriangle} title={t('Operation detail could not be read')}>{linksQ.data.detailError}</Notice>}
        {detail?.error?.message && <Notice tone="danger" icon={AlertCircle} title={detail.error.code ?? t('Operation error')}>{detail.error.message}</Notice>}
        {detail?.unresolved && <Notice tone="warning" icon={AlertTriangle} title={t('Unresolved operation detail')}>{detail.unresolved}</Notice>}
      </div>
      {fullHex
        ? <CommitDiffSection project={project} branch={branchName} commitId={version.id} />
        : <p className="text-sm text-muted-foreground">{t('LayerFS commit.diff requires a full saved-version hex id.')}</p>}
      <div className="text-sm leading-6">
        <LineFacts
          facts={[
            { label: t('Session'), value: sessionId && sessionLink(sessionId, sessionTitle) },
            { label: t('Attribution type'), value: linksQ.data !== undefined && <Attribution attribution={attribution} versionId={version.id} /> },
            {
              label: t('Other Sessions'),
              value: others.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {others.map(({ link, attribution: how }) => (
                    <li key={link.session_id} className="flex min-w-0 flex-wrap items-center gap-x-3">
                      {sessionLink(link.session_id, link.title)}
                      <AttributionBadge type={how.type} source={how.source} evidence={how.evidence} compact />
                    </li>
                  ))}
                </ul>
              ),
            },
            { label: t('Branch'), value: branchLink(branchName) },
            { label: t('from'), value: layer?.from && tree.branches.has(layer.from) && branchLink(layer.from) },
            { label: t('Forked here'), value: forks.length > 0 && <span className="flex flex-wrap gap-x-4">{forks.map((b) => branchLink(b.name))}</span> },
            { label: layer ? t('Previous Layer') : t('Parent Commit'), value: versionLink(version.parent) },
            { label: t('Merged parent'), value: versionLink(commit?.merged) },
            { label: t('Outcome'), value: outcome && normalizeOutcome(outcome) !== 'success' && <OutcomeBadge outcome={outcome} /> },
            { label: t('Author'), value: commit?.by ?? detail?.agent_id ?? first?.link.agent_id },
            { label: t('Time'), value: version.at > 0 && when(version.at) },
            { label: t('Created by'), value: detail?.method ?? first?.link.method },
            { label: t('Turn'), value: detail?.entry_id && <code>{detail.entry_id}</code> },
            { label: t('Tool call'), value: toolCallId && <code>{toolCallId}</code> },
            { label: t('Workspace'), value: str(detail?.mount_facts?.workspace) ?? str(detail?.mount_facts?.ws) ?? str(detail?.arguments?.ws) },
            { label: 'id', value: <code>{version.id}</code> },
          ]}
        />
      </div>
    </Lines>
  )
}
