import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  FIXTURE_KINDS,
  FURNITURE_KINDS,
  OBJECT_KINDS,
  catalogEntry,
  clampSize,
  isFixtureKind,
  isFurnitureKind,
  isObjectKind,
} from '../../src/model/catalog.ts';
import { GREEN_WALL_ID } from '../../src/model/floorplan.ts';

describe('catalog', () => {
  it('has the three bathroom fixtures and the four furniture kinds', () => {
    expect([...FIXTURE_KINDS].sort()).toEqual(['bathtub', 'counter', 'toilet']);
    expect([...FURNITURE_KINDS].sort()).toEqual(['closet-module', 'couch', 'king-bed', 'mirror']);
    expect([...OBJECT_KINDS].sort()).toEqual(['bathtub', 'closet-module', 'couch', 'counter', 'king-bed', 'mirror', 'toilet']);
    for (const k of OBJECT_KINDS) expect(catalogEntry(k).kind).toBe(k);
  });

  it('bathtub defaults to 60x30 with a 48" minimum length', () => {
    const t = CATALOG.bathtub;
    expect([t.defaultW, t.defaultD]).toEqual([60, 30]);
    expect(t.minW).toBe(48);
    expect(t.allowedRooms).toEqual(['bathroom']);
  });

  it('toilet is 18x28 with 15" side, 21" front and 30" width clearances', () => {
    const t = CATALOG.toilet;
    expect([t.defaultW, t.defaultD]).toEqual([18, 28]);
    expect(t.clearances).toEqual({ side: 15, front: 21, clearWidth: 30 });
  });

  it('counter is 22" deep and snaps to the green wall facing west', () => {
    const c = CATALOG.counter;
    expect(c.defaultD).toBe(22);
    expect(c.snapToWall).toBe(GREEN_WALL_ID);
    expect(c.snapRot).toBe(90);
  });

  it('every default size lies inside its min/max range', () => {
    for (const k of OBJECT_KINDS) {
      const e = CATALOG[k];
      expect(e.defaultW).toBeGreaterThanOrEqual(e.minW);
      expect(e.defaultW).toBeLessThanOrEqual(e.maxW);
      expect(e.defaultD).toBeGreaterThanOrEqual(e.minD);
      expect(e.defaultD).toBeLessThanOrEqual(e.maxD);
    }
  });

  it('gives every kind a catalog height for the 3D view (three-view skill values)', () => {
    const heights = Object.fromEntries(OBJECT_KINDS.map((k) => [k, CATALOG[k].height]));
    expect(heights).toEqual({
      bathtub: 20,
      toilet: 30,
      counter: 36,
      'king-bed': 24,
      'closet-module': 84,
      couch: 34,
      mirror: 72,
    });
  });

  it('clampSize keeps sizes in range', () => {
    expect(clampSize('bathtub', 10, 100)).toEqual({ w: 48, d: 42 });
    expect(clampSize('bathtub', 60, 30)).toEqual({ w: 60, d: 30 });
    expect(clampSize('counter', 500, 1)).toEqual({ w: 124, d: 18 });
  });

  it('isObjectKind rejects unknown values', () => {
    expect(isObjectKind('toilet')).toBe(true);
    expect(isObjectKind('stack')).toBe(false);
    expect(isObjectKind(3)).toBe(false);
    expect(isObjectKind(undefined)).toBe(false);
  });

  it('king bed is 76x80 and goes in the SW bedroom by default (NW allowed)', () => {
    const b = CATALOG['king-bed'];
    expect([b.defaultW, b.defaultD]).toEqual([76, 80]);
    expect(b.allowedRooms).toEqual(['sw-bedroom', 'nw-bedroom']);
    expect(b.snapToWall).toBeUndefined();
  });

  it('closet module is 36 wide x 24 deep, NW bedroom first, and snaps to the NW east wall facing west', () => {
    const c = CATALOG['closet-module'];
    expect([c.defaultW, c.defaultD]).toEqual([36, 24]);
    expect(c.allowedRooms[0]).toBe('nw-bedroom');
    expect(c.snapToWall).toBe('ext-e');
    expect(c.snapRot).toBe(90);
  });

  it('couch is 72x34 and mirror is 30x2, both NW bedroom first', () => {
    expect([CATALOG.couch.defaultW, CATALOG.couch.defaultD]).toEqual([72, 34]);
    expect([CATALOG.mirror.defaultW, CATALOG.mirror.defaultD]).toEqual([30, 2]);
    expect(CATALOG.couch.allowedRooms[0]).toBe('nw-bedroom');
    expect(CATALOG.mirror.allowedRooms[0]).toBe('nw-bedroom');
  });

  it('fixtures are bathroom-only and furniture is bedroom-only', () => {
    for (const k of FIXTURE_KINDS) expect(CATALOG[k].allowedRooms).toEqual(['bathroom']);
    for (const k of FURNITURE_KINDS) {
      expect([...CATALOG[k].allowedRooms].sort()).toEqual(['nw-bedroom', 'sw-bedroom']);
    }
  });

  it('isFixtureKind / isFurnitureKind partition the kinds', () => {
    for (const k of OBJECT_KINDS) expect(isFixtureKind(k)).not.toBe(isFurnitureKind(k));
    expect(isFurnitureKind('king-bed')).toBe(true);
    expect(isFurnitureKind('toilet')).toBe(false);
    expect(isFixtureKind('mirror')).toBe(false);
    expect(isFixtureKind(null)).toBe(false);
    expect(isFurnitureKind(7)).toBe(false);
    expect(isObjectKind('couch')).toBe(true);
  });

  it('clampSize applies furniture ranges', () => {
    expect(clampSize('mirror', 5, 0.1)).toEqual({ w: 16, d: 1 });
    expect(clampSize('king-bed', 200, 200)).toEqual({ w: 84, d: 88 });
  });
});
