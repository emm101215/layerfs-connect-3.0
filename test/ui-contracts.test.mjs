import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const componentsDir = join(root, 'src/renderer/src/components')

function walk(dir, skipUi = true) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (skipUi && entry.name === 'ui') continue
      out.push(...walk(full, skipUi))
    } else if (full.endsWith('.tsx')) out.push(full)
  }
  return out
}

const tagOf = (name) => (ts.isIdentifier(name) ? name.text : ts.isPropertyAccessExpression(name) ? name.name.text : name.getText())

function auditFile(file) {
  const src = readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const issues = []
  const stack = []
  function visit(node) {
    let pushed = false
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const open = ts.isJsxElement(node) ? node.openingElement : node
      const tag = tagOf(open.tagName)
      const ancestors = new Set(stack)
      const has = (...names) => names.some((name) => ancestors.has(name))
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
      const attrs = {}
      for (const attr of open.attributes.properties) {
        if (ts.isJsxAttribute(attr)) attrs[attr.name.getText(sf)] = attr.initializer ? attr.initializer.getText(sf) : true
      }
      if (tag === 'DropdownMenuItem' && !has('DropdownMenuGroup', 'DropdownMenuRadioGroup')) issues.push(`${line}: DropdownMenuItem outside Group`)
      if (tag === 'DropdownMenuRadioItem' && !has('DropdownMenuRadioGroup')) issues.push(`${line}: DropdownMenuRadioItem outside RadioGroup`)
      if (tag === 'SelectItem' && !has('SelectGroup')) issues.push(`${line}: SelectItem outside SelectGroup`)
      if (tag === 'TabsTrigger' && !has('TabsList')) issues.push(`${line}: TabsTrigger outside TabsList`)
      if (tag === 'DialogContent' || tag === 'AlertDialogContent' || tag === 'SheetContent') {
        const text = node.getText(sf)
        const prefix = tag === 'DialogContent' ? 'Dialog' : tag === 'AlertDialogContent' ? 'AlertDialog' : 'Sheet'
        const viaHeader = text.includes('<SheetHeader') || text.includes('Header />') || text.includes('<ModalHeader')
        if (!text.includes(`<${prefix}Title`) && !viaHeader) issues.push(`${line}: ${tag} missing ${prefix}Title`)
        if (!text.includes(`<${prefix}Description`) && !viaHeader) issues.push(`${line}: ${tag} missing ${prefix}Description`)
      }
      if (tag === 'Avatar') {
        const imported = sf.statements.some((s) => ts.isImportDeclaration(s)
          && s.moduleSpecifier.text === '@/components/ui/avatar'
          && s.importClause?.namedBindings
          && ts.isNamedImports(s.importClause.namedBindings)
          && s.importClause.namedBindings.elements.some((el) => el.name.text === 'Avatar'))
        if (imported && !node.getText(sf).includes('<AvatarFallback')) issues.push(`${line}: Avatar missing AvatarFallback`)
      }
      if (attrs.role === '"alertdialog"') issues.push(`${line}: literal role="alertdialog" instead of AlertDialog`)
      if (attrs.role === '"alert"') issues.push(`${line}: literal role="alert" instead of Alert or FieldError`)
      stack.push(tag)
      pushed = true
    }
    ts.forEachChild(node, visit)
    if (pushed) stack.pop()
  }
  visit(sf)
  const raw = src.match(/\b(?:bg|text|border|from|to|via)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}\b/g)
  if (raw) issues.push(`raw Tailwind palette: ${[...new Set(raw)].join(', ')}`)
  const spacing = src.match(/\bspace-[xy]-[\w\[\]./-]+/g)
  if (spacing) issues.push(`space-x/y instead of gap: ${[...new Set(spacing)].join(', ')}`)
  return issues.map((issue) => `${relative(root, file)}:${issue}`)
}

test('business components follow shadcn composition, token colour and spacing rules', () => {
  const issues = walk(componentsDir).flatMap(auditFile)
  assert.deepEqual(issues, [])
})

