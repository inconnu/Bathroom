import { describe, expect, it } from 'vitest';
import { buildFloorPlan } from '../../src/model/floorplan.ts';
import { addObject, starterLayout, type PlacedObject } from '../../src/model/layout.ts';
import { validate, type Issue } from '../../src/model/rules.ts';
import { describeIssue, issueTestId, objectName } from '../../src/ui/issues.ts';
import { historyShortcut } from '../../src/ui/pointer.ts';

const plan = buildFloorPlan();

describe('issues panel helpers', () => {
  it('builds issue-<kind>-<objectId> test ids', () => {
    expect(issueTestId({ kind: 'overlap', objectId: 'toilet-1', withIds: ['starter-toilet'] })).toBe(
      'issue-overlap-toilet-1',
    );
    expect(
      issueTestId({ kind: 'toilet-front-clearance', objectId: 'starter-toilet', distance: 10, required: 21 }),
    ).toBe('issue-toilet-front-clearance-starter-toilet');
  });

  it('describes each issue kind with ft-in distances', () => {
    const nameOf = (id: string): string => `<${id}>`;
    const issues: Issue[] = [
      { kind: 'overlap', objectId: 'a', withIds: ['b', 'c'] },
      { kind: 'toilet-side-clearance', objectId: 't', distance: 12.5, required: 15 },
      { kind: 'toilet-front-clearance', objectId: 't', distance: 18, required: 21 },
    ];
    expect(issues.map((i) => describeIssue(i, nameOf))).toEqual([
      '<a> overlaps <b>, <c>',
      `<t>: 1'0 1/2" from center to the side (needs 1'3")`,
      `<t>: 1'6" clear in front (needs 1'9")`,
    ]);
  });

  it('names objects by catalog label, falling back to the id', () => {
    const toilet = starterLayout(plan).objects.find((o) => o.kind === 'toilet');
    expect(objectName(toilet, 'starter-toilet')).toBe('Toilet (starter-toilet)');
    expect(objectName(undefined, 'gone')).toBe('gone');
  });

  it('the Starter layout has no issues; overlapping it with a copy gives one id per issue', () => {
    const start = starterLayout(plan);
    expect(validate(start, plan)).toEqual([]);
    const tub = start.objects.find((o) => o.kind === 'bathtub') as PlacedObject;
    const layout = addObject(start, { ...tub, id: 'bathtub-1' });
    const ids = validate(layout, plan).map(issueTestId);
    expect(ids).toContain('issue-overlap-bathtub-1');
    expect(ids).toContain('issue-overlap-starter-tub');
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('historyShortcut', () => {
  const k = (key: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...mods,
  });

  it('maps Ctrl/Cmd+Z to undo and Shift+Ctrl/Cmd+Z or Ctrl+Y to redo', () => {
    expect(historyShortcut(k('z', { metaKey: true }))).toBe('undo');
    expect(historyShortcut(k('z', { ctrlKey: true }))).toBe('undo');
    expect(historyShortcut(k('Z', { metaKey: true, shiftKey: true }))).toBe('redo');
    expect(historyShortcut(k('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo');
    expect(historyShortcut(k('y', { ctrlKey: true }))).toBe('redo');
  });

  it('ignores plain keys and Alt combinations', () => {
    expect(historyShortcut(k('z'))).toBeNull();
    expect(historyShortcut(k('Z', { shiftKey: true }))).toBeNull();
    expect(historyShortcut(k('z', { ctrlKey: true, altKey: true }))).toBeNull();
    expect(historyShortcut(k('x', { metaKey: true }))).toBeNull();
  });
});

describe('keep-clear issue descriptions', () => {
  it('describes blocks-window and blocks-barn-door, with issue-<kind>-<id> test ids', () => {
    const w = { kind: 'blocks-window', objectId: 'couch-1', zoneIds: ['keep-clear-win-nw-north'] } as const;
    const b = { kind: 'blocks-barn-door', objectId: 'king-bed-1', zoneIds: ['keep-clear-barn-s-slide'] } as const;
    expect(describeIssue(w)).toBe(`couch-1 blocks the north window (keep 3'0" clear in front)`);
    expect(describeIssue(b)).toBe('king-bed-1 blocks a barn door (slide path or doorway)');
    expect(issueTestId(w)).toBe('issue-blocks-window-couch-1');
    expect(issueTestId(b)).toBe('issue-blocks-barn-door-king-bed-1');
  });
});
