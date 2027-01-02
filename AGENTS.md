# Agent notes

## Product scope (latest user directives override the initial prompt)

Later user directives (`删除agentharness功能`, `直接写代码的功能。只保留dshlayerfs那些功能`,
`删除machine，backup入口，都删除掉`) intentionally override the initial project prompt's
Phase 1 Chat / Pi Agent runtime / multi-model Settings / Machines / Backup / Bucket
sections. Never reintroduce:

- A coding agent runtime (`host/agents`, `@earendil-works/*`, `pi-subagents`), model
  provider/auth configuration, or Chat page/composer/subagents/capabilities/SDKs/Tools/Hooks/Commands/Runs settings.
- Demo presets, scenarios, simulations, run folders, or Agent execution/resume from Session detail
  (`Open in chat`, Stop, Continue). `SessionRecordDetail.recovery.canContinue` is always `false`.
- Machine pages/routes/nav items or Backup/Restore/Bucket UI and HTTP routes. Only
  `GET /api/machines` and `POST /api/machines/:id/start` remain on Host for Store placement and
  push/pull/move target forms.
- Bridge calls to `/api/agent`, `/api/demos`, `/api/runs`, `/api/simulations`, `/api/demo-presets`,
  `/api/demo-runtime`, `/api/buckets` or `/api/platforms`: `validateBridgeRequest` rejects them
  and Host answers 404 (covered by `host/test/server.test.js` and `test/session-journal-service.test.mjs`).

What stays is the dsh-layerfs style LayerFS management surface plus recorded session provenance:
Projects (create/open/delete/list/search/filter/group/sort/refresh), Project tabs (`History`, `Files`,
`Trajectory`, `Workspaces`, `Activity`), Storage/Stores (push/pull/move, PostgreSQL connect, Doctor,
job progress; no backup/restore), global Activity (`journal` + `cli` sources, `/api/cli-activity` read-only),
LayerFS Log (the same Session journal as it was recorded), Sandbox / Workspace (a project's mounts and a
terminal for the chosen one, which runs nothing while no Host has a terminal API),
read-only Session detail with Commit attribution, import from project LayerFS session stores
(`GET /api/sessions/portable`, `POST /api/sessions/import`, `ImportSessionDialog` on Trajectory), and
Session journal persistence (`save` / `reconcile` metadata sync only, never agent execution).
The five Commit attribution rules, `unknown` never shown as `direct`, and legacy Harness brand
metadata compatibility from the initial prompt still apply.

## Study LayerFS sources before changing LayerFS behavior

This repository is LayerFS Connect 3.0, an independent Electron desktop app for
LayerFS. It is the only development target; never commit product changes to the
reference repos (`dsh-layerfs`, `layerfs-connect`, `dsh-layerfs-reference`).

- The previously named LayerFS branch `layerfs_v2_0_0` on
  `https://github.com/Ephemeral-AI-Lab/layerfs` was not present in
  `git ls-remote --heads https://github.com/Ephemeral-AI-Lab/layerfs.git` when
  last checked. Re-check with `git ls-remote` (or `git ls-remote --tags`) instead
  of assuming a branch name. Never claim to have read a branch or file you could
  not fetch. If a user-named branch, tag or path cannot be found locally or on the
  remote, report that and clarify its location before proceeding.
- Read `docs/layerfs-2.0-integration.md`, `docs/layerfs-model.md` and the Host
  adapter and route code under `host/` first. LayerFS source wins if docs and
  source disagree.
- To read a LayerFS checkout without disturbing another session's working tree,
  use a clean temporary `git worktree` and `git show <ref>:<path>` (for example
  `docs/architecture/api/sdk/README.md` and per-call pages under
  `docs/architecture/api/sdk/` when that ref provides them).

## Repository layout

The product is a single root pnpm project (`packageManager: pnpm@11.28.5...`, Node
`>=24`); root `package.json`, `src/` and `electron.vite.config.ts` are the packaged
application. The tracked `desktop/` directory is a legacy baseline subpackage (kept
for `test/desktop-host-startup.test.mjs`), not the product entry; do not develop the
3.0 UI there. Do not add `"type": "module"` to the root `package.json` (electron-vite,
preload and `host/*.js` rely on the current module setup; Node 24 strips types for
imported `.ts` files in tests).

- Electron main: `src/main/` (`index.ts`, `host-client.ts`, `host-launch.ts`). Preload:
  `src/preload/index.ts`.
