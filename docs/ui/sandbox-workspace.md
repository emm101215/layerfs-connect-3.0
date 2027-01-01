# Sandbox / Workspace

Source: `src/renderer/src/components/sandbox/sandbox-workspace-page.tsx`, `src/renderer/src/components/sandbox/workspace-sidebar.tsx`, `src/renderer/src/components/sandbox/workspace-detail.tsx`, `src/renderer/src/components/sandbox/terminal-panel.tsx`, `src/renderer/src/components/sandbox/use-sandbox-workspaces.ts`, `src/renderer/src/components/sandbox/terminal-adapter.ts`, `src/renderer/src/components/sandbox/types.ts`     Opens from: Sidebar Sandbox / Workspace, `#/sandbox`, `#/sandbox?project=<key>`, or `#/sandbox?project=<key>&workspace=<workspaceRef>`
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Page and resizable workspace

```text
+-[1] PageHeader ---------------------------------------------------------+
| Sandbox / Workspace  (Branch)  [v Project] [Refresh]                  |
| [Open Project Workspaces]                                             |
+------------------------------------------------------------------------+
+-[2] Project, Branch, Session and Workspace context facts ---------------+
+------------------------------------------------------------------------+
| [3] Request Alert | Project/Sandbox LoadError | Loading | Empty         |
+------------------------------------------------------------------------+
+-[4] Responsive Workspace / Terminal grid -------------------------------+
| WorkspaceSidebar | <separator> | TerminalPanel                         |
| 30% default      | drag/keys  | remaining width                        |
+------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader and project actions | components/sandbox/sandbox-workspace-page.tsx:142 | Header and Branch Badge are at `:142-148`; real Project Select at `:151-163`, Refresh at `:165-167`, and existing Project Workspaces navigation at `:168-170` |
| [2] | Current context facts | components/sandbox/sandbox-workspace-page.tsx:176 | Wrapping inset row reports only selected Project, Branch, Session and Workspace facts (`:177-180`); absent Session and Branch associations stay `Not reported` |
| [3] | Request Alert and page-level reads | components/sandbox/sandbox-workspace-page.tsx:183 | Missing/unreadable explicit Workspace Alert is at `:183-193`; Project and Sandbox hard failures, initial reads, and a real empty catalog use `LoadError`, `Loading`, or shared `Empty` at `:195-205` |
| [4] | Responsive split grid | components/sandbox/sandbox-workspace-page.tsx:206 | Grid and CSS split variable are at `:206-210`; Sidebar at `:211-219`, accessible separator at `:220-241`, and Terminal at `:242-244` |

The explicit `project` and `workspaceRef` props take precedence over `focus=project:<key>` and
`focus=workspace:<workspaceRef>` (`sandbox-workspace-page.tsx:31-36`). New route props reapply both
(`:47-52`); until then, manual Project or Workspace selection overrides them locally (`:84-89`,
`:216`). Only a route without an explicit Project falls back to a valid/first catalog Project
(`:54-59`). An explicit Project remains selected even when absent from the catalog, allowing its
real Host read or error to surface (`:151-163`, `:195-205`).

An exact Workspace request is retained through pending, missing and error states instead of
silently selecting another row (`sandbox-workspace-page.tsx:63-81`). Once detail reads settle, a
missing or unreadable request shows `Requested Workspace unavailable` with a specific explanation
and leaves Terminal unselected (`:183-193`, `:243`). Selecting another Workspace manually clears
that request state; new route props apply the request again.

The split defaults to 30 percent and clamps to 24-45 percent (`sandbox-workspace-page.tsx:39`,
`:129-137`). Pointer capture handles dragging; ArrowLeft/ArrowRight adjust by two percent and
Home/End select the limits (`:220-241`). Below the 48rem container breakpoint the separator hides
and the two panels stack (`:208`, `:220-241`).

## Terminal panel

```text
+-[1] TerminalToolbar ----------------------------------------------------+
| Sandbox  (Connection) (Runtime)  [Clear] [Copy] [Interrupt] [Settings] |
| Working directory: Unavailable                         Idle             |
+------------------------------------------------------------------------+
+-[2] TerminalOutput: role="log", dark semantic terminal surface ----------+
| Disconnected Empty | command drafts, stdout/stderr, status and timing   |
+------------------------------------------------------------------------+
+-[3] TerminalInput ------------------------------------------------------+
| Working directory | multiline command draft              [Record draft] |
| Ctrl+Enter records; Alt+Up/Down browses local command history           |
+------------------------------------------------------------------------+
+-[4] TerminalStatusBar: Disconnected | N local entries | [Follow output] -+
+------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | TerminalToolbar | components/sandbox/terminal-panel.tsx:40 | Sandbox plus icon-and-text connection/runtime Badges are at `:48-56`; Clear/Copy/Interrupt at `:58-71`; settings at `:72-88`; working directory and execution state at `:90-95` |
| [2] | TerminalOutput | components/sandbox/terminal-panel.tsx:106 | Keyboard-focusable `role="log"`, visible focus ring and terminal tokens are at `:113-124`; disconnected shadcn Empty at `:126-137`; local command history at `:139-164` |
| [3] | TerminalInput | components/sandbox/terminal-panel.tsx:181 | Multiline Textarea and fixed input region are at `:184-228`; keyboard handling is at `:196-211`; unsupported mode labels the action `Record draft` (`:219-224`) |
| [4] | TerminalStatusBar and follow control | components/sandbox/terminal-panel.tsx:231 | Connection and local-entry count are at `:231-238`; the conditional Follow output Button is rendered by `TerminalPanel` at `:460-463` |

