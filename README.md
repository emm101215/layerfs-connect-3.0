# LayerFS Connect 3.0

LayerFS Connect is an independent Electron desktop application for LayerFS 2.0 on
Windows, Linux and macOS. It manages LayerFS Projects, Branches, Commits, Files,
History, Trajectory, Workspaces, Activity and Stores, and presents read-only
Session records with Commit attribution and saved-session import.

The target repository is `https://github.com/Ephemeral-AI-Lab/layerfs-connect-3.0`.
The application has no runtime dependency on DeepSeek Harness, DSH, Cordis, DSH
Remote, DSH UI, `@deepseek-ai` packages, or `dsh-layerfs` plugin entry points.
Historical Harness brand metadata is accepted only as labeled provenance (see
Brand compatibility).

## Product scope (current directives)

Later explicit user instructions override the original multi-agent prompt where
they conflict:

- Built-in coding Agent harness removed (`删除agentharness功能`,
  `直接写代码的功能。只保留dshlayerfs那些功能`): no Pi Agent runtime, Chat page,
  composer, model provider login/settings, subagents, custom tools/hooks/commands,
  SDK presets, demo presets, scenarios, simulations, Run engine, or "Open in chat" /
  Stop / Continue actions on Session pages.
- Machine and Backup entry points removed (`删除machine，backup入口，都删除掉`):
  no Machines page, no Machine management routes, no Backup/Restore tab, button,
  menu item or dialog, and no Bucket UI or HTTP routes.
- Minimal quiet shell: sidebar order is `Projects`, `Storage`, `Activity`,
  `LayerFS Log`, `Sandbox / Workspace`, `Settings`, then `Recent projects` (up to 6,
  with New project and hover Delete).
  There is no sidebar footer, no Recent sessions group, no colored status LED dots,
  no pulse/glow/cursor-aura effects, and no filler commentary cards.

What remains is the `dsh-layerfs`-style LayerFS surface: LayerFS 2.0 calls through
an allowlisted CLI adapter, Project/Branch/Commit/Workspace management, trajectory
and activity rows, receipt/attribution rules, and read-only inspection of recorded
session journals (including importing saved session branches from a project's
LayerFS session store).

## Repository layout

| Area | Location | Responsibility |
| --- | --- | --- |
| Electron main | `src/main/index.ts`, `src/main/host-client.ts`, `src/main/host-launch.ts` | Window lifecycle, single instance, native folder picker, external links, IPC validation, Host process start/restart/stop |
| Preload | `src/preload/index.ts` | Context-isolated bridge (`window.connect`) exposing validated requests, SSE subscription and bridge state |
| Renderer | `src/renderer/src/` | React pages, shadcn/ui primitives, semantic tokens, i18n; shared by desktop and web preview |
| Shared contracts | `src/shared/` | `host-api.ts`, `session-api.ts`, `connect-data.ts`, `connect-contracts.ts`, `connect-bridge.ts`, `hash-route.ts` |
| Node Host | `host/` | Loopback HTTP + SSE server, LayerFS CLI adapter, Projects, Storage, Doctor, CLI Activity, `SessionJournalService` |
| Legacy baseline | `desktop/` | Tracked pre-migration baseline subpackage kept for `test/desktop-host-startup.test.mjs`; never develop 3.0 features here |
| Packaging | `electron-builder.yml`, `resources/` | Windows NSIS/portable, Linux AppImage/deb, macOS DMG/ZIP targets and staged runtime directory |

Reference repositories (`dsh-layerfs`, `layerfs-connect`, brand branches) are
research and migration references only. Never edit or commit product code in them.

## Architecture and runtime boundary

```text
Renderer (React, sandboxed)
  -> preload contextBridge -> Electron Main (assertSender + validateBridgeRequest)
  -> HostClient (127.0.0.1, bearer token) -> Host (host/main.js)
  -> allowlisted LayerFS CLI adapter -> pinned LayerFS 2.0 CLI / daemon
  -> SessionJournalService (disk journal + SQLite catalog + Store journal)
```

The Renderer never receives the Host token, Node APIs, shell access, filesystem
APIs or model credentials. It cannot start models, bash tools or subagents because
no such runtime exists in the Host.

### Host process launch