- Renderer (used by both Electron and web preview): `src/renderer/index.html`,
  `src/renderer/preview-bridge.ts` (browser bridge), `src/renderer/src/App.tsx`,
  `src/renderer/src/components/ui/` (shadcn primitives),
  `src/renderer/src/components/shared/` (lines, status words, facts and filter menus, dialogs, diff),
  `src/renderer/src/components/strata/` (stacks of plates),
  feature folders (`projects/`, `sessions/`, `activity/`, `log/`, `sandbox/`, `storage/`,
  `settings/`, `tabs/`, `motion/`; the coding agent `chat/` and `live/` folders were
  deleted), `src/renderer/src/tokens.css`,
  `src/renderer/src/styles.css`, `src/renderer/src/cindy-theme.css`, and
  `src/renderer/src/i18n/` (`connect3.ts` holds 3.0 strings).
- Shared contracts and pure helpers: `src/shared/` (`connect-bridge.ts`,
  `connect-contracts.ts`, `connect-data.ts`, `hash-route.ts`, `host-api.ts`,
  `session-api.ts`).
- Host process (plain Node, spawned with `host/main.js --state <dir>`): `host/`.
  It hosts no Agent runtime: `host/sessions/service.js` (`SessionJournalService`)
  indexes saved session records from disk (`chat.json` files under `<state>/chats/<id>`
  kept for on-disk compatibility), branch `.jsonl` history and `<state>/chats/<id>/traces/*.jsonl`,
  and exposes read-only `/api/sessions/*` routes plus import and persistence sync.
  Tests live in `test/*.test.mjs` and `host/test/*.test.js`.
- shadcn config: `components.json` (`style: radix-nova`, aliases `@/components`,
  `@/components/ui`, CSS `src/renderer/src/styles.css`). Generated components import `lucide`;
  switch those imports to `@/components/icons`.

## UI development: use the web preview first

Do not launch, control, restart, or test the Electron GUI unless the user
explicitly asks for desktop verification. Use the browser preview instead.

- Start from the repository root with `pnpm web` (`vite --config vite.web.config.ts`).
  Open `http://127.0.0.1:1025/`. The preview binds `127.0.0.1` on fixed port `1025`
  with `strictPort: true` and fails rather than switching ports. Reuse an existing
  preview server belonging to this checkout; do not kill another session's process.
- `vite.web.config.ts` spawns a real Host (`host/main.js --state <dir>`, using
  `LFS_STATE` or a private temp directory) through `HostClient` and proxies
  same-origin `POST /__preview/request` (validated by `validateBridgeRequest` in
  `src/shared/connect-bridge.ts`), SSE `/__preview/events`, `/status` and `/restart`.
  `src/renderer/preview-bridge.ts` installs the renderer bridge in the browser.
  Preserve origin checks and never put Host tokens in URLs, logs or storage.
- When LayerFS CLI is not installed/configured, Host starts in degraded mode:
  bridge and SSE stay connected, LayerFS routes return structured `503`
  (`CliUnavailable` / LayerFS unavailable errors), and pages render
  Unavailable + Retry states. This is expected, not a page crash. Set
  `LAYERFS_CONNECT_CLI` (and `LAYERFS_CONNECT_DAEMON` when needed) to absolute
  pinned binaries before starting preview for real LayerFS behavior.
- Never build a separate demo page or put fake data in product code. To verify
  populated states without a live LayerFS daemon, a Playwright test may intercept
  `POST /__preview/request` via context `page.route` (outside the repo), leave SSE
  untouched, block all non-GET mutations, and report that results came from
  controlled test interception rather than live LayerFS writes.
- Preview URLs: `?mac=1` goes before the hash (for example
  `http://127.0.0.1:1025/?mac=1#/projects`) to exercise macOS titlebar inset and
  vibrancy styling. Valid routes (`src/shared/hash-route.ts`) are `#/projects`
  (default when hash is empty or unparseable), `#/projects/<project>/<tab>/<branch>?commit=&focus=`,
  `#/sessions/<id>` (read-only Session record detail), `#/storage?focus=store:<name>`,
  `#/activity`, `#/log?project=<key>`, `#/sandbox?project=<key>&workspace=<name>` and
  `#/settings`. `#/chat`, `#chat`, `#/machines`, `#compute` and unknown hashes parse to `null`
  and `App.tsx` canonicalizes the URL back to the current valid route.
  There are no Machine, Chat or Backup/Restore/Bucket entry points; machine names on
  Stores/Workspaces are plain text, and machine targeting inside Push/Move pickers is a form
  field, not an entry. Legacy `#projects/...` hashes are also parsed by `src/shared/hash-route.ts`.
