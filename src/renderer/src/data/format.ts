import { type Exact, exactOf } from '@/data/exact'
import { getLocale, t, localeTag } from '@/i18n'
// Small formatters shared by the project, storage and compute pages.

/** A host time as epoch milliseconds: the host may answer seconds or milliseconds. */
export const toMs = (at: number | null | undefined): number | null =>
  at === null || at === undefined || !Number.isFinite(at) ? null : at < 1e12 ? at * 1000 : at

/** "just now", "4 min ago", "2 h ago", "yesterday", "3 days ago". */
export function ago(at: number | null | undefined, now = Date.now()): string {
  const ms = toMs(at)
  if (ms === null) return '—'
  const s = Math.max(0, (now - ms) / 1000)
  if (s < 45) return t('just now')
  const m = Math.round(s / 60)
  if (m < 60) return new Intl.RelativeTimeFormat(localeTag(), {numeric: 'always'}).format(-Math.max(m, 1), 'minute')
  if (m < 24 * 60) return new Intl.RelativeTimeFormat(localeTag(), {numeric: 'always'}).format(-Math.round(m / 60), 'hour')
  if (m < 48 * 60) return t('yesterday')
  return new Intl.RelativeTimeFormat(localeTag(), {numeric: 'always'}).format(-Math.round(m / (24 * 60)), 'day')
}

/** The day a moment falls on: "Today", "Yesterday", "Dec 30"; with its year once that is not this one. Where it takes two lines, the year has one to itself. */
export function dayWords(at: number | null | undefined, now = Date.now()): string {
  const ms = toMs(at)
  if (ms === null) return t('unknown time')
  const day = new Date(ms).toDateString()
  if (day === new Date(now).toDateString()) return t('Today')
  const before = new Date(now)
  before.setDate(before.getDate() - 1)
  if (day === before.toDateString()) return t('Yesterday')
  const thisYear = new Date(ms).getFullYear() === new Date(now).getFullYear()
  return new Intl.DateTimeFormat(localeTag(), { month: 'short', day: 'numeric', ...(!thisYear && { year: 'numeric' }) }).format(ms).replace('年', '年\u200b')
}

/** A local date and time, for tooltips. */
export const when = (at: number | null | undefined) => {
  const ms = toMs(at)
  return ms === null ? t('unknown time') : new Date(ms).toLocaleString(localeTag())
}

/** "1.2 MB", "340 KB", "12 B". Decimal units, like Docker and Finder. */
export function bytes(n: Exact | null | undefined): string {
  const count = typeof n === 'number' ? n : exactOf(n)
  if (count === null || (typeof count === 'number' && !Number.isFinite(count))) return '—'
  if (count < 1000) return `${count} B`
  const units = ['KB', 'MB', 'GB', 'TB', 'PB', 'EB']
  let v = Number(count) / 1000
  let i = 0
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000
    i++
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

/** The same count in full, for tooltips: "1,204,332 B". */
export function allBytes(n: Exact | null | undefined): string | undefined {
  const count = exactOf(n)
  return count === null ? undefined : `${count.toLocaleString(localeTag())} B`
}

/**
 * Saved ids are long hex strings; eight characters tell them apart on screen.
 * A tagged id's first byte says what it is (0x12 a Commit, 0x32 a Layer), so
 * the eight come after it.
 */
export const shortId = (id: string | null | undefined) =>
  !id ? '—' : id.length <= 12 ? id : /^(12|32)[0-9a-f]{64}$/.test(id) ? id.slice(2, 10) : id.slice(0, 8)

/** A Docker image digest, cut to its first twelve hex digits. */
export const shortDigest = (digest: string | null | undefined) =>
  !digest ? '—' : digest.replace(/^(sha256:)?([0-9a-f]{12})[0-9a-f]+$/, (_, p: string | undefined, h: string) => `${p ?? ''}${h}…`)

/** "1 Branch", "3 Branches"; in Chinese the word is translated and never takes a plural. */
export const plural = (n: number, word: string) => getLocale() === 'zh-CN' ? `${n} ${t(word)}` : `${n} ${word}${n === 1 ? '' : 's'}`

/** Agents take colours in the order they appear, root first: CSS custom properties. */
const AGENT_COLORS = ['primary', 'agent-builder', 'agent-docs', 'agent-tester', 'lane-3', 'lane-2', 'agent-reviewer', 'hl-function']

/** An agent's colour as a CSS value, for SVG and inline styles, by its place in `names` (a name not there comes after them). */
export function agentColor(names: string[], name: string): string {
  const order = [...new Set(names)]
  const i = order.indexOf(name)
  return `var(--${AGENT_COLORS[(i < 0 ? order.length : i) % AGENT_COLORS.length]})`
}
