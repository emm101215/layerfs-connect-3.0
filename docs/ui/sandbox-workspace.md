# Sandbox / Workspace

Source: `src/renderer/src/components/sandbox/sandbox-workspace-page.tsx`, `src/renderer/src/components/sandbox/workspace-sidebar.tsx`, `src/renderer/src/components/sandbox/workspace-detail.tsx`, `src/renderer/src/components/sandbox/terminal-panel.tsx`, `src/renderer/src/components/sandbox/use-sandbox-workspaces.ts`, `src/renderer/src/components/sandbox/terminal-adapter.ts`, `src/renderer/src/components/sandbox/types.ts`     Opens from: Sidebar Sandbox / Workspace, `#/sandbox`, `#/sandbox?project=<key>`, or `#/sandbox?project=<key>&workspace=<workspaceRef>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Page and resizable workspace

```text
+--------------------------------------------------------------------------+
| Fixed outer column (@container/sandbox flex min-h-0 flex-1 overflow-hidden)|
+-[1] PageHeader (shrink-0 border-b bg-background, fixed outside scroller) -+
| Sandbox / Workspace       [v Project] [Refresh] [Open Project Workspaces] |
+--------------------------------------------------------------------------+
| Inner scroller (min-h-0 flex-1 overflow-y-auto) -> min-h-full flex body:  |
| +--------------------------------------------------------------------+   |
| | [2] Context <dl> (bg-muted/30; 1 / 2 / 4 columns by container width) |   |
| | | Branch | Sandbox | Mount path | Workspace ref (icon dt / mono dd) | |   |
| | +----------------------------------------------------------------+ |   |
| | [3] Missing Workspace Alert | LoadError | Loading | Empty           |   |
| +--------------------------------------------------------------------+   |
| +-[4] Responsive split grid (flex-1, 30% default, clamp 24-45%) -------+   |
| | WorkspaceSidebar Card | <separator> | TerminalPanel Card            |   |
| +--------------------------------------------------------------------+   |
+--------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Fixed PageHeader and project actions | components/sandbox/sandbox-workspace-page.tsx:141 | Non-sticky opaque header (`:142`, `width="max-w-[100rem]"`) shows only the h1 and actions: real Project Select (`:147-159`), `icon-sm` Refresh (`:160-162`), and `Open Project Workspaces` (`:163-165`); no duplicate Branch header Badge |
| [2] | Context fact `<dl>` strip | components/sandbox/sandbox-workspace-page.tsx:172 | Four stacked `<dt>` (icon + label) over mono `<dd>` (`:173-208`) for Branch, Sandbox, Mount path and Workspace ref; missing selection shows `Not selected` and empty Branch shows `Not reported` |
| [3] | Request Alert and page-level reads | components/sandbox/sandbox-workspace-page.tsx:211 | Missing/unreadable explicit Workspace Alert (`:211-221`); Project and Sandbox hard failures, initial reads and empty catalog use `LoadError`, `Loading` or shared `Empty` (`:223-233`); all inside the inner scroller below the header |
| [4] | Responsive split grid and separator | components/sandbox/sandbox-workspace-page.tsx:234 | Grid and CSS split variable (`:234-238`, `0.75rem` desktop middle track at `:236`); Sidebar wrapper (`:239-248`); keyboard/pointer `separator` (`:249-269`, `relative z-10` with `hover:text-foreground` at `:266` and non-shrinking `size-3.5` `GripVertical` at `:268` so dots are not squished); Terminal wrapper (`:270-272`); desktop inner body height chain (`:171`, `h-full min-h-0 overflow-y-auto` at `@min-[48rem]/sandbox`) |

The outer shell (`sandbox-workspace-page.tsx:140`) never scrolls and keeps `overflow-hidden`. The
inner `div` at `:170` is `overflow-y-auto`, and the body at `:171` uses `min-h-full` below the 48rem
container breakpoint and `@min-[48rem]/sandbox:h-full` + `min-h-0` + `overflow-y-auto` at desktop
widths, so the `<dl>`, any Alert and the split grid flex inside that single scrolling box. Because
PageHeader sits outside both with `bg-background` and `shrink-0 border-b` (`:142`), browser
focus/scroll-into-view (for example Ctrl+Enter on the command draft at 900x600) cannot pull text
underneath a transparent header.

