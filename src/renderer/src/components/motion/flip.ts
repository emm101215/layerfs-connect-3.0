// A list whose items keep moving as things, not as places: when it is filtered, sorted or added
// to, each item that stays travels from where it was, one that goes fades where it stood, and a
// new one drops into its place while the rest make room.
import { type RefObject, useLayoutEffect, useRef } from 'react'

import { prefersReducedMotion } from '@/components/motion/reduced-motion'

interface Place {
  el: HTMLElement
  left: number
  /** Items are held by their lower edge, so one that changes height grows upward. */
  bottom: number
  top: number
  width: number
  height: number
}

/** For things that cross the page: they gather speed before they slow, so the eye can follow. */
export const TRAVEL = 'cubic-bezier(0.4, 0, 0.1, 1)'
/** How an item goes to its new place. */
export const MOVE = { duration: 420, easing: TRAVEL }

/** How far an item is from its laid-out place right now, part-way through a move. */
function offsetNow(el: HTMLElement): { x: number; y: number } {
  const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform)
  return { x: matrix.m41, y: matrix.m42 }
}

/** What marks an item as itself. A fading copy of it must not be found under the same name. */
const MARKS = ['data-flip', 'data-project', 'data-version', 'data-carry', 'id']

function ghostOf(el: HTMLElement): HTMLElement {
  const ghost = el.cloneNode(true) as HTMLElement
  for (const part of [ghost, ...ghost.querySelectorAll('*')]) for (const mark of MARKS) part.removeAttribute(mark)
  ghost.inert = true
  ghost.ariaHidden = 'true'
  return ghost
}

/** Children of `list` carry `data-flip`, an id that stays theirs. `leave` fades out the ones that go. */
export function useFlip(list: RefObject<HTMLElement | null>, { leave = false }: { leave?: boolean } = {}) {
  const before = useRef<{ places: Map<string, Place>; room: number } | null>(null)
  useLayoutEffect(() => {
    const box = list.current
    if (!box) {
      before.current = null
      return
    }
    const last = before.current
    const now = new Map<string, Place>()
    for (const el of box.querySelectorAll<HTMLElement>(':scope > [data-flip]')) {
      const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = el
      now.set(el.dataset.flip!, { el, left, top, bottom: top + height, width, height })
    }
    const room = box.clientWidth
    before.current = { places: now, room }
    // In a list that got wider or narrower since, the old places are not where the eye left them.
    if (!last || last.places.size === 0 || last.room !== room || prefersReducedMotion()) return
    const was = last.places
    for (const [id, to] of now) {
      const from = was.get(id)
      if (!from) {
        to.el.animate([{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], MOVE)
        continue
      }
      const x = from.left - to.left
      const y = from.bottom - to.bottom
      if (x === 0 && y === 0) continue
      const mid = offsetNow(to.el)
      for (const running of to.el.getAnimations()) if (running.id === 'flip') running.cancel()
      to.el.animate([{ transform: `translate(${x + mid.x}px, ${y + mid.y}px)` }, { transform: 'none' }], { ...MOVE, id: 'flip' })
    }
    if (!leave) return
    for (const [id, from] of was) {
      if (now.has(id)) continue
      const ghost = ghostOf(from.el)
      Object.assign(ghost.style, { position: 'absolute', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, pointerEvents: 'none' })
      box.append(ghost)
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).finished.finally(() => ghost.remove())
    }
  })
}
