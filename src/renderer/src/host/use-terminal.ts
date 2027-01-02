// A mount's terminal on a page: connected while it is on show, and as it was left when the reader comes back.
import { useCallback, useLayoutEffect, useSyncExternalStore } from 'react'

import { Terminals, type TerminalView } from '@/data/terminal'
import { terminalAdapter } from '@/host/terminal-adapter'

export const terminals = new Terminals(terminalAdapter)

/** `id` is the mount's own, so another one that is mounted in its place later starts with an empty terminal. */
export function useTerminal(id: string, workspaceRef: string): TerminalView {
  // Before it is drawn: where nothing has to be waited for, it does not say first that it is connecting.
  useLayoutEffect(() => terminals.open(id, workspaceRef), [id, workspaceRef])
  const subscribe = useCallback((listener: () => void) => terminals.subscribe(id, listener), [id])
  return useSyncExternalStore(subscribe, () => terminals.view(id))
}
