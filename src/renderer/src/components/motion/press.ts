// Where the reader last pressed, so what opens next can open from there and close back into it.
import { useCallback } from 'react'

let element: Element | null = null
let point: { x: number; y: number } | null = null

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (event) => {
    element = event.target instanceof Element ? event.target : null
    point = { x: event.clientX, y: event.clientY }
  }, { capture: true, passive: true })
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    element = document.activeElement
    const box = element?.getBoundingClientRect()
    if (box) point = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  }, { capture: true, passive: true })
}

export const lastPressed = (): Element | null => element

/** A ref for a dialog centred in the window: it grows out of what was pressed. */
export function useOpenFromPress() {
  return useCallback((el: HTMLElement | null) => {
    if (!el || !point) return
    el.style.transformOrigin = `${point.x - (window.innerWidth - el.offsetWidth) / 2}px ${point.y - (window.innerHeight - el.offsetHeight) / 2}px`
  }, [])
}
