import { describe, expect, it } from 'vitest';
import { buildFloorPlan } from '../../src/model/floorplan.ts';
import { objectRect, type PlacedObject } from '../../src/model/layout.ts';
import {
  GRID_STEP,
  WALL_SNAP_DISTANCE,
  snapObject,
  snapToGrid,
  snapToPreferredWall,
  snapToWalls,
  snapValue,
} from '../../src/model/snap.ts';

const plan = buildFloorPlan();
const toilet = (cx: number, cy: number, rot: 0 | 90 | 180 | 270 = 0): PlacedObject => ({
  id: 't', kind: 'toilet', cx, cy, w: 18, d: 28, rot,
});

describe('snapValue', () => {
  it('rounds to the step', () => {
    expect(GRID_STEP).toBe(1);
    expect(WALL_SNAP_DISTANCE).toBe(3);
    expect(snapValue(2.4)).toBe(2);
    expect(snapValue(2.5)).toBe(3);
    expect(snapValue(-0.4)).toBe(0);
    expect(Object.is(snapValue(-0.4), 0)).toBe(true);
    expect(snapValue(8, 6)).toBe(6);
    expect(() => snapValue(1, 0)).toThrow(RangeError);
  });
});

describe('snapToGrid', () => {
  it('puts edges on whole inches, keeping size and rotation', () => {
    const s = snapToGrid(toilet(46.3, 199.8));
    expect(s).toMatchObject({ cx: 46, cy: 200, w: 18, d: 28, rot: 0 });
  });
  it('odd sizes get half-inch centers', () => {
    const c: PlacedObject = { id: 'c', kind: 'counter', cx: 50, cy: 230, w: 29, d: 19, rot: 0 };
    const r = objectRect(snapToGrid(c));
    expect(Number.isInteger(r.x) && Number.isInteger(r.y)).toBe(true);
  });
  it('works for every rotation', () => {
    for (const rot of [0, 90, 180, 270] as const) {
      const r = objectRect(snapToGrid({ ...toilet(40.2, 210.7, rot), w: 17 }));
      expect(Number.isInteger(r.x) && Number.isInteger(r.y)).toBe(true);
    }
  });
});

describe('snapToWalls', () => {
  it('snaps the west edge to the west wall face within 3"', () => {
    expect(snapToWalls(toilet(11, 230), plan).cx).toBe(9); // x 2 -> 0
    expect(snapToWalls(toilet(12, 230), plan).cx).toBe(9); // exactly 3"
    expect(snapToWalls(toilet(12.5, 230), plan).cx).toBe(12.5); // 3.5" away: no snap
  });
  it('snaps the east edge to the green wall and the north edge to the bedroom wall', () => {
    const c: PlacedObject = { id: 'c', kind: 'counter', cx: 82, cy: 214, w: 60, d: 22, rot: 90 }; // x 71-93
    expect(snapToWalls(c, plan).cx).toBe(84);
    expect(snapToWalls(toilet(70, 168), plan).cy).toBe(166); // y 154 -> 152
    expect(snapToWalls(toilet(70, 260), plan).cy).toBe(262); // y 274 -> 276
  });
  it('snaps flush to the stack wall face', () => {
    expect(snapToWalls(toilet(30, 200), plan).cy).toBe(198); // y 186 -> 184
  });
  it('leaves objects far from walls alone', () => {
    expect(snapToWalls(toilet(60, 220), plan)).toEqual(toilet(60, 220));
  });
  it('snapObject combines grid and wall snaps', () => {
    expect(snapObject(toilet(11.2, 230.4), plan)).toMatchObject({ cx: 9, cy: 230 });
    expect(snapObject(toilet(11.2, 230.4), plan, { wallDistance: 0 })).toMatchObject({ cx: 11, cy: 230 });
  });
});

describe('snapToPreferredWall', () => {
  it('puts a counter flush to the green wall, facing west', () => {
    const c: PlacedObject = { id: 'c', kind: 'counter', cx: 40, cy: 200, w: 60, d: 22, rot: 0 };
    const s = snapToPreferredWall(c, plan);
    expect(s).toMatchObject({ rot: 90, cx: 84, cy: 200 });
    expect(objectRect(s).x + objectRect(s).w).toBe(95);
  });
  it('leaves kinds without a preferred wall unchanged', () => {
    const t = toilet(40, 200);
    expect(snapToPreferredWall(t, plan)).toBe(t);
  });
});
