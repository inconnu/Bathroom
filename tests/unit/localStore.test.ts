import { describe, expect, it } from 'vitest';
import { buildFloorPlan } from '../../src/model/floorplan.ts';
import { starterLayout, type Layout, type PlacedObject } from '../../src/model/layout.ts';
import {
  CONFIGS_INDEX_KEY,
  CORRUPT_DRAFT_BACKUP_KEY,
  DRAFT_KEY,
  KEY_PREFIX,
  configKey,
  createConfigStore,
  randomConfigId,
  systemClock,
  type StorageLike,
  type StoreResult,
} from '../../src/store/localStore.ts';
import { makeConfig, serializeConfig, type SavedConfig } from '../../src/store/schema.ts';

const plan = buildFloorPlan();

/** In-memory StorageLike with failure injection. */
class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  /** Throw a quota error on setItem for keys matching this predicate. */
  quotaOn: ((key: string) => boolean) | null = null;
  failGet = false;
  failRemove = false;

  getItem(key: string): string | null {
    if (this.failGet) throw new Error('SecurityError: storage disabled');
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.quotaOn?.(key) === true) {
      const e = new Error('quota');
      e.name = 'QuotaExceededError';
      throw e;
    }
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    if (this.failRemove) throw new Error('remove failed');
    this.map.delete(key);
  }
  snapshot(): Record<string, string> {
    return Object.fromEntries(this.map);
  }
}

function setup(ids: string[] = ['id-1', 'id-2', 'id-3', 'id-4', 'id-5']) {
  const storage = new MemoryStorage();
  let tick = 0;
  const queue = [...ids];
  const store = createConfigStore({
    storage,
    plan,
    now: () => new Date(Date.UTC(2026, 11, 19, 12, 0, tick++)).toISOString(),
    newId: () => queue.shift() ?? '',
  });
  return { storage, store };
}

function value<T>(r: StoreResult<T>): T {
  if (!r.ok) throw new Error(`expected ok, got ${r.error.kind}: ${r.error.message}`);
  return r.value;
}

function error<T>(r: StoreResult<T>) {
  if (r.ok) throw new Error('expected failure');
  return r.error;
}

const starter = starterLayout(plan);
const moved: Layout = {
  schemaVersion: 1,
  objects: starter.objects.map((o) => (o.id === 'starter-toilet' ? { ...o, cx: o.cx + 0.25 } : o)),
};
const stackOverlap: PlacedObject = { id: 'bad', kind: 'toilet', cx: 24, cy: 183, w: 18, d: 28, rot: 0 };