`TerminalAdapter` defines session connection/execution states, working directory, streamed output,
exit code, duration, interruption and disconnect contracts (`types.ts:41-83`). The current
`DisconnectedTerminalAdapter` always returns Disconnected with no shell working directory and
Unsupported execution/interrupt operations (`terminal-adapter.ts:5-29`). It never invents a PTY,
stdout, stderr, exit code, runtime or successful connection. Its expected Disconnected result has
`error: null` (`terminal-adapter.ts:9-17`), so it does not render an error banner; only an actual
connection failure creates an error session and visible banner (`terminal-panel.tsx:291-303`,
`:439-444`).

## States

- `useSandboxWorkspaces` first calls `host.projectSandboxes(project)` and marks every `unread`
  Sandbox as Loading (`use-sandbox-workspaces.ts:67-109`). It then calls `host.sandbox(name)` for
  each unread record with at most three concurrent detail reads (`:111-124`).
- Same-project refresh retains the entry array but marks every retained Sandbox Loading, while an
  actual Project change clears it (`use-sandbox-workspaces.ts:73-91`). The split and TerminalPanel
  therefore stay mounted and preserve local drafts/history, but retained Workspaces do not count
  as freshly confirmed; refresh failure retains entries as explicit per-Sandbox errors (`:125-133`).
- Only a successfully read Sandbox contributes Workspace rows (`use-sandbox-workspaces.ts:9-31`).
  Loading shows `Reading Workspace details...`; per-Sandbox failure keeps its recorded runtime
  state and shows an error Alert with Retry (`workspace-sidebar.tsx:91-107`). Neither state is
  treated as an empty mount list.
- `No Workspace mounted` appears only after that Sandbox detail read succeeds with zero rows;
  `No Sandboxes for this project` is a separate shared Empty (`workspace-sidebar.tsx:72-74`,
  `:108-112`). Other Sandboxes remain usable when one detail read fails.
- Runtime Badges display the SDK state and an in-flight operation as Busy without deriving a new
  runtime state (`workspace-sidebar.tsx:82-89`). Mounted is shown only for confirmed detail rows
  (`:111`). Unknown, Busy, Error and unread states do not enable unmount.
- Terminal drafts and history are keyed by exact Workspace ref and survive selection changes and
  disconnects (`terminal-panel.tsx:241-262`). Explicit Clear removes only the active local history;
  Copy and Clear are disabled when it is empty (`:416-437`).
- Submitting without a connected execution-capable adapter appends a local `not-executed` entry
  with empty output and null exit/duration fields (`terminal-panel.tsx:334-355`). The visible label
  says `Not executed - no command was sent` (`:149-154`).
- Execution and interrupt callbacks always target their originating command history, but update
  current session/executing state only when generation and session id still match
  (`terminal-panel.tsx:356-374`, `:396-411`). A stale completion cannot clear or overwrite a newer
  terminal session.
