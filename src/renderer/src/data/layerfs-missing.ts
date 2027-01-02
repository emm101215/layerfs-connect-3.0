// Why nothing can be asked of LayerFS at all, as opposed to one thing that it refused.

/** The codes of it that the app has words for. */
export const MISSING: Readonly<Record<string, string>> = {
  CliUnavailable: 'The LayerFS CLI was not found',
  CliIncompatible: 'This version of the LayerFS CLI does not fit',
}

/** That in words to be translated; null when LayerFS answers, if only to refuse. */
export function refusalOfLayerfs(error: Error | null): string | null {
  const { code, status } = (error ?? {}) as { code?: unknown; status?: unknown }
  if (!error || !(status === 503 || (typeof code === 'string' && code in MISSING))) return null
  return (typeof code === 'string' && MISSING[code]) || error.message
}