`resolveHostLaunch` in `src/main/host-launch.ts` picks the Host runtime in order:

1. `LAYERFS_CONNECT_NODE` if set, else staged `resources/runtime/node.exe`
   (`node` on POSIX) when present: spawns it directly (`ELECTRON_RUN_AS_NODE`
   deleted from child env).
2. Otherwise spawns Electron's own executable (`process.execPath`) with
   `ELECTRON_RUN_AS_NODE=1` and runs `host/main.js --state <dir>`.

An installed app therefore never requires a global Node installation. `host/main.js`
prints one JSON line on stdout (`{"ready":true,"url","token","mode":"real"}`), logs to
stderr, writes `<state>/host.json` (mode `0600`) unless another live Host owns it,
and shuts down cleanly on stdin EOF, `SIGTERM` or `SIGINT`.

### LayerFS binaries and degraded mode

- Set `LAYERFS_CONNECT_CLI` to an absolute pinned LayerFS 2.0 `layerfs` binary.
  `LAYERFS_CONNECT_DAEMON` optionally names the native daemon (macOS recording);
  otherwise it is looked up beside the CLI, and staged `resources/runtime/bin/...`
  paths are used automatically when present in an installed app.
- Without a configured CLI the Host still starts, connects SSE, serves recorded
  session journals and bridge status, and answers LayerFS CLI routes with
  structured `503` errors (`CliUnavailable` or the original LayerFS error code).
  Pages render `Unavailable` / `LoadError` + `Retry`, never a blank crash screen.
- `LAYERFS_CONNECT_MODE` is retired: only unset or `real` is accepted.

### Platform state directories

Electron Main resolves `--state` as follows (override with `LAYERFS_CONNECT_STATE`
or `LFS_STATE`):

- Windows: `%APPDATA%\LayerFS Connect`
- macOS: `~/Library/Application Support/LayerFS Connect`
- Linux: `$XDG_DATA_HOME/layerfs-connect` or `~/.local/share/layerfs-connect`

The private LayerFS 2.0 home lives at `<state>/home-2` (created `0700`; a non-empty
folder without `layerfs.json` is refused so LayerFS cannot convert it in place).
Recorded session journals remain on disk under `<state>/chats/<id>/` for
compatibility with saved records; `SessionJournalService` only reads and imports
them and never starts an agent. Standalone `node host/main.js` without `--state`
defaults to `~/.layerfs-connect`.

## Setup, running and preview

Prerequisites for source development: Node `>=24` and the pinned pnpm from
`package.json` (`packageManager`). Do not add `"type": "module"` to the root
`package.json`; `host/package.json` is ESM and Electron bundles use the current
module setup.

```sh
pnpm install
pnpm typecheck
pnpm build
```

- Desktop development: `pnpm dev` (electron-vite dev server + Electron).
- Desktop preview of production bundles: `pnpm build` then `pnpm start`
  (`electron-vite preview`). Or launch `node_modules/.bin/electron .` after build.
- Browser web preview: `pnpm web` (Vite on `http://127.0.0.1:1025/`, strict port,
  spawns a real Host through `HostClient` and proxies validated
  `POST /__preview/request` and SSE `/__preview/events`).

Preview routes (`src/shared/hash-route.ts`):

- `#/projects` (default when hash is empty or invalid), `#/storage?focus=store:<name>`,
  `#/activity`, `#/settings`.
- `#/log?project=<key>` and `#/sandbox?project=<key>&workspace=<name>`; both parts may be
  left out, and `focus=project:<key>` / `focus=workspace:<name>` are read too.
- `#/projects/<store>/<name>/<tab>/<branch>?commit=<id>&focus=<focus>` (also legacy
  `#projects/...` without leading slash).
- `#/sessions/<id>` read-only Session record detail.
- Legacy `#/chat`, `#chat?session=...`, `#/machines` and `#compute` parse to `null`;
  `App.tsx` canonicalizes them back to the current valid route (`#/projects` on a
  fresh load).
- Project tab slugs: `work`/`worktree`/`worktrees`/`sandboxes`/`storage` resolve to
  `workspaces`; `live`/`chats`/`sessions`/`runs` resolve to `trajectory`; `blame` ->
  `files`; `map` -> `history`.

## UI surfaces

