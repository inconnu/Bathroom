/**
 * Saved-configuration persistence over a `StorageLike` (window.localStorage in the app, an in-memory fake in tests).
 *
 * Keys (all under `bathroom-planner:`):
 *  - `bathroom-planner:draft`        the autosaved working draft, `SavedConfig`-shaped
 *  - `bathroom-planner:configs`      the index, `[{id, name, updatedAt}]`
 *  - `bathroom-planner:config:<id>`  one full `SavedConfig`
 *
 * Safety rules (architecture invariant 7):
 *  - Every read is parsed and validated; a corrupt or invalid value is reported as a typed `StoreError` and left in
 *    place. Nothing is ever deleted or overwritten silently.
 *  - Nothing invalid is ever written: every config goes through `validateConfig` before it is stored.
 *  - A write that would replace a corrupt value is refused (the corrupt index blocks index writes; a corrupt config
 *    blocks updating that id). Only `saveDraft(..., {replaceCorrupt: true})` replaces a corrupt draft, and it first
 *    copies the corrupt text to `bathroom-planner:draft:corrupt`.
 *  - Storage exceptions (quota exceeded, storage disabled) are caught and returned as errors; multi-key writes are
 *    rolled back so a failed save leaves the previous good state.
 *
 * The clock and id generator are injected so tests are deterministic. No DOM access here.
 */
import { buildFloorPlan, type FloorPlan } from '../model/floorplan.ts';
import type { Layout } from '../model/layout.ts';
import {
  CONFIG_NAME_MAX_LENGTH,
  isConfigId,
  isTimestamp,
  makeConfig,
  normalizeConfigName,
  parseConfigJson,
  validateConfig,
  type ConfigError,
  type SavedConfig,
} from './schema.ts';

/** The subset of the Web Storage API the store uses. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const KEY_PREFIX = 'bathroom-planner:';
export const DRAFT_KEY = `${KEY_PREFIX}draft`;
export const CORRUPT_DRAFT_BACKUP_KEY = `${KEY_PREFIX}draft:corrupt`;
export const CONFIGS_INDEX_KEY = `${KEY_PREFIX}configs`;

export function configKey(id: string): string {
  return `${KEY_PREFIX}config:${id}`;
}

/** One entry in the configs index. */
export interface ConfigSummary {
  readonly id: string;
  readonly name: string;
  readonly updatedAt: string;
}

/** Why a store operation failed. `message` is user-facing text suitable for a toast. */
export type StoreError =
  /** A stored value is not valid JSON. */
  | { readonly kind: 'corrupt'; readonly key: string; readonly message: string }
  /** A stored or supplied value is JSON but fails validation. */
  | { readonly kind: 'invalid'; readonly key: string | null; readonly cause: ConfigError; readonly message: string }
  /** The storage quota was exceeded; nothing was changed. */
  | { readonly kind: 'quota'; readonly key: string; readonly message: string }
  /** Any other storage exception (e.g. storage disabled); nothing was changed. */
  | { readonly kind: 'storage'; readonly key: string; readonly message: string }
  | { readonly kind: 'not-found'; readonly key: string; readonly message: string }
  | { readonly kind: 'invalid-name'; readonly message: string };

export type StoreErrorKind = StoreError['kind'];

export type StoreResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: StoreError };

export interface StoreDeps {
  readonly storage: StorageLike;
  /** Current time as an ISO-8601 string. */
  readonly now: () => string;
  /** A fresh config id (letters, digits, `_`, `-`). */
  readonly newId: () => string;
  readonly plan?: FloorPlan;
}

/** Default clock for the app. */
export function systemClock(): string {
  return new Date().toISOString();
}

/** Default id generator for the app (a random UUID). */
export function randomConfigId(): string {
  return globalThis.crypto.randomUUID();
}

function ok<T>(value: T): StoreResult<T> {
  return { ok: true, value };
}

