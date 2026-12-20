import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  OBJECT_KINDS,
  catalogEntry,
  clampSize,
  isObjectKind,
} from '../../src/model/catalog.ts';
import { GREEN_WALL_ID } from '../../src/model/floorplan.ts';

describe('catalog', () => {
  it('has the three bathroom fixtures', () => {
    expect([...OBJECT_KINDS].sort()).toEqual(['bathtub', 'counter', 'toilet']);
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
});