| Route | Surface | Highlights |
| --- | --- | --- |
| `#/projects` | Projects (`projects-home.tsx`) | Search, status filter (`All statuses`, `Needs attention`, `Unavailable`, `Unknown`), group (`No grouping`, `By Store`, `By machine`), sort (`Recent activity`, `Name`), 11-column table (`Sessions` count column, plain text Machine cell, `StoreChip`), New project Dialog, Delete project AlertDialog |
| `#/projects/.../files` | Files (`files-tab.tsx`) | Roving-tabindex file tree, branch and filter/search controls, open-file tablist, Content/Diff view, mono code with line numbers |
| `#/projects/.../history` | History (`history-tab.tsx`) | Branch filters, Lineage graph keyboard model, Commit detail and diff Sheet, five attribution badges |
| `#/projects/.../trajectory` | Trajectory (`trajectory-tab.tsx`) | Filters, 14-column operation table, Unknown/partial banners, row evidence expansion, `Import session` Dialog |
| `#/projects/.../workspaces` | Workspaces (`workspaces-tab.tsx`) | 10 spec columns plus Actions, Mount/Dirty state Badges, Unmount and Discard AlertDialogs; machine names as plain facts |
| `#/projects/.../activity` and `#/activity` | Activity (`activity-page.tsx`) | Source `journal` or `cli`, 10 columns, outcome and attribution Badges, detail Sheet with redacted argv |
| `#/log` and `?project=<key>` | LayerFS Log (`layerfs-log-page.tsx`) | The Session journals as they were recorded: LayerFS's own operation names to the second, search, project / time / type / order in one menu, lines that open in place with links, copies and the raw record (its own fields only) |
| `#/sandbox` and `?project=<key>&workspace=<name>` | Sandbox / Workspace (`sandbox-workspace-page.tsx`) | A project's Sandboxes and mounts beside the terminal of the chosen one; draft and history for each mount, Unmount and Discard with the same question as on Workspaces. No Host has a terminal yet: commands are written down as `Not executed` and nothing is sent |
| `#/sessions/<id>` | Session detail (`session-page.tsx`) | Summary, Commits and attribution table (5 kinds; unknown never Direct), Errors and recovery, Recovery and persistence (`Save now`, `Reconcile`), Recent activity, Commit Sheet; no Open in chat / Continue / Stop |
| `#/storage` and `?focus=store:<name>` | Storage (`storage-page.tsx`, `store-page.tsx`) | Stores only (SQLite/PostgreSQL), New Store, Push/Pull/Move, Start stopped Store machine, JobsChip/JobPanel with explicit unknown/interrupted states; no Backup, Restore or Bucket controls |
| `#/settings` | Settings (`settings-page.tsx`) | General card only: Language Select (`en`, `zh-CN`) and LayerFS runtime facts (`Available`/`Unavailable` Badge, version, Store count, CLI path, home, state dir, native daemon state) |

Status chips combine icon and text Badge on semantic tokens; there are no colored
LED dots, pulse rings, glow orbs or hover cursor auras. Five Commit attribution
kinds (`Direct`, `Reconciled`, `Imported`, `Manual`, `Unknown`) use
`AttributionBadge` with distinct semantic tokens plus icon and label (`Unknown` is
neutral). All pages use shared shadcn components and `tokens.css` / `styles.css` /
`cindy-theme.css` semantic tokens, Inter Variable with CJK fallbacks, and fit the
viewport height via the `flex-1` chain inside `<main>` (tables scroll horizontally
inside their own container).

## Host HTTP and bridge contract

All Host HTTP routes require `Authorization: Bearer <token>` on `127.0.0.1` (SSE
`/api/events` also accepts `?token=`). `POST` bodies are JSON. Errors return
`{ code, message }` with their HTTP status (500 only for unexpected failures; 503
preserves `CliUnavailable` / LayerFS unavailable codes; unknown routes return 404
`not-found`).

