// One layer of the stack: a rounded square plate seen in isometric view. Its place is a CSS
// translate, so a stack opens and closes by moving plates, never by redrawing them.
import './strata.css'

import type { ReactNode, SVGProps } from 'react'

import { cn } from '@/lib/utils'

const COS = 0.866
/** Corner radius as a share of the plate's edge. */
const ROUND = 0.14

/** What a plate is: there, the one shown, or saved later than the time shown. */
export type SlabTone = 'plain' | 'accent' | 'future'

/** Half the drawn width of a plate; its drawn height is the plate's edge. */
export function slabHalfWidth(edge: number): number {
  const r = edge * ROUND
  return COS * (edge - 2 * r + Math.SQRT2 * r)
}

interface SlabProps extends Omit<SVGProps<SVGGElement>, 'x' | 'y'> {
  edge: number
  depth: number
  tone: SlabTone
  /** Where its face's centre is; leave out for a plate that is moved from outside. */
  at?: { x: number; y: number; scale?: number }
  /** Drawn on the plate's face while it is the one shown: units run from -edge/2 to edge/2. */
  children?: ReactNode
}

/** An outline, a solid plate and an accent plate, one over the other: `--solid` and `--accent-on` blend between them. */
export function Slab({ edge, depth, tone, at, children, className, style, ...props }: SlabProps) {
  const half = edge / 2
  const width = slabHalfWidth(edge)
  const plane = (dy: number) => `matrix(${COS} .5 -${COS} .5 0 ${dy})`
  const plate = { x: -half, y: -half, width: edge, height: edge, rx: edge * ROUND }
  const body = (kind: 'solid' | 'accent', face?: ReactNode) => (
    <g className={`slab-${kind}`}>
      <g className="slab-side">
        <rect {...plate} transform={plane(depth)} />
        <rect x={-width} y={0} width={width * 2} height={depth} />
      </g>
      <g transform={plane(0)}>
        <rect {...plate} className="slab-top" />
        {face}
      </g>
    </g>
  )
  return (
    <g {...props} data-tone={tone} className={cn('slab', className)} style={{ ...style, ...(at && { transform: `translate(${at.x}px, ${at.y}px) scale(${at.scale ?? 1})` }) }}>
      <rect {...plate} transform={plane(0)} className="slab-outline" />
      {body('solid')}
      {body('accent', children)}
    </g>
  )
}
