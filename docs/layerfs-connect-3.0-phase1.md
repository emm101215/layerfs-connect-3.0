# LayerFS Connect 3.0 -- Phase 1

## Scope baseline (later user directives override the initial prompt)

The initial project prompt described an embedded coding agent (Agent Chat, Pi Agent runtime,
multi-model Settings, Machines page, Backup/Bucket management). Later user directives --
`删除agentharness功能`, `直接写代码的功能。只保留dshlayerfs那些功能` and
`删除machine，backup入口，都删除掉` -- explicitly removed those capabilities and take
precedence over the conflicting sections of that initial prompt.

The shipped scope is therefore:

- Keep the dsh-layerfs style LayerFS capabilities: Projects, Branch, Commit, Files, History,
  Trajectory, Workspaces/Sandboxes, Store/Storage management (push/pull/move, PostgreSQL Stores,
  Doctor diagnostics, storage job progress) and Activity (session journal and CLI activity).
- Keep recorded Session provenance and LayerFS Session journal integration: read-only Session
  detail (`#/sessions/<id>`), Session Receipt/trace facts, Commit attribution and evidence,
  import of saved sessions from project LayerFS session stores, and Session journal persistence
  (`save` / `reconcile` metadata sync only). Session detail never resumes or executes an agent
  (`recovery.canContinue` is typed and returned as literal `false`).
- Keep legacy Harness brand metadata compatibility and the five Commit attribution kinds.
- Remove Agent Chat/composer, model provider/auth settings, subagents, capabilities/SDKs/Tools/
  Hooks/Commands/Runs sections, demo presets, scenarios, simulations, Agent run folders,
  Machine pages/navigation and Backup/Restore/Bucket UI and HTTP entry points.

## Repository map

| Area | Location | Responsibility |
| --- | --- | --- |
| Electron main | `src/main/index.ts`, `src/main/host-launch.ts`, `src/main/host-client.ts` | Window lifecycle, single instance, native folder dialog, external links, Host launch (`ELECTRON_RUN_AS_NODE=1` fallback) and shutdown, IPC sender validation, crash state broadcast |
| Preload | `src/preload/index.ts` | Context-isolated `window.connect` bridge (`contextBridge`, `ipcRenderer.invoke`, event subscriptions); hides Node/Electron internals and Host token |
| React renderer | `src/renderer/src/` | UI, hash navigation, tabs, keyboard accessibility, SSE/state subscriptions, page state (shared by Electron and `pnpm web` preview via `src/renderer/preview-bridge.ts`) |
| Shared contracts | `src/shared/` | Host types (`host-api.ts`), session record types (`session-api.ts`), bridge validation (`connect-bridge.ts`), attribution and brand compatibility (`connect-contracts.ts`, `connect-data.ts`), hash routing (`hash-route.ts`) |
| Node Host | `host/` | LayerFS CLI/daemon adapter (`layerfs.js`, `cli/`), Projects/Branches/Commits/Files/History/Workspaces (`projects.js`), Storage/Stores and jobs (`storage.js`, `jobs/`), Doctor (`doctor/`), Activity and redaction (`activity/`), read-only Session journal/import/persistence and trace/trajectory parsing (`sessions/`), bearer-authenticated HTTP + SSE (`server.js`, `main.js`). No Agent runtime. |
| Electron packaging | `electron-builder.yml`, `resources/` | Windows NSIS/portable, Linux AppImage/deb, macOS DMG/ZIP targets and staged `resources/runtime` binaries + `manifest.json` |
| UI components | `src/renderer/src/components/` | App shell/sidebar/window bar, Projects, Project tabs (`files`, `history`, `trajectory`, `workspaces`, `activity`), Storage/Stores, global Activity, read-only Session detail, Import session dialog, General-only Settings, shadcn `ui/` primitives |
| Tests | `test/`, `host/test/` | Contract, bridge/launch, Host route/security, LayerFS adapter, session journal, trajectory, attribution, i18n and UI contract coverage |

## Migration matrix

