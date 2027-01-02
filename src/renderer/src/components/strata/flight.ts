// Plates keep their identity from one page to the next: the page being left notes where each
// plate is on screen, and the page that follows starts the same plates from there. A plate that
// stands for a whole stack (a Store, a project) hands its place to every plate it opens into, and
// the stack hands it back.
import { useEffect, useRef } from 'react'

import { TRAVEL } from '@/components/motion/flip'
import { onPageLeave } from '@/components/motion/view-transition'

export interface PlateSpot {
  /** The face's centre, in the window. */
  x: number
  y: number
  edge: number
  /** How far down it reaches below its face, for a thick plate or a whole stack. */
  depth?: number
  /** It was drawn in the accent colour. */
  accent?: boolean
}

/** A page change takes longer than this only when it is a different one. */
const FRESH_MS = 1200
/** The page change is over by then. */
const FLIGHT_MS = 700

let left: { at: number; plates: Map<string, PlateSpot> } | null = null

/** While mounted, a stack says where its plates are; it is asked just before the page changes. */
export function useLeavePlates(where: () => Map<string, PlateSpot>) {
  const latest = useRef(where)
  latest.current = where
  useEffect(() => onPageLeave(() => {
    const plates = latest.current()
    if (plates.size > 0) left = { at: performance.now(), plates }
  }), [])
}

/** The plates just left behind; null when there are none. They are given to one page change only. */
export function takePlates(): Map<string, PlateSpot> | null {
  const found = left && performance.now() - left.at < FRESH_MS ? left.plates : null
  // After this commit, so an effect React runs twice finds them twice.
  queueMicrotask(() => { left = null })
  if (found) {
    // The page around them fades in; they are already here (see `strata` in styles.css).
    document.documentElement.dataset.flight = ''
    setTimeout(() => { delete document.documentElement.dataset.flight }, FLIGHT_MS)
  }
  return found
}

/** Sends a plate off from where it was, in the colour it had, to where it is drawn now. `corner` is what its translate counts from, `edge` its size unscaled. */
export function flyFrom(plate: SVGGElement, spot: PlateSpot, corner: { x: number; y: number }, edge: number) {
  const start = `translate(${spot.x - corner.x}px, ${spot.y - corner.y}px) scale(${spot.edge / edge})`
  plate.animate([{ transform: start }, { transform: plate.style.transform }], { duration: 520, easing: TRAVEL })
  if (spot.accent && plate.dataset.tone !== 'accent') plate.querySelector('.slab-accent')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' })
}

/** Where a plate is on screen now. */
export function spotOf(plate: Element, edge: number): PlateSpot {
  const face = plate.querySelector('.slab-outline')
  if (!face) throw new Error('A plate has no face')
  const box = face.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, edge }
}
