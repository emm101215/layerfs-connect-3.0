# App shell, sidebar and window chrome

Source: `src/renderer/src/App.tsx`, `src/renderer/src/components/app-sidebar.tsx`, `src/renderer/src/components/window-bar.tsx`, `src/renderer/src/components/app-shell.css`, `src/renderer/src/components/ui/sidebar.tsx`     Opens from: any route (`#/projects`, `#/storage`, `#/activity`, `#/log`, `#/sandbox`, `#/settings`, `#/projects/<key>`, `#/sessions/<id>`); compact overlay below 1024px width
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Desktop shell (wide, >= 1024px)

```text
+-[1] SidebarProvider (h-svh, flex row) ---------------------------------------------------------+
| +-[2] AppSidebar -------------------------+  +-[5] WindowBar (only when sidebar closed) -----+ |
| | LayerFS Connect    [#sidebar-close]     |  | [<] Show sidebar   #sidebar-toggle            | |
| | +-[3] Main navigation ----------------+ |  |                                               | |
| | | Projects / Storage / Activity       | |  +-----------------------------------------------+ |
| | | LayerFS Log / Sandbox / Settings    | |  +-[6] main#main-content (TabErrorBoundary) -----+ |
| | | Fixed 6-item order                  | |  | Projects / Project / Storage / Activity       | |
| | |                                     | |  | Log / Sandbox / Session / Settings            | |
| | +-------------------------------------+ |  |                                               | |
| | +-[4] Recent projects ----------------+ |  |                                               | |
| | | [>] Recent projects  2     [+]      | |  | Single active page inside flex-1 <main>       | |
| | | shop                [Delete]        | |  | h1 PageHeader + Tabs / Table / Cards          | |
| | | billing             [Delete]        | |  |                                               | |
| | |                                     | |  |                                               | |
| | | Up to 6 newest projects             | |  |                                               | |
| | |                                     | |  |                                               | |
| | +-------------------------------------+ |  |                                               | |
| |                                         |  +-----------------------------------------------+ |
| +-----------------------------------------+                                                    |
+------------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Skip link + SidebarProvider | App.tsx:221 | First Tab stop is a shadcn Button asChild anchor to #main-content (App.tsx:223); SidebarProvider at App.tsx:235 |
| [2] | AppSidebar | components/app-sidebar.tsx:60 | Collapsible sidebar with brand and #sidebar-close (app-sidebar.tsx:143); width 0 and inert when closed |
| [3] | Main navigation SidebarMenu | components/app-sidebar.tsx:159 | NAV_ITEMS fixed order: Projects, Storage, Activity, LayerFS Log, Sandbox / Workspace, Settings |
| [4] | Recent projects Collapsible group | components/app-sidebar.tsx:180 | Up to 6 newest projects (RECENT_PROJECTS = 6 at app-sidebar.tsx:58) plus New project icon button and per-project Delete action (app-sidebar.tsx:229) |
| [5] | WindowBar | components/window-bar.tsx:11 | Drag strip; renders #sidebar-toggle only when sidebar.open is false (window-bar.tsx:16) |
| [6] | main#main-content + TabErrorBoundary | App.tsx:245 | Focusable main landmark (`tabIndex={-1}`) using the `flex-1` height chain; boundary keyed by tab id and selection (App.tsx:246) |

Skip link: the anchor at `App.tsx:223` calls `event.preventDefault()` (hash router never sees `#main-content`), focuses `main#main-content` with `preventScroll: true` and scrolls it into view; the next Tab continues into page content. Primary button focus ring is `:root .btn-primary:focus-visible` in `cindy-theme.css:29` (`outline: 2px solid var(--ring)`), and `tokens.css` `--pressed` uses a valid transparent box-shadow color so Input `ring-3` is never invalidated. Page bodies (`ProjectsHome`, `ProjectView`, `StoragePage`, `ActivityPage`, `SessionPage`, `SettingsPage`) use `flex-1` rather than `h-svh` inside `<main>`.

## Sidebar body and compact overlay