- Verify at 1280x820 and 900x600, and with `?mac=1`. Lists fit their page at both sizes and
  nothing scrolls sideways but code and diffs; page `scrollWidth` must
  stay `<= innerWidth` and `main` must fit viewport height (`flex-1` height chain
  in `<main className="vt-page ...">`, never `h-svh` inside pages).
- Keep shared views shared: Project `History` / `Files` / `Trajectory` / `Workspaces` /
  `Activity` tabs live in `src/renderer/src/components/projects/project-view.tsx`; only
  the project `Activity` tab embeds `ActivityPage` with `embedded`.
- Update the page's spec in `docs/ui/*.md` in the same change as its code
  (conventions in `docs/ui/README.md`; legend `file:line` paths are relative to
  `src/renderer/src/`).

## Commands and tests

Run from the repository root:

- Typecheck: `pnpm -s typecheck` (`tsconfig.node.json` + `tsconfig.web.json`).
- Build: `pnpm -s build` (`electron-vite build` -> `out/`, gitignored).
- Targeted renderer / contract / bridge unit tests (fast, platform independent):

  ```sh
  node --test --test-timeout=60000 test/hash-route.test.mjs test/connect-contracts.test.mjs test/host-launch.test.mjs test/host-client-bridge.test.mjs test/job-progress.test.mjs test/ui-contracts.test.mjs test/strata.test.mjs test/glide.test.mjs test/activity-log.test.mjs test/i18n.test.mjs test/session-metrics.test.mjs test/session-journal-service.test.mjs test/desktop-host-startup.test.mjs test/saved-reads.test.mjs test/store-facts.test.mjs test/host-paging.test.mjs test/workspaces.test.mjs test/host-start.test.mjs test/attribution.test.mjs test/log-paging.test.mjs test/session-keeping.test.mjs test/layerfs-log.test.mjs test/terminal.test.mjs
  ```

  `node --test` importing `.ts` prints `MODULE_TYPELESS_PACKAGE_JSON` on Node 24;
  that warning is expected. Bare `node --test test/` fails on Node 24; pass files
  or globs. `test/host-paging.test.mjs` runs the renderer's own reads through the bridge check and
  the real Host routes on a LayerFS in memory (`test/support/layerfs-stand-in.mjs`);
  `test/support/renderer.mjs` loads `@/` modules in Node.
- Session journal tests: cross-platform `node --test --test-timeout=60000 test/session-journal-service.test.mjs`
  and `node --test host/test/session-store.test.js` (some Windows runs hit `rmSync` EPERM because
  SQLite catalogs are not closed in `after`, and POSIX `chmod` read-only directory checks do not
  restrict Windows processes; report those separately as environment failures).
- Full `pnpm test` (`test/*.test.mjs`) and `pnpm test:host` (`host/test/*.test.js`)
  contain suites that assume POSIX `/bin/sh`, `/bin/bash`, extensionless shebangs
  (which can fall through to WSL on Windows), forward-slash paths in regexes (for example
  `web-preview-host.test.mjs` matching `isolation/scratch/`) and POSIX `chmod` / SQLite handle
  semantics. On Windows report those as environment failures separately; do not weaken
  product behavior to satisfy them.
- Browser checks: because preview holds an SSE stream open, never use Playwright
  `waitUntil: 'networkidle'`; use `domcontentloaded` plus explicit UI waits. In
  `en-US` Chrome/Edge UI text uses English `t()` keys (and passes through unchanged
  in English); `zh-CN` translates via `src/renderer/src/i18n/connect3.ts`. Check
  cross-dictionary collisions before adding a short English key like
  `"{n} unknown"` whose meaning differs between machines and storage jobs.

## UI rules (enforced by review and `test/ui-contracts.test.mjs`)

- Compose shadcn primitives from `components/ui` (`Dialog`, `AlertDialog`, `Alert`,
  `Badge`, `Empty`, `Sheet`, `Tabs`, `Switch`, ...). Never
  hand-write lookalike dialogs, badges, alerts or empty states, and do not
  duplicate shadcn components. In `components/ui/` import `cn` from `"cn"`.
- Separate page shells (`*Page`, `*Home`, `*View`) from business components and
  data hooks. Business logic, Host calls and shared formatting belong in data /
  hook / utility modules, not inline in presentational primitives.
