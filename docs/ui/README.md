# UI specs

One file per maintained surface. Each spec uses ASCII diagrams with numbered regions, a legend per
diagram, and as little prose as possible. Update a page's file in the same change as its code.
The LayerFS model the pages show (Stores, Sandboxes, Workspaces, and machine names as plain facts) is
drawn in [../layerfs-model.md](../layerfs-model.md).

## Index

| File | Surface |
|---|---|
| [shell.md](shell.md) | App shell: icon rail, open sidebar with recent projects, compact overlay, window bar, first use, a Host that is away, and how pages change |
| [projects.md](projects.md) | Projects as stacks or a list, filter / group / sort menu, New project and Delete project dialogs |
| [project.md](project.md) | Project page: one-row header, facts, tab order (History, Files, Trajectory, Workspaces, Activity), Files tab |
| [project-history.md](project-history.md) | Project History: Branch pills, the open stack, version summary, draggable timeline, details Sheet |
| [trajectory.md](trajectory.md) | Project Trajectory: what each Session did, step by step; Import session dialog |
| [workspaces.md](workspaces.md) | Project Workspaces: one line each, Unmount and Discard confirmations |
| [storage.md](storage.md) | Storage: one stack with a plate per Store; a Store's page with a plate per project; transfers, doctor, menus and dialogs |
| [cli-activity.md](cli-activity.md) | Activity: a log by day from the Session journals or the LayerFS CLI calls; lines open in place |
| [layerfs-log.md](layerfs-log.md) | LayerFS Log: the Session journals as they were recorded, narrowed by project, time and type; the record itself inside each line |
| [sandbox-workspace.md](sandbox-workspace.md) | Sandbox / Workspace: what is mounted for a project, and beside it the terminal of the chosen mount |
| [settings.md](settings.md) | Settings: language and LayerFS runtime facts |
| [session.md](session.md) | Read-only Session page: its versions with their attribution, then what it did by day |
| [project-live.md](project-live.md) | Compatibility alias note: legacy live / chats / sessions / runs project slugs map to Trajectory (see trajectory.md) |
| [sandbox.md](sandbox.md) | Compatibility alias note: legacy sandboxes / worktree / work / worktrees / storage project slugs map to Workspaces (see workspaces.md) |

Retired specs `chat.md`, `chat-history.md` and `presets.md` were deleted with the coding agent Chat,
legacy desktop History reference and demo preset runner. The coding agent harness (Chat page,
composer, Pi runtime, model/agent/extension settings sections) and Machine, Backup/Restore and
Bucket entry points are intentionally removed per user directives and have no UI specs or routes.

## Conventions

Plain ASCII only. Diagram lines at most 100 characters (legend tables may run longer). Diagrams
sit in four-backtick or three-backtick `text` fenced blocks (use ```text ... ```). One diagram
per text block; each diagram is followed immediately by its own legend table (one blank line
between closing fence and table header).

```text
+-[1] Region name -------------------+   a numbered region; the legend under the diagram names it
| ...                                |
+------------------------------------+
```

Legend table format (immediately below the closing fence, separated by one blank line):

```text
| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Region component | components/app-sidebar.tsx:60 | What the region shows or does |
```

Legend tokens in diagrams:
- [Button] is a button label; [Primary]* marks the primary button.
- [v Label] is a select / dropdown; [...] is a more menu.
- ( Name ) is a pill, (|Name|) the chosen one; <!> or <x> before words is a status: an icon and a word, never a pill or a colored dot.
- (o) / ( ) are radio on / off; [x] / [ ] are checkbox on / off (use (x) or [x] carefully; [1] is a region number).
- ____________ is a text input; [<] [>] are back / chevron.
- ###....... is a bar or meter; |Tab| Tab is tabs (|Tab| selected).
- <icon> is an icon; x at a corner is a close control; ... is more rows of the same kind.

UI text keeps its words; its typography is written in ASCII: ` - ` (space-hyphen-space) for the middle dot
(U+00B7), `...` for ellipsis (U+2026), `--` for em dash (U+2014), straight quotes for curly quotes,
`Cmd` / `Opt` / `Ctrl` for Command / Option / Control symbols (U+2318, U+2325, U+2303), and `->` for
the right arrow (U+2192). Never paste non-ASCII glyphs into diagrams or prose in these files.

Each maintained file follows this section order:

```text
# <Surface>
Source: <files>     Opens from: <how the user gets here>   (one line, Source then Opens from)
Legend file paths are relative to src/renderer/src/.

## <View>                 one or more view sections; each has a diagram and its legend table
## States                loading / empty / error / offline / stale / partial / unknown notes
## Menus and dialogs     a diagram per menu or dialog, each with its own legend table
## Notes                 at most a few lines (max 4 non-empty lines)
```

Note: inside the two format examples above, bracketed tokens like `[n]` or `[Surface]` are schema
placeholders. Numbered region markers in real diagrams are written `[1]`, `[2]`, ... and appear in
both the diagram and the legend rows (`| [1] | ... |`). Legend `file:line` paths are relative to
`src/renderer/src/` (for example `components/projects/projects-home.tsx:146`) and point at the real
component, JSX element, or CSS rule that renders that region. Aliases-only notes files
(`project-live.md`, `sandbox.md`) follow the same source/legend convention with compatibility notes.

Diagrams use illustrative names; the application displays only actual host data and never hardcoded
sample rows in product code. Paths starting with `src/` in the Source header are relative to the
repository root.
