// LayerFS in memory, for tests: projects whose saved versions never change, read a page at a time
// within limits like the real ones. It answers the calls host/projects.js makes, so a test can
// run the Host's own routes on top of it. `calls` holds every call with its arguments.
import { createHash } from 'node:crypto'

const LAYER = '32'
const COMMIT = '12'
const idOf = (kind, ...parts) => kind + createHash('sha256').update(parts.join('\0')).digest('hex')
const refuse = (code, message) => { throw Object.assign(new Error(message), { code }) }
const isBinary = (content) => Buffer.isBuffer(content) && content.includes(0)
const sizeOf = (content) => Buffer.byteLength(content)

const LIMITS = {
  /** Entries in one answer of file.list. */
  entries: 284,
  /** Lines, and bytes, in one answer of file.read. */
  lines: 2000,
  budget: 48 * 1024,
  /** Files in one answer of commit.diff and branch.diff. */
  changes: 100,
  /** commit.diff takes versions of main. */
  comparesLayers: true,
  /** The largest page branch.diff can answer with. */
  largestPage: 1000,
  /** A place in a folder whose page holds nothing, and still leads on. */
  hole: null,
  /** Calls that are refused Busy ("file.read"), or only for one of their subjects ("sandbox.get desk"); "*" is an operation on the whole Store. */
  busy: [],
}
const PAST_HOLE = 1_000_000

/** One project: main is a line of Layers, every other Branch a line of Commits on top of the version it was forked from. */
class Project {
  constructor(key) {
    this.key = key
    this.versions = new Map()
    this.branches = new Map([['main', { name: 'main', head: null, forkedFrom: null }]])
    this.sandboxes = []
  }

  /** A running Sandbox; `more` adds to its record. */
  sandbox(name, more = {}) {
    const made = { name, project: this.key, machine: 'native', state: 'running', route: 'fuse', id: `run-${name}-${this.sandboxes.length}`, created: 1_700_000_000_000 + this.sandboxes.length, ...more, workspaces: [] }
    this.sandboxes.push(made)
    return made
  }

  /** Mounts a Branch in one of them as it is now; `more` adds to its row, and is what may change in it. */
  mount(sandbox, name, branch, more = {}) {
    const at = this.head(branch)
    const made = { ws: `${sandbox.name}:${name}`, name, branch, directory: `/work/${name}`, mounted: true, ...(at.startsWith(LAYER) ? { base_layer: at } : { base: at }), root: idOf('77', at), dirty: { inodes: 0, entries: 0 }, pending_merge: false, ...more }
    sandbox.workspaces.push(made)
    return made
  }

  /** Puts a version on a Branch: `files` maps paths to their content, null for a file that goes. */
  save(branch, files, { message = '', id, time, source = null } = {}) {
    const b = this.branches.get(branch) ?? refuse('NoSuchBranch', branch)
    const parent = b.head ?? b.forkedFrom
    const tree = new Map(parent ? this.versions.get(parent).files : [])
    for (const [path, content] of Object.entries(files)) content === null ? tree.delete(path) : tree.set(path, content)
    const made = id ?? idOf(branch === 'main' ? LAYER : COMMIT, this.key, branch, parent ?? '', String(this.versions.size))
    this.versions.set(made, { id: made, branch, parent, message, time: time ?? 1_700_000_000_000 + this.versions.size * 60_000, source, files: tree })
    b.head = made
    return made
  }

  fork(name, from) {
    if (!this.versions.has(from)) refuse('NoSuchCommit', from)
    this.branches.set(name, { name, head: null, forkedFrom: from })
  }

  /** A Branch's files become main's next Layer. */
  publish(branch, options = {}) {
    const from = this.head(branch)
    const old = this.branches.get('main').head
    const gone = Object.fromEntries([...(old ? this.versions.get(old).files.keys() : [])].map((path) => [path, null]))
    return this.save('main', { ...gone, ...Object.fromEntries(this.versions.get(from).files) }, { message: this.versions.get(from).message, source: { commit: from, branch }, ...options })
  }

  head(branch) {
    const b = this.branches.get(branch) ?? refuse('NoSuchBranch', `no Branch ${branch}`)
    return b.head ?? b.forkedFrom
  }

  version(id) { return this.versions.get(id) ?? refuse('NoSuchCommit', `no saved version ${id}`) }

  /** From `id` back to the first version, through every fork point. */
  *historyOf(id) { for (let v = this.versions.get(id); v; v = this.versions.get(v.parent)) yield v }

  files(id) { return this.version(id).files }

  content(id, path) { return this.files(id).get(path) ?? refuse('NoSuchPath', `no such path ${path}`) }
}

const record = (v) => ({ id: v.id, branch: v.branch, parent: v.parent, message: v.message, time: v.time, ...(v.source ? { source_commit: v.source.commit, source_branch: v.source.branch } : {}) })

