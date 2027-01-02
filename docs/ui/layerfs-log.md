# LayerFS Log
Source: `src/renderer/src/components/log/layerfs-log-page.tsx`, `src/renderer/src/components/log/log-toolbar.tsx`, `src/renderer/src/components/log/log-timeline.tsx`, `src/renderer/src/components/log/log-item.tsx`, `src/renderer/src/components/log/log-detail-panel.tsx`, `src/renderer/src/components/log/use-log-events.ts`, `src/renderer/src/components/log/log-model.ts`     Opens from: Sidebar LayerFS Log, `#/log`, or project context `#/log?project=<key>`; `focus=project:<key>` is also accepted
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Log workspace

```text
+-[1] Fixed PageHeader (size="lg", width="max-w-none", non-sticky, shrink-0) -------------------+
| LayerFS Log  (Project or All projects)  (recorded Branch Badge when activeProject)            |
| Records project activity, workspace operations, and version changes.                          |
+-----------------------------------------------------------------------------------------------+
| Inner page scroller (min-h-0 flex-1 overflow-y-auto; outer shell overflow-hidden)             |
| +-[2] Grouped status stack (only when hasBanners) ------------------------------------------+ |
| | Reconnecting | Stale + [Retry] | Partial Journal errors | Host read-limit Alert          | |
| +-------------------------------------------------------------------------------------------+ |
| +-[3] Single Operation timeline Card (gap-0 py-0) -----------------------------------------+ |
| | CardHeader (border-b): <ScrollText> Operation timeline (count)  {loaded} of {total}        | |
| | [4] LogToolbar (role="search", inside CardHeader, not a separate Card)                    | |
| |   Row 1: [Search LayerFS Log____________]             [Reset filters] [Refresh]           | |
| |   Row 2: [v Project] [v Time range] [v Event type] [v Sort]  (h-8 Select triggers)        | |
| | [5] CardContent: LogTimeline in p-0 list | LoadError | Loading | Empty (p-4)              | |
| | Footer strip (border-t bg-muted/20): [Load more records] only when hasMore                | |
| +-------------------------------------------------------------------------------------------+ |
+-----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Non-sticky PageHeader outside scroller | components/log/layerfs-log-page.tsx:83 | `shrink-0` outer `overflow-hidden` shell is at `:82` and PageHeader at `:83-106` with no `sticky` prop; title/description at `:87-88`; Project/All projects outline Badge at `:91-93`; single or multi Branch Badges at `:94-103` summarize Branches represented in loaded records for `activeProject`, not an independent Branch read |
| [2] | Grouped standalone status surfaces | components/log/layerfs-log-page.tsx:110 | `hasBanners` gate (`:76-79`) wraps Reconnecting (`:112`), stale-with-Retry (`:113`), partial Journal errors (`:114`) and Host read-limit Alert (`:115-122`) in one `gap-2` stack above the timeline Card |
| [3] | Single Operation timeline Card | components/log/layerfs-log-page.tsx:126 | `Card` (`:126`) and `CardHeader` (`:127-149`) hold the title, filtered count Badge, loaded/total counter (`:128-139`) and embedded toolbar (`:140-148`); `LoadError`, `Loading` and `Empty` `CardContent` branches are at `:151-167`, populated `CardContent className="p-0"` at `:169-178`, and the `border-t bg-muted/20` Load more strip at `:181-187` |
| [4] | Embedded two-row LogToolbar | components/log/log-toolbar.tsx:30 | `role="search"` flex column (`:30`) without its own Card: row 1 (`:31-53`) is the `h-8` Search Input (`:32-41`) plus right-aligned `h-8` Reset (`:43-47`, only when `filtered` at `:23-27`) and Refresh (`:48-51`, disabled while loading); row 2 (`:55-105`) has four wrapping `h-8` Selects for Project (`:56-66`, `disabled={projectLocked}` at `:56`), time (`:68-80`), category (`:82-92`) and sort (`:94-104`) |
| [5] | Flat timeline content region | components/log/layerfs-log-page.tsx:169 | Populated state renders `<LogTimeline>` directly inside `CardContent className="p-0"` (`:169-178`) with no inner padding card or nested Card; detail `Sheet` is mounted outside the scroll container at `:192-200` |

The outer shell (`layerfs-log-page.tsx:82`) stays `overflow-hidden` inside `<main>`; only the inner
`div` at `layerfs-log-page.tsx:108` scrolls. `PageHeader` sits outside that scroller (non-sticky and
`shrink-0`), so scrolling records never slide beneath the title. The inner content wrapper (`:109`)
and PageHeader inner row (`components/motion/page-header.tsx:76`) share `px-6` and
`@min-[56rem]/workspace:px-8` gutters at full width (`width="max-w-none"`).

Project context is resolved at `layerfs-log-page.tsx:35-36`: explicit `project` prop wins over
`focus=project:<key>` (`log-model.ts:133-136`). Changing `contextProject` syncs the Project filter and
closes any open detail Sheet (`layerfs-log-page.tsx:41-45`) and resets the Host read limit to 100
(`use-log-events.ts:17`). A locked context disables the Project Select and removes `All projects`
(`log-toolbar.tsx:56-63`); unlocked options merge real Project catalog labels with Project ids found
in loaded rows (`layerfs-log-page.tsx:52-60`).

The only event source is `host.journal({ project, limit })` (`use-log-events.ts:19-28`); there are no
mock rows. `journalToLogEvent` maps real Journal fields into `LogEvent` (`log-model.ts:26-87`).

## Timeline records

```text
+-[1] LogTimeline outer <ol aria-label="LayerFS operation timeline"> --------------------------+
| +-[2] Date group <li> (border-t, first:border-t-0) ----------------------------------------+ |
| | <h2> bg-muted/50 border-b: Thursday, January 1, 2027           {group count}              | |
| | +-[3] LogItem flat <article> (divide-y row, px-4 py-3) --------------------------------+ | |
| | | HH:mm:ss | workspace.commit            (OutcomeBadge icon+text  errorCode)           | | |
| | |          Recorded description (rendered only when description is non-null)           | | |
| | |          <icon> Category  duration | Project  Session  Branch  Commit  Workspace    | | |
| | +-------------------------------------------------------------------------------------+ | |
| | ... sibling LogItem rows separated by divide-y (no Card per row)                        | | |
| +-----------------------------------------------------------------------------------------+ |
+---------------------------------------------------------------------------------------------+
| Undated records: Time not recorded group, sorted after dated rows                           |
+---------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Date-grouped LogTimeline list | components/log/log-timeline.tsx:40 | Outer accessible `<ol>` (`:40`); `groups` memo (`:19-37`) buckets already filtered/sorted events in encounter order by local date key (`:23-24`), full localized `dateStyle: 'full'` label (`:25-26`) or `Time not recorded` (`:27`) |
| [2] | Date group header and inner list | components/log/log-timeline.tsx:42 | Group `<li>` uses `border-t first:border-t-0` (`:42`); `h2` bar (`:43-46`) is `bg-muted/50` with a truncating date label and right-aligned `tabular-nums` group count; sibling records sit in a `divide-y` `<ol>` (`:47-60`) with no Card per record |
| [3] | Flat LogItem row | components/log/log-item.tsx:43 | `article` uses hover/focus-within background only (`:43`) and a `4.75rem` time + content grid (`:44`); `<time>` (`:45-51`) shows `HH:mm:ss` or `--`; title Button + `OutcomeBadge` row (`:54-69`), conditional description `<p>` (`:71-73`) and bottom meta/context row (`:75-120`) stack in `gap-1.5` (`:53`) |

