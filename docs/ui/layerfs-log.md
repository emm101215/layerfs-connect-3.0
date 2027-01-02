# LayerFS Log

Source: `src/renderer/src/components/log/layerfs-log-page.tsx`, `src/renderer/src/components/activity/activity-log.tsx`, `src/renderer/src/data/log-record.ts`, `src/renderer/src/data/project-choices.ts`, `src/renderer/src/components/shared/view-menu.tsx`, `src/renderer/src/components/shared/copy-button.tsx`, `src/renderer/src/host/use-log.ts`     Opens from: sidebar LayerFS Log (`#/log`); a project's menu (`#/log?project=<key>`, also `focus=project:<key>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Log

```text
+-[1] PageHeader ------------------------------------------------------------------------------+
| LayerFS Log  atlas-web  500 of 1203 read              [Search records________]  [2] <filter> |
+-[3] ActivityLog, exact ----------------------------------------------------------------------+
| Today       10:53:07  workspace.commit  src/session.ts           feature-login  Rework login |
|             10:13:41  branch.publish  <x> Failed Conflict        fix-orders     Fix orders   |
|             [4]       Conflict The Branch moved while this was running                        |
|                       Session    Fix orders              Operation     Publish Branch        |
|                       Type       Branch                  Time          1/2/2027, 10:13:41 AM |
|                       Workspace  orders                  Operation ID  op-77                 |
|                       [5] > Raw record                                                       |
| Yesterday   23:33:20  workspace.mount                            device-flow    Rework login |
+-[6] LogEnd ----------------------------------------------------------------------------------+
| 500 of 1203 read   [Earlier entries]                                                         |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader, SearchField, LogCount | components/log/layerfs-log-page.tsx:91 | The project it is narrowed to, which opens that project, and how much was read, unless that is plainly all |
| [2] | ViewMenu | components/log/layerfs-log-page.tsx:111 | Project, Time, Type and Order, each in its own submenu, Clear filters and Refresh; the icon takes the accent while something is chosen |
| [3] | ActivityLog | components/log/layerfs-log-page.tsx:145 | The lines of Activity (`cli-activity.md`), `exact`: the name LayerFS recorded, the second, and the code of what went wrong |
| [4] | Recorded | components/activity/activity-log.tsx:136 | All that the record says, opened under the line. Session, project, Commit and Workspace lead there; a Commit id and each path can be copied |
| [5] | RawRecord | components/activity/activity-log.tsx:178 | The record as JSON, opened in place, and copied as a whole |
| [6] | LogEnd | components/activity/log-state.tsx:41 | The way to what came before; over the list when the oldest come first |

- It is the Sessions' operation journal, which Activity shows in plain words next to the LayerFS CLI calls. Here it is shown as it was recorded.
- What it is narrowed to: the project is part of the address; the Host picks project and type, this page the time, the search and the order.
- Types are the Host's (`file`, `branch`, `commit`, `workspace`, `sandbox`, `project`, `other`). Session, Terminal and System are told apart here by how an operation's name begins (`kindOf`, data/log-record.ts:21), and asked for as `other`.
- The raw record is made of its own fields and no others (`recordOf`, data/log-record.ts:57): arguments, and whatever else a Host may add, stay out.
- A project goes by its name, with its Store only where two have the same name (`projectChoices`, data/project-choices.ts:10). Those with records here that were deleted since can be chosen too.

## States

- Reading: `Loading`. While something else is asked for, what was read before is looked through for it, so the page does not go blank in between. Failed: `LoadError` with Retry; failed with a log shown: `AsyncBanner kind="stale"`. Some journals unreadable: `kind="partial"`.
- Nothing recorded: `Empty`, with a way to all projects while it is narrowed to one. Nothing matches: `Empty` with Clear filters. Nothing matches so far and there is more to read: `None in what was read so far`, over the way on.
- A time span is whole as soon as something from before it was read (`reachesBack`, data/log-record.ts:36); then nothing says that there is more.
- It is looked at every 10 seconds. Reading on, and a log that changed further down, are as on the Session page (`session.md`).
- Filters, search, scroll position and opened lines are kept when the reader comes back, and so is the project.

## Menus and dialogs

```text
+-[1] Filters and order ------+  +-[2] submenu ------+
| Project      atlas-web   >  |  | All types         |
| Time         All time    >  |  | Project           |
| Type         Commit      >  |  | Session           |
| Order        Newest first > |  | (o) Commit        |
| x Clear filters             |  | ...               |
| <refresh> Refresh           |  +-------------------+
+-----------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ViewMenu | components/shared/view-menu.tsx:40 | What is chosen stands beside each name; Clear filters is there while there is something to clear, and leaves the project |
| [2] | DropdownMenuSub | components/shared/view-menu.tsx:55 | One choice; a long list scrolls |

There is no detail Sheet: a line opens in place.

## Notes

- Sources: `GET /api/sessions/journal` (500 at a time, on with `after`), and `GET /api/sessions` for which Sessions were imported. `test/layerfs-log.test.mjs` covers `data/log-record.ts`.