| Reference source | Migrated capability | Target location | Runtime dependency |
| --- | --- | --- | --- |
| `dsh-layerfs` | LayerFS call rules, receipt shape, trajectory rows, error classification, log filters, Session journal operations, trace and trajectory parsing, Commit attribution evidence | `host/activity/`, `host/sessions/` (`traces.js` and `trajectory.js` migrated from `host/runs/`), `src/shared/` | None; reference repositories are never imported at runtime |
| `dsh-layerfs` brand metadata branch `ca019481040afdb9db8986ff4777f594050f5b57` | Legacy provenance fields (`source: deepseek-harness`, `integration: dsh-layerfs`, `brand: DeepSeek Harness`, `productLabel: LayerFS powered by DeepSeek Harness`) and historical-source labels | `src/shared/connect-contracts.ts` (`brandMetadataOf`, `normalizeLegacyBrand`, `legacyProvenanceLabel`), Session import/provenance paths | None; compatibility data only |
| `dsh-layerfs` brand UI branch `ca019481040afdb9db8986ff4777f594050f5b57` | Legacy source provenance labels and five-way attribution distinctions (`Direct`, `Reconciled`, `Imported`, `Manual`, `Unknown`) | Activity, Trajectory and Session views, `components/shared/attribution-badge.tsx` | None; no DSH UI component is bundled |
| `layerfs-connect` | Electron shell, context-isolated Host bridge, Projects, History graph, Files, Storage/Stores, read-only Session/Trace presentation and Session journal persistence | `src/main/`, `src/preload/`, `src/renderer/`, `host/` | Independent local Node Host; Chat, embedded Agent runtime, Machines and Backup/Bucket surfaces from the reference are intentionally not retained |
| LayerFS 2.0 CLI/daemon | Project, Branch, Commit, File, Workspace, Store operations plus Machine list/start (for Store location, push/pull/move targets and Store cards) | `host/layerfs.js`, `host/projects.js`, `host/storage.js`, `host/machines.js` | Pinned LayerFS CLI/daemon staged in `resources/runtime` (or configured via env in development) |

## Runtime boundary

The desktop product contains Electron, the local Node Host, LayerFS CLI and LayerFS daemon
resources and a version manifest (`resources/runtime/manifest.json`). The embedded Pi Agent
runtime and model provider credentials were removed by user directive, so there is no model
API key storage or model network client in this build.

The Renderer talks to Host only through Preload's context-isolated bridge (Electron IPC in
desktop, same-origin validated `/__preview/request` proxy in web preview). Main validates
`event.sender` and `event.senderFrame` (`assertSender` in `src/main/index.ts`) and
`validateBridgeRequest` (`src/shared/connect-bridge.ts`) allow-lists bridge calls and blocks
removed prefixes (`/api/agent`, `/api/demos`, `/api/runs`, `/api/simulations`, `/api/demo-presets`,
`/api/demo-runtime`, `/api/buckets`, `/api/platforms`). Host also requires its loopback bearer
token (kept in Main/preview bridge memory, never exposed to Renderer) and answers 404 for all
removed HTTP routes (`host/server.js`). The Renderer cannot access Node APIs, shell commands,
arbitrary user files, Host tokens, subprocesses, model API keys, or the LayerFS daemon directly.
LayerFS commands run only through the allow-listed Host CLI adapter with argument validation.

No DSH, Cordis, DeepSeek Harness runtime, DSH Remote, DSH slots, DSH session catalog,
`conversation.view`, DSH workspace API, DSH UI components, DSH routes, DSH plugin loader,
`cordis.patch.yml`, `dsh-layerfs` plugin entry, or `@deepseek-ai` runtime package is a product
dependency. Historical Harness brand strings appear only in compatibility data/provenance
labels (`connect-contracts.ts`) and never as runtime APIs, prompts, CLI arguments, Commit
messages or Branch names.

## Brand compatibility

`ConnectSource` (`src/shared/connect-contracts.ts`) is `layerfs-connect | local-agent |
imported-session | reconciliation | legacy-harness`. `legacy-harness` is assigned by
`normalizeLegacyBrand` only when an imported record carries all four exact historical fields
(`source: deepseek-harness`, `integration: dsh-layerfs`, `brand: DeepSeek Harness`,
`productLabel: LayerFS powered by DeepSeek Harness`). `legacyProvenanceLabel` returns the
historical-source labels `Imported from DeepSeek Harness`, `Legacy Harness session` and
`Legacy dsh-layerfs record`; these are never used as the running product identity (the
product name is always `LayerFS Connect`). Brand metadata is never copied into prompts, Branch
names, Commit messages, CLI arguments or raw LayerFS operation parameters.

