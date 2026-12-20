import { describe, expect, it } from 'vitest';
import { buildFloorPlan, stackWall } from '../../src/model/floorplan.ts';
import { starterLayout, type Layout, type PlacedObject } from '../../src/model/layout.ts';
import {
  CONFIG_NAME_MAX_LENGTH,
  CONFIG_SCHEMA_VERSION,
  MIGRATIONS,
  exportFileName,
  isConfigId,
  isTimestamp,
  makeConfig,
  migrate,
  normalizeConfigName,
  parseConfigJson,
  serializeConfig,
  validateConfig,
  type MigrationStep,
  type SavedConfig,
} from '../../src/store/schema.ts';

const plan = buildFloorPlan();
const T0 = '2026-12-19T12:00:00.000Z';
const T1 = '2026-12-19T12:05:00.000Z';

function config(layout: Layout = starterLayout(plan), extra: Partial<SavedConfig> = {}): SavedConfig {
  return { ...makeConfig(layout, { id: 'cfg-1', name: 'Starter', createdAt: T0, updatedAt: T1 }), ...extra };
}

function withObjects(...objects: PlacedObject[]): Layout {
  return { schemaVersion: 1, objects };
}

const toilet = (over: Partial<PlacedObject> = {}): PlacedObject => ({
  id: 't1',
  kind: 'toilet',
  cx: 60,
  cy: 230,
  w: 18,
  d: 28,
  rot: 0,
  ...over,
});

function errorOf(value: unknown) {
  const r = validateConfig(value, plan);
  if (r.ok) throw new Error('expected validation to fail');
  return r.error;
}

