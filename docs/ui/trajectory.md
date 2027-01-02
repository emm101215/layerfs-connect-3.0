# Project Trajectory tab

Source: `src/renderer/src/components/projects/trajectory-tab.tsx`, `src/renderer/src/components/activity/activity-log.tsx`, `src/renderer/src/components/sessions/import-session-dialog.tsx`     Opens from: Project page Trajectory tab (`#/projects/<key>/trajectory/<branch>`) or the `live` / `chats` / `sessions` / `runs` slugs
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Sessions, step by step

```text
+-[1] Toolbar ---------------------------------------------------------------------------------+
| [Search trajectory_____]  <filter>  300 of 1203 read                     <i> Import session  |
+-[2] ActivityLog -----------------------------------------------------------------------------+
| Rework login        now          Save version  src/session.ts                 feature-login  |
|                     2 h ago      Mount Workspace                                             |
|                     6 h ago      Run command                                                 |
| Fix order totals    40 min ago   Write files  src/session.ts                  fix-orders     |
|                     3 h ago      Run command  <?> Unknown result                             |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | SearchField, ViewMenu, Import session | components/projects/trajectory-tab.tsx:75 | Caller, Operation kind, Outcome and Refresh in one menu; beside it how much of the log is read, unless that is all of it |
| [2] | ActivityLog | components/projects/trajectory-tab.tsx:114 | One group per Session (`bySession`, data/activity.ts:62), the one with the newest step first; its title stays beside its lines and opens the Session |

- The lines are Activity's (see `cli-activity.md`): they open in place to the version, its attribution, the turn, the tool call and the files. The project and the Session are left out, and a Branch is named only where it changes.
- Steps without a Session stand under `No Session`.

## States

- Reading: `Loading`. Failed: `LoadError` with Retry; with steps shown: `AsyncBanner kind="stale"`. Some journals unreadable: `kind="partial"`.
- No steps: `Empty`. Nothing matches: `Empty` with Clear filters.
- It is looked at every 8 seconds for what is new, which goes on top of what was read. Reading on goes by 300 steps, with the filters as they are; a log that changed, and a Host without a place to read on from, are as on the Session page (`session.md`).
- The search goes through what was read, and says so: `300 of 1203 searched`. The filters go to the Host and cover all of it.

## Menus and dialogs

```text
+-[1] ImportSessionDialog -----------------------------+
| Import session                                   [x] |
| Rework login                                  [Open] |
| session/sess-00                                      |
| Move the cart totals to the server          [Import] |
| session/sess-7f                                      |
| Try the new router                          (Import) |
| Its records end in the middle of a turn              |
+------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | ImportSessionDialog | components/sessions/import-session-dialog.tsx:19 | Saved Sessions in the project's Store (`GET /api/sessions/portable`); one already here opens, a broken one says why it cannot be imported |

## Notes

- Importing (`POST /api/sessions/import`) opens the read-only Session page. No agent is started or resumed.
