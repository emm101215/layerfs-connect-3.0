# UI specs

One file per maintained surface. Each spec uses ASCII diagrams with numbered regions, a legend per
diagram, and as little prose as possible. Update a page's file in the same change as its code.
The LayerFS model the pages show (Stores, Sandboxes, Workspaces, and machine names as plain facts) is
drawn in [../layerfs-model.md](../layerfs-model.md).

## Index

| File | Surface |
|---|---|
| [shell.md](shell.md) | App shell, sidebar (6 nav items, Recent projects, no footer/dots, Ctrl+B/Cmd+B, compact overlay), window bar and global dialogs |
| [projects.md](projects.md) | Projects list (11 columns, Sessions count, plain Machine cell), search/status/group/sort, New project Dialog, Delete project AlertDialog |
| [project.md](project.md) | Project page: header context facts, tab order (Files, History, Trajectory, Workspaces, Activity), Files tab, More actions menu |
| [project-history.md](project-history.md) | Project History: toolbar, Branches, Lineage graph keyboard model, Commit detail and diff Sheet |
| [trajectory.md](trajectory.md) | Project Trajectory: filters, 14 visible columns plus Expand, five attribution kinds, banners, evidence expansion, Import session Dialog |
| [workspaces.md](workspaces.md) | Project Workspaces: 10 spec columns plus Actions, Mount/Dirty states, Unmount and Discard confirmations |
| [storage.md](storage.md) | Storage board (Stores only; no Backups/Buckets), Store card, JobsChip and JobPanel semantics, Store page, menus and dialogs |
| [cli-activity.md](cli-activity.md) | Activity page (journal and CLI sources), 10 columns, outcome/attribution badges, row Sheet |
| [layerfs-log.md](layerfs-log.md) | LayerFS Log: searchable operation timeline, filters, incremental reads and event detail Sheet |
| [sandbox-workspace.md](sandbox-workspace.md) | Sandbox / Workspace: authoritative mount details, safe unmount and terminal adapter shell |
| [settings.md](settings.md) | Settings page General card only: language switch and LayerFS runtime facts (no model/agent/extension sections, no SettingsDialog) |
| [session.md](session.md) | Read-only Session detail: summary, adjacent Commits and attribution, metric rules, recovery/persistence, Recent activity, Commit Sheet |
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
- ( Chip ) is a chip / pill; Status chips use icon + text Badges without colored LED dots.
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
`src/renderer/src/` (for example `components/projects/projects-home.tsx:223`) and point at the real
component, JSX element, or CSS rule that renders that region. Aliases-only notes files
(`project-live.md`, `sandbox.md`) follow the same source/legend convention with compatibility notes.

Diagrams use illustrative names; the application displays only actual host data and never hardcoded
sample rows in product code. Paths starting with `src/` in the Source header are relative to the
repository root.
