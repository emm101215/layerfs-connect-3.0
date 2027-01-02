# Sandbox / Workspace

Source: `src/renderer/src/components/sandbox/sandbox-workspace-page.tsx`, `src/renderer/src/components/sandbox/mount-list.tsx`, `src/renderer/src/components/sandbox/terminal.tsx`, `src/renderer/src/components/shared/split.tsx`, `src/renderer/src/data/terminal.ts`, `src/renderer/src/host/terminal-adapter.ts`, `src/renderer/src/host/use-terminal.ts`, `src/renderer/src/host/use-mounts.ts`     Opens from: sidebar Sandbox / Workspace (`#/sandbox`); a project's menu (`#/sandbox?project=<key>`); the Workspace of a recorded operation (`&workspace=<name>`); also `focus=project:<key>` and `focus=workspace:<name>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Mounts and terminal

```text
+-[1] PageHeader ------------------------------------------------------------------------------+
| Sandbox / Workspace  (v atlas-web)                                                     [...] |
+-[2] MountList ----------+[3]+-[4] MountBar --------------------------------------------------+
| web-dev                 |   | login  feature-login  <!> Unsaved changes                  <i> |
| (|login feature-login|) |   +-[5] Terminal --------------------------------------------------+
|  orders fix-orders      |   | <off> No terminal on this Host yet: nothing is run.   <c>  <e> |
|                         |   | $ pnpm install                               <o> Not executed  |
| desk                    |   | $ pnpm test --run                            <o> Not executed  |
|  edit device-flow   <!> |   |   session                                                      |
|                         |   | $ git status|                                 [Record draft]*  |
| nightly - nothing mounted   |                                                                |
+-------------------------+---+----------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader, project Select | components/sandbox/sandbox-workspace-page.tsx:97 | The project in a pill, and one menu |
| [2] | MountList | components/sandbox/mount-list.tsx:24 | A Sandbox is a quiet heading over its mounts; the capsule moves to the chosen one. Arrows, Home and End choose too. A mark says that something about a mount needs a look |
| [3] | Split | components/shared/split.tsx:22 | The room between them can be dragged, or moved with the arrows; its handle shows on hover and focus, a double click puts it back. The width is kept |
| [4] | MountBar | components/sandbox/sandbox-workspace-page.tsx:164 | Name, Branch and what needs a look, in the words of the Workspaces tab; the rest is behind `i`: path and reference to be copied, Sandbox, run, machine, versions, digest |
| [5] | Terminal | components/sandbox/terminal.tsx:31 | What was typed stays where it was typed, with what became of it at the end of its line; the next command is typed below. `<c>` copies all of it, `<e>` empties it |

- Mounts are read, and ended, only through what the Workspaces tab has for that (`host/use-mounts.ts`, `EndMount`); see `workspaces.md` for what is asked and what is unknown.
- The address names project and mount. Where it does not, the first ones stand in and are put into it. The first mount is the first in the list, whichever Sandbox answers first (`firstRow`, host/use-mounts.ts:161).
- A mount is looked for by reference, then handle, path and name (`mountsCalled`, data/workspaces.ts:47). One that is not there, or a name that more than one has, is said; nothing else is opened in its place. After an unmount the one beside it is chosen.

## Terminal

- No Host offers a terminal yet. `DisconnectedTerminalAdapter` (host/terminal-adapter.ts:7) connects nothing, runs nothing and makes no output up: a command is written down as `Not executed`, and no request is sent. An adapter that runs commands goes into that file, and the page is ready for it: working directory, output as it comes, exit codes other than 0, Interrupt.
- Each mount has its own draft and its own commands while the window is open (`Terminals`, data/terminal.ts:74). One that is mounted in its place later starts with an empty terminal.
- Ctrl+Enter (Cmd+Enter) sends what is written, Enter begins a new line, Alt+Up and Alt+Down bring earlier commands back, and past the last one what was being written. Ctrl+C stops what runs: the field is read only then, not disabled, so it still hears the keys.
- It stays at its end as output comes. Scrolled up it stays where it is, and `Follow output` leads back.

## States

- Reading: `Loading` until the Sandboxes are listed, then `Reading...` beside each that did not answer. A Sandbox that was refused keeps its place, with the code and `Check again`. Nothing mounted at all: `Empty`.
- The list failed: `LoadError` with Retry; failed with a list shown: `AsyncBanner kind="stale"`. Without a project to show: the catalog's own `LoadError`, or `Empty` with Create project.
- While the Host is away one notice says so, and what was typed stays.
- Terminal: `Connecting...`; `Could not connect` with the reason, or `Disconnected`, with Connect again.

## Menus and dialogs

```text
+-[1] More actions -----------------+
| <folder> Open project Workspaces  |
| <refresh> Refresh                 |
|                                   |
| <folder-> Unmount login           |
| <trash> Discard & unmount         |
+-----------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | DropdownMenu | components/sandbox/sandbox-workspace-page.tsx:115 | The last two are about the open mount, and there only while LayerFS can do them; each asks first, in the dialog of `workspaces.md` |

## Notes

- `test/terminal.test.mjs` covers `data/terminal.ts` and the adapter; `test/layerfs-log.test.mjs` how a mount is found.
