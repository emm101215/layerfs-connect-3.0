# Settings

Source: `src/renderer/src/components/settings/settings-page.tsx`     Opens from: sidebar Settings (`#/settings`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Settings

```text
+-[1] PageHeader ------------------------------------------------------------------------------+
| Settings                                                                                     |
+----------------------------------------------------------------------------------------------+
| [2] Language                                              [v English        ]                |
|                                                                                              |
| [3] LayerFS runtime                                              <v> Available               |
|     LayerFS version  2.0.0               Stores          4                                   |
|     LayerFS CLI      /path/layerfs       LayerFS home    /state/home-2                       |
|     State directory  /state              Native daemon   Recorded                            |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader | components/settings/settings-page.tsx:25 | The page's title |
| [2] | Language | components/settings/settings-page.tsx:31 | A Select (`data-testid="language-switcher"`) that changes the language at once and keeps the page |
| [3] | LayerFS runtime | components/settings/settings-page.tsx:50 | `GET /api/status`: what Connect runs LayerFS with, and whether it can |

## States

- Reading: `Loading` beside a Language Select that already works. Failed: `LoadError` with the original code and Retry; with facts shown it stands above them.
- No CLI configured: `Unavailable` in amber, and the CLI fact says so. Native daemon is left out when the Host reports none.
- Read again once the Host is back after it was away (`shell.md`).

## Menus and dialogs

None besides the Language Select: `English` and the Chinese native name, each with its `lang`.

## Notes

- There are no model, agent, extension, Backup, Bucket or Machine settings.