The explicit `project` and `workspaceRef` props take precedence over `focus=project:<key>` and
`focus=workspace:<workspaceRef>` (`sandbox-workspace-page.tsx:32-35`). New route props reapply both
and close the detail Sheet/confirmation (`:46-51`); until then, manual Project or Workspace selection
overrides them locally (`:83-88`, `:244`). Only when `requestedProject` is empty does selection fall
back to a valid/first catalog Project (`:53-58`). An explicit Project remains selected even when
absent from the catalog, allowing its real Host read or error to surface (`:147-159`, `:223-233`).

An exact Workspace request is retained through pending, missing and error states instead of
silently selecting another row (`sandbox-workspace-page.tsx:65-81`). Once detail reads settle, a
missing or unreadable request shows `Requested Workspace unavailable` and leaves Terminal
unselected (`:211-221`, `:270-272`). Selecting another Workspace manually clears that request
match (`selectedWorkspace === requestedWorkspace` at `:67`); new route props apply the request again.

The split defaults to 30 percent and clamps to 24-45 percent (`sandbox-workspace-page.tsx:39`,
`:128-137`). Pointer capture handles dragging; ArrowLeft/ArrowRight adjust by two percent and
Home/End select the limits (`:257-265`). Below the 48rem container breakpoint the separator hides
and the two panels stack (`:236`, `:266`). The `0.75rem` desktop track fits the `size-3.5 shrink-0`
icon box inside the gutter without overlapping adjacent Cards (`:236`, `:268`). Project is chosen
once in the header Select and not repeated in the fact strip.

## Workspace sidebar

