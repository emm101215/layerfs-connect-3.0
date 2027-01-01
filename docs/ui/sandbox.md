# Legacy Sandboxes / Storage / Worktree tab aliases (redirect to Workspaces)

Source: `src/renderer/src/components/projects/project-view.tsx`, `src/renderer/src/components/projects/workspaces-tab.tsx`     Opens from: legacy hash `#/projects/<key>/sandboxes` (or `worktree`, `worktrees`, `work`, `storage`) -> `workspaces`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Alias mapping view

```text
+-[1] Route tab resolver (project-view.tsx) -------------------------------------+
| input: "work" | "worktree" | "worktrees" | "sandboxes" | "storage"              |
| output: PROJECT_TABS id "workspaces" (see workspaces.md)                       |
+-------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Workspaces alias branch | components/projects/project-view.tsx:42 | Maps legacy sandbox/worktree/storage project tab ids to Workspaces |

## States

Same loading / empty / error / Dirty / Mount status states as Workspaces (`workspaces.md`). The separate top-level Sandbox / Workspace route is specified in `sandbox-workspace.md`.

## Menus and dialogs

Uses Workspaces Unmount / Discard `ConfirmActionDialog` flows; see `workspaces.md` Menus and dialogs.

## Notes

Project `Storage` tab id is no longer a Project tab; Store management lives on the top-level Storage route, while `#storage` under a project intentionally resolves to Workspaces for compatibility.
