// What the Host says of itself and of its LayerFS home (GET /api/capabilities), as far as the first
// use needs it: whether there is a home to read, and whether one can be made from here. What it
// leaves out is not guessed.
import type { HostCapabilities, HostFeature } from '@shared/host-api'

/** Why something cannot be done, by the code and in the words that were given; either may be missing. */
export interface Why {
  code: string | null
  message: string | null
}

/** `kernel` is what Workspaces are going to be mounted with. */
export type Home = { ready: true } | { ready: false; kernel: string; blocked: null } | { ready: false; kernel: null; blocked: Why }

/** The protocol this app speaks with its Host. */
const PROTOCOL = '3.0'

/** What LayerFS mounts with on each system, where it is known how it is called. */
const KERNELS: Readonly<Record<string, string | undefined>> = { win32: 'winfsp' }

/** A reason is one word when it is a code, and words otherwise. */
const isCode = (reason: string) => /^[A-Za-z][\w.-]*$/.test(reason)

function whyOf({ code, reason, message }: Partial<HostFeature> = {}): Why {
  const given = typeof reason === 'string' ? (isCode(reason) ? { code: reason } : { message: reason }) : reason
  return { code: code ?? given?.code ?? null, message: message ?? given?.message ?? null }
}

/** Only a Host that says that its home is empty has an empty one. It can be filled where the Host offers that and it is known how. */
export function homeIn({ protocol, home, features }: HostCapabilities, platform: string): Home {
  if (home !== 'uninitialized') return { ready: true }
  const blocked = (why: Why): Home => ({ ready: false, kernel: null, blocked: why })
  if (typeof protocol === 'string' && protocol !== PROTOCOL) return blocked({ code: 'ProtocolMismatch', message: `protocol ${protocol}` })
  const feature = features?.['home.initialize']
  if (feature?.state !== 'available') return blocked(whyOf(feature))
  const kernel = KERNELS[platform]
  return kernel ? { ready: false, kernel, blocked: null } : blocked({ code: null, message: 'On this system a LayerFS home is initialized with the LayerFS CLI.' })
}
