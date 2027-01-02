# Activity

Source: `src/renderer/src/components/activity/activity-page.tsx`, `src/renderer/src/components/activity/activity-log.tsx`, `src/renderer/src/components/activity/log-state.tsx`, `src/renderer/src/components/activity/read.ts`, `src/renderer/src/data/log.ts`, `src/renderer/src/host/use-log.ts`, `src/renderer/src/data/activity.ts`, `src/renderer/src/data/operations.ts`     Opens from: sidebar Activity (`#/activity`); a project's Activity tab (`embedded`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Log

```text
+-[1] PageHeader ------------------------------------------------------------------------------+
| Activity  500 of 1203 read                            [Search activity_______]  [2] <filter> |
+-[3] ActivityLog -----------------------------------------------------------------------------+
| Today       10:53  Save version  src/session.ts        atlas-web feature-login  Rework login |
|             10:13  Run command  <?> Unknown result     atlas-web fix-orders     Fix orders   |
|             [4]    Commit     0dcdbd8a                 Session   Fix orders                  |
|                    Operation  workspace.exec           Duration  1.2 s                       |
| Yesterday   23:33  Mount Workspace                     atlas-web device-flow    Rework login |
+-[5] LogEnd ----------------------------------------------------------------------------------+
| 500 of 1203 read   [Earlier entries]                                                         |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader, SearchField | components/activity/activity-page.tsx:148 | The search field matches everything recorded about an entry, shown or not, in what was read; the count then says `searched`. Without a search it says how much is read, unless that is plainly all of it |
| [2] | ViewMenu | components/activity/activity-page.tsx:100 | Source, Caller (CLI calls only), Outcome and Refresh, each choice in its own submenu; the icon takes the accent while something is narrowed |
| [3] | ActivityLog | components/activity/activity-log.tsx:45 | One line per operation under its local day; the day stays beside its lines while they scroll |
| [4] | Recorded | components/activity/activity-log.tsx:136 | The rest of what was recorded, opened under the line; a fact with nothing to say is left out |
| [5] | LogEnd | components/activity/log-state.tsx:41 | The way to what came before; gone once all is read |

- A line says when, what in plain words (`operationWords`, data/operations.ts:25), the first changed file and how many more, where, and in which Session. A name LayerFS recorded that is not in the list is shown as recorded.
- The outcome is said only when it is not a plain success: Failed, Refused, Running, Unavailable, Unknown.
- The Session opens its page; the Commit opens History on that version; the Workspace, its terminal (`sandbox-workspace.md`), where one project is named.
- `LayerFS Log` shows the same journal as it was recorded (`exact`, `layerfs-log.md`).
- As a project's tab the header and the project's name are left out.

## States

- Reading: `Loading`. Failed: `LoadError` with Retry; failed with a log shown: `AsyncBanner kind="stale"`. Some journals unreadable: `kind="partial"`.
- Nothing recorded: `Empty`, with a way to the CLI calls. Nothing matches: `Empty` with Clear filters.
- CLI calls come by the actions that made them, 40 at a time (`ACTIONS`, components/activity/read.ts:198), each with its calls to their end. How many there are is not known: the header says how far back it goes. A project's are picked from among all actions, up to 500 for each press (`LOOKS`, components/activity/read.ts:201). An action whose calls were counted but not returned is Unknown.
- The log is looked at every 10 seconds (one request, as calls of actions that ended are kept). What is new goes on top of what was read, and only lines that changed are drawn again. Reading on, and a log that changed further down, are as on the Session page (`session.md`).
- Search, filters, scroll position and opened lines are kept when the reader comes back.

## Menus and dialogs

None besides the filter menu. There is no detail Sheet: a line opens in place.

## Notes

- Sources: `GET /api/sessions/journal` (500 at a time, on with `after`) and the read-only `GET /api/cli-activity` (on with `before`, an action's calls with `after`). Arguments are shown as the Host redacted them.
- Attribution is one of five kinds and stands in the opened line; `Unknown` is never shown as `Direct`. That a Session was imported an older Host says only in the list of Sessions, so that is read too (`useImportedSessions`, host/use-session-records.ts:38).
