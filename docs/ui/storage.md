# Storage

Source: `src/renderer/src/components/storage/storage-page.tsx`, `src/renderer/src/components/storage/store-row.tsx`, `src/renderer/src/components/storage/store-page.tsx`, `src/renderer/src/components/storage/job-progress.tsx`, `src/renderer/src/components/storage/needs-attention.tsx`, `src/renderer/src/components/storage/storage-dialogs.tsx`, `src/renderer/src/components/strata/strata-column.tsx`     Opens from: sidebar Storage (`#/storage`); a Store's page from its plate (`#/storage?focus=store:<name>`)
Legend file paths are relative to `src/renderer/src/`; sample names and values in diagrams are illustrative only.

## Stores

```text
+-[1] PageHeader ------------------------------------------------------------------------------+
| Storage  254 MB  [2] <!> Doctor: 2 findings [v]                <refresh>  [+ New Store]*     |
+-[3] StrataColumn --------------------------+-[4] StoreRow ------------------------------------+
|       /  plate, as thick as  \             | studio     ###... pushing...  5 projects  184 MB  |
|       |  the Store is big    |  ---------- |                                                   |
|       /  plate               \  ---------- | team       <x> Push failed    2 projects  62.0 MB |
|       /  plate               \  ---------- | archive    <!> Down           1 project    8.0 MB |
|       (  outline             )  ---------- | warehouse                     0 projects  Postgr. |
+--------------------------------------------+--------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader | components/storage/storage-page.tsx:203 | The size of every measured Store together beside the title; Refresh shows on hover or focus |
| [2] | DoctorButton, DoctorFindings | components/storage/needs-attention.tsx:22 | Only when `layerfs doctor` found something or did not answer; opens each finding with its entity and the call that fixes it |
| [3] | StrataColumn | components/strata/strata-column.tsx:49 | One plate per Store, biggest first, as thick as its size; an outline when LayerFS does not report one. Sizes are 64-bit integers, compared and added exactly (`data/exact.ts`), every byte in the tooltip |
| [4] | StoreRow | components/storage/store-row.tsx:99 | Name, a word only when something is wrong or under way, projects, and size or `PostgreSQL`; its menu shows on hover or focus |

- Pointing at a row or its plate slides that plate out in the accent color. Pressing either opens the Store's page, and that plate is the one the page starts from.
- A Store that is idle, in use or ready has no word (`CALM`, components/storage/store-row.tsx:45). A Store on another machine names it after its own name.
- `JobMark` (components/storage/job-progress.tsx:50) is the same bar as `JobNow` on the Store's page, small.

## Store page

```text
+-[1] PageHeader (size="md") ------------------------------------------------------------------+
| < Storage   team  62.0 MB                                      <i> [...]  [+ Add project]*   |
+-[2] JobNow ----------------------------------------------------------------------------------+
| Push to docker failed at verify                                                              |
| ##############################################################.........................      |
| took 1 min 40 s                                                                              |
| NoSpace: no space left on docker                                                             |
| [Try again] [Dismiss]                                                                        |
+-[3] StrataColumn ----------------------------------------------------------------------------+
|       /  plate  \  ----------  pixel-forge                                       21 days ago |
|       /  plate  \  ----------  tide-api                                          23 days ago |
+-[4] JobHistory ------------------------------------------------------------------------------+
| Activity   Pushed to docker                                            62.0 MB     2 h ago   |
+----------------------------------------------------------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | PageHeader | components/storage/store-page.tsx:42 | Name and size; `i` holds family, the machine its file is on, file and WAL size (or database and server), created, and what has it open, or Unknown when LayerFS did not say (components/storage/store-page.tsx:142); the same menu as its row |
| [2] | JobNow, OpNow | components/storage/job-progress.tsx:67 | The bar across the page with step, speed and time left; or why it stopped and what to do. `OpNow` says what another client is doing to the Store |
| [3] | StrataColumn | components/storage/store-page.tsx:106 | One plate per project, newest first, all as thick: LayerFS does not say how much of a Store each takes. Pressing one opens the project |
| [4] | JobHistory | components/storage/job-progress.tsx:119 | Transfers since this window opened, one line each; one that failed opens to its refusal |

## States

- Reading: `Loading`. Failed with nothing cached: `LoadError` with Retry; failed with a list: `AsyncBanner kind="stale"`. No Stores: `Empty`. A refused action: `Notice` with the refusal in LayerFS's words.
- Words beside a name: `Down` and other states in red or amber, `Connection lost`, `Low space reported`, `Unresolved`, or what another client is doing. The reason is in the word's tooltip and on the Store's page.
- A transfer whose end LayerFS could not confirm reads `Unknown result` in amber, never as done.
- Status refused: `Status unknown`, or `Busy`, on the row and the refusal in LayerFS's words on the Store's page. Who has it open is then Unknown (`data/store-status.ts`).
- Push needs a Store nobody has open, as LayerFS does: it is offered only when a status was read that counts nobody (`isFree`). Otherwise the menu says why beside it: `Use unknown`, `In use`, `Busy` or `Status unknown`.
- Store down: the reason in red under the header. Unresolved: `UnresolvedCalls` with the commands that clear it.

## Menus and dialogs

```text
+-[1] StoreMenu -----------------------+
| Add project                          |
| Start <machine>   (when it stopped)  |
| Push to...   why not (in the home)   |
| Pull to home      (on a machine)     |
| Move to another machine...           |
|                                      |
| Remove... / Disconnect...            |
+--------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | StoreMenu | components/storage/store-row.tsx:122 | The moves that fit where the Store is; Remove for a SQLite Store, Disconnect for PostgreSQL |

```text
+-[1] FormSheet ------------------------------+   +-[2] ConfirmByName --------------------------+
| New Store                               [x] |   | Remove studio?                              |
| Name  [__________________________________]  |   | The Store and all its projects go for good. |
| (|SQLite|) ( PostgreSQL )                   |   | Type studio to confirm                      |
|                                             |   | [________________________________________]  |
|                       [Cancel]  [Create]*   |   |                       [Cancel]  [Remove]    |
+---------------------------------------------+   +---------------------------------------------+
```

| [n] | Component | file:line | one line |
|---|---|---|---|
| [1] | FormSheet | components/storage/storage-dialogs.tsx:40 | `NewDialog` (components/storage/new-dialog.tsx:13) and `PlaceSheet` (components/storage/storage-dialogs.tsx:119) for Push and Move: fields, one submit, a refusal under the fields |
| [2] | ConfirmByName | components/storage/dialogs/confirm-by-name.tsx:22 | On `ConfirmActionDialog`; the name is typed only where data is lost, and its field has the focus |

`PlaceSheet` lists machines that take SQLite Stores with their state, says how much room the chosen one has, offers Start when it is stopped, and names what still holds the Store.

## Notes

- There are no Backup, Restore, Bucket or Machine entries. Machine names are plain facts.
- A PostgreSQL password is a reference (`env:` or `file:`) that LayerFS resolves; it is never typed here.
