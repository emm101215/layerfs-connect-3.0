// Where each Branch runs on the timeline. main is the spine; top-level Branches alternate
// sides and keep their fork subtree on that side, each on the innermost lane free over its span
// and further out than its parent, so nesting always reads outward from main.
import type { ForkBranch, ForkTree } from '@/data/forks'

export interface Lane {
  branch: ForkBranch
  y: number
}

export interface Lanes {
  lanes: Map<string, Lane>
  mainY: number
  height: number
}

interface LaneMetrics {
  /** A version's x. */
  x: (id: string) => number
  /** How far a Branch runs before its first version can sit on its own lane. */
  bend: number
  /** Room for a Branch's name after its last version. */
  nameWidth: (name: string) => number
  gap: number
  pad: number
}

/** Where a Branch starts and where its line ends. */
export function spanOf(branch: ForkBranch, { x, bend }: Pick<LaneMetrics, 'x' | 'bend'>, known: (id: string) => boolean): { from: number; to: number } {
  const oldest = branch.commits.at(-1)
  const from = branch.forkedFrom && known(branch.forkedFrom.id) ? x(branch.forkedFrom.id) : oldest ? x(oldest.id) - bend : 0
  return { from, to: Math.max(from + bend, branch.commits[0] ? x(branch.commits[0].id) : 0) }
}

export function packLanes(tree: ForkTree, metrics: LaneMetrics, known: (id: string) => boolean): Lanes {
  const main = tree.branches.get('main')
  if (!main) throw new Error('This history has no main')
  const level = new Map<string, { side: 0 | 1; k: number }>()
  const taken: [number, number][][][] = [[], []]
  const place = (name: string, side: 0 | 1) => {
    const branch = tree.branches.get(name)
    if (!branch) return
    const { from, to } = spanOf(branch, metrics, known)
    const end = to + metrics.nameWidth(name)
    let k = branch.parent && branch.parent !== 'main' ? (level.get(branch.parent)?.k ?? 0) + 1 : 1
    while ((taken[side][k] ?? []).some(([a, z]) => from < z && end > a)) k++
    ;(taken[side][k] ??= []).push([from, end])
    level.set(name, { side, k })
    for (const kid of branch.children) place(kid, side)
  }
  main.children.forEach((name, i) => place(name, i % 2 === 0 ? 0 : 1))
  const above = Math.max(taken[0].length - 1, 0)
  const below = Math.max(taken[1].length - 1, 0)
  const mainY = metrics.pad + above * metrics.gap
  const lanes = new Map<string, Lane>([['main', { branch: main, y: mainY }]])
  for (const [name, { side, k }] of level)
    lanes.set(name, { branch: tree.branches.get(name)!, y: mainY + (side === 0 ? -k : k) * metrics.gap })
  return { lanes, mainY, height: mainY + below * metrics.gap + metrics.pad }
}
