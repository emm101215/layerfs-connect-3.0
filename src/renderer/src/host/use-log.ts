// A log on a page: it opens on what was read of it before, looks for what is new, and reads on when
// the reader says so.
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'

import { Logs, type LogSource, type LogView } from '@/data/log'
import { useReadable } from '@/host/start'
import { usePoll } from '@/host/use-host'

const logs = new Logs()
const NOTHING: LogView<never, never> = { log: null, error: null, loading: false }

export interface LogReader<Item, Facts> extends LogView<Item, Facts> {
  older: () => void
  /** All of it anew, as far as it was read. */
  again: () => void
}

/** Without a `source` nothing is read. It looks for what is new every `ms`, until something fails or has to be read anew. */
export function useLog<Item, Facts>(source: LogSource<Item, Facts> | null, ms: number | null): LogReader<Item, Facts> {
  const key = source?.key
  const latest = useRef(source)
  latest.current = source
  const subscribe = useCallback((listener: () => void) => (latest.current ? logs.subscribe(latest.current, listener) : () => {}), [key])
  const view = useSyncExternalStore(subscribe, (): LogView<Item, Facts> => (latest.current ? logs.view(latest.current) : NOTHING))
  const run = (work: (source: LogSource<Item, Facts>) => Promise<void>) => { if (latest.current) void work(latest.current) }
  const poll = () => run((s) => logs.poll(s))
  useEffect(() => run((s) => logs.open(s)), [key])
  useReadable(poll)
  usePoll(poll, ms ?? 0, ms !== null && !!source && !view.error && !view.log?.changed)
  return useMemo(() => ({ ...view, older: () => run((s) => logs.older(s)), again: () => run((s) => logs.again(s)) }), [view, key])
}