test('pages rendered inside App <main> use flex-1 height chain rather than h-svh', () => {
  const files = [
    'projects/project-view.tsx',
    'projects/projects-home.tsx',
    'activity/activity-page.tsx',
    'log/layerfs-log-page.tsx',
    'sandbox/sandbox-workspace-page.tsx',
    'storage/storage-page.tsx',
    'sessions/session-page.tsx',
    'settings/settings-page.tsx',
  ]
  for (const rel of files) {
    const text = readFileSync(join(componentsDir, rel), 'utf8')
    assert.equal(text.includes('h-svh'), false, `${rel} must not use h-svh inside <main>`)
  }
})

test('settings dialogs and status chips use shared shadcn and non-colour-only status primitives', () => {
  for (const rel of ['settings/settings-page.tsx']) {
    const text = readFileSync(join(componentsDir, rel), 'utf8')
    assert.equal(/from ['"]radix-ui['"]/.test(text), false, `${rel} must use @/components/ui Dialog primitives`)
  }
  const chip = readFileSync(join(componentsDir, 'state-chip.tsx'), 'utf8')
  assert.ok(chip.includes('icon=') && chip.includes('spin={active}'), 'StateChip shows an icon and words without colored dots')
  const chips = readFileSync(join(componentsDir, 'storage/chips.tsx'), 'utf8')
  assert.equal(chips.includes('pulse-ring') || chips.includes('StateDot') || /\bDOT\b/.test(chips), false, 'Chip uses Badge and icon without status light dots')
  const badge = readFileSync(join(componentsDir, 'shared/attribution-badge.tsx'), 'utf8')
  for (const kind of ['direct', 'reconciled', 'imported', 'manual', 'unknown']) assert.ok(badge.includes(`${kind}:`), `AttributionBadge handles ${kind}`)
})

test('mx-auto max-width containers stretch w-full and align PageHeader gutters by workspace container', () => {
  const offenders = []
  for (const file of walk(componentsDir)) {
    const src = readFileSync(file, 'utf8')
    const classes = [...src.matchAll(/className="([^"]*mx-auto[^"]*max-w-[^"]*)"/g)].map((m) => m[1])
    for (const cls of classes) {
      if (!/(?:^|\s)w-full(?:\s|$)/.test(cls)) offenders.push(`${relative(root, file)}: missing w-full in "${cls}"`)
      if (cls.includes('sm:px-')) offenders.push(`${relative(root, file)}: viewport sm:px instead of workspace gutter in "${cls}"`)
    }
  }
  assert.deepEqual(offenders, [])

  const headerBodyFiles = [
    'storage/storage-page.tsx',
    'sessions/session-page.tsx',
    'projects/projects-home.tsx',
    'activity/activity-page.tsx',
    'log/layerfs-log-page.tsx',
    'sandbox/sandbox-workspace-page.tsx',
    'settings/settings-page.tsx',
  ]
  for (const rel of headerBodyFiles) {
    const src = readFileSync(join(componentsDir, rel), 'utf8')
    for (const m of src.matchAll(/className="([^"]*mx-auto[^"]*max-w-[^"]*)"/g)) {
      assert.ok(m[1].includes('px-8') && m[1].includes('@min-[56rem]/workspace:px-12'), `${rel} gutter matches PageHeader: ${m[1]}`)
    }
  }
})

test('skip link preserves hash route and targets a focusable main landmark', () => {
  const app = readFileSync(join(root, 'src/renderer/src/App.tsx'), 'utf8')
  assert.ok(app.includes('href="#main-content"'), 'skip link points at main-content')
  assert.ok(app.includes('event.preventDefault()'), 'skip link prevents hash navigation')
  assert.ok(app.includes('id="main-content"') && app.includes('tabIndex={-1}'), 'main landmark has matching id and tabindex -1')
})

test('flat primary button theme keeps a token focus-visible outline ring outside box-shadow', () => {
  const theme = readFileSync(join(root, 'src/renderer/src/cindy-theme.css'), 'utf8')
  assert.match(theme, /:root \.btn-primary:focus-visible\s*\{\s*outline:\s*2px solid var\(--ring\);\s*outline-offset:\s*2px;\s*\}/)
})

test('pressed shadow token is a valid box-shadow list item so Input ring-3 is not invalidated', () => {
  const tokens = readFileSync(join(root, 'src/renderer/src/tokens.css'), 'utf8')
  assert.doesNotMatch(tokens, /--pressed:\s*none\s*;/)
  assert.match(tokens, /--pressed:\s*0 0 (?:transparent|#0000);/)
})

test('unresolved LayerFS commands use the shared sans-label / mono-command component everywhere', () => {
  const users = [
    'storage/operations.tsx',
    'storage/store-page.tsx',
    'projects/store-banner.tsx',
    'projects/sandbox-tiles.tsx',
  ]
  for (const rel of users) {
    const src = readFileSync(join(componentsDir, rel), 'utf8')
    assert.ok(src.includes('<UnresolvedCalls'), `${rel} renders UnresolvedCalls`)
    assert.equal(src.includes('see {status} · clear: {clear}'), false, `${rel} no longer concatenates labels into mono text`)
  }
})

test('Machine and Backup entries are removed from navigation, routes and pages', () => {
  const readComponent = (rel) => readFileSync(join(componentsDir, rel), 'utf8')
  const app = readFileSync(join(root, 'src/renderer/src/App.tsx'), 'utf8')
  const route = readFileSync(join(root, 'src/shared/hash-route.ts'), 'utf8')
  const sidebar = readComponent('app-sidebar.tsx')
  const goSrc = readComponent('tabs/go.ts')

  assert.equal(existsSync(join(componentsDir, 'compute')), false, 'compute page folder is deleted')
  assert.equal(existsSync(join(componentsDir, 'storage/bucket-card.tsx')), false, 'BucketCard is deleted')
  assert.equal(sidebar.includes("id: 'machines'"), false, 'sidebar has no Machines nav item')
  assert.equal(app.includes('ComputePage') || app.includes("'machines'"), false, 'App does not mount ComputePage')
  assert.equal(route.includes('machines'), false, 'hash routes do not parse machines')
  assert.equal(goSrc.includes('machine'), false, 'go helper has no machine navigation target')

  for (const rel of ['projects/project-view.tsx', 'projects/project-storage.tsx', 'projects/sandbox-tiles.tsx', 'projects/where-chips.tsx']) {
    const src = readComponent(rel)
    assert.equal(src.includes('go.machine') || src.includes("go.page('machines')"), false, `${rel} never navigates to a machine page`)
  }
  assert.equal(readComponent('projects/project-view.tsx').includes('Open Machine on Machines'), false, 'project menu drops Open Machine on Machines')

  const storagePage = readComponent('storage/storage-page.tsx')
  assert.equal(/BucketCard|<Segmented|Back up a Store|'backups'/.test(storagePage), false, 'Storage page has no Backups tab, bucket cards or backup button')
  assert.ok(storagePage.includes("j.kind !== 'backup' && j.kind !== 'restore'"), 'Storage jobs filter out backup and restore jobs')
  for (const rel of ['storage/store-row.tsx', 'storage/store-page.tsx']) {
    const src = readComponent(rel)
    assert.equal(src.includes('on.backup') || src.includes('on.restore') || src.includes('store-backups') || src.includes("t('Backup')"), false, `${rel} has no backup/restore actions or backup section`)
  }
  assert.equal(readComponent('storage/new-dialog.tsx').includes('Restore from a backup'), false, 'NewDialog has no Restore pane')
  assert.equal(readComponent('storage/storage-dialogs.tsx').includes('BucketSheet'), false, 'StorageDialogs has no bucket dialog')
})

test('light dots, glow rings and filler commentary cards are removed', () => {
  const readComponent = (rel) => readFileSync(join(componentsDir, rel), 'utf8')
  const styles = readFileSync(join(root, 'src/renderer/src/styles.css'), 'utf8')
  const theme = readFileSync(join(root, 'src/renderer/src/cindy-theme.css'), 'utf8')
  for (const text of [styles, theme, readComponent('storage/chips.tsx')]) {
    assert.equal(text.includes('pulse-ring'), false, 'pulse-ring glow rules are removed')
  }
  assert.equal(readComponent('projects/history/branch-tree.tsx').includes('AgentDot'), false, 'Branch tree has no agent dots')
  assert.equal(existsSync(join(componentsDir, 'gap-line.tsx')), false, 'GapLine placeholder notes are deleted')
  assert.equal(readComponent('projects/project-storage.tsx').includes('GapLine'), false)

  const sidebar = readComponent('app-sidebar.tsx')
  assert.equal(sidebar.includes('StorageActivityLine'), false, 'sidebar drops storage job line')
  assert.equal(sidebar.includes('HostStatusBadge') || sidebar.includes('SidebarFooter'), false, 'sidebar drops connection status footer')
  assert.equal(readComponent('sessions/session-page.tsx').includes('CardDescription'), false, 'Session cards drop subtitle descriptions')
  assert.equal(readComponent('activity/activity-page.tsx').includes('Select a row for full ids'), false)
  assert.equal(readComponent('projects/trajectory-tab.tsx').includes('Newest first · click a row'), false)
})

test('the coding agent harness, Chat page, model settings and machine/backup APIs are removed', () => {
  const readComponent = (rel) => readFileSync(join(componentsDir, rel), 'utf8')
  for (const gone of ['chat', 'live', 'settings/settings-dialog.tsx', 'settings/models-section.tsx', 'settings/agents-section.tsx', 'settings/extensions-section.tsx', 'settings/tools-section.tsx', 'settings/runs-section.tsx']) {
    assert.equal(existsSync(join(componentsDir, gone)), false, `${gone} is removed`)
  }
  assert.equal(existsSync(join(root, 'src/renderer/src/host/agent-client.ts')), false)
  assert.equal(existsSync(join(root, 'src/renderer/src/host/use-chat-sessions.ts')), false)
  assert.equal(existsSync(join(root, 'host/agents')), false)
  assert.equal(existsSync(join(root, 'host/runs')), false)
  assert.equal(existsSync(join(root, 'host/simulations')), false)
  assert.equal(existsSync(join(root, 'host/demo-presets')), false)

  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  for (const dep of [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]) {
    assert.equal(dep.startsWith('@earendil-works/') || dep === 'pi-subagents' || dep === 'marked' || dep === 'typebox', false, `${dep} removed from package.json`)
  }
  assert.equal(pkg.scripts['test:agents'], undefined)

  const sidebar = readComponent('app-sidebar.tsx')
  for (const forbidden of ["id: 'chat'", "id: 'machines'", 'New chat', 'Recent sessions', 'Agents idle', 'AgentSessionSummary', 'StorageActivityLine']) {
    assert.equal(sidebar.includes(forbidden), false, `sidebar does not contain ${forbidden}`)
  }
  const order = ['projects', 'storage', 'activity', 'log', 'sandbox', 'settings'].map((id) => sidebar.indexOf(`{ id: '${id}'`))
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), 'sidebar has its pages in their order')
  const app = readFileSync(join(root, 'src/renderer/src/App.tsx'), 'utf8')
  assert.equal(app.includes('ChatHome') || app.includes('SettingsDialog') || app.includes('agent-client'), false)
  const main = readFileSync(join(root, 'host/main.js'), 'utf8')
  for (const forbidden of ['AgentManager', './agents/', 'simulations', 'demo-presets', './runs/']) {
    assert.equal(main.includes(forbidden), false, `host/main.js does not reference ${forbidden}`)
  }
  const settingsPage = readComponent('settings/settings-page.tsx')
  assert.equal(settingsPage.includes('agentHost') || settingsPage.includes('Models') || settingsPage.includes('Extensions'), false)
  assert.equal(existsSync(join(componentsDir, 'sessions/import-session-dialog.tsx')), true, 'saved session import dialog exists')
})

test('UI keeps 14px minimum text, rounded controls and unframed sections', () => {
  const styles = readFileSync(join(root, 'src/renderer/src/styles.css'), 'utf8')
  assert.match(styles, /font-size:\s*0\.875rem/)
  assert.ok(styles.includes('[class*="text-xs"]'))
  const tokens = readFileSync(join(root, 'src/renderer/src/tokens.css'), 'utf8')
  assert.match(tokens, /--radius-control:\s*9999px;/)
  assert.match(tokens, /--radius-composer:\s*12px;/)
  assert.match(tokens, /--radius-panel:\s*16px;/)
  const readComponent = (rel) => readFileSync(join(componentsDir, rel), 'utf8')
  assert.doesNotMatch(readComponent('ui/card.tsx'), /\b(?:ring-1|border|shadow|bg-card)\b/, 'Card is a section, not a box')
  assert.ok(readComponent('ui/button.tsx').includes('rounded-full'))
  assert.ok(readComponent('projects/code-view.tsx').includes("fontSize: '14px'"))
  assert.equal(readComponent('projects/code-view.tsx').includes('11.5px'), false)
  for (const rel of ['projects/history/history.css', 'motion/tabs.css']) {
    assert.doesNotMatch(readComponent(rel), /font-size:\s*(?:1[0-3](?:\.\d+)?|[0-9](?:\.\d+)?)px/)
  }
  for (const file of walk(componentsDir, false)) {
    const src = readFileSync(file, 'utf8')
    assert.equal(/\b(?:[a-z]+:)?text-xs\b|text-\[(?:[0-9]|1[0-3])(?:\.\d+)?px\]/.test(src), false, `${relative(root, file)} still uses a sub-14px text class`)
  }
})

test('UI uses Geist, Reicon in one 24px box, and spacing on the 4px grid', () => {
  const styles = readFileSync(join(root, 'src/renderer/src/styles.css'), 'utf8')
  assert.match(styles, /--font-sans:\s*"Geist Variable"/)
  assert.match(styles, /\.icon\s*\{[^}]*width:\s*24px;[^}]*height:\s*24px;[^}]*padding:\s*3px;/)
  const tokens = readFileSync(join(root, 'src/renderer/src/tokens.css'), 'utf8')
  assert.match(tokens, /--foreground:\s*#181818;/)
  assert.match(tokens, /--muted-foreground:\s*#6a6a6a;/)
  for (const file of walk(componentsDir, false)) {
    const src = readFileSync(file, 'utf8')
    const name = relative(root, file)
    assert.equal(/from ['"]lucide-react['"]/.test(src), false, `${name} must take icons from @/components/icons`)
    if (!file.endsWith('icons.tsx')) assert.equal(/from ['"]reicon-react/.test(src), false, `${name} must take icons from @/components/icons`)
    const offGrid = src.match(/(?<![\w.])-?(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y)-\d+\.5(?![\w.])/g)
    assert.equal(offGrid, null, `${name} has spacing off the 4px grid: ${offGrid}`)
  }
})

test('Select popovers, table cells and compact attribution stay contained and clean', () => {
  const readComponent = (rel) => readFileSync(join(componentsDir, rel), 'utf8')
  const select = readComponent('ui/select.tsx')
  assert.ok(select.includes('position = "popper"'), 'SelectContent defaults to popper below trigger')
  assert.equal(select.includes('data-[position=popper]:h-'), false, 'popper viewport must not be pinned to trigger height')

  const styles = readFileSync(join(root, 'src/renderer/src/styles.css'), 'utf8')
  const brandBlock = styles.match(/\.text-brand\s*\{[^}]*\}/)?.[0] ?? ''
  assert.ok(brandBlock && !brandBlock.includes('background-clip') && !brandBlock.includes('gradient'), '.text-brand must not clip gradient text')

  const attribution = readComponent('shared/attribution-badge.tsx')
  assert.ok(attribution.includes('compact = false') && attribution.includes('originText && !compact'), 'AttributionBadge honors compact')

  assert.ok(readComponent('projects/files-tab.tsx').includes('grid-rows-[minmax(0,1fr)_minmax(0,1fr)]'))
  assert.match(readComponent('shared/lines.tsx'), /<h2 /, 'groups of lines have level-2 headings')
  for (const rel of ['activity/activity-page.tsx', 'sessions/session-page.tsx', 'projects/trajectory-tab.tsx', 'projects/workspaces-tab.tsx']) {
    assert.doesNotMatch(readComponent(rel), /className="max-w-[^"]*break-all/, `${rel} keeps nowrap TableCell text truncated instead of spilling`)
  }
})

test('pages list things as lines that open in place, with no tables, framed panels or status pills', () => {
  const readComponent = (rel) => readFileSync(join(componentsDir, rel), 'utf8')
  const pages = ['activity/activity-log.tsx', 'activity/activity-page.tsx', 'log/layerfs-log-page.tsx', 'sandbox/mount-list.tsx', 'sandbox/sandbox-workspace-page.tsx', 'sandbox/terminal.tsx', 'projects/home/project-list.tsx', 'projects/trajectory-tab.tsx', 'projects/workspaces-tab.tsx', 'sessions/session-page.tsx', 'storage/storage-page.tsx', 'storage/store-page.tsx']
  for (const rel of pages) {
    const src = readComponent(rel)
    assert.equal(src.includes('components/ui/table'), false, `${rel} lists lines, not a table`)
    assert.doesNotMatch(src, /className="[^"]*\b(?:border(?!-0)|ring-1|divide-y)\b/, `${rel} draws no frames or rules`)
  }
  const theme = readFileSync(join(root, 'src/renderer/src/cindy-theme.css'), 'utf8')
  assert.match(theme, /\[data-slot='badge'\] \{ border: 0; padding: 0; background: none; \}/)
})

test('the project page is read again by itself; what LayerFS refused on its tabs waits for the reader', () => {
  const view = readFileSync(join(componentsDir, 'projects/project-view.tsx'), 'utf8')
  assert.match(view, /usePoll\(refresh, 15_000\)/)
  for (const tab of ['FilesTab', 'HistoryTab']) {
    const [props] = view.match(new RegExp(`<${tab}\\s[\\s\\S]*?/>`))
    assert.match(props, /asks=\{asks\}/, `${tab} hears when the reader asks`)
    assert.doesNotMatch(props, /revision|tick/, `${tab} does not hear the poll`)
  }
})

test('the terminal makes nothing up, hears Ctrl+C while something runs, and ends no mount by itself', () => {
  const readRenderer = (rel) => readFileSync(join(root, 'src/renderer/src', rel), 'utf8')
  const terminal = readRenderer('components/sandbox/terminal.tsx')
  const [prompt] = terminal.match(/<Textarea[\s\S]*?\/>/)
  assert.match(prompt, /readOnly=\{running !== null\}/)
  assert.doesNotMatch(prompt, /disabled/, 'a disabled field hears no key')
  assert.doesNotMatch(readRenderer('tokens.css') + readRenderer('styles.css'), /--terminal-/, 'it is one of the surfaces there are')
  // Whoever asks LayerFS for anything here does so through the reads and the question they share with the Workspaces tab.
  for (const rel of ['components/sandbox/terminal.tsx', 'components/sandbox/mount-list.tsx', 'components/sandbox/sandbox-workspace-page.tsx', 'host/use-terminal.ts', 'host/terminal-adapter.ts', 'data/terminal.ts'])
    assert.doesNotMatch(readRenderer(rel), /@\/host\/client|\bfetch\(/, `${rel} sends nothing itself`)
  assert.match(readRenderer('components/sandbox/sandbox-workspace-page.tsx'), /<EndMount\s/)
  for (const supported of ['executionSupported', 'interruptSupported']) assert.match(readRenderer('host/terminal-adapter.ts'), new RegExp(`${supported} = false`))
})

test('a record is shown by its own fields wherever it is shown whole', () => {
  for (const file of walk(componentsDir)) {
    const src = readFileSync(file, 'utf8')
    for (const [, of] of src.matchAll(/JSON\.stringify\(([^,)]*record[^,)]*\)?)/gi)) assert.match(of, /^recordOf\(/, `${relative(root, file)} leaves out what a Host may have added`)
  }
  assert.match(readFileSync(join(componentsDir, 'activity/activity-log.tsx'), 'utf8'), /JSON\.stringify\(recordOf\(record\), null, 2\)/)
})