function err<T>(error: StoreError): StoreResult<T> {
  return { ok: false, error };
}

function isQuotaError(e: unknown): boolean {
  if (e === null || typeof e !== 'object') return false;
  const { name, code } = e as { name?: unknown; code?: unknown };
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014;
}

function storageError<T>(e: unknown, key: string, action: string): StoreResult<T> {
  if (isQuotaError(e)) {
    return err({ kind: 'quota', key, message: `Browser storage is full; could not ${action}. Nothing was changed.` });
  }
  const detail = e instanceof Error ? e.message : String(e);
  return err({ kind: 'storage', key, message: `Browser storage error; could not ${action}: ${detail}` });
}

function isSummary(value: unknown): value is ConfigSummary {
  if (value === null || typeof value !== 'object') return false;
  const s = value as Record<string, unknown>;
  return isConfigId(s.id) && typeof s.name === 'string' && isTimestamp(s.updatedAt);
}

function summaryOf(c: SavedConfig): ConfigSummary {
  return { id: c.id, name: c.name, updatedAt: c.updatedAt };
}

export interface SaveDraftOptions {
  /** Replace a corrupt draft (its text is first copied to `CORRUPT_DRAFT_BACKUP_KEY`). */
  readonly replaceCorrupt?: boolean;
}

export interface SaveInput {
  /** Update this existing config; omit to create a new one (Save As). */
  readonly id?: string;
  readonly name: string;
  readonly layout: Layout;
}

export interface ConfigStore {
  /** The draft, or null when none is stored. */
  loadDraft(): StoreResult<SavedConfig | null>;
  /** Validates and stores the draft. Refuses to replace a corrupt draft unless `replaceCorrupt`. */
  saveDraft(draft: SavedConfig, options?: SaveDraftOptions): StoreResult<SavedConfig>;
  clearDraft(): StoreResult<void>;
  /** The configs index (empty when none is stored). */
  listConfigs(): StoreResult<ConfigSummary[]>;
  loadConfig(id: string): StoreResult<SavedConfig>;
  /** Creates (no id) or updates (id) a named config, writing the config and the index. */
  saveConfig(input: SaveInput): StoreResult<SavedConfig>;
  renameConfig(id: string, name: string): StoreResult<SavedConfig>;
  /** Removes a config's key and index entry (a corrupt config can be deleted: this is an explicit user action). */
  deleteConfig(id: string): StoreResult<void>;
  /** Validates imported JSON text and stores it as a new config with a fresh id. */
  importConfig(text: string): StoreResult<SavedConfig>;
}

