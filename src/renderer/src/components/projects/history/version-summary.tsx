// The version the stack shows: its message, when it was saved, the files it changed and the
// Session it came from. Everything else is in the full details.
import { t, useI18n } from '@/i18n'
import { type ReactNode, type Ref, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CommitDiffFile } from '@shared/connect-data'

import { Edit, FileMinus, FilePlus, HelpCircle, type IconType } from '@/components/icons'
import type { Glide } from '@/components/motion/glide'
import { useVersionLinks } from '@/components/projects/history/use-version-links'
import { LoadError } from '@/components/projects/states'
import { AttributionBadge } from '@/components/shared/attribution-badge'
import { shortRef } from '@/components/shared/attribution-utils'
import { Button } from '@/components/ui/button'
import type { FileChange, ForkTree } from '@/data/forks'
import type { Stratum } from '@/data/strata'
import { ago, shortId, when } from '@/data/format'
import { lostHost } from '@/host/client'
import { cannotCompare, readMore, type VersionDiff, versionDiffOf } from '@/host/saved-files'
import { useSavedRead } from '@/host/use-saved-read'

const SHOWN = 8

const iconOf = (kind: string): IconType => {
  const k = kind.toLowerCase()
  return k === 'added' || k === 'a' ? FilePlus : k === 'deleted' || k === 'removed' || k === 'd' ? FileMinus : Edit
}

function lineCounts(file: CommitDiffFile): string | null {
  if (file.hunksOmitted) return null
  const added = file.lines.filter((l) => l.op === '+').length
  const removed = file.lines.filter((l) => l.op === '-').length
  return [added ? `+${added}` : '', removed ? `−${removed}` : ''].filter(Boolean).join(' ') || null
}

interface VersionSummaryProps {
  project: string
  tree: ForkTree
  items: readonly Stratum[]
  position: Glide
  index: number
  detailsRef: Ref<HTMLButtonElement>
  onDetails: () => void
  onOpenSession?: (sessionId: string, title?: string) => void
}

/** Passing through versions reads nothing: files and links wait until one has stayed this long. */
const SETTLE_MS = 140
/** How far one version's heading travels to make way for the next. */
const HEADING = 40

