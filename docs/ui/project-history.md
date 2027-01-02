# Project History tab

Source: `src/renderer/src/components/projects/history-tab.tsx`, `src/renderer/src/components/projects/history/*.tsx`, `src/renderer/src/components/strata/slab.tsx`, `src/renderer/src/components/motion/glide.ts`, `src/renderer/src/data/strata.ts`, `src/renderer/src/host/use-project-history.ts`     Opens from: a stack on Projects, a plate on a Store's page, or the Project page History tab (`#/projects/<key>/history/<branch>?commit=<id>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Stack and timeline

```text
+-[1] BranchBar ------------------------------------------------------------------------------+
| ( main ) (|feature-login|) ( fix-orders ) <all Branches>                                    |
+-[2] StrataView -----------------------------------------+-[3] VersionSummary ---------------+
|   /outline\     --- newer version          2 h          | Extract session hook              |
|   /ACCENT  \\   --- Extract session hook   6 h          | 0dcdbd8a   6 h                    |
|   /plate   \    --- Pin toolchain          9 h          | <edit> src/session.ts    +48 -12  |
|   /plate   \    --- Update lockfile        2 d          | <add>  src/token.ts      +96      |
|                     [Earlier versions]                  | <v> Direct   Rework login         |
|                                                         | [Full details & diff]             |
+-[4] Timeline -------------------------------------------+-----------------------------------+
|                      fix-orders o--o--\                                                     |
| [Earlier] . . main o--o--o--o--o--o--o--o--o-- - - - - (pale: not reached yet)              |
|                              \--o--o--o--o--( O )- - -  feature-login                       |
|                                               ^                                             |
| Dec 16     Dec 21     Dec 26          ( Dec 31 10:53 )                                      |
+---------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | BranchBar | components/projects/history/branch-bar.tsx:32 | main and the Branches worked on last, the chosen one filled; the last button opens search, filters and `BranchTree` in a Popover |
| [2] | StrataView | components/projects/history/strata-view.tsx:57 | The chosen version drawn out in the accent color, what it was built on under it, newer versions as outlines; tiles on its face count its changed files, up to five. Under the last version that was read, one row leads on to the earlier ones |
| [3] | VersionSummary | components/projects/history/version-summary.tsx:52 | Message, id and time move with the stack; files with line counts, attribution and Session are read once a version stays on show |
| [4] | Timeline | components/projects/history/timeline.tsx:153 | Every Branch over time; lanes from `lanes.ts`; a dot stands on the chosen version, and its time under the lanes points up at it. Nothing is drawn between the two: a line would run through the Branch names. Where main's earlier versions were not read it starts with `Earlier` and a few dots; longer than its box, it fades at that edge |

What a stack holds comes from `strataOf` (data/strata.ts:37): the Branch's own Commits, then its parent's history from the fork point down, to main.

Reading on:
- `use-project-history.ts` keeps one unbroken line of versions per Branch (`Line`, data/history-lines.ts:21). LayerFS gives a page at a time: every later page is asked for with the `head` of the first and the `next` of the last (`readOlder`, host/use-project-history.ts:179), so versions saved meanwhile never shift it.
- Versions that were not read take one row, whatever their number: the plates above and below that row are not neighbors. They are read when asked for, and as the reader comes near (`NEAR`, components/projects/history-tab.tsx:37). When they come in, the version on show keeps its place.
- Each time the project was read again (`refreshHistory`, host/use-project-history.ts:121), the Branches whose newest version is another one by now are read, each by itself and once; what is new goes on top of what was read.

Moving through versions:
- One number, the position in the stack, moves on a spring (`Glide`, components/motion/glide.ts:18). The plates, their names, the summary's title, the dot and its time are all drawn from it in the same frame, so it can be redirected at any moment without a jump. On another Branch the dot goes over from where it is, and the time with it.
- Drag anywhere on the timeline, wheel over the stack, or use Up / Down / Home / End in its list and the arrow keys, Home and End on the time pill (`role="slider"`). Coming to rest writes `?commit=`.
- Click a version of another Branch on the timeline, or a Branch name, to switch to it: versions both Branches share stay where they are.

## States

- Opening from a stack or plate: main's versions already known are drawn at once (`beginHistory`, host/use-project-history.ts:168); the other Branches and the timeline follow. Opened any other way: `Loading`.
- Failed: `LoadError` with Retry. No history at all: `Empty` `No history yet`; a Branch with none: `No versions on this Branch`. Some Branches refused: `AsyncBanner kind="partial"` with each reason once and Retry; what was read of them before stays, and they are not asked for again until then. A Branch that was too much to answer at once is then read a page at a time. Earlier versions refused: the reason and `Try again` in their row.
- `?commit=` outside the loaded history: `MissingNote` (components/projects/history-tab.tsx:366) names the id and offers to read it. Once read it lies under the row of versions that were not, and the stack moves to it; no other version stands in for it.
- No Session made the version: `No Session recorded for this version`, never shown as Direct. One that is linked to it in a way nobody knows is named, with Unknown.
- Several Sessions may be linked to one version: the one it was made in goes first (`producersOf`, components/projects/history/use-version-links.ts:18), and the summary says how many others there are. The details list them, each with its own attribution.

## Menus and dialogs

```text
+-[1] Details Sheet (sm:max-w-2xl) --------------------------+
| Extract session hook                                   [x] |
| 0dcdbd8a   6 h ago                                         |
| <edit> src/session.ts  +48 -12       its diff, file by file|
| Session    Rework login          Attribution  <v> Direct   |
| Other Sessions  Fix orders  Reconciled                     |
| Branch     feature-login         Parent       1a2b Pin ... |
| Author     builder               Time         Dec 31 10:53 |
+------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | CommitDetail in a Sheet | components/projects/history/commit-detail.tsx:37 | Its diff (components/shared/commit-diff-view.tsx:92), then what is known about it; a fact with nothing to say is left out. Ids of other versions close it and move the stack; closing returns the focus to its button |

The diff is read on with the two versions its first page compared. The first version, a LayerFS that cannot compare versions of main, and a refusal each have their own words; lines LayerFS left out keep its reason.

## Notes

- Plates and names move by CSS transform only; nothing is drawn or removed inside the visible stack while it moves.
- The legacy `map` tab slug opens this tab.
