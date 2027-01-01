# LayerFS Log

Source: `src/renderer/src/components/log/layerfs-log-page.tsx`, `src/renderer/src/components/log/log-toolbar.tsx`, `src/renderer/src/components/log/log-timeline.tsx`, `src/renderer/src/components/log/log-item.tsx`, `src/renderer/src/components/log/log-detail-panel.tsx`, `src/renderer/src/components/log/use-log-events.ts`, `src/renderer/src/components/log/log-model.ts`     Opens from: Sidebar LayerFS Log, `#/log`, or project context `#/log?project=<key>`; `focus=project:<key>` is also accepted
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Log workspace

```text
+-[1] PageHeader (size="lg", width="max-w-none") -------------------------------------------+
| LayerFS Log  (Project or All projects)  (Branch facts from loaded records, when present) |
| Records project activity, workspace operations, and version changes.                     |
+-------------------------------------------------------------------------------------------+
+-[2] Filter Card (Card size="sm", CardContent flex-wrap p-3) ------------------------------+
| [Search LayerFS Log____________] [v Project] [v Time range] [v Event type] [v Sort]       |
| [Reset filters, when changed] [Refresh]                                                   |
+-------------------------------------------------------------------------------------------+
| [3] Reconnecting | Stale + Retry | Partial Journal errors | Host read-limit Alert         |
+-[4] Operation timeline Card ---------------------------------------------------------------+
| CardTitle + filtered count Badge       CardAction: loaded count / Host total              |
| CardContent: LoadError | Loading | Empty | date-grouped operation timeline                |
| CardFooter-style CardContent: [Load more records] only when another limit read is allowed |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader and context Badges | components/log/layerfs-log-page.tsx:79 | Header title/description are at `:82-83`; active Project or All projects Badge is at `:86-88`; Branch Badges at `:89-98` summarize only Branches represented in loaded records, not an independently read current Branch |
| [2] | LogToolbar Card | components/log/log-toolbar.tsx:31 | Search Input (`:33-41`), Project Select (`:44-54`), time range (`:56-68`), event category (`:70-80`), newest/oldest sort (`:82-92`), conditional Reset (`:94-98`) and Refresh (`:99-102`, disabled while loading) |
| [3] | Standalone status surfaces | components/log/layerfs-log-page.tsx:115 | Reconnecting, stale-with-Retry and partial Journal banners are at `:115-117`; the explicit Host-limit Alert is at `:118-125`; all render outside the timeline Card |
| [4] | Operation timeline Card | components/log/layerfs-log-page.tsx:127 | Header/counts are at `:128-141`; hard error, loading, empty and timeline states are at `:143-171`; incremental-read Button is at `:173-179`; Sheet is mounted at `:184-192` |

Project context is resolved in `layerfs-log-page.tsx:35-48`: the explicit `project` prop takes
precedence over `focus=project:<key>`, and either locks the Project Select (`:108`,
`log-toolbar.tsx:44`). Without a locked context, Project options come from the real Project catalog
plus Project ids present in loaded Journal rows (`layerfs-log-page.tsx:52-60`). Changing the active
Project resets the Host read limit to 100 (`use-log-events.ts:14-17`).

The only event source is `host.journal({ project, limit })` (`use-log-events.ts:19-27`); there are no
mock rows or CLI-action rows. `journalToLogEvent` normalizes real Journal fields and categories
(`log-model.ts:18-87`). Project narrows the Host request and is also checked locally. Search covers
operation, description, Project, Session, Agent, Branch, Commit, Workspace, source, outcome, errors
and paths (`log-model.ts:95-123`). Time and category filters plus newest/oldest sorting operate on
the currently loaded array (`:116-130`); timed filters exclude records without a timestamp, and
undated records sort last.

## Timeline records

```text
+-[1] Local-date group ----------------------------------------------------------------------+
| Thursday, January 1, 2027                                                                  |
|   +-[2] LogItem main Button --------------------------------------------------------------+ |
|   | <type icon> (Event type) (OutcomeBadge + error code)                         2 h ago | |
|   | workspace.commit                                                               | |
|   | Recorded description or Session-journal fallback                               | |
|   +--------------------------------------------------------------------------------------+ |
|   | [3] [Project] [Session] Branch: feature [Commit] [Workspace]                   | |
+-------------------------------------------------------------------------------------------+
| ... more records; records with no timestamp use a Time not recorded group                  |
+-------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Date-grouped LogTimeline | components/log/log-timeline.tsx:17 | Groups the already filtered/sorted events by local calendar date (`:19-37`), renders an accessible labelled `ol` (`:40`) and `text-sm` date headings (`:41-44`); missing timestamps use `Time not recorded` (`:23-27`) |
| [2] | LogItem main Button | components/log/log-item.tsx:40 | Icon rail is at `:41-46`; the actual Button opens the detail Sheet (`:49-55`) and contains category, `OutcomeBadge`, relative/full time, operation title and description (`:56-70`) without nesting link Buttons |
| [3] | Record context and links | components/log/log-item.tsx:73 | Wrapping context row (`:73-74`) renders only recorded facts: Project/Session links (`:75-84`), Branch fact (`:85-89`), Commit link when Project exists (`:90-94`) and Workspace link when Project exists (`:95-99`); incomplete links fall back to plain mono text |

