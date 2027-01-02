# Legacy Live tab alias (redirects to Trajectory)

Source: `src/renderer/src/components/projects/project-view.tsx`     Opens from: legacy hash `#/projects/<key>/live` or `#live` (mapped to `trajectory`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Alias mapping view

```text
+-[1] Route tab resolver (project-view.tsx) -------------------------------------+
| input: "live" | "chats" | "sessions" | "runs"                                   |
| output: PROJECT_TABS id "trajectory" (see trajectory.md)                       |
+-------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | Trajectory alias branch | components/projects/project-view.tsx:53 | Maps legacy live/chats/sessions/runs ids to Trajectory tab |

## States

Same loading / empty / error / reconnecting states as Trajectory (`trajectory.md`); no separate Live page component is mounted.

## Menus and dialogs

Uses Trajectory Select menus only; see `trajectory.md` Menus and dialogs.

## Notes

Pre-3.0 documentation described a separate "Live" project tab (`live-tab.tsx`); LayerFS Connect 3.0 IA replaces that tab slot with Trajectory and keeps old slugs working as aliases.
