import { Edit, FileMinus, FilePlus } from '@/components/icons'

import type { CommitDiffFile } from '@shared/connect-data'
import { Empty, LoadError, Loading } from '@/components/projects/states'
import { ReadOn } from '@/components/shared/read-on'
import { shortId } from '@/data/format'
import { cannotCompare, changedPathsOf, type ChangedPaths, type FileDiff, fileDiffOf, passes, readMore, type SavedVersion, type VersionDiff, versionDiffOf } from '@/host/saved-files'
import { useSavedRead } from '@/host/use-saved-read'
import { useI18n } from '@/i18n'

const kindLook = (kind: string) => {
  const k = kind.toLowerCase()
  if (k === 'added' || k === 'a') return { icon: FilePlus, label: 'Added' }
  if (k === 'removed' || k === 'deleted' || k === 'd') return { icon: FileMinus, label: 'Removed' }
  return { icon: Edit, label: 'Modified' }
}

/** How many lines a file gained and lost. */
function Counts({ file }: { file: CommitDiffFile }) {
  const added = file.lines.filter((line) => line.op === '+').length
  const removed = file.lines.filter((line) => line.op === '-').length
  return (
    <span className="flex shrink-0 gap-2 font-mono text-sm tabular-nums">
      {added > 0 && <span className="text-diff-add">+{added}</span>}
      {removed > 0 && <span className="text-diff-del">−{removed}</span>}
    </span>
  )
}

/** Why a file's changed lines are not here: each reason LayerFS gives stays its own. */
function omittedWords(reason: string | null | undefined, t: (words: string, values?: Record<string, string>) => string): string {
  if (!reason) return t('LayerFS left out the changed lines of this file.')
  if (/binary/i.test(reason)) return t('This is not a text file, so there are no lines to compare.')
  if (/too.?large/i.test(reason)) return t('This file is too large to compare line by line.')
  return t('LayerFS left out changed lines of this file: {reason}', { reason })
}