```text
+-[1] WorkspaceSidebar Card (CardHeader + CardTitle + count Badge) ---------+
| <FolderTree> Workspaces  (N when all Sandbox reads ready)                |
+--------------------------------------------------------------------------+
| CardContent (min-h-0 flex-1 overflow-y-auto p-0):                         |
| +- [2] Flat Sandbox <section> (px-3 py-3, border-t between groups) ----+  |
| | Group header: <Box> sandbox-name     [state Badge]                  |  |
| | [3] Loading: spin icon + state | Error: AlertCircle + Error Badge   |  |
| |     Ready: Box icon + SDK state (neutral, never green receipt)      |  |
| |     Optional Busy warning Badge (Busy: op - phase, truncated)       |  |
| | Group body: loading status | error Alert + [Retry] | empty note     |  |
| | [4] WorkspaceItem (2 lines, icon-sm details Button):                |  |
| |     <FolderTree> name                                  [Info]      |  |
| |           <GitBranch> branch   (mountPath on row title)             |  |
| +---------------------------------------------------------------------+  |
| No Sandboxes: shared Empty inside CardContent                           |
+--------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | WorkspaceSidebar Card and count | components/sandbox/workspace-sidebar.tsx:74 | Single top-level shadcn Card partition (`:74-83`) with `FolderTree` `CardTitle` and count `Badge` only when every entry is `ready`; `CardContent` is flat `p-0` (`:84`) |
| [2] | Flat Sandbox groups | components/sandbox/workspace-sidebar.tsx:95 | Plain `<section aria-label>` separated by `border-t` (`:95-99`), never nested `rounded-xl bg-muted` cards or Card-in-Card |
| [3] | Sandbox state and Busy Badges | components/sandbox/workspace-sidebar.tsx:100 | Header (`:100-121`) pairs icon and text in `Badge`: spinning `LoaderCircle` while loading, destructive `Error` Badge on read error, neutral `Box` + SDK `state` text otherwise; Busy op Badge at `:122-129` |
| [4] | WorkspaceItem rows | components/sandbox/workspace-sidebar.tsx:20 | Compact two-line row (`:23-44`): full border and subtle `bg-primary/[0.06]` when selected, `border-transparent hover` otherwise (no left accent bars), `aria-pressed` select Button with `focus-visible` ring, mount path in `title` (`:32`); `icon-sm` Info Button with `aria-label` at `:45-55` |

Group states (`workspace-sidebar.tsx:130-148`): `loading` renders `Reading Workspace details...`
with `role="status"`; `error` keeps the header and shows a destructive `Alert` with `Retry`
(`onRetry`); `No Workspace mounted` appears only for a ready Sandbox with zero Workspace rows.
An empty Sandbox list renders shared `Empty` (`:85-88`).

## Terminal panel

```text
+-[1] TerminalToolbar CardHeader (flex flex-col gap-2 border-b) ----------+
| Row 1: <Terminal> box-1 (Plug Conn) (Box Runtime) [Clear][Copy][Int][Set]|
| Row 2: <FolderOpen> Working directory mono-value   (icon Execution Badge)|
+--------------------------------------------------------------------------+
+-[2] TerminalOutput (role="log", dark semantic terminal surface) ---------+
| Disconnected Empty | $ command, stdout, stderr, status meta rows         |
+--------------------------------------------------------------------------+
+-[3] TerminalInput (dark surface, no duplicate cwd row) ------------------+
| [multiline Textarea draft                            ] [Record draft]   |
| Ctrl+Enter records - Alt+Up/Down history - Ctrl+C adapter hint           |
+--------------------------------------------------------------------------+
+-[4] TerminalStatusBar: workspaceRef (mono) | {n} local entries ----------+
| [Follow output] overlay sits bottom-right inside the output wrapper     |
+--------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | TerminalToolbar two rows | components/sandbox/terminal-panel.tsx:41 | Real `items-stretch` flex column (`:52`); row 1 (`:53-101`) puts title and wrapping connection/runtime `Badge`s left and the non-wrapping `icon-sm` Clear/Copy/Interrupt/Settings group right (`ml-auto shrink-0` at `:65`); row 2 (`:102-120`) puts truncating Working directory left and an icon+text execution state `Badge` right |
| [2] | TerminalOutput | components/sandbox/terminal-panel.tsx:131 | Focusable `role="log"` with terminal tokens and inset focus ring (`:140-150`) at `min-h-24` (`:149`); auto-scroll runs only when `autoScroll && commands.length > 0` (`:135-137`); compact dark shadcn `Empty` (`:152-162`, `min-h-0 flex-none gap-2 ... p-3` at `:152` and bordered icon media at `:154`, never clipped at 900x600); command articles with `text-terminal-success` prompt, `text-terminal-error` stderr (`:172`), `Not executed` icon pill (`:174-179`), executing/interrupted/failed icon labels and tabular exit/timing (`:164-206`) |
| [3] | TerminalInput | components/sandbox/terminal-panel.tsx:224 | Cwd row removed from input (shown once in toolbar row 2); `shrink-0` dark surface wrapper and Textarea/action row (`:227-264`, `min-h-16 max-h-40` Textarea at `:250`); keyboard handling (`:235-249`); high-contrast `bg-terminal-foreground text-terminal-background` `Record draft` / `Run` button (`:252-263`, classes at `:257`) and shortcut hint at `:265` |
| [4] | TerminalStatusBar and follow control | components/sandbox/terminal-panel.tsx:270 | `shrink-0` `bg-muted/30` status bar (`:273-279`) shows `TerminalSquare` + mono `session.workspaceRef` (`Connecting` before session resolves) on the left (`:274-277`) and `{n} local entries` on the right (`:278`); `Follow output` Button is anchored `absolute right-4 bottom-3 z-10` inside the relative output wrapper (`:487-494`, class at `:490`) so it never overlaps the input area |

On desktop the Terminal `Card` (`terminal-panel.tsx:457`, `@min-[48rem]/sandbox:min-h-0`) and its
`CardContent` (`:480`, `min-h-0 flex-1 flex-col`) let `TerminalOutput` scroll internally while the
input and status bar stay inside the viewport at 900x600; below 48rem the Card uses `min-h-[24rem]`
and the page scrolls.

`TerminalAdapter` defines session connection/execution states, working directory, streamed output,
exit code, duration, interruption and disconnect contracts (`components/sandbox/types.ts:45-84`). The current
`DisconnectedTerminalAdapter` always returns Disconnected with no shell working directory and
Unsupported execution/interrupt operations (`terminal-adapter.ts:5-29`). It never invents a PTY,
stdout, stderr, exit code, runtime or successful connection. Its expected Disconnected result has
`error: null` (`terminal-adapter.ts:9-17`), so it does not render an error banner; only an actual
connection failure creates an error session and visible `text-terminal-error` banner
(`terminal-panel.tsx:332-346`, `:481-486`). With no selected Workspace, `TerminalPanel` renders a
centered `Select a Workspace` Empty Card (`:358-370`).

