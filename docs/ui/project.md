# Project page (History, Files, Trajectory, Workspaces, Activity)

Source: `src/renderer/src/components/projects/project-view.tsx`, `src/renderer/src/components/projects/files-tab.tsx`, `src/renderer/src/components/projects/store-banner.tsx`, `src/renderer/src/components/shared/commit-diff-view.tsx`, `src/renderer/src/host/saved-files.ts`     Opens from: a project's stack, line or plate, Recent projects in the sidebar, or `#/projects/<key>/<tab>/<branch>` (`#/projects/<key>?tab=<tab>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Project header and five tabs

```text
+-[1] PageHeader (size="md") ------------------------------------------------------------------+
| < Projects  atlas-web - studio   [2] |History| Files Trajectory Workspaces Activity <i> [...]|
+----------------------------------------------------------------------------------------------+
| [3] banners, then the tab's body                                                             |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader | components/projects/project-view.tsx:273 | Back, the project's name, and `ProjectStatus` (components/projects/project-view.tsx:78) only when it is not ready; `i` holds key, Workspace, Machine, recent Commit and Store. What is mounted is known only from the Workspaces tab: until it asked, `Not read yet`; `Not mounted` once every Sandbox said so |
| [2] | TabsList | components/projects/project-view.tsx:287 | `PROJECT_TABS` in order: History, Files, Trajectory, Workspaces, Activity; the capsule stretches to the chosen one, then settles |
| [3] | Tab bodies | components/projects/project-view.tsx:329 | History and Files fill the height and scroll inside; the others scroll the page |

Tab, Branch and Commit stay in the address through `onLocationChange`. History picks its Branch in `BranchBar`, Files in its own Select.

## Files tab

```text
+-[1] Files --------------------------+-[2] Open files ----------------------------------------+
| (v feature-login)  <newer version>  | (|session.ts x|)  app.tsx      <i>  (|Content|Diff|)   |
| [Find in opened folders]  <filter>  |                                                        |
| > <folder> src                      |  1  import { refresh } from "./token"                  |
|   <file>   README.md                |  2                                                     |
|   <file>   package.json             |  3  export function useSession() {                     |
|   284 read so far   [Read on]       | Read to line 1000. The whole file is 72 KB. [Read on]  |
+-------------------------------------+--------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Files | components/projects/files-tab.tsx:496 | Branch, search over the opened folders, and a filter (everything, changed files, folders) with Refresh, over a keyboard tree or a flat list; `Newer version` once something was saved since |
| [2] | FileBody, OpenFiles | components/projects/files-tab.tsx:213 | A tab per open file, its name in the middle and Close beside it on hover or focus; `i` holds its path, last change, head, status and size; then its content, or its diff |

- All of the tab is read from one saved version (`View`, components/projects/files-tab.tsx:60): folders, files, and what changed files are compared with. The Branch may move on; only `Newer version` and the two Refresh items open the newest one. It is read first, as far as the old one was on screen, and then replaces all of it at once.
- Folders, files and lists of changed files come a page at a time, and say so while they are not whole (`ReadOn`, components/shared/read-on.tsx:30). A folder reads on by itself to 2,000 entries, a file as the reader nears its end.
- Nothing that was refused is sent again by itself: what was read stays with the reason, and `Try again` asks once more. The page reads only the project itself again, every 15 s. A list of changed files too big to answer (`Capacity`) offers `Read in smaller pages` (`readSmaller`, host/saved-files.ts:135): the same two versions from the first page. Until the list is whole the tree says that marks are missing (`MarksMissing`, components/projects/files-tab.tsx:93).
- A changed file carries a letter with a name (`StatusMark`, components/projects/files-tab.tsx:83). One that was removed opens as the compared side has it, and says so.

## States

- Each tab shows `LoadError` or `Loading` until the project is read; a project opened from Projects or a Store starts from what was read there. With the Store down, Files says so and `StoreBanner` offers Start. While the project's own answer says that its Store refuses to be read, `StoreBanner` says why and Files and History ask for nothing; they open once it does not.
- A folder that could not be read says so in its place, with Retry. When a file's last change or the Branch's changes could not be read, or not to their end, they are Unknown, never none.
- Not text, or too large for LayerFS to show: `Empty` in place of the content. A line too long for one answer shows its beginning, and `TextEnd` (components/projects/files-tab.tsx:274) says which one; the lines after it keep their numbers.
- A search covers the opened folders. It says when it lists only the first 200 matches, and when a folder was not read to its end.
- `translate` (`i18n/index.ts`) removes spaces between Chinese characters only.

## Menus and dialogs

```text
+-[1] More project actions -------+
| <log> Open LayerFS Log          |
| <box> Open Sandbox / Workspace  |
|                                 |
| <refresh> Refresh               |
|                                 |
| <trash> Delete project          |
+---------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | More project actions | components/projects/project-view.tsx:297 | The first two open those pages about this project (`layerfs-log.md`, `sandbox-workspace.md`); Refresh reads the project and its tab again; Delete opens `DeleteProjectDialog` (see `projects.md`) |

## Notes

- Tab slugs resolve through `askedTab`; the legacy `map` slug opens History.
- Session and Commit links open the read-only Session page or History.
