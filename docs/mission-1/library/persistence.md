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