describe('schema: validateConfig', () => {
  it('accepts a valid config and round-trips it losslessly through JSON', () => {
    const c = config();
    expect(CONFIG_SCHEMA_VERSION).toBe(1);
    const r = validateConfig(JSON.parse(JSON.stringify(c)), plan);
    expect(r).toEqual({ ok: true, value: c });
    const r2 = parseConfigJson(serializeConfig(c), plan);
    expect(r2).toEqual({ ok: true, value: c });
  });

  it('accepts an empty layout and fractional coordinates exactly', () => {
    expect(validateConfig(config(withObjects()), plan).ok).toBe(true);
    const c = config(withObjects(toilet({ cx: 60.25, cy: 230.75, w: 18.5 })));
    const r = parseConfigJson(serializeConfig(c), plan);
    expect(r.ok && r.value).toEqual(c);
  });

  it('returns a normalized copy: trimmed name, unknown fields dropped', () => {
    const raw = { ...config(), name: '  Mine  ', extra: 1, layout: { ...starterLayout(plan), junk: true } };
    const r = validateConfig(raw, plan);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.name).toBe('Mine');
    expect(r.value).not.toHaveProperty('extra');
    expect(r.value.layout).not.toHaveProperty('junk');
    expect(r.value.layout).not.toBe(raw.layout);
  });

  it('rejects non-objects and wrong/missing versions', () => {
    for (const v of [null, 42, 'x', [], undefined]) expect(errorOf(v).kind).toBe('not-object');
    expect(errorOf({ ...config(), schemaVersion: undefined }).kind).toBe('unsupported-version');
    expect(errorOf({ ...config(), schemaVersion: 0 }).kind).toBe('unsupported-version');
    expect(errorOf({ ...config(), schemaVersion: 1.5 }).kind).toBe('unsupported-version');
    expect(errorOf({ ...config(), schemaVersion: '1' }).kind).toBe('unsupported-version');
    const newer = errorOf({ ...config(), schemaVersion: 2 });
    expect(newer.kind).toBe('unsupported-version');
    expect(newer.message).toMatch(/newer version/);
  });

  it('rejects bad id, name and timestamps', () => {
    for (const id of ['', 'has space', 'a/b', 'x'.repeat(65), 7, undefined]) {
      expect(errorOf({ ...config(), id })).toMatchObject({ kind: 'invalid-field', field: 'id' });
    }
    for (const name of ['', '   ', 'n'.repeat(CONFIG_NAME_MAX_LENGTH + 1), 3, null]) {
      expect(errorOf({ ...config(), name })).toMatchObject({ kind: 'invalid-field', field: 'name' });
    }
    expect(validateConfig({ ...config(), name: 'n'.repeat(CONFIG_NAME_MAX_LENGTH) }, plan).ok).toBe(true);
    expect(errorOf({ ...config(), createdAt: 'yesterday' })).toMatchObject({ field: 'createdAt' });
    expect(errorOf({ ...config(), updatedAt: 12 })).toMatchObject({ field: 'updatedAt' });
  });

  it('rejects structurally bad layouts with a reason', () => {
    const cases: [unknown, RegExp][] = [
      [undefined, /missing/],
      [{ schemaVersion: 2, objects: [] }, /schemaVersion/],
      [{ schemaVersion: 1, objects: {} }, /not a list/],
      [withObjects(toilet({ kind: 'sofa' as PlacedObject['kind'] })), /unknown kind "sofa"/],
      [withObjects(toilet({ w: -1 })), /malformed/],
      [withObjects(toilet({ cx: Number.NaN })), /malformed/],
      [withObjects(toilet({ rot: 45 as PlacedObject['rot'] })), /malformed/],
      [withObjects(toilet({ id: 'stack' })), /reserved id "stack"/],
      [withObjects(toilet(), toilet({ cx: 30, cy: 260 })), /duplicate/],
    ];
    for (const [layout, re] of cases) {
      const e = errorOf({ ...config(), layout });
      expect(e.kind).toBe('invalid-layout');
      expect(e.message).toMatch(re);
    }
  });

  it('rejects sizes outside the catalog range for the kind', () => {
    const e = errorOf(config(withObjects(toilet({ w: 40 }))));
    expect(e.kind).toBe('invalid-layout');
    expect(e.message).toMatch(/"t1".*toilet size range/);
  });

  it('rejects an object overlapping the stack wall (VAL-CROSS-002)', () => {
    const s = stackWall(plan).rect; // x 0-48, y 180-184
    // Straddles the stack wall's south face by 1".
    const bad = toilet({ id: 'over', cx: 24, cy: s.y + s.h + 14 - 1 });
    const e = errorOf(config(withObjects(bad)));
    expect(e.kind).toBe('placement');
    if (e.kind !== 'placement') return;
    expect(e.objectIds).toEqual(['over']);
    expect(e.reasons).toEqual([{ objectId: 'over', reason: 'overlaps-stack-wall' }]);
    expect(e.message).toMatch(/"over" overlaps the sewer-stack wall/);
    // Exactly touching the face is fine.
    expect(validateConfig(config(withObjects({ ...bad, cy: s.y + s.h + 14 })), plan).ok).toBe(true);
  });

  it('rejects an object outside the bathroom, for every rotation', () => {
    for (const rot of [0, 90, 180, 270] as const) {
      // In the hallway (x > 99).
      const e = errorOf(config(withObjects(toilet({ id: 'out', cx: 118, cy: 200, rot }))));
      expect(e).toMatchObject({ kind: 'placement', objectIds: ['out'] });
      if (e.kind === 'placement') expect(e.reasons[0]?.reason).toBe('outside-room');
      expect(e.message).toMatch(/"out" is outside the bathroom/);
    }
    // Poking 1" into the green wall.
    const e = errorOf(config(withObjects(toilet({ id: 'edge', cx: 95 - 9 + 1, cy: 230 }))));
    expect(e.kind).toBe('placement');
    // Flush to the green wall is fine.
    expect(validateConfig(config(withObjects(toilet({ cx: 95 - 9, cy: 230 }))), plan).ok).toBe(true);
  });

  it('lists every offending object', () => {
    const e = errorOf(
      config(withObjects(toilet({ id: 'a', cx: 24, cy: 183 }), toilet({ id: 'ok' }), toilet({ id: 'b', cx: 200 }))),
    );
    expect(e.kind === 'placement' && e.objectIds).toEqual(['a', 'b']);
  });
});