| Group | Exposed routes |
| --- | --- |
| Status | `GET /api/status` |
| Projects | `GET`/`POST /api/projects`, `GET`/`DELETE /api/projects/:id`, `GET .../history`, `.../storage-history`, `.../storage-report`, `.../branches`, `.../file-query`, `.../commit-diff`, `.../stats`, `.../commits`, `.../branch-commits`, `.../sandboxes`, `.../fs`, `.../file`; `POST .../sandboxes`, `POST .../close-sandboxes`; `GET`/`DELETE /api/sandboxes/:id`, `POST /api/sandboxes/:id/workspaces`; `GET /api/workspaces/:id/status`, `DELETE /api/workspaces/:id`; `GET /api/project-inits`, `GET /api/project-inits/:id` |
| Storage (no Backup/Bucket) | `GET /api/storage`, `POST /api/stores`, `POST /api/stores/postgresql`, `GET /api/stores/:id/stats`, `.../observations`, `.../storage-report`, `DELETE /api/stores/:id?confirm=...`, `POST /api/stores/:id/disconnect`, `POST /api/stores/:id/push`, `.../pull`, `.../move`; `GET /api/storage-jobs/:id`, `POST /api/storage-jobs/:id/inspect`, `.../retry`; `GET /api/doctor`, `GET`/`POST /api/doctor-jobs`, `GET /api/doctor-jobs/:id` |
| Machines (Store support only) | `GET /api/machines`, `POST /api/machines/:id/start` (no create/update/delete/stop/inspect/images/stores routes) |
| Activity | `GET /api/cli-activity`, `GET /api/cli-activity/:actionId`, `GET /api/cli-activity/:actionId/invocations`, `GET /api/cli-activity/:actionId/invocations/:invId` (all read-only GET) |
| Sessions (`sessionRecords` present, else 503) | `GET /api/sessions`, `GET /api/sessions/journal`, `GET /api/sessions/versions?project=<key>&commit=<full-id>`, `GET /api/sessions/portable?project=...`, `POST /api/sessions/import`, `GET /api/sessions/:id`, `GET /api/sessions/:id/trace`, `GET /api/sessions/:id/operations`, `GET /api/sessions/:id/operations/:opId`, `GET`/`POST /api/sessions/:id/persistence` (`POST` body action `save`, `reconcile` or `adopt`; UI exposes `Save now` and `Reconcile` for portable Sessions) |
| Events | `GET /api/events` SSE (`: connected`, `data:` HostEvent frames for `session-journal`, storage, doctor and activity, `: heartbeat` every 15s) |

Removed routes deliberately return 404 `not-found` on Host and are also rejected by
`validateBridgeRequest` (`src/shared/connect-bridge.ts`) with `invalid-request`:

- Bridge-rejected prefixes: `/api/agent`, `/api/demos`, `/api/runs`, `/api/simulations`,
  `/api/demo-presets`, `/api/demo-runtime`, `/api/buckets`, `/api/platforms` (and
  non-`/api/` or non-allowlisted paths, tokens in bodies/URLs, unknown methods).
- Host-404 chat mutations: `POST /api/sessions` (create chat), message/turn/stop/
  continue/compact/branch/permission or model mutation endpoints on `/api/sessions`.
  Only `POST /api/sessions/import` and `POST /api/sessions/:id/persistence` mutate
  journal/persistence metadata without starting any agent.
- Host-404 storage/machine routes: `/api/stores/:id/backup`, backup/restore routes,
  `/api/buckets*`, `POST /api/storage/check`, `/api/platforms*`, and machine create,
  update, delete, stop, inspect, images or stores routes.

## Sessions, persistence and attribution contract

`SessionJournalService` (`host/sessions/service.js`) loads `<state>/chats/<id>/chat.json`
records at startup and rescans mtimes (`syncFromDisk`) so external writers or
imports appear without rewriting records. `list()` returns all summaries (each with
an `archived` flag) sorted by `updated` descending. Records stuck in `running` state
are reported as `idle` with `execution.phase: "interrupted"`; unknown `provider`,
`modelId`, `thinkingLevel` or `permissionMode` stay `null` (never fake defaults).
`detail()` returns `recovery: { required: execution.phase === 'interrupted',
canContinue: false }`. `GET /api/sessions/journal` returns
`{ items, total, errors }` (limit clamped 1..1000, default 200) filtered by
`session`, `project`, `outcome`, `category` and `caller`. `GET .../versions`
requires `project` and a 40-66 hex `commit` id (`400` otherwise).

