# Projects

Source: `src/renderer/src/components/projects/projects-home.tsx`, `src/renderer/src/components/projects/home/project-stacks.tsx`, `src/renderer/src/components/projects/home/project-list.tsx`, `src/renderer/src/components/projects/new-project-dialog.tsx`, `src/renderer/src/components/projects/delete-project-dialog.tsx`     Opens from: sidebar Projects or `#/projects`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Stacks

```text
+-[1] PageHeader ------------------------------------------------------------------------------+
| Projects            [Search projects____] <filter> (|Stacks|List|)  [+ New project]*         |
+-[2] ProjectStacks ---------------------------------------------------------------------------+
|   /ACCENT\  --- Update lockfile                                                              |
|   /plate \  --- Tidy imports                  /plate\      /plate\      /plate\              |
|   /plate \  --- Split router from shell       |=====|      |=====|      |=====|              |
|   |======|                                    |=====|      |=====|                           |
|   atlas-web                                 ledger-core  orbit-docs   pixel-forge            |
|   42 versions                               28 versions  17 versions  50+ versions           |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader, search, view menu and view switch | components/projects/projects-home.tsx:149 | `ViewMenu` (components/shared/view-menu.tsx:40) holds Filter, Group and Sort as submenus, and Refresh; the view is kept in `connect.projects.view` |
| [2] | ProjectStacks | components/projects/home/project-stacks.tsx:92 | One stack per project; clicking it opens History; Delete appears on hover or focus |

- A plate is one saved version on the project's Branch. The tallest stack has 16 plates and the others follow by `platesFor` (data/strata.ts:106); the count under a stack is the real one, with `+` when LayerFS has more pages.
- The first project's stack is open until another is pointed at or focused. An open stack names its eight newest versions, to the left when there is no room on the right, and the neighbor under the names steps out of sight.
- A project that needs a word (Store down, Busy, Refused, Unknown, Unavailable) shows it in place of the count (`ProjectRowStatus`, components/projects/home/project-list.tsx:30).
- When the list is filtered, sorted or added to, each stack travels to its new place (`useFlip`, components/motion/flip.ts:41).

## List

```text
+-[1] ProjectList -----------------------------------------------------------------------------+
| atlas-web    <delete>     Update lockfile                             studio     4 min ago   |
| ledger-core               Split router from shell                     studio    26 min ago   |
| north-cdn                 <x> Store down                              archive   29 days ago  |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ProjectList | components/projects/home/project-list.tsx:52 | One line per project: name, its newest version or what keeps it from being ready, Store, last activity. Pressing a line opens the project |

Grouped, each Store or machine is a heading beside its lines, or over its shelf of stacks.

## States

- Reading: `Skeleton` rows. Failed with nothing cached: `LoadError` with the original code and Retry. Failed with a list: `AsyncBanner kind="stale"`.
- A project that could not be read says so on its own stack or line; the reason is in the word's tooltip. Its stack stays as it was last read, also while its Store is busy.
- Versions are read only for projects where something was saved since (`readDetail`, host/use-project-details.ts:68). Where LayerFS refused them, `AsyncBanner kind="partial"` names the projects and why; Retry and Refresh ask again, the poll does not.
- No projects: `Empty` with Create project. Nothing matches: `Empty` with Clear search.
- Search, filters, scroll position and what was read are kept when the reader comes back.

## Menus and dialogs

```text
+-[1] NewProjectDialog -------------------------------------------------------+
| New project                                                            [x] |
| Project name  [my-project______]   (the rule shows when a name breaks it)  |
| Start with    (|Empty project|) ( Import folder )                          |
| [2] Store     [v studio]   StartFirst when the chosen Store is down        |
| [3] failure or poll error          [Cancel] [Create project]*              |
+----------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | NewProjectDialog | components/projects/new-project-dialog.tsx:62 | Name, source and Store in one scrolling body; its description is for screen readers |
| [2] | StoreField, StartFirst | components/projects/new-project-dialog.tsx:354 | Each Store with its size, or a new SQLite Store named here; a `Notice` with Retry when Storage cannot be read |
| [3] | Footer | components/projects/new-project-dialog.tsx:317 | Outside the scrolling body, with creation errors above the buttons |

Create is disabled until the name is valid and a Store is chosen.

```text
+-[1] DeleteProjectDialog -------------------------------------------+
| Delete atlas-web?                                                  |
| The project and its history go from the Store studio for good.     |
| Its Sandbox web-dev closes first.                                  |
| (LoadError when it was refused, or its result is unknown)          |
|              [Cancel]  [Force close and delete]  [Delete project]  |
+--------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | DeleteProjectDialog | components/projects/delete-project-dialog.tsx:18 | On `ConfirmActionDialog`; waits until the project's Sandboxes are listed, and says so when they could not be. It closes them first; forcing that is offered only after it was refused, and where LayerFS can (see `workspaces.md`) |

It cannot be closed while deleting. Closing returns the focus to what opened it, or to the page when that is gone with the project. Both dialogs are mounted once in `App.tsx`.

## Notes

- PageHeader and body share the workspace gutters `px-8 @min-[56rem]/workspace:px-12`.
