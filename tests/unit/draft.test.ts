import { describe, expect, it } from 'vitest';
import { buildFloorPlan } from '../../src/model/floorplan.ts';
import { starterLayout } from '../../src/model/layout.ts';
import {
  UNSAVED_DRAFT_ID,
  UNSAVED_DRAFT_NAME,
  activeFromDraft,
  copyName,
  draftConfig,
  planSave,
  planSaveAs,
} from '../../src/store/draft.ts';
import { CONFIG_NAME_MAX_LENGTH, validateConfig } from '../../src/store/schema.ts';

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
