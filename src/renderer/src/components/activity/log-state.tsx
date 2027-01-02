// How much of a log is on the page, and what leads on: over it a count, unless it is plainly all there
// is, and at its end the way to what came before. Of a log that changed further down it says so; it is
// read anew when the reader presses.
import { AlertTriangle } from '@/components/icons'
import { BusyButton } from '@/components/projects/states'
import { Notice } from '@/components/shared/notice'
import { ReadOn } from '@/components/shared/read-on'
import { StatusWord } from '@/components/shared/status-word'
import { when } from '@/data/format'
import type { Log } from '@/data/log'
import { useStart } from '@/host/start'
import type { LogReader } from '@/host/use-log'
import { t, useI18n } from '@/i18n'

type AnyLog = Log<unknown, unknown>
type Reader = LogReader<unknown, unknown>

function countOf({ items: { length: n }, before, since, next, pages }: AnyLog, searched: boolean): string | null {
  if (before === null) return next !== null && since !== null ? t('read back to {when}', { when: when(since) }) : null
  if (before > 0) return t(searched ? '{n} of {total} searched' : '{n} of {total} read', { n, total: n + before })
  return pages > 1 ? t('all {n} read', { n }) : null
}

/** `searched`: only what was read is looked through for the words the reader typed. */
export function LogCount({ log, searched = false }: { log: AnyLog | null; searched?: boolean }) {
  useI18n()
  const count = log && countOf(log, searched)
  return count && <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{count}</span>
}

const Anew = ({ reader: { loading, again } }: { reader: Reader }) => (
  <BusyButton variant="outline" size="sm" className="text-foreground" disabled={useStart().away} busy={loading} onClick={again}>{t(loading ? 'Reading…' : 'Read it again')}</BusyButton>
)

/** Over a log that is not as the Host has it now. */
export function LogChanged({ reader }: { reader: Reader }) {
  useI18n()
  return reader.log?.changed && <Notice tone="warning" icon={AlertTriangle} title={t('The log has changed')} actions={<Anew reader={reader} />}>{t('What was read before is still here.')}</Notice>
}

export function LogEnd({ reader }: { reader: Reader }) {
  useI18n()
  const { log, older } = reader
  if (!log) return null
  if (log.cutShort) return <p role="status" className="text-sm text-muted-foreground">{t('There are earlier ones, but this Host does not say where to read on.')}</p>
  if (log.changed) return log.next !== null && <div role="status" className="flex items-center gap-4"><StatusWord tone="warning" icon={AlertTriangle}>{t('The log has changed')}</StatusWord><Anew reader={reader} /></div>
  return <ReadOn list={log} onMore={older} label={t('Earlier entries')}><LogCount log={log} /></ReadOn>
}
