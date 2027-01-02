// A sliding indicator: one absolutely placed element that follows whichever
// child is active, stretching over to a new one and then settling on it, and snapping when the
// layout merely moves (a resize, a folder opening above it). It writes styles
// straight to the element, so following it costs no React renders.
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

import { MOVE } from '@/components/motion/flip'
import { prefersReducedMotion } from '@/components/motion/reduced-motion'

export interface IndicatorOptions {
  /** Which child is active. Default: `[data-active="true"]`. */
  selector?: string
  /** 'x' follows left and width only (an underline); 'both' also top and height (a pill). */
  axis?: 'x' | 'both'
  /** The children travel to their new places when the list changes (useFlip): it goes with the one it is on. */
  travels?: boolean
}

/**
 * Where `el` sits in `c`, by layout offsets: transforms (an entrance still
 * rising) do not count, and the indicator scrolls with the content.
 */
function offsetWithin(el: HTMLElement, c: HTMLElement) {
  let x = 0
  let y = 0
  let n: HTMLElement | null = el
  while (n && n !== c) {
    x += n.offsetLeft
    y += n.offsetTop
    n = n.offsetParent as HTMLElement | null
    // offsets start inside a parent's border
    if (n && n !== c) {
      x += n.clientLeft
      y += n.clientTop
    }
  }
  if (n === c) return { x, y }
  // `c` is not positioned: fall back to the boxes on screen.
  const cr = c.getBoundingClientRect()
  const er = el.getBoundingClientRect()
  return { x: er.left - cr.left + c.scrollLeft, y: er.top - cr.top + c.scrollTop }
}

/** The capsule reaches over to the new place first, then lets go of the old one. */
const STRETCH = { duration: 380, reach: 0.42 }

/** Where the capsule is on screen right now, part-way through a move or not. */
function boxNow(el: HTMLElement) {
  const style = getComputedStyle(el)
  const matrix = new DOMMatrixReadOnly(style.transform)
  return { x: matrix.m41, y: matrix.m42, w: Number.parseFloat(style.width), h: Number.parseFloat(style.height) }
}

/**
 * Returns refs for the container (a positioned element: `relative`) and the indicator
 * (give it the `indicator` class). Re-measures on every render of the owner,
 * and whenever the container or the active child resizes.
 */
export function useIndicator<C extends HTMLElement = HTMLElement, I extends HTMLElement = HTMLSpanElement>({
  selector = '[data-active="true"]',
  axis = 'both',
  travels = false,
}: IndicatorOptions = {}) {
  const container = useRef<C>(null)
  const indicator = useRef<I>(null)
  const last = useRef<Element | null>(null)
  const observed = useRef<ResizeObserver | null>(null)

  const place = useCallback(() => {
    const c = container.current
    const i = indicator.current
    if (!c || !i) return
    const el = c.querySelector<HTMLElement>(selector)
    // an active child in a closed <Collapse> (inert) is out of sight: no ghost highlight over the rows below
    if (!el || el.closest('[inert]')) {
      i.removeAttribute('data-placed')
      last.current = null
      return
    }
    const moves = i.hasAttribute('data-placed') && !prefersReducedMotion()
    const from = last.current && last.current !== el && moves ? boxNow(i) : null
    const along = travels && last.current === el && moves ? { ...boxNow(i), to: i.style.transform } : null
    if (last.current !== el) {
      observed.current?.disconnect()
      observed.current?.observe(c)
      observed.current?.observe(el)
    }
    last.current = el
    const { x, y } = offsetWithin(el, c)
    i.style.width = `${el.offsetWidth}px`
    if (axis === 'both') {
      i.style.height = `${el.offsetHeight}px`
      i.style.transform = `translate(${x}px, ${y}px)`
    } else i.style.transform = `translateX(${x}px)`
    i.setAttribute('data-placed', '')
    if (along && along.to !== i.style.transform) {
      for (const running of i.getAnimations()) if (running.id === 'capsule') running.cancel()
      i.animate([{ transform: `translate(${along.x}px, ${along.y}px)` }], { ...MOVE, id: 'capsule' })
    }
    if (!from) return
    const top = axis === 'both' ? y : from.y
    const height = axis === 'both' ? el.offsetHeight : from.h
    const left = Math.min(from.x, x)
    const up = Math.min(from.y, top)
    const at = (bx: number, by: number, w: number, h: number) => ({ transform: `translate(${bx}px, ${by}px)`, width: `${w}px`, height: `${h}px` })
    for (const running of i.getAnimations()) if (running.id === 'capsule') running.cancel()
    // No last keyframe: it settles on its styles, wherever layout has put them by then.
    i.animate([
      { ...at(from.x, from.y, from.w, from.h), easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
      { ...at(left, up, Math.max(from.x + from.w, x + el.offsetWidth) - left, Math.max(from.y + from.h, top + height) - up), offset: STRETCH.reach, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    ], { duration: STRETCH.duration, id: 'capsule' })
  }, [selector, axis, travels])

  // every render: the active child may have changed
  useLayoutEffect(place)

  useEffect(() => {
    const ro = new ResizeObserver(() => place())
    observed.current = ro
    if (container.current) ro.observe(container.current)
    if (last.current) ro.observe(last.current)
    void document.fonts?.ready.then(place)
    return () => {
      ro.disconnect()
      observed.current = null
    }
  }, [place])

  return { container, indicator, place }
}