## Attribution contract

`src/shared/connect-contracts.ts` defines `CommitAttribution` (with `sessionId`, `turnId`,
`toolCallId`, `agentId`, `parentAgentId`, `caller`, `operation`, `project`, `branch`,
`workspace`, `commitId`, `outcome`, `errorCode`, `startedAt`, `finishedAt`, `duration`,
`attributionType`, `source`, `evidence`), `InvocationEvent` (which preserves an immutable
`original` snapshot), `SessionReceipt`, `ConnectSource` and `AttributionType`.

`classifyAttribution` evaluates evidence in deterministic priority order:

1. `manual` when manual-binding evidence is present (`manualBinding === true`,
   `attributionType === 'manual'` or `manual-binding` in evidence).
2. `reconciled` when LayerFS call-log evidence is present (`source === 'reconciliation'`,
   `reconciled === true` or `layerfs-call-log` evidence) and both `sessionId` and `commitId`
   are non-empty; otherwise `unknown` (an incomplete reconciliation never becomes `direct`).
3. `imported` when legacy receipt/import evidence is present (`source` is `imported-session`
   or `legacy-harness`, or `legacy-receipt` evidence).
4. `direct` only when the event was not classified above and `sessionId`, `toolCallId` and
   `commitId` are all non-empty (matching rule 1 of the prompt, which requires those three
   fields). Every `AttributionType` shown in UI maps to `AttributionBadge` with an icon, text
   label and distinct semantic token.
5. `unknown` otherwise; `unknown` is neutral and never rendered as `direct` or `Success`.

`reconcileInvocation` returns a new event with `source: 'reconciliation'`, preserves the cloned
`original` payload untouched and appends `layerfs-call-log` evidence without mutating the input.
`withInvocationCommitLink` deduplicates Commit links per invocation id (Rule 9) and
`upsertInvocation` makes repeated reports of the same event id idempotent while keeping
the first `original` snapshot and merging evidence (Rule 10).
Evidence strings travel with every attribution (`evidence` list in the UI), and inferred or
reconciled links are labeled `Reconciled`, never disguised as `Direct`.

A Host that says itself how a record is linked (`attributionType`, `source`, `evidence`, `original` on
journal rows and version links) is taken at its word, `unknown` included. The order above decides only
where it leaves that out. An inherited record (`inherited_from`) counts as neither `direct` nor
`reconciled` by itself.

## Phase 1 UI inventory

Sidebar `NAV_ITEMS` (`src/renderer/src/components/app-sidebar.tsx`) is fixed to `Projects`,
`Storage`, `Activity`, `LayerFS Log`, `Sandbox / Workspace`, `Settings` (in that order), followed
only by a `Recent projects` collapsible group (up to 6 projects, `New project` button, hover Delete action). The sidebar
has no footer, status dots, glow auras, Chat item, `New chat`, Recent sessions or Machines item.

- Projects (`#/projects`): 11-column table, search/status filter/grouping/sort, New Project
  Dialog, Delete Project AlertDialog, refresh, open project.
- Project (`#/projects/<project>/<tab>/...`): five tabs in fixed order `Files`, `History`,
  `Trajectory`, `Workspaces`, `Activity`. Trajectory includes the `Import session` button and
  `ImportSessionDialog` (`GET /api/sessions/portable`, `POST /api/sessions/import`).
- Storage (`#/storage`): Store board and Store detail (no Backups tab, Bucket cards, Connect
  bucket dialog, Restore pane or Backup/Restore buttons), push/pull/move, PostgreSQL connect,
  Store dialogs and storage jobs (backup/restore jobs filtered out of the tray).
- Activity (`#/activity`): global Activity page with `journal` and `cli` sources (CLI source
  reads `/api/cli-activity`, never starts Agent runs), outcome and attribution Badges, row Sheet.