/** The heading turns with the stack, one version giving way to the next; its files follow once it stays. */
export function VersionSummary({ project, tree, items, position, index, detailsRef, onDetails, onOpenSession }: VersionSummaryProps) {
  useI18n()
  const headings = useRef<HTMLDivElement>(null)
  const facts = useRef<HTMLDivElement>(null)
  const [settled, setSettled] = useState(items[index]?.id)
  const now = items[index]?.id
  useEffect(() => {
    if (now === settled) return
    const timer = setTimeout(() => setSettled(now), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [now, settled])

  const draw = useCallback(() => {
    const at = position.value
    for (const el of (headings.current?.children ?? []) as HTMLCollectionOf<HTMLElement>) {
      const away = Number(el.dataset.at) - at
      el.style.transform = `translateY(${away * HEADING}px)`
      el.style.opacity = String(Math.max(0, 1 - Math.abs(away) * 1.8))
    }
    const here = items.findIndex((s) => s.id === settled)
    if (facts.current) facts.current.style.opacity = here < 0 ? '0' : String(Math.max(0, 1 - Math.abs(here - at) * 1.8))
  }, [position, items, settled])
  useLayoutEffect(draw)
  useLayoutEffect(() => position.onMove(draw), [position, draw])

  const version = items.find((s) => s.id === settled)
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <div ref={headings} className="grid min-h-14">
        {[index - 1, index, index + 1].filter((i) => items[i]).map((i) => {
          const s = items[i]
          return (
            <div key={s.id} data-at={i} aria-hidden={i !== index} className="flex min-w-0 flex-col gap-1 [grid-area:1/1]">
              <h2 className="line-clamp-2 text-lg leading-7 font-semibold break-words" title={s.message}>{s.message}</h2>
              <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground tabular-nums">
                <span className="font-mono" title={s.id}>{shortId(s.id)}</span>
                <span title={s.at > 0 ? when(s.at) : undefined}>{s.at > 0 ? ago(s.at) : t('Time not recorded')}</span>
              </p>
            </div>
          )
        })}
      </div>
      <div ref={facts}>
        {version && (
          <VersionFacts
            key={version.id}
            project={project}
            version={version}
            changes={tree.commits.get(version.id)?.changes ?? []}
            moreChanges={tree.commits.get(version.id)?.moreChanges ?? false}
            detailsRef={detailsRef}
            onDetails={onDetails}
            onOpenSession={onOpenSession}
          />
        )}
      </div>
    </div>
  )
}

interface VersionFactsProps {
  project: string
  version: Stratum
  /** The files it is listed with; its own comparison says more once it is read. */
  changes: readonly FileChange[]
  moreChanges: boolean
  detailsRef: Ref<HTMLButtonElement>
  onDetails: () => void
  onOpenSession?: (sessionId: string, title?: string) => void
}

const compared = (diff: VersionDiff) => diff.from !== undefined

/** Mounted with the version's id as its key: each version reads its own files and links. */
function VersionFacts({ project, version, changes, moreChanges, detailsRef, onDetails, onOpenSession }: VersionFactsProps) {
  useI18n()
  const { fullHex, linksQ, sessionId, sessionTitle, first, others, attribution } = useVersionLinks(project, version.id)
  const resource = fullHex ? versionDiffOf(project, { branch: version.branch, id: version.id }) : null
  const diff = useSavedRead(resource, compared)
  const read = diff && compared(diff) ? diff : null
  const files: { path: string; kind: string; counts: ReactNode }[] = read
    ? read.items.map((f) => ({ path: f.path, kind: f.kind, counts: lineCounts(f) }))
    : changes.map((c) => ({ ...c, counts: null }))
  const unread = diff?.error && !cannotCompare(diff.error) && files.length === 0 ? diff.error : null
  const more = files.length > SHOWN || (read ? read.next !== null || read.cutShort : moreChanges)

  return (
    <div className="settle-in flex min-w-0 flex-col gap-8">
      {files.length > 0 && (
        <ul className="flex flex-col gap-3">
          {files.slice(0, SHOWN).map((f) => {
            const Icon = iconOf(f.kind)
            return (
              <li key={f.path} className="flex min-w-0 items-center gap-3 text-sm" title={f.path}>
                <Icon role="img" aria-label={t(iconOf(f.kind) === FilePlus ? 'Added' : iconOf(f.kind) === FileMinus ? 'Deleted' : 'Modified')} />
                <span className="min-w-0 flex-1 truncate">{f.path.replace(/^\//, '')}</span>
                <span className="shrink-0 font-mono text-muted-foreground tabular-nums">{f.counts}</span>
              </li>
            )
          })}
        </ul>
      )}
      {resource && unread && <LoadError error={unread} what={t('the Commit diff')} onRetry={() => readMore(resource)} />}
      <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden">
        {linksQ.error
          // With the Host away neither was read: that is said once.
          ? !(unread && lostHost(linksQ.error)) && <LoadError error={linksQ.error} what={t('Session attribution')} title={t('Could not read Session attribution')} onRetry={linksQ.reload} />
          : linksQ.data !== undefined && !first
            ? <span className="flex items-center gap-3 text-sm text-muted-foreground" title={attribution.evidence.join('\n')}><HelpCircle aria-hidden="true" />{t('No Session recorded for this version')}</span>
            : linksQ.data !== undefined && <AttributionBadge type={attribution.type} source={attribution.source} evidence={attribution.evidence} compact />}
        {sessionId && (
          <Button type="button" variant="ghost" size="sm" className="max-w-full" disabled={!onOpenSession} title={sessionId} onClick={() => onOpenSession?.(sessionId, sessionTitle ?? undefined)}>
            <span data-carry={`title:${sessionId}`} className="truncate">{sessionTitle || shortRef(sessionId, 12)}</span>
          </Button>
        )}
        {others.length > 0 && <span className="text-sm text-muted-foreground" title={others.map(({ link }) => link.title || link.session_id).join('\n')}>{t('and {n} other Sessions', { n: others.length })}</span>}
      </div>
      <Button ref={detailsRef} type="button" variant="outline" className="self-start" onClick={onDetails}>
        {more ? t('All files and details') : t('Full details & diff')}
      </Button>
    </div>
  )
}