`LogItem` uses one icon mapping for Project, Session, Commit, Branch, Workspace, File, Sandbox,
Terminal, System and Other (`log-item.tsx:12-23`). A record click opens details; the separate context
Buttons navigate directly. Unknown or missing fields remain absent, plain text or dashes and are
never converted into confirmed success.

## States

- Initial loading and hard failure replace the timeline inside the Card: `LoadError` with Retry at
  `layerfs-log-page.tsx:143-144`, or `Loading` at `:145-146`.
- Empty content distinguishes local filter no-match from a Journal with no operations, with Reset
  only for the former (`layerfs-log-page.tsx:147-158`).
- Cached data plus a refresh error stays visible under a stale banner; reconnecting and partial
  Session-read errors use separate banners (`layerfs-log-page.tsx:115-117`).
- Successful reads poll every 10 seconds while visible (`use-log-events.ts:30`); Refresh rereads both
  Journal and Project catalog (`layerfs-log-page.tsx:111`).
- The first read requests 100 records and Load more increases the limit by 100, up to the Host cap of
  1000 (`use-log-events.ts:9-11`, `:33-37`). The cap Alert is shown when total proves records remain
  (`layerfs-log-page.tsx:118-125`).
- `OutcomeBadge` preserves the recorded outcome and error code (`log-item.tsx:61`); error/refusal
  detail uses an Alert with a non-success fallback message (`log-detail-panel.tsx:68-79`).

## Menus and dialogs

```text
+-[1] Log event Sheet (right, overflow-y-auto, sm:max-w-xl) --------------------------------+
| SheetHeader: (Event type) (OutcomeBadge)                                                    |
| SheetTitle: operation id     SheetDescription: recorded description or fallback             |
+---------------------------------------------------------------------------------------------+
| [2] Error/refusal Alert when applicable                                                     |
|     Event context: Timestamp, Project, Session, Branch, Commit, Workspace, Operation,       |
|     Agent, source, result, status and duration (flat inset dl)                              |
| [3] Recorded file paths: mono path + [Copy] per row, or no-paths note                       |
| [4] Related objects: [Project] [Session] [Commit] [Workspace] [Copy Commit ID]              |
|     aria-live copy result: success or explicit failure                                      |
| [5] [Raw event data (JSON) v] -> collapsible, allowlisted, scrollable mono JSON             |
+---------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | LogDetailPanel Sheet | components/log/log-detail-panel.tsx:53 | Controlled Sheet and scrolling `SheetContent` (`:53-55`), wrap-safe type/outcome row (`:56-60`), mono operation title and sans description (`:61-64`), body wrapper at `:67` |
| [2] | Error and Event context | components/log/log-detail-panel.tsx:68 | Error Alert is conditional at `:68-79`; flat `border-t` Event context section and responsive `bg-muted/30` Fact grid are at `:81-97`; missing values render as dashes in `Fact` (`:154-159`) |
| [3] | Recorded file paths | components/log/log-detail-panel.tsx:99 | Scrollable path list (`:101-111`) gives every path an accessible copy Button (`:104-108`); no-paths explanation is at `:112` |
| [4] | Related objects and copy state | components/log/log-detail-panel.tsx:115 | Navigation/copy actions are conditional on recorded ids (`:117-123`); navigation closes the Sheet first (`:47-50`), Clipboard success/failure is explicit (`:38-45`) and announced with distinct icons (`:124-131`) |
| [5] | Safe raw JSON Collapsible | components/log/log-detail-panel.tsx:134 | Collapsible trigger/content are at `:135-145`; the `pre` serializes `event.raw` only (`:31`, `:143`), while `log-model.ts:32-63` constructs that object from an explicit Journal-field allowlist instead of serializing arbitrary operation arguments |

Toolbar dropdowns use the existing shadcn Select primitives (`log-toolbar.tsx:44-92`); there is no
page-specific context menu. The detail Sheet is the only overlay. Its raw JSON never requests or
includes `full_arguments`, and copy failures are not presented as successful copies.

## Notes

- Incremental loading is not cursor pagination: each Load more rereads the Journal with a larger
  numeric limit; records beyond the Host cap remain explicitly unloaded.
- Local search, time, category and sort controls refine only records already loaded; only Project
  changes the Host Journal query.
- The page displays saved Session-journal facts only, with no fabricated execution, mount state or
  raw backend argument payload.
