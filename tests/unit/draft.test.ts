import { describe, expect, it } from 'vitest';
import { buildFloorPlan } from '../../src/model/floorplan.ts';
import { starterLayout } from '../../src/model/layout.ts';
import {
  UNSAVED_DRAFT_ID,
  UNSAVED_DRAFT_NAME,
  activeFromDraft,
  copyName,
  draftConfig,
  exportFile,
  planSave,
  planSaveAs,
} from '../../src/store/draft.ts';
import { createConfigStore, type StorageLike } from '../../src/store/localStore.ts';
import { CONFIG_NAME_MAX_LENGTH, parseConfigJson, validateConfig } from '../../src/store/schema.ts';

const plan = buildFloorPlan();
const layout = starterLayout(plan);
const T = '2026-12-19T12:00:00.000Z';
const A = { id: 'abc', name: 'Plan A' };
const summary = (id: string, name: string) => ({ id, name, updatedAt: T });

describe('draftConfig', () => {
  it('uses the active config id and name', () => {
    const d = draftConfig(layout, A, T);
    expect(d).toMatchObject({ id: 'abc', name: 'Plan A', createdAt: T, updatedAt: T, layout });
    expect(validateConfig(d, plan).ok).toBe(true);
  });

  it('uses the reserved unsaved id and a valid name when nothing is active', () => {
    const d = draftConfig(layout, null, T);
    expect(d.id).toBe(UNSAVED_DRAFT_ID);
    expect(d.name).toBe(UNSAVED_DRAFT_NAME);
    expect(validateConfig(d, plan).ok).toBe(true);
  });
});

describe('activeFromDraft', () => {
  it('restores no active config for an unsaved draft', () => {
    expect(activeFromDraft(draftConfig(layout, null, T), [])).toEqual({ active: null, name: '' });
  });

  it('restores the active config when the index lists it, preferring the index name', () => {
    const d = draftConfig(layout, A, T);
    expect(activeFromDraft(d, [summary('abc', 'Plan A')])).toEqual({ active: A, name: 'Plan A' });
    expect(activeFromDraft(d, [summary('abc', 'Renamed')])).toEqual({
      active: { id: 'abc', name: 'Renamed' },
      name: 'Renamed',
    });
  });

  it('treats a draft whose config was deleted as unsaved but keeps its name', () => {
    expect(activeFromDraft(draftConfig(layout, A, T), [summary('other', 'X')])).toEqual({ active: null, name: 'Plan A' });
  });

  it('trusts the draft when the index is unreadable', () => {
    expect(activeFromDraft(draftConfig(layout, A, T), null)).toEqual({ active: A, name: 'Plan A' });
  });
});

describe('planSave', () => {
  it('requires a name', () => {
    expect(planSave('   ', null).kind).toBe('error');
    expect(planSave('x'.repeat(CONFIG_NAME_MAX_LENGTH + 1), A).kind).toBe('error');
  });

  it('creates a new config when nothing is active', () => {
    expect(planSave(' Plan B ', null)).toEqual({ kind: 'create', name: 'Plan B' });
  });

  it('updates the active config when the name matches it', () => {
    expect(planSave('Plan A', A)).toEqual({ kind: 'update', id: 'abc', name: 'Plan A' });
  });

  it('creates a new config under a different typed name', () => {
    expect(planSave('Plan B', A)).toEqual({ kind: 'create', name: 'Plan B' });
  });
});

describe('planSaveAs', () => {
  it('creates a config with the typed name', () => {
    expect(planSaveAs('Plan B', A)).toEqual({ kind: 'create', name: 'Plan B' });
    expect(planSaveAs('Plan B', null)).toEqual({ kind: 'create', name: 'Plan B' });
  });

  it('names the copy after the active config when the name is unchanged or empty', () => {
    expect(planSaveAs('Plan A', A)).toEqual({ kind: 'create', name: 'Plan A (copy)' });
    expect(planSaveAs('', A)).toEqual({ kind: 'create', name: 'Plan A (copy)' });
  });

  it('requires a name when nothing is active', () => {
    expect(planSaveAs('', null).kind).toBe('error');
  });

  it('keeps copy names within the length limit', () => {
    const n = copyName('y'.repeat(CONFIG_NAME_MAX_LENGTH));
    expect(n.length).toBeLessThanOrEqual(CONFIG_NAME_MAX_LENGTH);
    expect(n.endsWith(' (copy)')).toBe(true);
  });
});

describe('exportFile', () => {
  it('names the file after the active plan and writes a valid, versioned config', () => {
    const r = exportFile(layout, A, 'ignored', T, plan);
    if (!r.ok) throw new Error(r.message);
    expect(r.value.fileName).toBe('Plan A.bathroom-plan.json');
    const parsed = JSON.parse(r.value.text) as Record<string, unknown>;
    expect(parsed).toMatchObject({ schemaVersion: 1, id: 'abc', name: 'Plan A', layout });
    expect(parseConfigJson(r.value.text, plan)).toEqual({ ok: true, value: r.value.config });
  });

  it('uses the typed name, then the unsaved name, when nothing is active', () => {
    const typed = exportFile(layout, null, '  Tub / window  ', T, plan);
    expect(typed.ok && typed.value.fileName).toBe('Tub _ window.bathroom-plan.json');
    expect(typed.ok && typed.value.config.id).toBe(UNSAVED_DRAFT_ID);
    const blank = exportFile(layout, null, '   ', T, plan);
    expect(blank.ok && blank.value.config.name).toBe(UNSAVED_DRAFT_NAME);
  });

  it('refuses to export a layout that would not pass validation', () => {
    const bad = { ...layout, objects: [{ id: 't', kind: 'toilet' as const, cx: 24, cy: 182, w: 18, d: 28, rot: 0 as const }] };
    const r = exportFile(bad, A, '', T, plan);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/^Export failed: .*sewer-stack wall/);
  });

  it('round-trips through import into an empty store under a new id', () => {
    const r = exportFile(layout, A, '', T, plan);
    if (!r.ok) throw new Error(r.message);
    const map = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
    };
    const store = createConfigStore({ storage, now: () => T, newId: () => 'fresh-id', plan });
    const imported = store.importConfig(r.value.text);
    if (!imported.ok) throw new Error(imported.error.message);
    expect(imported.value).toMatchObject({ id: 'fresh-id', name: 'Plan A', layout });
    expect(store.listConfigs()).toEqual({ ok: true, value: [{ id: 'fresh-id', name: 'Plan A', updatedAt: T }] });
  });
});