function changesBetween(left, right) {
  const paths = [...new Set([...left.keys(), ...right.keys()])].sort()
  return paths.flatMap((path) => {
    const [a, b] = [left.get(path), right.get(path)]
    if (a === undefined) return [{ path, kind: 'added' }]
    if (b === undefined) return [{ path, kind: 'removed' }]
    return Buffer.from(a).equals(Buffer.from(b)) ? [] : [{ path, kind: 'modified' }]
  })
}

/** Every line of both sides, as LayerFS gives them: what they share at the start and the end, and what is between. */
function hunksOf(a = '', b = '') {
  const [left, right] = [a, b].map((text) => { const rows = String(text).split('\n'); if (rows.at(-1) === '') rows.pop(); return rows })
  let start = 0
  while (start < left.length && start < right.length && left[start] === right[start]) start++
  let end = 0
  while (end < left.length - start && end < right.length - start && left.at(-1 - end) === right.at(-1 - end)) end++
  const row = (op) => (text) => ({ op, text })
  return [...left.slice(0, start).map(row(' ')), ...left.slice(start, left.length - end).map(row('-')), ...right.slice(start, right.length - end).map(row('+')), ...(end ? left.slice(-end) : []).map(row(' '))]
}

export function layerfsStandIn(limits = {}) {
  const rules = { ...LIMITS, ...limits }
  const projects = new Map()
  const calls = []
  const at = (key) => projects.get(key) ?? refuse('NoSuchProject', `no project ${key}`)
  const family = (name, answers) => Object.fromEntries(Object.entries(answers).map(([call, answer]) => [call, async (...args) => {
    calls.push([`${name}.${call}`, ...args])
    const ofStore = ['branch', 'commit', 'file'].includes(name) && rules.busy.includes('*')
    if (ofStore || [`${name}.${call}`, `${name}.${call} ${args[0]}`].some((one) => rules.busy.includes(one))) refuse('Busy', 'store.push is running')
    return answer(...args)
  }]))
  const branchRecord = (p, b) => ({ name: b.name, base: b.name === 'main' ? b.head : b.forkedFrom, head: b.name === 'main' ? null : b.head, ...(b.name === 'main' ? {} : { forked_from: b.forkedFrom }) })
  const everySandbox = () => [...projects.values()].flatMap((p) => p.sandboxes)
  const sandboxOf = (name) => everySandbox().find((s) => s.name === name) ?? refuse('NoSuchSandbox', `no Sandbox ${name}`)
  const mountOf = (ws) => { const sandbox = everySandbox().find((s) => s.workspaces.some((w) => w.ws === ws)); return sandbox ? { sandbox, mount: sandbox.workspaces.find((w) => w.ws === ws) } : refuse('NoSuchWorkspace', `${ws} is not mounted`) }
  const summary = ({ key }) => { const [store, name] = key.split('/'); return { project: key, store, name, kind: 'sqlite', machine: 'native', created: 1 } }

  return {
    rules,
    calls,
    /** Makes a project. */
    make(key) { const p = new Project(key); projects.set(key, p); return p },
    at,

    project: family('project', { list: () => ({ items: [...projects.values()].map(summary), next_page_pos: null }), get: (key) => summary(at(key)) }),
    store: family('store', { status: () => ({ state: rules.busy.includes('*') ? 'busy' : 'idle', holders: [], file: { exists: true, bytes: 1, wal_bytes: 0 } }) }),
    // Listing reads the records only, as LayerFS does: what is mounted in a Sandbox, only asking it tells.
    sandbox: family('sandbox', {
      list: (key) => ({ items: at(key).sandboxes.map(({ workspaces, ...record }) => record), next_page_pos: null }),
      get: (name) => ({ ...sandboxOf(name), workspaces: sandboxOf(name).workspaces.map((w) => ({ ...w })), next_page_pos: null }),
    }),
    workspace: family('workspace', {
      status: (ws) => { const { mount } = mountOf(ws); return { overlay: { ...mount.dirty }, pending_merge: mount.pending_merge } },
      unmount(ws, { discard = false } = {}) {
        const { sandbox, mount } = mountOf(ws)
        if (!discard && (mount.dirty.inodes > 0 || mount.dirty.entries > 0)) refuse('Dirty', `${ws} has uncommitted changes`)
        sandbox.workspaces = sandbox.workspaces.filter((w) => w !== mount)
        return { ok: true }
      },
    }),
    branch: family('branch', {
      list: (key) => ({ items: [...at(key).branches.values()].map((b) => branchRecord(at(key), b)), next_page_pos: null }),
      get: (key, name) => { const p = at(key); return { ...branchRecord(p, p.branches.get(name) ?? refuse('NoSuchBranch', `no Branch ${name}`)), saved_head: { id: p.head(name) } } },
      commits(key, name, { page_size, at_commit }) {
        const p = at(key)
        const from = at_commit ?? p.head(name)
        const versions = [...p.historyOf(p.version(from).id)]
        return { items: versions.slice(0, page_size).map(record), at_commit: { id: from }, has_more: versions.length > page_size }
      },
      get_commit: (key, name, id) => record([...at(key).historyOf(at(key).head(name))].find((v) => v.id === id) ?? refuse('NoSuchCommit', `${id} is not in the history of ${name}`)),
      diff(key, _left, _right, { from_commit, to_commit, page = 1, page_size, continuation }) {
        if (page_size > rules.largestPage) refuse('Capacity', 'branch.diff page exceeds the reply budget; reduce page_size')
        const all = changesBetween(at(key).files(from_commit), at(key).files(to_commit))
        const size = Math.min(page_size, rules.changes)
        const start = continuation ? Number(continuation.replace('lfq1:', '')) : (page - 1) * size
        const rest = all.length > start + size
        return { items: all.slice(start, start + size), has_more: rest, continuation: rest ? `lfq1:${start + size}` : null, coverage: { complete: true } }
      },
    }),
    commit: family('commit', {
      diff(key, from, to, { paths_only, page_size, cursor }) {
        const p = at(key)
        if (!rules.comparesLayers && [from, to].some((id) => id.startsWith(LAYER))) refuse('InvalidInput', 'diff_commits takes two saved Commits')
        const [left, right] = [p.files(from), p.files(to)]
        const all = changesBetween(left, right)
        const start = cursor ? all.findIndex((c) => c.path > cursor) : 0
        const items = start < 0 ? [] : all.slice(start, start + Math.min(page_size, rules.changes))
        const more = start >= 0 && start + items.length < all.length
        return {
          items: items.map((c) => (paths_only ? c : isBinary(left.get(c.path)) || isBinary(right.get(c.path)) ? { ...c, hunks_omitted: true } : { ...c, hunks: hunksOf(left.get(c.path), right.get(c.path)) })),
          has_more: more,
          next_cursor: more ? items.at(-1).path : null,
        }
      },
    }),
    file: family('file', {
      list(key, _branch, path, id, { page_size, page_pos = 0 }) {
        const inside = path === '/' ? '/' : `${path}/`
        const entries = new Map()
        for (const [file, content] of at(key).files(id)) {
          if (!file.startsWith(inside)) continue
          const [name, ...rest] = file.slice(inside.length).split('/')
          entries.set(name, rest.length ? { name, path: inside + name, type: 'dir' } : { name, path: file, type: 'file', size: sizeOf(content) })
        }
        if (entries.size === 0 && path !== '/') refuse('NoSuchPath', `no such folder ${path}`)
        const from = { id, kind: id.startsWith(LAYER) ? 'Layer' : 'Commit' }
        if (page_pos === rules.hole) return { items: [], has_more: true, next_page_pos: page_pos + PAST_HOLE, at: from }
        const all = [...entries.values()].sort((a, b) => (a.name < b.name ? -1 : 1))
        const start = page_pos % PAST_HOLE
        const end = start + Math.min(page_size, rules.entries)
        return { items: all.slice(start, end), has_more: end < all.length, next_page_pos: end < all.length ? end : null, at: from }
      },
      stat: (key, _branch, path, id) => ({ size: sizeOf(at(key).content(id, path)), mode: 0o644 }),
      read(key, _branch, path, id, { start_line = 1, end_line = Infinity } = {}) {
        const content = at(key).content(id, path)
        if (isBinary(content)) refuse('Binary', 'text contains NUL or invalid UTF-8')
        const rows = String(content).split(/(?<=\n)/)
        let text = ''
        let clipped = false
        let n = start_line - 1
        for (; n < rows.length && n < end_line && n - (start_line - 1) < rules.lines; n++) {
          let row = rows[n]
          if (sizeOf(row) > rules.budget) { row = Buffer.from(row).subarray(0, rules.budget).toString().replace(/\uFFFD$/, ''); if (!text) clipped = true }
          if (text && sizeOf(text + row) > rules.budget) break
          text += row
        }
        const more = n < rows.length
        return { text, start_line, next_line: more ? n + 1 : null, line_truncated: clipped, truncated: clipped || more, at: { id } }
      },
      revision(key, name, path, { at_commit }) {
        const p = at(key)
        for (const v of p.historyOf(at_commit)) {
          const before = v.parent ? p.version(v.parent) : null
          const [a, b] = [before?.files.get(path), v.files.get(path)]
          if (a === b) continue
          return { items: [{ ref: { id: v.id, branch: v.branch }, compared_to: before && a !== undefined ? { id: before.id, branch: before.branch } : null, kind: 'Modified' }], continuation: null, end_of_query: true }
        }
        return { items: [], continuation: null, end_of_query: true }
      },
      diff(key, _left, path, _right, _path, { left_commit, right_commit, page = 1, page_size }) {
        const [a, b] = [at(key).files(left_commit).get(path), at(key).files(right_commit).get(path)]
        const change_kind = a === undefined ? 'Added' : b === undefined ? 'Removed' : 'Modified'
        if (isBinary(a) || isBinary(b)) return { change_kind, rows: [], has_more: false, omission_reason: 'binary' }
        const rows = hunksOf(a, b)
        return { change_kind, rows: rows.slice((page - 1) * page_size, page * page_size), has_more: rows.length > page * page_size, omission_reason: null }
      },
    }),
  }
}
