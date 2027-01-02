# App shell, sidebar and window chrome

Source: `src/renderer/src/App.tsx`, `src/renderer/src/components/app-sidebar.tsx`, `src/renderer/src/components/window-bar.tsx`, `src/renderer/src/components/app-shell.css`, `src/renderer/src/components/motion/view-transition.ts`, `src/renderer/src/components/strata/flight.ts`, `src/renderer/src/components/first-use.tsx`, `src/renderer/src/host/start.ts`, `src/renderer/src/data/home.ts`     Opens from: any route (`#/projects`, `#/storage`, `#/activity`, `#/log`, `#/sandbox`, `#/settings`, `#/projects/<key>`, `#/sessions/<id>`); compact overlay below 1024px width
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Rail and open sidebar

```text
+-[1] rail, 88px --+-[4] main -------------------+   +-[3] open sidebar, 260px ----+
| [2] <logo>       | page                        |   | <logo> LayerFS Connect  [<] |
| <Projects>       |                             |   | <i> Projects                |
| <Storage>        |                             |   | <i> Storage                 |
| <Activity>       |                             |   | <i> Activity                |
| <LayerFS Log>    |                             |   | <i> LayerFS Log             |
| <Sandbox>        |                             |   | <i> Sandbox / Workspace     |
| <Settings>       |                             |   | <i> Settings                |
|                  |                             |   | v Recent projects  8  [+]   |
|                  |                             |   |   atlas-web       [Delete]  |
+------------------+-----------------------------+   +-----------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | AppSidebar | components/app-sidebar.tsx:60 | A rail of icons with names as tooltips; `NAV_ITEMS` (components/app-sidebar.tsx:38) in order Projects, Storage, Activity, LayerFS Log, Sandbox / Workspace, Settings; one capsule moves to the chosen page |
| [2] | `#sidebar-toggle` | components/app-sidebar.tsx:153 | The logo; on hover or focus it turns into the open-sidebar icon |
| [3] | Open sidebar | components/app-sidebar.tsx:139 | Names, and up to six recent projects with New project and, on hover, Delete |
| [4] | main and WindowBar | App.tsx:299 | `WindowBar` is only the drag strip; `main#main-content` holds the one page and is the skip link's target |

- Ctrl+B or Cmd+B opens and closes the sidebar. The choice is kept in `connect.sidebar`; the rail is the default.
- Below 1024px the open sidebar lies over the page (`z-index` 40, scrim 30) while the rail keeps its place. Escape, the scrim or picking a page closes it, and this is not remembered.
- Focus follows the button that was pressed; focus inside the page stays there.
- LayerFS Log and Sandbox / Workspace are about a project, which their address names (`?project=`, `&workspace=`). The sidebar leads back to what they were about when they were left, and they have a way back only to what they were opened out of (`linkedBack`, App.tsx:208).

## First use

```text
+-[1] window bar --------------------------------------------------------------+
|                                     /\                                       |
|                                    /  \  [2]                                 |
|                                    \  /                                      |
|                                     \/                                       |
|                  [3] This computer has no LayerFS home yet                   |
|        Initializing creates it here. Workspaces are mounted with WinFsp.     |
|                                                                              |
|                     [4] [Initialize LayerFS]  ([Check again])                |
+------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | WindowBar | components/first-use.tsx:68 | No sidebar and no page: of an empty home nothing is read |
| [2] | Slab | components/first-use.tsx:71 | The outline of the first plate; filled with the accent color once the home is there |
| [3] | Title and reason | components/first-use.tsx:74 | What is the case and one line more; what is in the way comes in the Host's words and with its code (`Reason`, components/first-use.tsx:30) |
| [4] | One button | components/first-use.tsx:62 | It stays, with the focus, and becomes the next step: `Initializing...`, `Check again` after a failure, `Restart the Host`, a check mark. While the home cannot be initialized it is off and `Check again` stands beside it |

- Before anything else the Host is asked for `GET /api/capabilities` (`begin`, host/start.ts:206), and reads wait for the answer. `home: uninitialized` shows this page (`homeIn`, data/home.ts:30). Any other answer opens the app, and so does a Host that does not know the address. Something refused with `HomeUninitialized` later has the home asked for again.
- `POST /api/home/initialize` with `{"kernel":"winfsp"}` goes out only when the button is pressed, and once. Then the capabilities and `GET /api/status` are read, and the app opens on Projects 700 ms later.
- Failed: `LayerFS could not be initialized`. When the answer was lost, or the home reads as empty after all: `It is not known whether LayerFS was initialized`. Either way it is not sent again until `Check again`, which only reads the capabilities, said how things stand.
- Off, with the reason: no LayerFS CLI or one that does not fit, a protocol other than `3.0`, a system whose kernel is not known (all but Windows so far).

## A Host that is away

- From `offline` until `connected` nothing is sent, neither reads and polls nor changes (`send`, host/client.ts:136), and only the reader has it started again.
- A page with something to show has one notice over it with the reason and `Restart the Host` (`HostNotice`, components/projects/states.tsx:184); parts that were not read say only `Not read yet`. With nothing to show, `LoadError` has that button in place of Retry. Nothing else offers to try again meanwhile.
- However often it is pressed, it restarts once. The button says `Restarting the Host...` until something can be read, or the notice says `The Host could not be started again` and why.
- Once it is back its home is asked for, and then what is on screen is read again, and nothing else (`onReadable`, host/start.ts:55). A change confirmed meanwhile was not sent, says so, and is never sent by itself.
- A read that fails while the Host is connected (`CliUnavailable`, `Busy`) keeps its Retry.

## From one page to the next

- `viewTransition` (components/motion/view-transition.ts:67) cross-fades the page. What was pressed does not fade: an element marked `data-carry="<part>:<id>"` on both pages is one element that travels. A line's name becomes the page's title, the old title becomes the back button, and back the same way.
- Of several marked alike in a list, going back returns to the one that was pressed.
- Plates travel on their own (`useLeavePlates`, `takePlates` and `flyFrom`, components/strata/flight.ts:29): a page notes where its plates are before it goes, and the next one starts the same plates from there. A Store's plate opens into its projects' plates, a project's into its versions.
- `useKept` and `useKeptScroll` (lib/use-kept.ts:8) keep a page's search, filters, opened lines and scroll position.

## States

Recent projects: two `Skeleton` rows and no count while reading, `Projects unavailable` with Retry when it failed (without it while the Host is away), `No projects yet` when there are none.

## Menus and dialogs

`NewProjectDialog` and `DeleteProjectDialog` are mounted once, here (App.tsx:382); they are drawn in `projects.md`.

## Notes

- No Chat, Machines or Backup entries, status lights or footer.
- `?mac=1` before the hash shows the macOS inset: the rail starts 44px down, clear of the traffic lights.
- The titlebar overlay, vibrancy and system menus live in `src/main/index.ts`; the browser preview cannot show them.