- LayerFS Log (`#/log`): the Session journals as they were recorded, for all projects or one
  (`GET /api/sessions/journal`, read only), with the record itself inside each line.
- Sandbox / Workspace (`#/sandbox`): a project's Sandboxes and mounts, and a terminal for the chosen
  one. No Host has a terminal API yet: commands are written down as `Not executed`, and nothing is sent.
- Session (`#/sessions/<id>`): read-only Session detail (summary, adjacent Commits and
  attribution, Turn/Tool call metrics, Errors and recovery without `Can continue`, Recovery
  and persistence with `Save now`/`Reconcile`, Recent activity, Commit diff Sheet). No
  `Open in chat`, Stop, Continue or message composer.
- Settings (`#/settings`): General Card only (interface language switcher and LayerFS runtime
  facts/availability). No Models/Agents/Extensions/SDks/Tools/Hooks/Commands/Runs tabs and no
  SettingsDialog.

Loading, Empty, Error (preserving original error codes such as `CliUnavailable`), Offline,
Reconnecting, Stale, Partial data, Unavailable and Unknown states remain visible and keyboard
reachable. Windows, Linux and macOS share one page tree, token system, font stack and component
set; platform differences (titlebar inset, traffic lights, vibrancy/sidebar material, native
menus/dialogs) live in `src/main/index.ts`, `src/renderer/src/components/app-shell.css` and
platform tokens. All maintained UI specs live in `docs/ui/`.

## Packaging

`electron-builder.yml` defines NSIS and portable Windows x64, AppImage and deb Linux x64, and
DMG/ZIP macOS x64 and arm64 targets (macOS uses `hardenedRuntime` and entitlements).
`resources/runtime` is the staging directory for `manifest.json` and the platform-specific
LayerFS binaries (`bin/layerfs[.exe]` and `bin/layerfs-daemon[.exe]`). An optional standalone
`node` / `node.exe` may also be staged: when present (or when `LAYERFS_CONNECT_NODE` is set)
it runs `host/main.js`; otherwise `src/main/host-launch.ts` launches the Host with Electron's
own executable and `ELECTRON_RUN_AS_NODE=1`, so an installed user never needs system Node or
pnpm. Real LayerFS operations require the release pipeline to stage pinned LayerFS CLI/daemon
binaries (an unpacked dev checkout may supply `LAYERFS_CONNECT_CLI` and `LAYERFS_CONNECT_DAEMON`);
`manifest.json` currently carries `null` placeholders until release staging fills them.
macOS Developer ID signing and notarization are release-pipeline steps and are not executed here.

## Phase 1 verification

Cross-platform checks from the repository root:

```text
pnpm install --frozen-lockfile
pnpm -s typecheck
pnpm -s build
node --test --test-timeout=60000 test/hash-route.test.mjs test/connect-contracts.test.mjs test/host-launch.test.mjs test/host-client-bridge.test.mjs test/job-progress.test.mjs test/ui-contracts.test.mjs test/i18n.test.mjs test/session-metrics.test.mjs test/session-journal-service.test.mjs test/desktop-host-startup.test.mjs
node --test --test-timeout=60000 host/test/server.test.js host/test/chat-trace.test.js host/test/trajectory.test.js host/test/layerfs2.test.js host/test/doctor.test.js host/test/history.test.js host/test/project-reads.test.js host/test/storage-observations.test.js host/test/activity-scaling.test.js host/test/activity-project-association.test.js host/test/simulation-activity.test.js
```

(`host/test/simulation-activity.test.js` is a unit test for activity shard association of
historical records tagged `simulation`; no simulation engine exists in the product.)
Full `pnpm test` and `pnpm test:host` also include legacy suites that assume POSIX `/bin/sh`,
forward-slash path regexes and POSIX `chmod`/SQLite handle semantics; run those on POSIX CI and
report Windows-only environment failures separately. Native packaging (`pnpm package:win`,
`pnpm package:linux`, `pnpm package:mac`) and installed-app smoke tests are platform-gated and
must run on native Windows, Linux and macOS builders with staged `resources/runtime` binaries.