`timeOfDay` formats 24-hour `HH:mm:ss` with `Intl.DateTimeFormat` and `localeTag()` (`log-item.tsx:34-35`),
while the `<time>` `title` holds full `when(timestamp)` (or `Time not recorded`) and `dateTime` holds
the ISO timestamp (`log-item.tsx:47-50`). The calendar date lives once in the group heading instead
of repeating relative `ago()` labels on every row.

`OutcomeBadge` shares the main line with the operation title Button and aligns right via `ml-auto
shrink-0` (`log-item.tsx:64-68`). A literal `errorCode === 'Unknown'` is passed as `null` (`:66`, and
`log-detail-panel.tsx:73`) so it does not print `Unknown` again beside `Unknown result`
(`components/shared/outcome-badge.tsx:51`); other error codes still render, and unknown outcomes keep
the neutral `Unknown result` Badge (`components/shared/outcome-badge.tsx:24`) rather than success.

Row `description` comes only from recorded `errorMessage` or `cause` (`log-model.ts:69`). When it is
null, `LogItem` omits the paragraph (`log-item.tsx:71-73`) instead of printing a generic filler line;
the detail Sheet header keeps its explicit fallback sentence (`log-detail-panel.tsx:77`).

The bottom line (`log-item.tsx:75-120`) starts with the category icon and label (`:76-79`, icon map at
`:12-23`), optional mono `durationLabel` (`:80-84`), and a vertical `bg-border` divider only when
`hasContext` (`:40`, `:85`). Project (`:88-93`) and Session (`:94-99`) use low-emphasis ghost `xs`
Buttons; Branch is non-clickable mono text with an icon (`:100-105`); Commit (`:106-111`) and Workspace
(`:112-117`) are Buttons only when `projectId` exists, otherwise plain `code` text. Context Buttons are
siblings of the title Button, never nested inside it; only the title Button opens the Sheet (`:55-63`).

## States

- Initial hard failure (`LoadError` with Retry), initial `Loading` and `Empty` all render inside the
  single Card without nested Cards (`layerfs-log-page.tsx:151-167`). `Empty` uses `History` (`:158`) and
  `filtersActive` (`:71-75`) to distinguish filter no-match (with Reset Button at `:161`) from an empty
  Journal (`:160-165`).
- Cached rows stay visible above a stale `AsyncBanner` with Retry when refresh fails
  (`layerfs-log-page.tsx:113`); Reconnecting, partial Session-journal read errors and the Host cap Alert
  share the status stack (`:110-124`).