describe('schema: migrate', () => {
  it('is the identity for the current version and does not mutate input', () => {
    const c = config();
    const raw = JSON.parse(JSON.stringify(c)) as Record<string, unknown>;
    const r = migrate(raw);
    expect(r).toEqual({ ok: true, value: raw });
    if (r.ok) expect(r.value).not.toBe(raw);
    expect(MIGRATIONS).toEqual({});
  });

  it('applies steps in order up to the target version', () => {
    const steps: Record<number, MigrationStep> = {
      1: (r) => ({ ...r, schemaVersion: 2, a: 1 }),
      2: (r) => ({ ...r, schemaVersion: 3, b: (r.a as number) + 1 }),
    };
    const input = { schemaVersion: 1 };
    expect(migrate(input, steps, 3)).toEqual({ ok: true, value: { schemaVersion: 3, a: 1, b: 2 } });
    expect(migrate({ schemaVersion: 2, a: 5 }, steps, 3)).toEqual({ ok: true, value: { schemaVersion: 3, a: 5, b: 6 } });
    expect(input).toEqual({ schemaVersion: 1 });
  });

  it('fails on gaps, bad steps, newer versions and non-objects', () => {
    expect(migrate({ schemaVersion: 1 }, {}, 2)).toMatchObject({ ok: false, error: { kind: 'unsupported-version' } });
    const wrong: Record<number, MigrationStep> = { 1: (r) => ({ ...r }) };
    expect(migrate({ schemaVersion: 1 }, wrong, 2)).toMatchObject({ ok: false, error: { kind: 'unsupported-version' } });
    expect(migrate({ schemaVersion: 4 }, {}, 3)).toMatchObject({ ok: false, error: { version: 4 } });
    expect(migrate('nope')).toMatchObject({ ok: false, error: { kind: 'not-object' } });
  });
});

describe('schema: helpers', () => {
  it('parseConfigJson reports malformed JSON as a parse error', () => {
    for (const t of ['', '{', 'not json', '{"a":1']) {
      const r = parseConfigJson(t, plan);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.kind).toBe('parse');
    }
    const wrong = parseConfigJson('{"hello":"world"}', plan);
    expect(!wrong.ok && wrong.error.kind).toBe('unsupported-version');
  });

  it('exportFileName sanitizes unsafe characters', () => {
    expect(exportFileName('My plan')).toBe('My plan.bathroom-plan.json');
    expect(exportFileName('a/b:c*?"<>|\\')).toBe('a_b_c_______.bathroom-plan.json');
    expect(exportFileName('tab\there')).toBe('tab_here.bathroom-plan.json');
    expect(exportFileName('   ')).toBe('plan.bathroom-plan.json');
  });

  it('serializeConfig keeps schemaVersion and layout', () => {
    const parsed = JSON.parse(serializeConfig(config())) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(['schemaVersion', 'id', 'name', 'createdAt', 'updatedAt', 'layout']);
  });

  it('small validators', () => {
    expect(isConfigId('abc-DEF_123')).toBe(true);
    expect(isConfigId('a.b')).toBe(false);
    expect(normalizeConfigName(' x ')).toBe('x');
    expect(isTimestamp(T0)).toBe(true);
    expect(isTimestamp('')).toBe(false);
    expect(makeConfig(withObjects(), { id: 'i', name: ' n ', createdAt: T0 })).toEqual({
      schemaVersion: 1,
      id: 'i',
      name: 'n',
      createdAt: T0,
      updatedAt: T0,
      layout: withObjects(),
    });
  });
});
