# Persistence (FEAT-010)

- `src/store/schema.ts`: `SavedConfig` v1, `validateConfig(unknown, plan?)` (runs `migrate` first, then fields,
  `isLayout`, catalog size range, and `invalidObjectIds` placement), `parseConfigJson(text)`, `serializeConfig`,
  `exportFileName(name)` -> `<name>.bathroom-plan.json`, `makeConfig(layout, {id, name, createdAt, updatedAt?})`.
  Errors are `ConfigError` (`parse | not-object | unsupported-version | invalid-field | invalid-layout | placement`),
  each with a toast-ready `message`. `placement` lists `objectIds` and `reasons` (`overlaps-stack-wall | outside-room`).
- `MIGRATIONS` is keyed by from-version; empty in v1. Add `1: raw => ({...raw, schemaVersion: 2, ...})` for v2.
- `src/store/localStore.ts`: `createConfigStore({storage, now, newId, plan?})`. In the app pass
  `window.localStorage`, `systemClock`, `randomConfigId`. Every method returns `StoreResult<T>`
  (`{ok:true,value}` / `{ok:false,error: StoreError}`), never throws for storage problems.
  `StoreError.kind`: `corrupt | invalid | quota | storage | not-found | invalid-name`; show `error.message` in `toast`.
- Methods: `loadDraft` (null if absent), `saveDraft(config, {replaceCorrupt?})`, `clearDraft`, `listConfigs`,
  `loadConfig(id)`, `saveConfig({id?, name, layout})` (no id = create / Save As; id = update keeping createdAt),
  `renameConfig`, `deleteConfig`, `importConfig(text)` (validates, new id, `Import failed: ...` message).
- Safety behavior the UI must expect:
  - A corrupt/invalid draft makes `loadDraft` fail; `saveDraft` then returns `corrupt` (autosave paused) until it is
    called with `{replaceCorrupt: true}`, which first copies the bad text to `bathroom-planner:draft:corrupt`.
    Suggested UI: toast on load, start from the Starter layout, and pass `replaceCorrupt: true` on the first autosave
    after the user edits.
  - A corrupt `bathroom-planner:configs` index blocks every write that touches the index (save, Save As, rename,
    delete, import) with a `corrupt` error; it is never rebuilt silently. Individual configs still load.
  - A corrupt config blocks update/rename of that id; explicit delete is allowed.
  - Multi-key writes roll back on failure (quota), so a failed save leaves the previous good state.
- The draft is `SavedConfig`-shaped; its `id`/`name` are the UI's choice (e.g. the active config id and name, so a
  reload can restore the active config name for VAL-STORE-003).

## Configurations UI (FEAT-011)

- `src/ui/configs.ts` (panel, `configs-panel` in the side column under the edit panel), `src/ui/toast.ts` (`toast`,
  fixed bottom-centre, `hidden` when idle, `data-kind="info|error"`, auto-hides after 4 s / 8 s for errors; reuse
  `toast.show(msg, kind)` for export/import), `src/ui/debounce.ts`, `src/store/draft.ts` (pure Save/Save As/draft
  helpers). App state gained `active: {id, name} | null`, `configs`, `configsError`.
- Semantics:
  - **Save** saves under the typed name: it updates the active plan when the name equals its name, otherwise it
    creates a new plan with that name. Empty name -> error toast.
  - **Save As** always creates a new plan; if the name box is empty or still the active name, it is named
    `<name> (copy)`. The original is untouched.
  - **Rename** renames the active plan to the typed name. **Delete** deletes the active plan after an in-panel
    confirm (`confirm-delete`, `btn-confirm-delete`, `btn-cancel-delete`; Escape cancels). Both are disabled when
    no plan is active. After delete the layout stays on screen, unsaved, and the name box clears.
  - Save/Save As/Rename work in Before too; they only ever read/write the After layout.
  - **Load** (click a `config-item-<id>`, which carries `data-id`, `data-name`, `data-active`) runs history
    `replace-layout`, so it is undoable; it switches to After. Undo restores the previous layout but keeps the loaded
    plan active.
- Autosave: any change of `history.present` or the active plan schedules a 500 ms debounced `saveDraft`; a pending
  drag is waited out; `pagehide` flushes, so even a reload inside the window keeps the last edit. The draft id is
  the active plan id, or `unsaved` (`UNSAVED_DRAFT_ID`) when none is active. On reload, a draft naming a plan that
  is no longer in the index restores the layout as unsaved (name box pre-filled with the old name).
- Start-up errors (corrupt draft, corrupt index, storage unavailable) are combined into one error toast. If
  `localStorage` cannot be accessed at all, an in-memory store is used for the session.

## Export / import (FEAT-012)

- `exportFile(layout, active, typedName, now, plan?)` in `src/store/draft.ts` (pure): names the file after the active
  plan, else the typed name, else `Unsaved plan`; id is the active id or `unsaved`; runs `validateConfig` first, so a
  bad file is never written. `btn-export` downloads it via a Blob object URL (no network) and shows an info toast.
- `input-import` (visually hidden file input inside the "Import…" label in the configs panel) reads the file, calls
  `store.importConfig` (validate + migrate + new id), then **loads** the imported plan: an undoable `replace-layout`
  that switches to After and makes it the active plan. Any failure is an error toast `Import failed: ...` and changes
  nothing (no storage write, no layout change). Files over 1 MB (`MAX_IMPORT_BYTES`) are refused before reading.
  Importing the same file twice creates two plans with the same name and different ids.
