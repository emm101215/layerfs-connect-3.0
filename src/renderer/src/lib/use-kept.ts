// What a page keeps for this window's life: coming back to it finds the search, the open lines
// and the scroll as they were left, so whatever was pressed has a place to return to.
import { type Dispatch, type SetStateAction, type UIEvent, useCallback, useLayoutEffect, useRef, useState } from 'react'

const kept = new Map<string, unknown>()

/** `useState` whose value outlives the component; one component at a time holds a `key`. */
export function useKept<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial instanceof Function ? initial() : initial))
  const set = useCallback((next: SetStateAction<T>) => setValue((now) => {
    const value = next instanceof Function ? next(now) : next
    kept.set(key, value)
    return value
  }), [key])
  return [value, set]
}

/** Props for a scroller that opens where it was left under `key`, and follows when the key changes. */
export function useKeptScroll(key: string) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = (kept.get(`scroll:${key}`) as number | undefined) ?? 0
  }, [key])
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) kept.set(`scroll:${key}`, event.currentTarget.scrollTop)
  }
  return { ref, onScroll }
}
