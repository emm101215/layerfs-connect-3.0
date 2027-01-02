// One number that moves like a thing: it follows its target on a critically damped spring, so it
// can be redirected at any moment without a jump and never overshoots. Everything drawn from it
// in the same frame stays in step.
import { prefersReducedMotion } from '@/components/motion/reduced-motion'

/** Where the spring is `dt` seconds on: exact, so the path does not depend on the frame rate. */
export function springStep(value: number, velocity: number, target: number, dt: number, speed: number): { value: number; velocity: number } {
  const gap = value - target
  const push = velocity + speed * gap
  const fade = Math.exp(-speed * dt)
  return { value: target + (gap + push * dt) * fade, velocity: (velocity - speed * push * dt) * fade }
}

const REST = 0.001
/** A frame that came late moves no further than this many seconds of motion. */
const LONGEST_FRAME = 1 / 20

export class Glide {
  value: number
  target: number
  private frame = 0
  private last = 0
  private readonly moves = new Set<(value: number) => void>()
  private readonly rests = new Set<(value: number) => void>()

  /** `speed` is how briskly it settles: 12 takes about half a second, 24 about a quarter. `velocity` is what it sets off with. */
  constructor(value: number, private readonly speed: number, private velocity = 0) {
    this.value = value
    this.target = value
  }

  /** How fast it is going, per second. */
  get pace() {
    return this.velocity
  }

  /** Under a finger or a pointer: it is where it is put. */
  hold(value: number) {
    this.stop()
    this.value = value
    this.target = value
    this.velocity = 0
    for (const fn of this.moves) fn(value)
  }

  /** Let it travel there from wherever it is now. */
  to(target: number) {
    this.target = target
    if (prefersReducedMotion() || document.visibilityState === 'hidden') {
      this.hold(target)
      this.rested()
      return
    }
    if (this.frame) return
    if (this.value === target) return this.rested()
    this.last = performance.now()
    this.frame = requestAnimationFrame(this.tick)
  }

  onMove(fn: (value: number) => void): () => void {
    this.moves.add(fn)
    return () => { this.moves.delete(fn) }
  }

  onRest(fn: (value: number) => void): () => void {
    this.rests.add(fn)
    return () => { this.rests.delete(fn) }
  }

  stop() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  private rested() {
    for (const fn of this.rests) fn(this.value)
  }

  private tick = (now: number) => {
    const dt = Math.min(LONGEST_FRAME, Math.max(0, (now - this.last) / 1000))
    this.last = now
    const next = springStep(this.value, this.velocity, this.target, dt, this.speed)
    const done = Math.abs(next.value - this.target) < REST && Math.abs(next.velocity) < REST * this.speed
    this.value = done ? this.target : next.value
    this.velocity = done ? 0 : next.velocity
    this.frame = done ? 0 : requestAnimationFrame(this.tick)
    for (const fn of this.moves) fn(this.value)
    if (done) this.rested()
  }
}