Trace rows (`trace()`) combine saved session branch entries from `sessionFileOf(record)`
(absolute `record.sessionFile`, `chatDir`-relative, or cwd-relative existing path,
falling back to the first sorted top-level `.jsonl` in `<state>/chats/<id>/`) with
LayerFS SDK trace lines in `<state>/chats/<id>/traces/<agent>.jsonl` (`chatCalls` in
`sessions/trace.js`, `layerfs_trace: 1` records), projected by `chatTrace` and linked
to recorded LayerFS operations (`byTool`). LayerFS operation journals and
`versionLinks` (`sessions/index.js`, `catalog.js`, `journal.js`, `operations.js`,
`store.js`, `recorder.js`) correlate recorded operations with Commits on project
Session branches.

`ImportSessionDialog` (`components/sessions/import-session-dialog.tsx`) reads
`GET /api/sessions/portable?project=<key>` from the project's LayerFS session store.
Items already on this host show an `On this host` Badge and `Open` button; valid
remote items offer `Import` (`POST /api/sessions/import`, path-contained session id
validation -> 400 on invalid ids). Successful import refreshes Trajectory and opens
the read-only Session detail route.

Brand compatibility (`src/shared/connect-contracts.ts`):

- New records use `source: layerfs-connect | local-agent | imported-session |
  reconciliation` and labels `LayerFS Connect`, `LayerFS`, `Agent session`, `Agent
  tool call`, `LayerFS Activity`, `Commit created by this session`.
- Legacy metadata (`source: deepseek-harness`, `integration: dsh-layerfs`, `brand:
  DeepSeek Harness`, `productLabel: LayerFS powered by DeepSeek Harness`) is
  recognized only by exact structure (`HARNESS_BRAND_METADATA`) and mapped to
  `legacy-harness` provenance (`Imported from DeepSeek Harness`, `Legacy Harness
  session`, `Legacy dsh-layerfs record` labels). It is never written into prompts,
  CLI arguments, file contents, Commit messages, Branch names or raw LayerFS
  parameters.

Attribution rules (`classifyAttribution`, five `AttributionType` values):

1. `manual` when `manualBinding` or manual attribution evidence is set.
2. `reconciled` when LayerFS call-log reconciliation evidence links `sessionId` and
   `commitId` (otherwise `unknown`).
3. `imported` when legacy Session Receipt / imported-session / legacy-harness
   evidence provides the relationship.
4. `direct` only for an unreconciled invocation with non-empty `sessionId`,
   `toolCallId` and `commitId` (Turn id is recorded for display but not required by
   rule 1).
5. `unknown` otherwise. `unknown` is never displayed as `direct` or `Success`.

Original events are preserved (`createInvocationEvent` clones `original`),
reconciliation returns new objects (`reconcileEvent`) and never mutates originals,
`linkInvocationCommit` deduplicates `(invocationId, commitId)` pairs, duplicate event
reporting is idempotent, evidence strings are exposed on badges and in Sheet/detail
lists, and inferred relationships never masquerade as `Direct`.

## Electron and IPC safety

- `BrowserWindow` uses `sandbox: true`, `contextIsolation: true`,
  `nodeIntegration: false`, `titleBarStyle: 'hidden'` (macOS `vibrancy: 'sidebar'` and
  traffic light inset; Windows titleBarOverlay height 38; native menus in main only).
- Every IPC handler runs `assertSender`: sender must belong to a live
  `BrowserWindow`, `event.sender` must match `owner.webContents`, and
  `event.senderFrame` must be `mainFrame`.
- `validateBridgeRequest` runs in Main on `connect:request` and in preview before
  proxying. Host token lives only in Main <-> Host memory; it is never sent to the
  renderer, stored in URLs or localStorage, or written into brand metadata.
- External links open via `shell.openExternal` restricted to `http:`/`https:`; in-app
  `will-navigate` blocks non-app origins. Window bounds persist only if >= 900x600
  numbers (`window-bounds.json` in `userData`).
- Receipts, Activity rows and displayed CLI arguments pass through redaction and
  bounded sanitization (`host/activity/redact.js`, sanitizer in `server.js`); LayerFS
  commands go through the allowlisted CLI adapter, never shell strings from the UI.