describe('localStore: keys', () => {
  it('namespaces every key under bathroom-planner:', () => {
    expect(KEY_PREFIX).toBe('bathroom-planner:');
    expect(DRAFT_KEY).toBe('bathroom-planner:draft');
    expect(CONFIGS_INDEX_KEY).toBe('bathroom-planner:configs');
    expect(configKey('abc')).toBe('bathroom-planner:config:abc');
    expect(CORRUPT_DRAFT_BACKUP_KEY.startsWith(KEY_PREFIX)).toBe(true);
  });

  it('default clock and id generator produce valid values', () => {
    expect(Number.isNaN(Date.parse(systemClock()))).toBe(false);
    expect(randomConfigId()).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe('localStore: named configs', () => {
  it('saves a new config, indexes it and loads it back losslessly', () => {
    const { storage, store } = setup();
    expect(value(store.listConfigs())).toEqual([]);
    const saved = value(store.saveConfig({ name: ' Plan A ', layout: moved }));
    expect(saved).toMatchObject({ id: 'id-1', name: 'Plan A', schemaVersion: 1 });
    expect(saved.createdAt).toBe(saved.updatedAt);
    expect(value(store.listConfigs())).toEqual([{ id: 'id-1', name: 'Plan A', updatedAt: saved.updatedAt }]);
    expect(value(store.loadConfig('id-1'))).toEqual(saved);
    expect(value(store.loadConfig('id-1')).layout).toEqual(moved);
    expect(JSON.parse(storage.getItem(configKey('id-1')) ?? '')).toEqual(saved);
  });

  it('updates in place keeping createdAt; Save As makes a second config', () => {
    const { store } = setup();
    const a = value(store.saveConfig({ name: 'A', layout: starter }));
    const a2 = value(store.saveConfig({ id: a.id, name: 'A', layout: moved }));
    expect(a2.id).toBe(a.id);
    expect(a2.createdAt).toBe(a.createdAt);
    expect(a2.updatedAt > a.updatedAt).toBe(true);
    const b = value(store.saveConfig({ name: 'B', layout: starter }));
    expect(b.id).toBe('id-2');
    expect(value(store.listConfigs()).map((s) => s.id)).toEqual(['id-1', 'id-2']);
    expect(value(store.loadConfig('id-1')).layout).toEqual(moved);
    expect(value(store.loadConfig('id-2')).layout).toEqual(starter);
  });

  it('renames in the config and the index', () => {
    const { store } = setup();
    const a = value(store.saveConfig({ name: 'A', layout: starter }));
    const r = value(store.renameConfig(a.id, 'Renamed'));
    expect(r.name).toBe('Renamed');
    expect(value(store.loadConfig(a.id)).name).toBe('Renamed');
    expect(value(store.listConfigs())[0]?.name).toBe('Renamed');
    expect(error(store.renameConfig(a.id, '  ')).kind).toBe('invalid-name');
    expect(error(store.renameConfig('nope', 'X')).kind).toBe('not-found');
  });

  it('deletes the key and the index entry', () => {
    const { storage, store } = setup();
    const a = value(store.saveConfig({ name: 'A', layout: starter }));
    const b = value(store.saveConfig({ name: 'B', layout: starter }));
    value(store.deleteConfig(a.id));
    expect(storage.getItem(configKey(a.id))).toBeNull();
    expect(value(store.listConfigs()).map((s) => s.id)).toEqual([b.id]);
    expect(error(store.deleteConfig(a.id)).kind).toBe('not-found');
    expect(error(store.loadConfig(a.id)).kind).toBe('not-found');
    expect(error(store.loadConfig('../evil')).kind).toBe('not-found');
  });

  it('skips generated ids that are invalid or already used', () => {
    const { store } = setup(['id-1', 'id-1', 'bad id', 'id-2']);
    value(store.saveConfig({ name: 'A', layout: starter }));
    expect(value(store.saveConfig({ name: 'B', layout: starter })).id).toBe('id-2');
    expect(error(store.saveConfig({ name: 'C', layout: starter })).kind).toBe('storage');
  });

  it('refuses invalid names and invalid layouts without writing anything', () => {
    const { storage, store } = setup();
    expect(error(store.saveConfig({ name: '', layout: starter })).kind).toBe('invalid-name');
    const e = error(store.saveConfig({ name: 'X', layout: { schemaVersion: 1, objects: [stackOverlap] } }));
    expect(e.kind).toBe('invalid');
    if (e.kind === 'invalid') expect(e.cause.kind).toBe('placement');
    expect(e.message).toMatch(/sewer-stack wall/);
    expect(storage.map.size).toBe(0);
  });
});

describe('localStore: import', () => {
  it('imports an exported file under a new id with an equal layout', () => {
    const { store } = setup();
    const a = value(store.saveConfig({ name: 'Shared', layout: moved }));
    const imported = value(store.importConfig(serializeConfig(a)));
    expect(imported.id).not.toBe(a.id);
    expect(imported.name).toBe('Shared');
    expect(imported.layout).toEqual(a.layout);
    expect(value(store.listConfigs())).toHaveLength(2);
  });

  it('rejects malformed JSON, wrong schema and stack-wall/out-of-room layouts, changing nothing', () => {
    const { storage, store } = setup();
    value(store.saveConfig({ name: 'Good', layout: starter }));
    const before = storage.snapshot();
    const base = makeConfig(starter, { id: 'x', name: 'Imp', createdAt: '2026-01-01T00:00:00Z' });
    const outside: PlacedObject = { ...stackOverlap, id: 'out', cx: 120, cy: 200 };
    const cases: [string, string][] = [
      ['{not json', 'parse'],
      ['{"foo": 1}', 'unsupported-version'],
      [JSON.stringify({ ...base, schemaVersion: 99 }), 'unsupported-version'],
      [JSON.stringify({ ...base, layout: { schemaVersion: 1, objects: [stackOverlap] } }), 'placement'],
      [JSON.stringify({ ...base, layout: { schemaVersion: 1, objects: [outside] } }), 'placement'],
    ];
    for (const [text, cause] of cases) {
      const e = error(store.importConfig(text));
      expect(e.kind).toBe('invalid');
      if (e.kind === 'invalid') expect(e.cause.kind).toBe(cause);
      expect(e.message).toMatch(/^Import failed: /);
    }
    expect(storage.snapshot()).toEqual(before);
  });
});

describe('localStore: corrupt stored data is reported and never overwritten', () => {
  it('corrupt index: listing reports it; saves, renames, deletes and imports leave it untouched', () => {
    const { storage, store } = setup();
    const a = value(store.saveConfig({ name: 'A', layout: starter }));
    for (const bad of ['{oops', '{"not":"array"}', '[{"id":"x"}]', `[${JSON.stringify({ id: 'a', name: 'n', updatedAt: '2026-01-01' })},${JSON.stringify({ id: 'a', name: 'm', updatedAt: '2026-01-01' })}]`]) {
      storage.map.set(CONFIGS_INDEX_KEY, bad);
      const before = storage.snapshot();
      expect(error(store.listConfigs())).toMatchObject({ kind: 'corrupt', key: CONFIGS_INDEX_KEY });
      expect(error(store.saveConfig({ name: 'B', layout: starter })).kind).toBe('corrupt');
      expect(error(store.saveConfig({ id: a.id, name: 'A', layout: moved })).kind).toBe('corrupt');
      expect(error(store.renameConfig(a.id, 'Z')).kind).toBe('corrupt');
      expect(error(store.deleteConfig(a.id)).kind).toBe('corrupt');
      expect(error(store.importConfig(serializeConfig(a))).kind).toBe('corrupt');
      expect(storage.snapshot()).toEqual(before);
      // The config itself still loads.
      expect(value(store.loadConfig(a.id))).toEqual(a);
    }
  });

  it('corrupt or invalid config: load reports it, update/rename refuse, explicit delete is allowed', () => {
    const { storage, store } = setup();
    const a = value(store.saveConfig({ name: 'A', layout: starter }));
    const invalid = { ...a, layout: { schemaVersion: 1, objects: [stackOverlap] } };
    const variants: [string, string][] = [
      ['garbage{', 'corrupt'],
      [JSON.stringify(invalid), 'invalid'],
      [JSON.stringify({ ...a, id: 'other' }), 'corrupt'],
    ];
    for (const [text, kind] of variants) {
      storage.map.set(configKey(a.id), text);
      const before = storage.snapshot();
      const e = error(store.loadConfig(a.id));
      expect(e).toMatchObject({ kind, key: configKey(a.id) });
      expect(e.message).toMatch(/left untouched/);
      expect(error(store.saveConfig({ id: a.id, name: 'A', layout: moved })).kind).toBe(kind);
      expect(error(store.renameConfig(a.id, 'B')).kind).toBe(kind);
      expect(storage.snapshot()).toEqual(before);
    }
    value(store.deleteConfig(a.id));
    expect(storage.getItem(configKey(a.id))).toBeNull();
    expect(value(store.listConfigs())).toEqual([]);
  });

  it('a config key missing from the index can still be deleted', () => {
    const { storage, store } = setup();
    storage.map.set(configKey('orphan'), 'x');
    value(store.deleteConfig('orphan'));
    expect(storage.getItem(configKey('orphan'))).toBeNull();
  });
});

describe('localStore: draft', () => {
  const draft = (layout: Layout = moved): SavedConfig =>
    makeConfig(layout, { id: 'draft', name: 'Working', createdAt: '2026-12-19T00:00:00.000Z' });

  it('is null when absent, round-trips losslessly and clears', () => {
    const { storage, store } = setup();
    expect(value(store.loadDraft())).toBeNull();
    value(store.saveDraft(draft()));
    expect(value(store.loadDraft())).toEqual(draft());
    expect(storage.getItem(DRAFT_KEY)).not.toBeNull();
    value(store.clearDraft());
    expect(value(store.loadDraft())).toBeNull();
  });

  it('never writes an invalid draft', () => {
    const { storage, store } = setup();
    value(store.saveDraft(draft()));
    const before = storage.snapshot();
    const e = error(store.saveDraft(draft({ schemaVersion: 1, objects: [stackOverlap] })));
    expect(e.kind).toBe('invalid');
    expect(storage.snapshot()).toEqual(before);
  });

  it('reports a corrupt draft, refuses to overwrite it, and backs it up when replacing', () => {
    const { storage, store } = setup();
    storage.map.set(DRAFT_KEY, '{"schemaVersion":1,');
    expect(error(store.loadDraft())).toMatchObject({ kind: 'corrupt', key: DRAFT_KEY });
    const e = error(store.saveDraft(draft()));
    expect(e.kind).toBe('corrupt');
    expect(storage.getItem(DRAFT_KEY)).toBe('{"schemaVersion":1,');
    value(store.saveDraft(draft(), { replaceCorrupt: true }));
    expect(storage.getItem(CORRUPT_DRAFT_BACKUP_KEY)).toBe('{"schemaVersion":1,');
    expect(value(store.loadDraft())).toEqual(draft());
  });

  it('reports a schema-invalid draft as invalid', () => {
    const { storage, store } = setup();
    storage.map.set(DRAFT_KEY, JSON.stringify({ ...draft(), schemaVersion: 7 }));
    const e = error(store.loadDraft());
    expect(e.kind).toBe('invalid');
    if (e.kind === 'invalid') expect(e.cause.kind).toBe('unsupported-version');
  });
});

describe('localStore: storage failures are surfaced, and leave the previous state', () => {
  it('quota on the config key: nothing written', () => {
    const { storage, store } = setup();
    const a = value(store.saveConfig({ name: 'A', layout: starter }));
    const before = storage.snapshot();
    storage.quotaOn = (k) => k.startsWith(`${KEY_PREFIX}config:`);
    expect(error(store.saveConfig({ name: 'B', layout: starter }))).toMatchObject({ kind: 'quota' });
    expect(error(store.saveConfig({ id: a.id, name: 'A', layout: moved })).kind).toBe('quota');
    expect(storage.snapshot()).toEqual(before);
  });

  it('quota on the index after the config was written: config write rolled back', () => {
    const { storage, store } = setup();
    const a = value(store.saveConfig({ name: 'A', layout: starter }));
    const before = storage.snapshot();
    storage.quotaOn = (k) => k === CONFIGS_INDEX_KEY;
    const e = error(store.saveConfig({ name: 'B', layout: starter }));
    expect(e.kind).toBe('quota');
    expect(e.message).toMatch(/storage is full/);
    expect(error(store.saveConfig({ id: a.id, name: 'A2', layout: moved })).kind).toBe('quota');
    expect(error(store.deleteConfig(a.id)).kind).toBe('quota');
    expect(storage.snapshot()).toEqual(before);
  });

  it('quota on the draft keeps the old draft', () => {
    const { storage, store } = setup();
    const d = makeConfig(starter, { id: 'draft', name: 'W', createdAt: '2026-12-19T00:00:00Z' });
    value(store.saveDraft(d));
    storage.quotaOn = (k) => k === DRAFT_KEY;
    expect(error(store.saveDraft({ ...d, layout: moved })).kind).toBe('quota');
    expect(value(store.loadDraft())).toEqual(d);
  });

  it('a failed backup write leaves the corrupt draft in place', () => {
    const { storage, store } = setup();
    storage.map.set(DRAFT_KEY, 'junk');
    storage.quotaOn = (k) => k === DRAFT_KEY;
    const d = makeConfig(starter, { id: 'draft', name: 'W', createdAt: '2026-12-19T00:00:00Z' });
    expect(error(store.saveDraft(d, { replaceCorrupt: true })).kind).toBe('quota');
    expect(storage.getItem(DRAFT_KEY)).toBe('junk');
    expect(storage.getItem(CORRUPT_DRAFT_BACKUP_KEY)).toBeNull();
  });

  it('storage read/remove exceptions are reported as storage errors', () => {
    const { storage, store } = setup();
    const a = value(store.saveConfig({ name: 'A', layout: starter }));
    storage.failGet = true;
    expect(error(store.listConfigs()).kind).toBe('storage');
    expect(error(store.loadDraft()).kind).toBe('storage');
    expect(error(store.loadConfig(a.id)).kind).toBe('storage');
    storage.failGet = false;
    storage.failRemove = true;
    const before = storage.snapshot();
    expect(error(store.clearDraft()).kind).toBe('storage');
    expect(error(store.deleteConfig(a.id)).kind).toBe('storage');
    expect(storage.snapshot()).toEqual(before);
  });

  it('DOMException-style quota codes are recognized', () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw Object.assign(new Error('full'), { name: 'Error', code: 22 });
      },
      removeItem: () => undefined,
    };
    const s2 = createConfigStore({ storage, now: () => '2026-12-19T00:00:00Z', newId: () => 'n1' });
    expect(error(s2.saveConfig({ name: 'A', layout: starter })).kind).toBe('quota');
  });
});