- Refresh reloads both Journal and Project catalog (`layerfs-log-page.tsx:146`) and is disabled while
  loading (`log-toolbar.tsx:48`). Journal polling runs every 10 seconds only while `!query.error` and
  `document.visibilityState === 'visible'` (`use-log-events.ts:30`, `use-host.ts:90-99`).
- First read asks for 100 records; Load more adds 100 up to the Host cap of 1000 (`use-log-events.ts:9-11`,
  `:33-37`). The footer Button renders only for `hasMore` (`layerfs-log-page.tsx:181`); reaching the cap
  while records remain shows the explicit Alert (`:115-122`).
- Search matches operation title, description, operation/project/session/agent/branch/commit/workspace
  ids, session title, source, outcome, status, error fields and file paths (`log-model.ts:95-114`).
  Project, category, time range and newest/oldest sort filter locally on loaded events
  (`log-model.ts:116-131`); timed ranges exclude null timestamps (`:122`) and undated rows sort last
  (`:126-128`).

## Menus and dialogs

```text
+-[1] Log event Sheet (controlled, right, w-full sm:max-w-xl, overflow-y-auto) ----------------+
| SheetHeader: (Event type Badge) (OutcomeBadge  non-Unknown errorCode)                         |
| mono SheetTitle: operation id                                                                 |
| SheetDescription: recorded description or Session-journal fallback                            |
+-----------------------------------------------------------------------------------------------+
| [2] Conditional Operation error or refusal Alert (destructive when failed/refused)            |
|     Event context: border-t section, rounded-xl bg-muted/30 12-fact dl                        |
| [3] Recorded file paths: max-h-56 scroll list, mono path + copy icon Button per row           |
| [4] Related objects: [Open Project] [Open Session] [Open Commit] [Open Workspace] [Copy ID]   |
|     aria-live="polite": Check icon + copied OR TriangleAlert icon + copy failed               |
| [5] [Raw event data (JSON) v] -> Collapsible, max-h-96 bg-code-background mono pre            |
+-----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | LogDetailPanel Sheet and focus return | components/log/log-detail-panel.tsx:56 | Controlled `Sheet` (`:54`) with `SheetContent` (`:56-69`); `onOpenAutoFocus` stores a non-body `document.activeElement` in `openerRef` (`:59-61`, ref at `:31`) and `onCloseAutoFocus` focuses it with `preventScroll: true` when still connected (`:62-68`); header type/outcome row (`:71-74`), mono `SheetTitle` (`:75`) and `SheetDescription` (`:76-78`) are at `:70-79`; body wrapper is at `:81` |
| [2] | Error Alert and Event context | components/log/log-detail-panel.tsx:82 | Conditional error/refusal `Alert` (`:82-93`, `destructive` variant for failed/refused at `:83`, `errorCode` Badge at `:87`); `border-t` Event context `<section>` and `min-w-0` `bg-muted/30` `dl` (`:95-111`); `Fact` uses `min-w-0` wrapping and `--` fallback (`:168-174`) |
| [3] | Recorded file paths | components/log/log-detail-panel.tsx:113 | `border-t` paths section (`:113-127`): scrollable `max-h-56` list (`:116-125`) with break-all mono path and labelled `icon-sm` copy Button (`:120-122`), or no-paths note (`:126`) |
| [4] | Related objects and copy feedback | components/log/log-detail-panel.tsx:129 | Conditional Project/Session/Commit/Workspace navigation Buttons and Copy Commit ID (`:131-137`); `navigate` closes the Sheet first (`:48-51`); Clipboard success/failure strings (`:39-46`) are announced in `aria-live="polite"` with Check or warning TriangleAlert icons (`:138-145`) |
| [5] | Safe raw JSON Collapsible | components/log/log-detail-panel.tsx:148 | `border-t` section and `Collapsible` (`:148-160`) with full-width trigger Button (`:150-155`) and `max-h-96 overflow-auto bg-code-background` `pre` (`:157`); `rawJson` serializes `event.raw` only (`:32`), and `log-model.ts:32-63` builds `raw` from an explicit Journal-field allowlist |

Toolbar dropdowns use shadcn `Select` primitives (`log-toolbar.tsx:56-104`) and there is no page
context menu. The detail Sheet is the only overlay. Because it is controlled without a
`SheetTrigger`, `openerRef` + `onCloseAutoFocus` (`log-detail-panel.tsx:59-68`) returns focus to the
opening operation title Button on Escape or close instead of letting focus fall to `document.body`.
Raw JSON never includes `full_arguments`, and Clipboard failures never render a success icon
(`log-detail-panel.tsx:141`).

## Notes

- Incremental loading rereads the Journal with a larger numeric limit (+100 up to 1000), not cursor pagination.
- Search, time range, category and sort refine only already-loaded rows; only Project narrows the Host Journal query.
- Every row comes from saved Session journal records via `host.journal`; there are no mock rows or fabricated success.
- Rows show `description` only when recorded `errorMessage` or `cause` exists, avoiding repeated filler sentences.