- Connection identity includes Workspace ref, runtime id, revision, root and base Layer
  (`terminal-panel.tsx:251-260`). Cleanup disconnects owned Connected/Error sessions with handled
  rejections, disconnects qualifying late connections after cleanup, and reconnects on identity
  changes (`:264-314`).
- Auto-scroll follows output only while enabled; manual scrolling near the bottom controls the
  Follow output state (`terminal-panel.tsx:110-123`, `:460-463`). Ctrl+C calls interruption only
  for a supported, executing adapter and otherwise preserves normal copy behavior (`:196-211`).

## Menus and dialogs

```text
+-[1] Workspace detail Sheet (right, sm:max-w-lg) ------------------------+
| Workspace name  (Mounted) (Runtime) (Busy when applicable)             |
| A LayerFS Workspace mounted in its Sandbox                             |
+------------------------------------------------------------------------+
| [2] Flat facts: Project, Sandbox, runtime, Session, Branch and IDs      |
|     [Copy path] [Copy ref] [Open Project] [Open Session when recorded]  |
|     Disabled-unmount explanation for unconfirmed or non-idle states     |
+------------------------------------------------------------------------+
| [3] SheetFooter: [Unmount Workspace]                                   |
+------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | WorkspaceDetailPanel Sheet | components/sandbox/workspace-detail.tsx:58 | Controlled Sheet and header are at `:58-76`; status Badges pair icons with text, and SheetDescription supplies the accessible description |
| [2] | Facts and related actions | components/sandbox/workspace-detail.tsx:78 | Flat fact grid is at `:78-92`; path/ref copy and recorded-object links at `:94-103`; disabled-state explanation at `:105-109` |
| [3] | Unmount SheetFooter | components/sandbox/workspace-detail.tsx:111 | Unmount is disabled for pending mutations or when `sandboxCanUnmount` rejects the current state (`:60`, `:111-115`) |

Clipboard success and failure have distinct icon, label and tooltip states; rejected writes do not
appear as successful copies (`workspace-detail.tsx:22-44`). Session navigation is rendered only
when a real Session id exists (`workspace-detail.tsx:99-103`).

```text
+-[1] Terminal settings Popover ------------------------------------------+
| Terminal settings                                                      |
| Real shell and PTY settings require a terminal Host API.               |
| Auto-scroll output                                            [Switch] |
+------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Terminal settings Popover | components/sandbox/terminal-panel.tsx:72 | Settings trigger, explanation and accessible auto-scroll Switch occupy `:72-88`; no unavailable shell preference is presented as active |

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
| [1] | Exact Workspace confirmation | components/sandbox/sandbox-workspace-page.tsx:262 | Shared ConfirmActionDialog receives the immutable ref, snapshot status, impact, pending and disabled states at `:262-286`; Cancel cannot close it while mutation is pending |
| [2] | Revalidation and mutation errors | components/sandbox/sandbox-workspace-page.tsx:106 | Confirmation rereads `host.sandbox` at `:112`, rejects a stale match at `:113-116`, calls `host.unmountWorkspace(ref, false)` at `:117`, and preserves failures as explicit mutation errors at `:121-126` |

The snapshot captures `workspaceRef`, Sandbox, runtime id, revision, path, Branch, root, name, base
and base Layer (`types.ts:32-43`, `use-sandbox-workspaces.ts:35-47`). Confirmation requires a
currently unmountable Sandbox and exact field equality on the fresh detail read
(`use-sandbox-workspaces.ts:50-64`). Busy, Unknown, refusal, missing or changed Workspaces
invalidate the confirmation instead of being treated as idle.

The Host mutation has no expected-revision compare-and-delete token. The final detail reread
invalidates observed stale confirmations, but the read and DELETE are not atomic; a remount after
that read can still race. The UI therefore does not claim an atomic stale-operation guarantee.

## Notes

- All Project, Sandbox and Workspace facts come from real Host reads; there is no mock mount data.
- The disconnected terminal is an adapter boundary for future PTY/WebSocket execution, not a shell.
- Missing Session associations and update times remain `Not reported`, never inferred from paths.
- `Open Project Workspaces` reuses the existing Project tab rather than duplicating its mutations.
