# Project Workspaces tab

Source: `src/renderer/src/components/projects/workspaces-tab.tsx`, `src/renderer/src/components/projects/mount-lines.tsx`, `src/renderer/src/components/projects/end-mount.tsx`, `src/renderer/src/host/use-mounts.ts`, `src/renderer/src/data/workspaces.ts`, `src/renderer/src/components/shared/confirm-action-dialog.tsx`     Opens from: Project page Workspaces tab (`#/projects/<key>/workspaces/<branch>`) or the `sandboxes` / `worktree` / `worktrees` / `work` / `storage` slugs
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Workspaces

```text
+-[1] Lines -----------------------------------------------------------------------------------+
| login    <!> Unsaved changes  <!> Pending Merge    feature-login       [Unmount]  [Discard]  |
|   [2]    Mounted version  0dcdbd8a                 Not saved     2 files written to          |
|          Path             /work/login              Sandbox       web-dev                     |
| orders                                             fix-orders                                |
| edit     <?> Unmount not confirmed                 device-flow                [Check again]  |
| old      <!> Unmounted, cleanup failed             fix-totals                      [Got it]  |
| nightly  <?> Mounts unknown - Busy          [3]                               [Check again]  |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | MountLine | components/projects/mount-lines.tsx:108 | One mount: its name, what needs a look, its Branch; Unmount and Discard show on hover or focus |
| [2] | `mountFacts` | components/projects/mount-lines.tsx:81 | The version it was mounted at (opens History), what is not saved with every count in full, path, Sandbox, machine, what it is mounted through, and why it was not unmounted |
| [3] | SandboxLine | components/projects/mount-lines.tsx:140 | A Sandbox that does not say what is mounted in it, and why; also one with an operation nobody knows the end of |

- Listing a project's Sandboxes asks none of them (`unread`). Each is then asked once what is mounted in it (`readMounts`, host/use-mounts.ts:241), and a Workspace for its changes where its row does not say that there are some. `No Workspaces mounted` shows only once every Sandbox said so itself.
- An answer counts only for the instance it was asked for: a Sandbox by project, name, time and run (`isSameSandbox`, data/workspaces.ts:26), a mount by its `workspaceRef`, or without one by handle, Branch, path and version (`workspaceKey`, data/workspaces.ts:19). A late one is dropped. A Sandbox that was closed, or whose name is another's by now, is `Not there any more`: its mounts leave, and Refresh lists the project anew.
- Something is not saved as soon as one count says so: files written to (`inodes`) or names that came, went or moved (`entries`). Nothing is, only when both are zero. What was not said is unknown.
- The version is the one it was mounted at, or saved last (`base`, else `baseLayer`): not the digest of its content, nor where its Branch is by now.

A mount with everything saved has no word. A word that finds no room goes under the name.

## States

- Reading: `Loading` until the Sandboxes are listed, then a line for each that did not answer yet. The list failed: `LoadError` with Retry; with lines shown it stands above them.
- A Sandbox's state is the one it gave when it was last asked, also when it does not tell its mounts (`Out of contact`), and Unknown when it did not answer: what the list recorded (`running`) is not shown for it. Until it answers, nothing is done to the mounts it told of before.
- What was refused or is unknown stays so, with the code and the reason, and the others show. It is asked again when the reader presses `Check again`, Retry or Refresh, or opens the tab again; the button that was pressed says `Reading...` meanwhile.

## Menus and dialogs

```text
+-[1] ConfirmActionDialog -------------------------------------------+
| Unmount Workspace edit?                                            |
| It has unsaved changes: LayerFS refuses to unmount it until they   |
| are saved.                                                         |
| desk:edit - device-flow - X:/                                      |
| (LoadError when it was refused, or its result is unknown)          |
|                                                [Cancel]  [Unmount] |
+--------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | EndMount, on ConfirmActionDialog | components/projects/end-mount.tsx:29 | What will happen, which mount it is, two ways out; Cancel has the focus. Disabled once that very mount is not listed any more |

- It is sent once, by `workspaceRef`. Without one the handle is sent, but never one with a drive letter or a backslash (`addressOf`, data/workspaces.ts:37): then nothing is offered and the facts say why.
- Refused, the mount stays as it was, with the reason. While nobody knows whether it was unmounted, only `Check again` is offered. Unmounted, it leaves, and only its own Sandbox is asked what is left.
- Not every failure is a refusal. `NotFound` and the like: it ended before, so it leaves. `WorkspaceUnmounted`: it is unmounted, and only the cleanup after that failed. The dialog then says so and only closes; the reason stays on the line until the reader has seen it (`Got it`), and nothing is asked or offered for that mount again, even while its Sandbox still lists it.
- Discard is red, and offered only for changes that are known to be there, where LayerFS can drop them (`canForce`, data/workspaces.ts:153: FUSE and NFS, not WinFsp, nor while an operation on its Sandbox has no known end).
