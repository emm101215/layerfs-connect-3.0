// How long ago something was. It stays true while it is on show: all of them go by one clock, and
// nothing but the words is drawn again.
import { useSyncExternalStore } from 'react'

import { ago } from '@/data/format'

const TICK_MS = 30_000
let ticks = 0
let timer: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  timer ??= setInterval(() => { ticks++; for (const tell of [...listeners]) tell() }, TICK_MS)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0 || !timer) return
    clearInterval(timer)
    timer = null
  }
}

export function Ago({ at }: { at: number }) {
  useSyncExternalStore(subscribe, () => ticks)
  return ago(at)
}