- Use only semantic tokens from `tokens.css` mapped in `styles.css` (`bg-card`,
  `bg-popover`, `text-muted-foreground`, `text-destructive`, `bg-(--code-background)`,
  `text-attribution-*`, `text-lane-*`, etc.). No raw Tailwind colors (`bg-blue-500`,
  `text-gray-600`, hex classes), and no `space-x-*` / `space-y-*` (use `flex`/`grid`
  `gap-*`). Do not override `tokens.css` / `styles.css` / `cindy-theme.css` ad hoc
  per page or create page-local color or font systems.
- Design rules (`design.md` has the full list; they replace the earlier Card-partition and
  Inter rules): no boxes inside boxes and no spare divider lines; no slogans, subtitles or
  explanatory copy; about 90% neutral and 10% one accent (`--primary`); no gradients, glows or
  heavy shadows. `Card` is an unframed page section, so never give it a border, ring or fill.
- Typography: Geist via `--font-sans`, Geist Mono via `--font-mono`, CJK fallbacks after both.
  Titles are 18px / 600 (`text-lg font-semibold`); body is 14px or 16px at 400 or 500; never below
  14px (a `styles.css` floor pins legacy small sizes). Main text `#181818` (`text-foreground`),
  secondary `#6a6a6a` (`text-muted-foreground`). Monospace is for Commit id, Branch, path,
  command/argv, code, diff and identifiers that need alignment; normal errors, `Unavailable`,
  `Denied` and `Unknown` use UI sans. `tabular-nums` for aligned counts/times.
- Icons: only from `@/components/icons` (Reicon). Each is an 18px glyph with a 1.5px line in a 24px
  box set by `.icon`; do not add size classes to icons. A new icon is one more export there.
- Radii and spacing: all spacing is a multiple of 4px (no `*.5` spacing utilities); radii run from
  8px to 40px by size and level (`--radius-composer` 12px, `--radius-panel` 16px, pills for text
  buttons and badges).
- Secondary row actions stay hidden until hover or focus: `reveal-host` on the row and
  `reveal-action` on the control. Multi-level menus use `DropdownMenuSub`, whose Radix base
  already has the open delay, close delay and safe triangle.
- State semantics: never show `unknown`, interrupted or unconfirmed results as
  `Success` or `Direct`; `Refused`/`Denied` and `Unavailable` preserve the original
  error code/type. Never render literal `undefined`, `NaN` or `[object Object]`:
  normalize optional fields to `null` and guard with `!== null` or
  `typeof v === 'number'`. Five Commit attribution kinds (`Direct`, `Reconciled`,
  `Imported`, `Manual`, `Unknown`) use `AttributionBadge`
  (`components/shared/attribution-badge.tsx`), told apart by icon and text label; only
  `Direct` uses the accent; `Unknown` is neutral. Every page gets the kind from
  `components/shared/attribution-utils.ts`: what the Host says itself (`attributionType`, `source`,
  `evidence`, `original`) stands, also `unknown`; only what an older Host leaves out goes by
  `classifyAttribution`. That a record was inherited proves no reconciliation, and nothing missing of a call
  is filled in from the page that shows it. Covered by `test/attribution.test.mjs`.
- Accessibility: every icon button has `aria-label`; visible `focus-visible` ring;
  keyboard navigation on trees, file tabs, the History stack and time slider (arrows,
  `Home/End`) and lists; `Escape` closes overlays/menus/sheets and returns focus
  to the trigger (or the visible `#sidebar-toggle` after sidebar collapse); no
  nested interactive elements inside `<button>`; `aria-labelledby` +
  `aria-describedby` wired on Dialog/Sheet/AlertDialog. Body text contrast must
  meet WCAG AA (>= 4.5:1, >= 3:1 for large text).
- Sidebar: an 88px rail of icons that opens to 260px (`docs/ui/shell.md`). `NAV_ITEMS` order is
  `Projects, Storage, Activity, LayerFS Log, Sandbox / Workspace, Settings`. `#sidebar-toggle` is the rail's logo button and
  `#sidebar-close` the open sidebar's; only one exists at a time. The rail is the default and the
  choice is kept in `connect.sidebar`, except below 1024px, where the sidebar opens over the page.
  There is no `New chat`, `Recent sessions`, `Agents idle`, `StorageActivityLine`, footer or
  `HostStatusBadge`; pages show `HostNotice` / `LoadError` themselves. No LED dots, pulse rings,
  aura or cursor glow components.
