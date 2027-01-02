import { useLayoutEffect, useMemo, useState } from 'react'

import { Glide } from '@/components/motion/glide'

/**
 * `target`, reached from wherever the last one had got to: what is drawn from it moves instead of
 * jumping. `between` gives the state a share of the way from one to the other. Where `atOnce` says
 * so it does not travel: what the reader changes by hand has to follow the hand.
 */
export function useTravel<T>(target: T, between: (from: T, to: T, share: number) => T, atOnce: (from: T, to: T) => boolean): T {
  const [way, setWay] = useState({ from: target, to: target, share: 1 })
  let now = way
  if (way.to !== target) {
    now = atOnce(way.to, target) ? { from: target, to: target, share: 1 } : { from: way.share === 1 ? way.to : between(way.from, way.to, way.share), to: target, share: 0 }
    setWay(now)
  }
  const moving = now.share < 1
  useLayoutEffect(() => {
    if (!moving) return
    const glide = new Glide(0, 11)
    const at = (share: number) => setWay((way) => (way.to === target ? { ...way, share } : way))
    glide.onMove(at)
    glide.onRest(() => at(1))
    glide.to(1)
    return () => glide.stop()
  }, [target, moving])
  return useMemo(() => (now.share === 1 ? now.to : between(now.from, now.to, now.share)), [now.from, now.to, now.share, between])
}