```text
+-[1] SidebarHeader -------------------------------------------------------------------------+
| [icon] LayerFS Connect                                      [#sidebar-close]               |
+--------------------------------------------------------------------------------------------+
+-[2] Main navigation SidebarMenu -----------------------------------------------------------+
| Projects / Storage / Activity / LayerFS Log / Sandbox / Workspace / Settings               |
| Projects highlighted on project and session routes too                                     |
+--------------------------------------------------------------------------------------------+
+-[3] Recent projects Collapsible group -----------------------------------------------------+
| [>] Recent projects  2   [New +]                                                           |
| Rows: [Open project]  [Delete on hover]                                                    |
+--------------------------------------------------------------------------------------------+
+-[4] Compact overlay rules (max-width: 1023px) ---------------------------------------------+
| wrap: fixed left 0, z-index 40, max-width calc(100vw - 56px); scrim: z-index 30            |
| Escape / scrim / nav click -> setOpen(false); focus returns to #sidebar-toggle             |
+--------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | SidebarHeader and close button | components/app-sidebar.tsx:135 | `#sidebar-close` (app-sidebar.tsx:143) calls `setOpen(false)`; title shows Ctrl+B or Cmd+B |
| [2] | Main navigation items | components/app-sidebar.tsx:159 | `SidebarMenu aria-label` from `t('Main navigation')`; project and session selections highlight Projects (`activePage`, app-sidebar.tsx:99) |
| [3] | Recent projects group | components/app-sidebar.tsx:179 | Collapsible group with count and New project button (`app-sidebar.tsx:191`); rows use `SidebarMenuAction showOnHover` Delete (app-sidebar.tsx:229) |
| [4] | Compact overlay CSS and scrim | components/app-shell.css:38 | `@media (max-width: 1023px)` fixes `.shell-sidebar-wrap` at `z-index: 40` (`app-shell.css:39`), scrim `z-index: 30` (`app-shell.css:52`); scrim element rendered at `app-sidebar.tsx:120` |

Folding and keyboard model: `ui/sidebar.tsx` handles Ctrl/Cmd+B globally with `event.key.toLowerCase() === 'b'` (`components/ui/sidebar.tsx:100`, works with CapsLock). `App.tsx` `showSidebar` (`App.tsx:72`) persists `connect.sidebar` only when `!matchMedia('(max-width: 1023px)').matches` (`App.tsx:74`), so compact open/close never overwrites the desktop preference. In compact mode `sidebarOpen` starts `false` (`App.tsx:70`); opening focuses `#sidebar-close`, and closing by button, scrim, Escape (`app-sidebar.tsx:88`) or item click moves focus to `#sidebar-toggle` via the `open` effect (`app-sidebar.tsx:78`). Clicking a nav item or recent project in compact mode closes the overlay (`app-sidebar.tsx:114`); Ctrl/Cmd-click or middle-click opens a new app tab without closing it (`app-sidebar.tsx:57`, `167`).

## States

Recent projects loading: two `Skeleton` rows inside `aria-busy="true"` with `aria-label` `Loading projects` (`app-sidebar.tsx:207`). Error with no cached projects: inline `Projects unavailable` message with `Retry` button (`app-sidebar.tsx:199`). Empty: `No projects yet` muted text (`app-sidebar.tsx:212`). Project rows never wrap or push width: names use `truncate` with a full `Store / name` `title` tooltip (`app-sidebar.tsx:223`). Sidebar has no footer (`SidebarFooter` and `HostStatusBadge` are not rendered): bridge reconnecting or degraded LayerFS states surface as `AsyncBanner kind="reconnecting"` / `stale` and `LoadError` / `Unavailable` + `Retry` on the active page itself.

## Menus and dialogs

```text
+-[1] Delete project AlertDialog -----------------------------------------+
| Delete project?  (Trash2 media icon)                                                 |
| Permanently deletes project and history from Store <store>.                          |
| Facts dl: Object (name + key) | Current status Badges | Impact                       |
| StoreLine + shared-Store note; open Sandboxes Alert when present                     |
| Failure: LoadError + Refusal (uncertain result preserved)                            |
| Footer: [Cancel]  [Delete project] / [Close N Sandboxes and delete]                  |
| After failed close: [Force close and delete]                                         |
-------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | DeleteProjectDialog | components/projects/delete-project-dialog.tsx:90 | Global AlertDialog mounted once in `App.tsx:305` when `deleteTarget` is set; closes tabs of the deleted project on success (`App.tsx:310`); full state diagram in `projects.md` |

`NewProjectDialog` is also mounted once globally in `App.tsx:298` (triggered by the sidebar `+` button or `New project` on Projects/Storage); its diagram is in `projects.md`. There is no Delete chat AlertDialog and no SettingsDialog.

## Notes

- Sidebar contains no Chat item, New chat button, Recent sessions group, Machines item, Backup entry, Agents idle label, StorageActivityLine, status dots or glow classes.
- Only one `id="sidebar-toggle"` exists at a time (`window-bar.tsx:19`, unmounted while open); `#sidebar-close` (`app-sidebar.tsx:143`) is a distinct id inside the open sidebar.
- `?mac=1` (or `?mac`) before the hash sets `window.connect.platform` to `darwin` (`src/renderer/preview-bridge.ts:39`) and `<html data-platform="darwin">` (`main.tsx:9`), exercising macOS titlebar inset (`app-shell.css:9`, height 46px when sidebar closed) and `sidebar-material` tokens.
- Native titlebar overlay, vibrancy and system menus live in `src/main/index.ts:186-191`; browser preview approximates spacing and material tokens only.
