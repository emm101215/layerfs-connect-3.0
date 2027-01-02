// Byte counts as LayerFS keeps them: 64-bit integers. One too big for a JavaScript number comes
// as its decimal digits. It is compared, added and scaled as it is; only what is left to draw or
// to print becomes a number.
import type { StorageInteger } from '@shared/host-api'

export type Exact = StorageInteger | bigint

/** The count as it is; null when there is none, or what came is not one. */
export function exactOf(value: Exact | null | undefined): bigint | null {
  if (typeof value === 'bigint') return value
  if (typeof value === 'number') return Number.isSafeInteger(value) ? BigInt(value) : null
  return value && value.$layerfs === 'i64-v1' && /^-?\d+$/.test(value.decimal) ? BigInt(value.decimal) : null
}

/** Sorts the biggest first; what was not measured comes last. */
export const biggestFirst = (a: bigint | null, b: bigint | null): number =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a > b ? -1 : 1

/** `part` of `whole` on a scale that ends at `full`: a number that can be drawn, however big the two are. */
export const scaled = (part: bigint, whole: bigint, full: number): number =>
  whole <= 0n ? 0 : Number((part * BigInt(Math.round(full * 1000))) / whole) / 1000
