# Session

Source: `src/renderer/src/components/sessions/session-page.tsx`, `src/renderer/src/components/sessions/session-versions.ts`, `src/renderer/src/components/sessions/session-metrics.ts`, `src/renderer/src/components/activity/activity-log.tsx`, `src/renderer/src/components/activity/log-state.tsx`, `src/renderer/src/components/shared/attribution-utils.ts`, `src/renderer/src/data/log.ts`, `src/renderer/src/data/session-keeping.ts`     Opens from: a Session's name in Activity, Trajectory or History (`#/sessions/<id>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## A recorded Session

```text
+-[1] PageHeader (size="md") ------------------------------------------------------------------+
| < Activity   Rework login  atlas-web  feature-login  500 of 1203 read            <i>  [...]  |
+-[2] Notices ---------------------------------------------------------------------------------+
| <!> Ownership conflict                                                                       |
+-[3] Versions --------------------------------------------------------------------------------+
| Versions    0dcdbd8a                                       <v> Direct              6 h ago   |
|             12ab34cd  Referenced                           <?> Unknown             9 h ago   |
+-[4] ActivityLog -----------------------------------------------------------------------------+
| Today       10:53  Save version  src/session.ts                                              |
|             08:13  Mount Workspace                                                           |
+-[5] LogEnd ----------------------------------------------------------------------------------+
| 500 of 1203 read   [Earlier entries]                                                         |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader | components/sessions/session-page.tsx:136 | Title, project and Branch; a word only while it runs or when it ended in an error; how much of its log is read, unless that is plainly all of it. `i` holds agent, started, ended, turns, tool calls, Workspace, how its record is kept, and its id (components/sessions/session-page.tsx:369) |
| [2] | Notices | components/sessions/session-page.tsx:401 | Only what went wrong: recovery required, a Session or Workspace error, failed steps, a record that was not kept |
| [3] | VersionLine | components/sessions/session-page.tsx:281 | A version it is linked to, and how; opens to the Commit's facts, its attribution and evidence, and its diff |
| [4] | ActivityLog | components/sessions/session-page.tsx:226 | What it did by day, from its operation journal, or from its trace when it has none |
| [5] | LogEnd | components/activity/log-state.tsx:41 | The way to what came before, 500 operations or 300 steps at a time; gone once all is read |

- A link that is not plainly `made here` says what it is: Referenced, Reported link or Workspace head (`RELATION`, components/sessions/session-page.tsx:266). That comes from the version catalog, which is asked about the 40 newest versions (`LOOKED_UP`, components/sessions/session-versions.ts:44); of the others nothing is said.
- Its attribution is one of five kinds, by icon and word: Direct, Reconciled, Imported, Manual, Unknown. Only Direct takes the accent.
- Session, Activity and History get the kind from one place (`attributionOf`, components/shared/attribution-utils.ts:55). The Host's own `attributionType` stands, also when it is `unknown`; its `source`, `evidence` and `original` are said in words. Where a Host leaves it out, what it recorded decides by the shared rules (`classifyAttribution`). A record that was only inherited is Unknown, and nothing missing of a call is filled in from the page.
- The versions are those of the entries that were read: reading on brings the earlier ones.
- Turns and tool calls come from `sessionMetrics` (components/sessions/session-metrics.ts:16), which counts what was recorded and does not guess.

## States

- Reading: the title the reader pressed, then `Loading`. Failed: `LoadError` with Retry; with a record shown: `AsyncBanner kind="stale"`.
- Trace, journal or persistence unreadable: `AsyncBanner kind="partial"` naming which. A Session that is running, or being saved, is read again every 5 seconds.
- Reading on (`Logs`, data/log.ts:106): the same question with the place as the Host gave it, one page for each press. The button says `Reading...` in its place, and what is on screen stays where it is. Nothing is missing and nothing comes twice: entries go by their id, and the numbers have to add up.
- When the log changed meanwhile (`409 StaleCursor`, or numbers that do not add up): `The log has changed` over it and at its end. What was read stays, and nothing is asked for until `Read it again`, which reads as many pages as before.
- A Host that gives no place to read on from: the count, and at the end that there are earlier ones.
- Without the LayerFS CLI all of this can still be read; only a version's diff cannot.
- Nothing recorded: `Empty`.

## Menus and dialogs

```text
+-[1] More actions ---------------+
| (Save now)                      |
| (Reconcile)                     |
| [2] This is an imported copy,   |
|     which can only be read here.|
|                                 |
| Refresh                         |
+---------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | SessionMenu | components/sessions/session-page.tsx:328 | Save and Reconcile keep the record on a Session Branch, each sent once for a press; the icon turns while it is under way. Refresh is always there |
| [2] | The reason | data/session-keeping.ts:28 | Both are off for a copy (`readOnly`, or `imported` on an older Host), another owner (`conflict`), a Session without a project, no LayerFS CLI, a Host that is away, and while it is being saved. After `save-unknown` only Reconcile is on |

- A save with no known result is never sent again by a press on Retry: the notice `Save result unknown` has Reconcile.

## Notes

- The only actions there are: `save` and `reconcile` (`KeepAction`, host/client.ts:344). Ownership is never taken over from here.
- Read-only: no Continue, Stop or Open in chat. `recovery.canContinue` is always `false`.
- The sidebar stays on the section the Session was opened from.