## States

- `useSandboxWorkspaces` lists Sandboxes via `host.projectSandboxes(project)` and marks every `unread`
  Sandbox as Loading (`use-sandbox-workspaces.ts:100-108`). It then calls `host.sandbox(name)` for
  each unread record with at most three concurrent detail reads (`:110-123`).
- Same-project refresh retains the entry array but marks every retained Sandbox Loading, while an
  actual Project change clears it (`use-sandbox-workspaces.ts:73-91`). The split and TerminalPanel
  therefore stay mounted and preserve local drafts/history, but retained Workspaces do not count
  as freshly confirmed; refresh failure retains entries as explicit per-Sandbox errors (`:125-133`).
  Sidebar Workspace rows intentionally do not repeat a per-row `Mounted` label during refresh.
- Only a successfully read Sandbox contributes Workspace rows (`use-sandbox-workspaces.ts:9-31`).
  Loading and per-Sandbox error never masquerade as an empty mount list (`workspace-sidebar.tsx:105-120`,
  `:130-145`). Other Sandboxes remain usable when one detail read fails.
- Runtime Badges display the SDK state and an in-flight operation as Busy without deriving a new
  runtime state (`workspace-sidebar.tsx:105-129`). Unknown, Busy, Error and unread states do not
  enable unmount.
- Terminal drafts and history are keyed by exact Workspace ref and survive selection changes and
  disconnects (`terminal-panel.tsx:285-304`). Explicit Clear removes only the active local history;
  Copy and Clear are disabled when it is empty (`:464-478`).
- Submitting without a connected execution-capable adapter appends a local `not-executed` entry
  with empty output and null exit/duration fields (`terminal-panel.tsx:376-394`). The visible label
  is `Not executed -- no command was sent` in an icon pill (`:174-179`).
- Execution and interrupt callbacks always target their originating command history, but update
  current session/executing state only when generation and session id still match
  (`terminal-panel.tsx:396-417`, `:438-454`). A stale completion cannot overwrite a newer session.
- Connection identity includes Workspace ref, runtime id, revision, root and base Layer
  (`terminal-panel.tsx:295-301`). Cleanup disconnects owned Connected/Error sessions with handled
  rejections, disconnects qualifying late connections after cleanup, and reconnects on identity
  changes (`:306-356`).
- Auto-scroll follows output only while enabled and `commands.length > 0`; manual scrolling near
  the bottom toggles Follow output (`terminal-panel.tsx:135-148`, `:487-494`). Ctrl+C calls
  interruption only for a supported, executing adapter and otherwise preserves normal copy
  behavior (`:235-249`).

## Menus and dialogs