- Stacks: Projects and History draw saved versions as plates (`components/strata/slab.tsx`). What a
  stack holds is decided in `data/strata.ts`, tested by `test/strata.test.mjs`: never draw a version
  LayerFS did not return, and mark the place where versions were not read (`Strata.unread`) instead of
  drawing its two sides as neighbors. Move plates by CSS
  transform so dragging the timeline stays at 60 frames a second, and read a version's files and
  links only once it stays on show. Storage and a Store's page use `strata/strata-column.tsx`: a
  plate per Store as thick as its size, a plate per project all alike.
- Reading LayerFS: one view shows one saved version. Keep the id its first answer gives (`at.id`, `head`,
  `from`) and send it with every later read; only an explicit Refresh or `Newer version` moves it.
  Everything paged is a `Paged` (`data/paged.ts`) read on by LayerFS's own `next`, where an empty page is
  not the end, and it says so while it is not whole (`ReadOn`). What is read of a saved version is kept
  under a key that names that version (`host/saved-files.ts`), so a late reply never lands in another
  view. Byte counts are 64-bit integers (`data/exact.ts`): compare, add and scale them before anything
  becomes a `number`. What LayerFS left out is unknown, not none (`data/store-status.ts`).
- After a refusal: each read is sent once. Reading on along successful answers may go by itself; once
  LayerFS refuses (`Busy`, `Capacity`, anything), keep what was read with the reason, and send nothing
  again until the reader presses Retry, `Read in smaller pages` or Refresh. Polls and events read only
  overviews again (the catalog, a project's state, Storage); a page then reads what is new by their
  account, skips what was refused or is on its way, and asks for nothing while the overview says that
  the Store refuses. Covered by `test/host-paging.test.mjs`.
- First use and a Host that is away (`host/start.ts`): `GET /api/capabilities` comes before every other read, and
  of a home that is `uninitialized` nothing is read (`FirstUse`). A Host without that address (404, like the one in
  this repository) is read as before. `POST /api/home/initialize` and a restart happen only when the reader presses,
  and once; after a failed or lost answer only the capabilities are read until they said how things stand. From
  `offline` until `connected` nothing is sent: reads and changes fail as `NotSent`, one `Restart the Host` per page
  takes the place of every Retry, and a page's parts say `Not read yet`. Afterwards what is on screen is read again
  through `onReadable` / `useReadable`, never a change. A read refused while the bridge is connected keeps its Retry.
  Covered by `test/host-start.test.mjs`.
- Sandboxes and Workspaces: a listed Sandbox was not asked (`unread`), so it is not empty; `host/use-mounts.ts`
  asks each once and keeps every answer under the instance it is of (`data/workspaces.ts`: a Sandbox by its time
  and run, a mount by its `workspaceRef`), because names, paths and drive letters are used again. Requests go by
  `workspaceRef`, or by a handle without a drive letter or a backslash. Either dirty count alone is a change.
  Discard and force close are offered only where LayerFS can (`canForce`, not WinFsp) and never while an outcome
  is unknown, and Discard only for changes known to be there. Save what an answer says of a Sandbox's state
  before its refusal; one that did not answer is `unknown`, not as it was listed. `WorkspaceUnmounted` is an
  end whose cleanup failed, not a refusal: nothing is sent for that mount again. Covered by
  `test/workspaces.test.mjs`.
- Logs (a Session's journal and trace, Trajectory, Activity, CLI calls): one reader for all (`data/log.ts`,
  `host/use-log.ts`), sources in `components/activity/read.ts`. A later page is asked for with the same question
  and the Host's place as it came. The count stands at the top while not all is read, and `LogEnd` leads on. A poll
  reads the newest page only and lays it over the rest where the numbers add up. On `409 StaleCursor`, or when they
  do not, keep what was read and ask for nothing until the reader presses `Read it again`. Keep items the same
  objects while nothing of them changed: `ActivityLog` draws only the others. Covered by `test/log-paging.test.mjs`.
- Keeping a Session's record: `save` and `reconcile` are all there is, never `adopt`. What is in the way of each is
  decided in `data/session-keeping.ts` and said in the menu. `portable` is no right to write: a `readOnly` copy, another
  owner, no project, no LayerFS CLI or a save under way switch both off, and `save-unknown` leaves only Reconcile.
  Covered by `test/session-keeping.test.mjs`.
- LayerFS Log is `ActivityLog` with `exact`: LayerFS's own names, seconds, and the record inside the line. Activity has
  the plain words. Of a record only its own fields are shown (`recordOf` in `data/log-record.ts`): never its
  arguments, `original`, `env` or anything else a Host may add. Covered by `test/layerfs-log.test.mjs`.
- Terminal: what runs a command is behind `TerminalAdapter` (`data/terminal.ts`), and `host/terminal-adapter.ts` is the
  one place to put a real one. Until a Host has a terminal API a command is written down as `Not executed`; no output,
  exit code or connection is made up. The page reads and ends mounts only through `host/use-mounts.ts` and `EndMount`,
  and opens no other mount in place of one that was asked for. Covered by `test/terminal.test.mjs`.
- Lists: everything that is not a stack is plain lines (`components/shared/lines.tsx`): `LineGroup`
  with its heading beside it, `Line` that opens in place or leads to a page, `LineFacts` for the
  rest. No tables, column headings, frames, pagination bars or detail Sheets for list items. A state
  is `StatusWord` (icon and word), shown only when something is wrong or under way. A page's facts
  go in `FactsButton`, its filters, grouping, sorting and refresh in one `ViewMenu`.
- Fields: inputs and selects are 36px high with the same fill; page headers are as tall on every
  page, so the title never shifts between them.
- Continuity (`design.md`): what is pressed becomes the next state, it never vanishes and comes
  back. Mark a title on both pages with `data-carry="title:<id>"` and pass its id to
  `viewTransition`; hand plates over with `useLeavePlates` / `takePlates` / `flyFrom`
  (`strata/flight.ts`); move list items with `useFlip`; keep a page's state with `useKept` and
  `useKeptScroll`; draw what is already known (`useHostQuery` with a cache key, `beginHistory`) before
  asking again. Whatever follows a pointer or a wheel is drawn from one `Glide`, not from a CSS
  transition. Check a change at a tenth of its speed.
- Motion: functional transitions only (`opacity`, `transform`, width/height,
  color/border): 150ms fast, 200ms base, 250ms page/reveal, up to 400ms expand, and up to 520ms for
  things that cross the page.
  Respect `prefers-reduced-motion` (`styles.css` and `motion-reduce:` utilities) so
  animations/transitions collapse to near-zero duration while keeping state and
  focus changes understandable. Never add decorative glows, cursor auras, LED status dots,
  shake or perpetual ambient motion.

## Electron and IPC safety (non-GUI review)

- Validate `event.senderFrame` / origin window on every IPC handler and bridge
  request (`src/shared/connect-bridge.ts`, `src/main/index.ts`). Keep
  `contextIsolation` on and `nodeIntegration` off in BrowserWindow webPreferences.
- External URLs open through `shell.openExternal` (http/https allowlist), never
  in-app child windows. Host token stays in Main <-> Host loopback IPC only; never
  expose it to the renderer or put it in brand metadata.
- Receipts, Activity rows and CLI arguments displayed or logged must be redacted
  (no passwords, tokens, secrets or full sensitive args). LayerFS commands must go
  through the allowlisted Host CLI adapter with argument validation — never build
  arbitrary shell strings in the renderer.
- Host shutdown closes the HTTP server and SSE clients, Storage, the session journal
  service and its SQLite catalog, Projects, LayerFS Stores, activity buffers and child
  processes (`host/main.js` `shutdown`). Native-only behavior (window material/vibrancy,
  titlebar overlay, native menus/dialogs/notifications, close behavior, high-DPI
  chrome) belongs in `src/main/` or platform adapters, never as forked page
  components per OS. Verify with code review and non-GUI tests such as
  `test/host-client-bridge.test.mjs`; state explicitly what browser preview cannot
  verify.

## Commits and repository hygiene

- Commit to `Ephemeral-AI-Lab/layerfs-connect-3.0` in clear, independent per-phase
  commits. Each commit message must state all six items: what changed
  (修改内容), migration source (迁移来源), architecture impact (架构影响), test
  commands (测试命令), test results (测试结果), and unresolved risks (未解决风险).
  Never write local absolute paths (Windows drive-letter paths or user profile
  home paths) inside commit messages.
- Stage explicit paths (`git add <path>...`), inspect `git status` and
  `git diff --cached` before committing. Never commit `node_modules/`, `out/`,
  build caches, secrets/tokens, local absolute paths, user data, screenshots or
  recordings, unsanitized logs, unused experimental code, or duplicate component
  implementations.
- Do not force-push. Check `git config extensions.objectformat` and remote object
  format before pushing: a local `sha256` repository cannot push directly to a
  `sha1` remote without `compatObjectFormat` / migration. If the remote rejects
  pushes or credentials lack permission, keep clean local commits and provide a
  patch or `git bundle` outside the repository instead of rewriting history.