export function createConfigStore(deps: StoreDeps): ConfigStore {
  const { storage, now, newId } = deps;
  const plan = deps.plan ?? buildFloorPlan();

  function read(key: string): StoreResult<string | null> {
    try {
      return ok(storage.getItem(key));
    } catch (e) {
      return storageError(e, key, 'read saved data');
    }
  }

  /** Writes key/value pairs in order; if one fails, restores the earlier ones to their previous values. */
  function writeAll(entries: readonly (readonly [string, string])[], action: string): StoreResult<void> {
    const previous: [string, string | null][] = [];
    for (const [key, value] of entries) {
      let before: string | null;
      try {
        before = storage.getItem(key);
        storage.setItem(key, value);
      } catch (e) {
        rollback(previous);
        return storageError(e, key, action);
      }
      previous.push([key, before]);
    }
    return ok(undefined);
  }

  function rollback(previous: readonly (readonly [string, string | null])[]): void {
    for (const [key, before] of [...previous].reverse()) {
      try {
        if (before === null) storage.removeItem(key);
        else storage.setItem(key, before);
      } catch {
        // Best effort: restoring a value that was there a moment ago only fails if storage itself broke.
      }
    }
  }

  function parseStored(key: string, text: string): StoreResult<SavedConfig> {
    const result = parseConfigJson(text, plan);
    if (result.ok) return ok(result.value);
    if (result.error.kind === 'parse') {
      return err({ kind: 'corrupt', key, message: `Saved data at ${key} is corrupt (not valid JSON); it was left untouched.` });
    }
    return err({
      kind: 'invalid',
      key,
      cause: result.error,
      message: `Saved data at ${key} is invalid and was left untouched: ${result.error.message}`,
    });
  }

  function validateForWrite(config: SavedConfig): StoreResult<SavedConfig> {
    const result = validateConfig(config, plan);
    if (result.ok) return ok(result.value);
    return err({ kind: 'invalid', key: null, cause: result.error, message: result.error.message });
  }

  function readIndex(): StoreResult<ConfigSummary[]> {
    const raw = read(CONFIGS_INDEX_KEY);
    if (!raw.ok) return raw;
    if (raw.value === null) return ok([]);
    let value: unknown;
    try {
      value = JSON.parse(raw.value);
    } catch {
      return err({
        kind: 'corrupt',
        key: CONFIGS_INDEX_KEY,
        message: 'The saved-plans list is corrupt (not valid JSON); it was left untouched.',
      });
    }
    const valid =
      Array.isArray(value) &&
      value.every(isSummary) &&
      new Set(value.map((s: ConfigSummary) => s.id)).size === value.length;
    if (!valid) {
      return err({
        kind: 'corrupt',
        key: CONFIGS_INDEX_KEY,
        message: 'The saved-plans list is corrupt (unexpected format); it was left untouched.',
      });
    }
    return ok((value as ConfigSummary[]).map(({ id, name, updatedAt }) => ({ id, name, updatedAt })));
  }

  function readConfig(id: string): StoreResult<SavedConfig> {
    const key = configKey(id);
    const raw = read(key);
    if (!raw.ok) return raw;
    if (raw.value === null) return err({ kind: 'not-found', key, message: 'That saved plan no longer exists.' });
    const parsed = parseStored(key, raw.value);
    if (!parsed.ok) return parsed;
    if (parsed.value.id !== id) {
      return err({
        kind: 'corrupt',
        key,
        message: `Saved data at ${key} belongs to a different plan id; it was left untouched.`,
      });
    }
    return parsed;
  }

  function withSummary(index: readonly ConfigSummary[], c: SavedConfig): ConfigSummary[] {
    const s = summaryOf(c);
    return index.some((e) => e.id === c.id) ? index.map((e) => (e.id === c.id ? s : e)) : [...index, s];
  }

  /** Stores a validated config and its index entry together. */
  function store(config: SavedConfig, index: readonly ConfigSummary[], action: string): StoreResult<SavedConfig> {
    const valid = validateForWrite(config);
    if (!valid.ok) return valid;
    const c = valid.value;
    const written = writeAll(
      [
        [configKey(c.id), JSON.stringify(c)],
        [CONFIGS_INDEX_KEY, JSON.stringify(withSummary(index, c))],
      ],
      action,
    );
    return written.ok ? ok(c) : written;
  }

  function checkName(name: string): StoreResult<string> {
    const n = normalizeConfigName(name);
    if (n === null) {
      return err({ kind: 'invalid-name', message: `Plan name must be 1-${String(CONFIG_NAME_MAX_LENGTH)} characters.` });
    }
    return ok(n);
  }

  /** A fresh id not already used in the index or storage. */
  function freshId(index: readonly ConfigSummary[]): StoreResult<string> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const id = newId();
      if (!isConfigId(id) || index.some((e) => e.id === id)) continue;
      const existing = read(configKey(id));
      if (!existing.ok) return existing;
      if (existing.value === null) return ok(id);
    }
    return err({ kind: 'storage', key: CONFIGS_INDEX_KEY, message: 'Could not generate a new plan id.' });
  }

  function create(name: string, layout: Layout, action: string): StoreResult<SavedConfig> {
    const n = checkName(name);
    if (!n.ok) return n;
    const index = readIndex();
    if (!index.ok) return index;
    const id = freshId(index.value);
    if (!id.ok) return id;
    const t = now();
    return store(makeConfig(layout, { id: id.value, name: n.value, createdAt: t, updatedAt: t }), index.value, action);
  }

  return {
    loadDraft() {
      const raw = read(DRAFT_KEY);
      if (!raw.ok) return raw;
      if (raw.value === null) return ok(null);
      return parseStored(DRAFT_KEY, raw.value);
    },

    saveDraft(draft, options = {}) {
      const valid = validateForWrite(draft);
      if (!valid.ok) return valid;
      const existing = read(DRAFT_KEY);
      if (!existing.ok) return existing;
      const entries: [string, string][] = [];
      if (existing.value !== null && !parseStored(DRAFT_KEY, existing.value).ok) {
        if (options.replaceCorrupt !== true) {
          return err({
            kind: 'corrupt',
            key: DRAFT_KEY,
            message: 'The autosaved draft is corrupt; it was left untouched and autosave is paused.',
          });
        }
        entries.push([CORRUPT_DRAFT_BACKUP_KEY, existing.value]);
      }
      entries.push([DRAFT_KEY, JSON.stringify(valid.value)]);
      const written = writeAll(entries, 'autosave the draft');
      return written.ok ? ok(valid.value) : written;
    },

    clearDraft() {
      try {
        storage.removeItem(DRAFT_KEY);
      } catch (e) {
        return storageError(e, DRAFT_KEY, 'clear the draft');
      }
      return ok(undefined);
    },

    listConfigs() {
      return readIndex();
    },

    loadConfig(id) {
      if (!isConfigId(id)) return err({ kind: 'not-found', key: configKey(id), message: 'That saved plan does not exist.' });
      return readConfig(id);
    },

    saveConfig(input) {
      if (input.id === undefined) return create(input.name, input.layout, 'save the plan');
      const n = checkName(input.name);
      if (!n.ok) return n;
      const index = readIndex();
      if (!index.ok) return index;
      const current = readConfig(input.id);
      if (!current.ok) return current;
      const c = makeConfig(input.layout, {
        id: input.id,
        name: n.value,
        createdAt: current.value.createdAt,
        updatedAt: now(),
      });
      return store(c, index.value, 'save the plan');
    },

    renameConfig(id, name) {
      const n = checkName(name);
      if (!n.ok) return n;
      const index = readIndex();
      if (!index.ok) return index;
      const current = readConfig(id);
      if (!current.ok) return current;
      return store({ ...current.value, name: n.value, updatedAt: now() }, index.value, 'rename the plan');
    },

    deleteConfig(id) {
      const index = readIndex();
      if (!index.ok) return index;
      const key = configKey(id);
      const inIndex = index.value.some((e) => e.id === id);
      const raw = read(key);
      if (!raw.ok) return raw;
      if (!inIndex && raw.value === null) return err({ kind: 'not-found', key, message: 'That saved plan does not exist.' });
      const rest = index.value.filter((e) => e.id !== id);
      try {
        storage.setItem(CONFIGS_INDEX_KEY, JSON.stringify(rest));
      } catch (e) {
        return storageError(e, CONFIGS_INDEX_KEY, 'delete the plan');
      }
      try {
        storage.removeItem(key);
      } catch (e) {
        // Put the index entry back so the list still matches storage.
        rollback([[CONFIGS_INDEX_KEY, JSON.stringify(index.value)]]);
        return storageError(e, key, 'delete the plan');
      }
      return ok(undefined);
    },

    importConfig(text) {
      const parsed = parseConfigJson(text, plan);
      if (!parsed.ok) {
        return err({ kind: 'invalid', key: null, cause: parsed.error, message: `Import failed: ${parsed.error.message}` });
      }
      return create(parsed.value.name, parsed.value.layout, 'import the plan');
    },
  };
}