- `before-quit` stops `HostClient` (which stops the Host child) before exiting. Host
  shutdown closes HTTP server and SSE streams, `Storage`, `SessionJournalService`
  (draining and closing its SQLite catalog), `Projects` and native Stores, removes
  owned `host.json`, and flushes Activity (with a 30s forced-exit guard).
- All three desktop platforms render one shared component tree; platform differences
  are confined to `src/main/` and platform CSS tokens (`data-platform="darwin"`,
  `?mac=1` in preview).

## Packaging

`electron-builder.yml` packages `out/**/*`, `host/**/*` (unpacked via `asarUnpack`),
`resources/**/*`, `package.json` and `pnpm-lock.yaml`, and copies
`resources/runtime` to `<resources>/runtime` via `extraResources`. Targets:

- `pnpm package:win` -> NSIS installer and portable x64 (per-user, non-one-click,
  `deleteAppDataOnUninstall: false`).
- `pnpm package:linux` -> AppImage and deb x64.
- `pnpm package:mac` -> DMG and ZIP for x64 and arm64 (`hardenedRuntime: true`,
  entitlements in `resources/entitlements.mac.plist`).

Release automation must stage real platform binaries into `resources/runtime`
before running a package script (see `resources/runtime/README.md`):

- `node` or `node.exe` (optional when relying on Electron's embedded Node runtime,
  which also works)
- `bin/layerfs` (or `bin/layerfs.exe` on Windows)
- `bin/layerfs-daemon` (macOS native daemon where applicable)
- `manifest.json` with pinned versions, platform and architecture

Developer ID signing and notarization credentials are release-pipeline secrets and
are never committed. Cross-platform installers must be built and smoke-tested on
their target OS/architecture; Linux and macOS installers cannot be verified by a
Windows build alone.

## Tests and verification

```sh
pnpm -s typecheck
pnpm -s build
node --test --test-timeout=60000 test/hash-route.test.mjs test/connect-contracts.test.mjs test/host-launch.test.mjs test/host-client-bridge.test.mjs test/job-progress.test.mjs test/ui-contracts.test.mjs test/i18n.test.mjs test/session-metrics.test.mjs test/session-journal-service.test.mjs test/desktop-host-startup.test.mjs
node --test --test-timeout=60000 host/test/server.test.js host/test/chat-trace.test.js host/test/trajectory.test.js host/test/layerfs2.test.js host/test/doctor.test.js host/test/history.test.js host/test/project-reads.test.js host/test/storage-observations.test.js host/test/activity-scaling.test.js host/test/activity-project-association.test.js host/test/simulation-activity.test.js
```

`node --test` importing `.ts` files on Node 24 prints
`MODULE_TYPELESS_PACKAGE_JSON`; that warning is expected. Pass explicit files (not a
bare directory) to `node --test`.

Windows environment caveats in the wider legacy suites (report separately; do not
weaken product code to hide them):

- `test/web-preview-host.test.mjs` has one assertion expecting forward-slash
  `isolation/scratch/` paths and fails against Windows backslashes.
- `host/test/activity.test.js`, `cli-adapter.test.js`, `cli-progress.test.js` and
  `activity-pressure.test.js` execute fake `#!/bin/sh` scripts or POSIX shells that
  cannot spawn natively on Windows (or fall through to WSL and time out).
- Parts of `host/test/session-store.test.js` leave SQLite handles open before
  `rmSync` cleanup (`EPERM` on Windows) or rely on POSIX `chmod` unwritable-directory
  semantics. `test/session-journal-service.test.mjs` covers the Host session service
  cross-platform and closes the service/catalog before deleting temp directories.
- `ui-contracts.test.mjs` enforces shadcn composition, semantic tokens, spacing,
  accessibility, `h-svh` bans, and the removal of Machine/Backup/Bucket and
  Chat/Agent-harness surfaces.

## Browser preview testing notes

Because preview holds SSE open, Playwright must use `domcontentloaded` plus explicit
selector waits (never `networkidle`). Verify `1280x820`, `900x600` and `?mac=1` before
the hash. Never place fake data in product code or build a separate demo page; for
populated-state checks without a LayerFS daemon, intercept `POST /__preview/request`
via `page.route` in a script outside the repository, leave SSE untouched, block
non-GET mutations, and report that results came from controlled interception.
