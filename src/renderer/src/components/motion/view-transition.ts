// Page changes through the View Transitions API. <main> is `page` and cross-fades; what the reader
// pressed does not: elements marked `data-carry="<part>:<id>"` on both sides are one element that
// travels from its old place to its new one, and back the same way. A page's title and the back
// button that returns to that page carry the same mark. Falls back to a plain update
// where the API is missing, the page is hidden or the reader asks for less motion.
import { flushSync } from 'react-dom'

import { lastPressed } from '@/components/motion/press'
import { prefersReducedMotion } from '@/components/motion/reduced-motion'

/** 'page': the whole canvas changes. 'tab': only the `panel` does; the page header stays still. */
export type TransitionKind = 'page' | 'tab'

interface TransitionOptions {
  kind?: TransitionKind
  /** The ids whose marked elements carry over. */
  carry?: readonly string[]
}

/** Where each mark was last pressed: of several alike in a list, going back returns to that one. */
const pressedAt = new Map<string, DOMRect>()
const apart = (a: DOMRect, b: DOMRect) => Math.hypot(a.left - b.left, a.top - b.top)

/** Names each mark once: the marked element that was pressed, else the one where it was pressed before, else the first in view. */
function nameCarried(ids: ReadonlySet<string>): HTMLElement[] {
  const chosen = new Map<string, HTMLElement>()
  const distance = new Map<string, number>()
  const pressed = lastPressed()
  for (const el of document.querySelectorAll<HTMLElement>('[data-carry]')) {
    const mark = el.dataset.carry!
    if (!ids.has(mark.slice(mark.indexOf(':') + 1))) continue
    const box = el.getBoundingClientRect()
    if (box.bottom < 0 || box.top > window.innerHeight || box.width === 0) continue
    const wasPressed = pressed !== null && (el.contains(pressed) || pressed.contains(el))
    if (wasPressed) pressedAt.set(mark, box)
    const before = pressedAt.get(mark)
    const away = wasPressed ? -1 : before ? apart(box, before) : 0
    if (away >= (distance.get(mark) ?? Infinity)) continue
    distance.set(mark, away)
    chosen.set(mark, el)
  }
  for (const [mark, el] of chosen) {
    // Any character an identifier cannot hold becomes its code.
    const name = mark.replace(/[^a-z0-9]/gi, (c) => `_${c.charCodeAt(0).toString(16)}`)
    el.style.setProperty('view-transition-name', `carry-${name}`)
    el.style.setProperty('view-transition-class', `carry ${mark.slice(0, mark.indexOf(':'))}`)
  }
  return [...chosen.values()]
}

const unname = (els: readonly HTMLElement[]) => {
  for (const el of els) {
    el.style.removeProperty('view-transition-name')
    el.style.removeProperty('view-transition-class')
  }
}

const leaving = new Set<() => void>()

/** Calls `note` just before the page changes, while everything on it is still where the reader sees it. */
export function onPageLeave(note: () => void): () => void {
  leaving.add(note)
  return () => { leaving.delete(note) }
}

/** Runs `update` (a React state change) inside a view transition. */
export function viewTransition(update: () => void, { kind = 'page', carry = [] }: TransitionOptions = {}) {
  if (kind === 'page') for (const note of leaving) note()
  if (typeof document.startViewTransition !== 'function' || prefersReducedMotion() || document.visibilityState === 'hidden') {
    update()
    return
  }
  const ids = new Set(carry)
  const from = nameCarried(ids)
  let to: HTMLElement[] = []
  // The update runs once: from the transition, or from a timer when the page
  // gets no frame to capture (an occluded or throttled window), so a click never waits on a frame.
  let done = false
  const run = () => {
    if (done) return
    done = true
    flushSync(update)
    unname(from)
    to = nameCarried(ids)
  }
  const late = setTimeout(run, LATE_MS)
  let t: ViewTransition
  try {
    t = document.startViewTransition({ update: run, types: [kind] })
  } catch {
    // Chromium before typed transitions takes only the callback.
    t = document.startViewTransition(run)
  }
  void t.updateCallbackDone.finally(() => clearTimeout(late)).catch(() => {})
  // a skipped transition (a newer one, a hidden page) is fine: the update still ran
  t.ready.catch(() => {})
  t.finished.catch(() => {}).finally(() => unname(to))
}

/** How long an update may wait for the transition's first frame before it runs anyway. */
const LATE_MS = 120
