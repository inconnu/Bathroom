import { describe, expect, it } from 'vitest';
import { buildFloorPlan, fixtureRect } from '../../src/model/floorplan.ts';
import {
  LAYOUT_SCHEMA_VERSION,
  addObject,
  createObject,
  emptyLayout,
  findObject,
  frontDirection,
  isImmutableId,
  isLayout,
  isPlacedObject,
  nextObjectId,
  objectRect,
  removeObject,
  replaceObject,
  rotateClockwise,
  starterLayout,
  type Layout,
  type PlacedObject,
} from '../../src/model/layout.ts';

const plan = buildFloorPlan();
const toilet = (id: string, cx = 60, cy = 230): PlacedObject => ({ id, kind: 'toilet', cx, cy, w: 18, d: 28, rot: 0 });

describe('layout', () => {
  it('starts empty at schema version 1', () => {
    expect(emptyLayout()).toEqual({ schemaVersion: 1, objects: [] });
    expect(LAYOUT_SCHEMA_VERSION).toBe(1);
  });

  it('starterLayout maps plan.starterFixtures one-to-one', () => {
    const l = starterLayout(plan);
    expect(l.objects.map((o) => o.id)).toEqual(['starter-tub', 'starter-toilet', 'starter-counter']);
    plan.starterFixtures.forEach((f, i) => {
      const o = l.objects[i];
      expect(o).toEqual({ id: f.id, kind: f.kind, cx: f.cx, cy: f.cy, w: f.w, d: f.d, rot: f.rot });
      if (o !== undefined) expect(objectRect(o)).toEqual(fixtureRect(f));
    });
    // Counter flush to the green wall: x 73-95, y 160-268.
    const counter = findObject(l, 'starter-counter');
    expect(counter && objectRect(counter)).toEqual({ x: 73, y: 160, w: 22, h: 108 });
    expect(isLayout(l)).toBe(true);
  });

  it('objectRect swaps w/d at 90 and 270', () => {
    for (const rot of [0, 180] as const) expect(objectRect({ ...toilet('t'), rot })).toEqual({ x: 51, y: 216, w: 18, h: 28 });
    for (const rot of [90, 270] as const) expect(objectRect({ ...toilet('t'), rot })).toEqual({ x: 46, y: 221, w: 28, h: 18 });
  });

  it('front faces south at 0 and turns clockwise', () => {
    expect(frontDirection(0)).toBe('s');
    expect(frontDirection(90)).toBe('w');
    expect(frontDirection(180)).toBe('n');
    expect(frontDirection(270)).toBe('e');
    expect([0, 90, 180, 270].map((r) => rotateClockwise(r as 0))).toEqual([90, 180, 270, 0]);
  });

  it('nextObjectId is unique and deterministic', () => {
    let l: Layout = emptyLayout();
    expect(nextObjectId(l, 'toilet')).toBe('toilet-1');
    l = addObject(l, toilet('toilet-1'));
    l = addObject(l, toilet('toilet-3'));
    l = addObject(l, toilet('toilet-x'));
    expect(nextObjectId(l, 'toilet')).toBe('toilet-4');
    expect(nextObjectId(l, 'bathtub')).toBe('bathtub-1');
    expect(nextObjectId(starterLayout(plan), 'counter')).toBe('counter-1');
  });

  it('createObject uses catalog defaults', () => {
    const o = createObject(emptyLayout(), 'bathtub', 40, 200);
    expect(o).toEqual({ id: 'bathtub-1', kind: 'bathtub', cx: 40, cy: 200, w: 60, d: 30, rot: 0 });
  });

  it('add / replace / remove are immutable and guarded', () => {
    const l0 = emptyLayout();
    const l1 = addObject(l0, toilet('a'));
    expect(l0.objects).toHaveLength(0);
    expect(() => addObject(l1, toilet('a'))).toThrow(/duplicate/);
    expect(() => addObject(l1, toilet('stack'))).toThrow(/reserved/);
    const l2 = replaceObject(l1, toilet('a', 70));
    expect(findObject(l2, 'a')?.cx).toBe(70);
    expect(findObject(l1, 'a')?.cx).toBe(60);
    expect(replaceObject(l1, toilet('zzz'))).toBe(l1);
    expect(removeObject(l1, 'a').objects).toHaveLength(0);
    expect(removeObject(l1, 'nope')).toBe(l1);
  });

  it('the stack wall can never be in or removed from a layout', () => {
    expect(isImmutableId('stack')).toBe(true);
    const l = starterLayout(plan);
    expect(removeObject(l, 'stack')).toBe(l);
    expect(isPlacedObject(toilet('stack'))).toBe(false);
  });

  it('isPlacedObject / isLayout reject malformed input', () => {
    expect(isPlacedObject(toilet('a'))).toBe(true);
    expect(isPlacedObject(null)).toBe(false);
    expect(isPlacedObject({ ...toilet('a'), kind: 'sofa' })).toBe(false);
    expect(isPlacedObject({ ...toilet('a'), rot: 45 })).toBe(false);
    expect(isPlacedObject({ ...toilet('a'), cx: Number.NaN })).toBe(false);
    expect(isPlacedObject({ ...toilet('a'), w: 0 })).toBe(false);
    expect(isPlacedObject({ ...toilet('a'), id: '' })).toBe(false);
    expect(isLayout({ schemaVersion: 2, objects: [] })).toBe(false);
    expect(isLayout({ schemaVersion: 1, objects: {} })).toBe(false);
    expect(isLayout({ schemaVersion: 1, objects: [toilet('a'), toilet('a')] })).toBe(false);
    expect(isLayout('x')).toBe(false);
  });
});