```text
+-[1] Workspace detail Sheet (right, sm:max-w-lg) ------------------------+
| Workspace name (SheetTitle)                                             |
| A LayerFS Workspace mounted in its Sandbox                             |
| (PlugZap Mounted) (Box Runtime) (LoaderCircle Busy when applicable)     |
+------------------------------------------------------------------------+
| [2] Flat facts: Project, Sandbox, runtime, Session, Branch and IDs      |
|     Copy mount path / Workspace ref (icon+label), Open Project/Session |
|     Disabled-unmount explanation for unconfirmed or non-idle states     |
+------------------------------------------------------------------------+
| [3] SheetFooter (right-aligned): [Unmount Workspace]                    |
+------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | WorkspaceDetailPanel Sheet and focus return | components/sandbox/workspace-detail.tsx:65 | Controlled `Sheet` (`:65`) and `SheetContent` (`:66-79`); `openerRef` (`:62`) captures a non-body active element in `onOpenAutoFocus` (`:69-71`) and `onCloseAutoFocus` restores focus with `preventScroll: true` when connected (`:72-78`); `aria-describedby` at `:68` matches `SheetDescription` `id` at `:84`; header title, description and icon+text Badges (`Mounted`, runtime `t()`, conditional `Busy`) are at `:82-92` |
| [2] | Facts and related actions | components/sandbox/workspace-detail.tsx:93 | Body wrapper (`:93-126`) and `min-w-0` `7.5rem` fact grid (`:94-108`, `Fact` at `:12-19`, `Runtime state` label and value through `t()` at `:97`); labeled `size="sm"` `CopyValue` Buttons (`:110-111`, component at `:21-48`) and Open Project/Open Session Buttons (`:112-119`); disabled-state explanation at `:121-125` |
| [3] | Unmount SheetFooter | components/sandbox/workspace-detail.tsx:127 | Right-aligned `SheetFooter` (`flex-row justify-end border-t`) with Unmount Button (`:127-131`, `disabled={!canUnmount || mutationPending}` at `:128`); `canUnmount` uses `sandboxCanUnmount(record.sandbox)` at `:63` |

`CopyValue` pairs icon and visible text for all three states (`workspace-detail.tsx:44-45`): Copy
icon + label at rest, `text-success` Check + `Copied` on success, and `text-destructive`
`CircleAlert` + `Copy failed` on rejection, with matching `aria-label`/`title` (`:31-32`) so failures
never look like success for sighted or screen-reader users. Session navigation is rendered only
when a real Session id exists (`workspace-detail.tsx:115-119`). Clicking Unmount calls `beginUnmount`
(`sandbox-workspace-page.tsx:97-103`), which clears `detailRef` to close the detail Sheet (`:99`)
before capturing the snapshot for the confirmation Dialog (`:102`).

```text
+-[1] Terminal settings Popover ------------------------------------------+
| Terminal settings                                                      |
| Real shell and PTY settings become available with a terminal Host API. |
| Auto-scroll output                                            (Switch) |
+------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Terminal settings Popover | components/sandbox/terminal-panel.tsx:83 | Settings trigger, explanation and accessible auto-scroll Switch occupy `:83-99`; no unavailable shell preference is presented as active |

```text
+-[1] Unmount ConfirmActionDialog ----------------------------------------+
| Unmount Workspace <name>?                                              |
| Detach this exact Workspace without discarding uncommitted changes.    |
| Object: exact workspaceRef                                             |
| Current status: captured snapshot | stale confirmation                 |
| Impact: Branch, mount path and Sandbox                                 |
| [2] Mutation LoadError when revalidation or unmount fails              |
| [Cancel] [Unmount]                                                     |
+------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Exact Workspace confirmation | components/sandbox/sandbox-workspace-page.tsx:291 | Shared `ConfirmActionDialog` (`:291-315`) receives snapshot title, ref subject, status text, impact, `pending`/`confirmDisabled` (`:309-310`), error/uncertain state (`:311-313`) and non-destructive styling (`:301`); `onOpenChange` blocks closing while `mutationPending` (`:293-299`) |
| [2] | Revalidation and mutation errors | components/sandbox/sandbox-workspace-page.tsx:105 | Confirmation rereads `host.sandbox` at `:111`, rejects a stale match at `:112-115`, calls `host.unmountWorkspace(ref, false)` at `:116`, reloads on success (`:117-119`), and records explicit invalid/mutation error state on failure (`:120-122`) |

The snapshot captures `workspaceRef`, Sandbox, runtime id, revision, path, Branch, root, name, base
and base Layer (`components/sandbox/types.ts:32-43`, `use-sandbox-workspaces.ts:35-48`). Confirmation
requires a currently unmountable Sandbox (`use-sandbox-workspaces.ts:50-52`) and exact field equality
on the fresh detail read (`use-sandbox-workspaces.ts:54-65`). Busy, Unknown, refusal, missing or changed Workspaces
invalidate the confirmation instead of being treated as idle.

The Host mutation has no expected-revision compare-and-delete token. The final detail reread
invalidates observed stale confirmations, but the read and DELETE are not atomic; a remount after
that read can still race. The UI therefore does not claim an atomic stale-operation guarantee.

## Notes

- All Project, Sandbox and Workspace facts come from real Host reads; there is no mock mount data.
- The disconnected terminal is an adapter boundary for future PTY/WebSocket execution, not a shell.
- Missing Session associations and update times remain `Not reported` in detail Sheet facts only.
- `Open Project Workspaces` reuses the existing Project tab rather than duplicating its mutations.