function DiffFile({ file, named }: { file: CommitDiffFile; named: boolean }) {
  const { t } = useI18n()
  const look = kindLook(file.kind)
  let oldLine = 1
  let newLine = 1
  return (
    <article aria-label={file.path} className="flex min-w-0 flex-col gap-2">
      {named && (
        <h4 className="flex min-w-0 items-center gap-3 text-sm font-normal">
          <look.icon role="img" aria-label={t(look.label)} />
          <span className="min-w-0 truncate" title={file.path}>{file.path.replace(/^\//, '')}</span>
          <Counts file={file} />
        </h4>
      )}
      {file.lines.length === 0 ? (
        !file.hunksOmitted && <p className="text-sm text-muted-foreground">{t('No textual line changes reported.')}</p>
      ) : (
        <div className="max-h-[24rem] overflow-auto">
          <table className="w-max min-w-full border-collapse font-mono text-sm leading-6">
            <caption className="sr-only">{t('Diff for {path}', { path: file.path })}</caption>
            <thead className="sr-only">
              <tr><th scope="col">{t('Old line')}</th><th scope="col">{t('New line')}</th><th scope="col">{t('Change')}</th></tr>
            </thead>
            <tbody>
              {file.lines.map((line, index) => {
                const l = line.left ?? oldLine
                const r = line.right ?? newLine
                if (line.op !== '+') oldLine = l + 1
                if (line.op !== '-') newLine = r + 1
                return (
                  <tr key={index} className={line.op === '+' ? 'bg-diff-add/[0.09]' : line.op === '-' ? 'bg-diff-del/[0.08]' : undefined}>
                    <td aria-hidden="true" className="w-10 px-2 text-right align-top tabular-nums select-none text-code-line-number">{line.op === '+' ? '' : l}</td>
                    <td aria-hidden="true" className="w-10 px-2 text-right align-top tabular-nums select-none text-code-line-number">{line.op === '-' ? '' : r}</td>
                    <td className="px-3 whitespace-pre text-foreground">
                      <span aria-hidden="true" className="mr-2 inline-block w-2 select-none">{line.op}</span>
                      <span className="sr-only">{line.op === '+' ? t('Added line: ') : line.op === '-' ? t('Removed line: ') : ''}</span>
                      <code>{line.text || ' '}</code>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {file.hunksOmitted && <p role="status" className="text-sm text-muted-foreground">{omittedWords(file.omitted, t)}</p>}
    </article>
  )
}

const compared = (diff: VersionDiff) => diff.from !== undefined
const named = (paths: ChangedPaths) => paths.from !== undefined

/** The files a version changed, against the version before it. */
export function CommitDiffSection({ project, branch, commitId }: { project: string; branch: string; commitId: string }) {
  const { t } = useI18n()
  const version = { branch, id: commitId }
  const resource = versionDiffOf(project, version)
  const diff = useSavedRead(resource, compared)
  // When its lines were refused, the names of its files may still be had.
  const refused = diff?.from === undefined && diff?.error && !cannotCompare(diff.error) && !passes(diff.error) ? diff.error : null
  const names = useSavedRead(refused ? changedPathsOf(project, version) : null, named)
  if (!diff) return null
  const { items, next, error, from, cutShort } = diff
  if (from === undefined) {
    if (!error) return <Loading label={t('Reading Commit diff…')} />
    if (cannotCompare(error)) return <p role="status" className="text-sm text-muted-foreground">{t('This LayerFS cannot compare versions on main. Their files are in the Files tab.')}</p>
    return (
      <section aria-label={t('Commit diff')} className="flex min-w-0 flex-col gap-6">
        <LoadError error={error} what={t('the Commit diff')} onRetry={() => readMore(resource)} />
        {names && names.items.length > 0 && <ChangedNames names={names} onMore={() => readMore(changedPathsOf(project, version))} />}
      </section>
    )
  }
  if (items.length === 0 && next === null && !cutShort)
    return from === null
      ? <p role="status" className="text-sm text-muted-foreground">{t('This is the first version. There is none before it to compare with.')}</p>
      : <Empty icon={Edit} title={t('No changed files')} />
  return (
    <section aria-label={t('Commit diff')} className="flex min-w-0 flex-col gap-6">
      {items.map((file) => <DiffFile key={file.path} file={file} named />)}
      <ReadOn list={diff} onMore={() => readMore(resource)} />
      {cutShort && <p role="status" className="text-sm text-muted-foreground">{t('There are more changed files, but LayerFS did not say where to read on.')}</p>}
    </section>
  )
}

function ChangedNames({ names, onMore }: { names: ChangedPaths; onMore: () => void }) {
  const { t } = useI18n()
  return (
    <>
      <ul aria-label={t('Changed files')} className="flex min-w-0 flex-col gap-3">
        {names.items.map(({ path, kind }) => {
          const look = kindLook(kind)
          return (
            <li key={path} className="flex min-w-0 items-center gap-3 text-sm" title={path}>
              <look.icon role="img" aria-label={t(look.label)} />
              <span className="min-w-0 truncate">{path.replace(/^\//, '')}</span>
            </li>
          )
        })}
      </ul>
      <ReadOn list={names} onMore={onMore} />
    </>
  )
}

const opened = (diff: FileDiff) => diff.items.length > 0

/** One file's lines against an earlier version of it; `from` is null when there is none. */
export function FileDiffSection({ project, path, from, to }: { project: string; path: string; from: SavedVersion | null; to: SavedVersion }) {
  const { t } = useI18n()
  const resource = from && fileDiffOf(project, from, to, path)
  const diff = useSavedRead(resource, opened)
  if (!from || !resource || !diff) return <p role="status" className="text-sm text-muted-foreground">{t('No earlier saved version of this file to compare against.')}</p>
  const { items, next, error, kind, omitted } = diff
  const file: CommitDiffFile = { path, kind, hunksOmitted: omitted !== null, omitted, lines: [...items] }
  return (
    <section aria-label={t('File diff')} className="flex min-w-0 flex-col gap-3">
      <p className="flex items-center gap-3 text-sm text-muted-foreground">
        {t('vs')} <code title={from.id}>{shortId(from.id)}</code>
        <Counts file={file} />
      </p>
      {items.length > 0 || next === null
        ? <><DiffFile file={file} named={false} /><ReadOn list={diff} onMore={() => readMore(resource)} /></>
        : error ? <LoadError error={error} what={t('File diff')} onRetry={() => readMore(resource, opened)} /> : <Loading label={t('Reading…')} />}
    </section>
  )
}
