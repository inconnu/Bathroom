import { describe, expect, it } from 'vitest';
import { CATALOG, OBJECT_KINDS, type ObjectKind } from '../../src/model/catalog.ts';
import { buildFloorPlan, roomFor, stackWall } from '../../src/model/floorplan.ts';
import { rectsOverlap, regionContainsRect, type Rotation } from '../../src/model/geometry.ts';
import {
  addObject,
  emptyLayout,
  objectRect,
  replaceObject,
  starterLayout,
  type Layout,
  type PlacedObject,
} from '../../src/model/layout.ts';
import {
  clampMove,
  clampResize,
  clampRotate,
  clearDistance,
  invalidObjectIds,
  isPlacementValid,
  issueObjectIds,
  nearestValidCenter,
  placeNew,
  validate,
  type ClampResult,
} from '../../src/model/rules.ts';

const plan = buildFloorPlan();
const stack = stackWall(plan).rect; // x 0-48, y 180-184
const bathroom = roomFor('bathroom', 'after', plan);
if (bathroom === undefined) throw new Error('no After bathroom');

const toilet = (id: string, cx: number, cy: number, rot: Rotation = 0): PlacedObject => ({
  id, kind: 'toilet', cx, cy, w: 18, d: 28, rot,
});
const withObjs = (...objs: PlacedObject[]): Layout => objs.reduce(addObject, emptyLayout());
const okObj = (r: ClampResult): PlacedObject => {
  if (r.obj === null) throw new Error(`no object (${r.status})`);
  return r.obj;
};
/** Hard constraints: off the stack wall and inside one of the kind's allowed rooms (the bathroom for fixtures). */
const assertHard = (o: PlacedObject): void => {
  const r = objectRect(o);
  expect(rectsOverlap(r, stack)).toBe(false);
  const rooms = CATALOG[o.kind].allowedRooms.map((id) => roomFor(id, 'after', plan));
  expect(rooms.some((room) => room !== undefined && regionContainsRect(room, r)), `${o.id} in ${CATALOG[o.kind].allowedRooms.join('|')}`).toBe(true);
};

describe('isPlacementValid', () => {
  it('accepts the starter layout', () => {
    expect(invalidObjectIds(starterLayout(plan), plan)).toEqual([]);
  });
  it('rejects footprints outside the bathroom or on the stack wall', () => {
    expect(isPlacementValid(toilet('t', 60, 230), plan)).toBe(true);
    expect(isPlacementValid(toilet('t', 8, 230), plan)).toBe(false); // past the west wall
    expect(isPlacementValid(toilet('t', 120, 230), plan)).toBe(false); // hallway
    expect(isPlacementValid(toilet('t', 60, 140), plan)).toBe(false); // NW bedroom
    expect(isPlacementValid(toilet('t', 60, 300), plan)).toBe(false); // SW bedroom
    expect(isPlacementValid(toilet('t', 30, 190), plan)).toBe(false); // stack wall
    expect(isPlacementValid(toilet('t', 30, 198), plan)).toBe(true); // touching the stack wall
    expect(isPlacementValid(toilet('t', 30, 166), plan)).toBe(true); // touching it from the north
    expect(isPlacementValid({ ...toilet('t', 60, 230), cx: Number.NaN }, plan)).toBe(false);
  });
  it('reports invalid ids in a layout', () => {
    expect(invalidObjectIds(withObjs(toilet('a', 60, 230), toilet('b', 30, 182)), plan)).toEqual(['b']);
  });
});

describe('clampMove: each bathroom edge', () => {
  const l = withObjs(toilet('t', 60, 230));
  const move = (cx: number, cy: number): ClampResult => clampMove(toilet('t', cx, cy), plan, l);

  it('valid moves pass through unchanged', () => {
    expect(move(65, 225)).toEqual({ status: 'ok', obj: toilet('t', 65, 225) });
  });
  it('west: stops at the exterior wall', () => {
    expect(move(-50, 230)).toEqual({ status: 'clamped', obj: toilet('t', 9, 230) });
  });
  it('east: stops at the green wall (not into the hallway)', () => {
    expect(move(200, 230)).toEqual({ status: 'clamped', obj: toilet('t', 86, 230) });
  });
  it('north: stops at the NW bedroom wall', () => {
    expect(move(70, 0)).toEqual({ status: 'clamped', obj: toilet('t', 70, 166) });
  });
  it('south: stops at the SW bedroom wall', () => {
    expect(move(70, 500)).toEqual({ status: 'clamped', obj: toilet('t', 70, 262) });
  });
  it('corner: clamps both axes', () => {
    expect(move(-100, -100)).toEqual({ status: 'clamped', obj: toilet('t', 9, 166) }); // touches the stack wall top
  });
  it('stack wall: pushed to the nearest face', () => {
    const r = move(30, 182);
    expect(r.status).toBe('clamped');
    const o = okObj(r);
    assertHard(o);
    expect(Math.hypot(o.cx - 30, o.cy - 182)).toBe(16);
  });
  it('stack wall from the east: stops flush to its east face', () => {
    // Moving west through the stack band (y 180-184) ends flush at x 48.
    expect(move(40, 170)).toEqual({ status: 'clamped', obj: toilet('t', 40, 166) });
    expect(okObj(move(52, 182)).cx).toBe(57);
  });
});

describe('clampMove: rejection', () => {
  it('an object larger than the room at its rotation is rejected and keeps its state', () => {
    const l = starterLayout(plan);
    const counter = l.objects.find((o) => o.id === 'starter-counter');
    if (counter === undefined) throw new Error('no counter');
    const r = clampMove({ ...counter, rot: 0 }, plan, l); // 108" E-W in a 95" room
    expect(r).toEqual({ status: 'rejected', obj: counter });
  });
  it('a new object that cannot fit is rejected with null', () => {
    const big: PlacedObject = { id: 'x', kind: 'counter', cx: 40, cy: 200, w: 124, d: 22, rot: 0 };
    expect(clampMove(big, plan, emptyLayout())).toEqual({ status: 'rejected', obj: null });
  });
  it('a malformed proposal is rejected', () => {
    const l = withObjs(toilet('t', 60, 230));
    const r = clampMove({ ...toilet('t', 60, 230), cy: Number.NaN }, plan, l);
    expect(r).toEqual({ status: 'rejected', obj: toilet('t', 60, 230) });
  });
});

describe('stack-wall invariant (randomised)', () => {
  // Deterministic LCG so the test is reproducible.
  let seed = 12345;
  const rand = (): number => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  it('no clampMove / clampResize / clampRotate result ever overlaps the stack wall or leaves its allowed rooms', () => {
    const rots: Rotation[] = [0, 90, 180, 270];
    let checked = 0;
    for (let i = 0; i < 1500; i += 1) {
      const kind: ObjectKind = OBJECT_KINDS[i % OBJECT_KINDS.length] ?? 'toilet';
      const rot = rots[Math.floor(rand() * 4)] ?? 0;
      const base = placeNew(kind, plan, emptyLayout());
      if (base === null) throw new Error('placeNew failed');
      const l = withObjs(base);
      const moved = clampMove({ ...base, rot, cx: rand() * 200 - 50, cy: rand() * 300 + 50 }, plan, l);
      const results: ClampResult[] = [moved];
      if (moved.obj !== null) {
        const l2 = replaceObject(l, moved.obj);
        const o = moved.obj;
        results.push(
          clampResize({ ...o, w: o.w + rand() * 80 - 20, d: o.d + rand() * 40 - 10, cx: o.cx + rand() * 40 - 20 }, plan, l2),
          clampRotate(o, plan, l2),
        );
      }
      for (const r of results) {
        if (r.obj === null) continue;
        assertHard(r.obj);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(3000);
  });
});

describe('clampResize', () => {
  it('stretching a counter past the south wall stops at the wall (and at the catalog max)', () => {
    const l = starterLayout(plan); // counter rot 90, x 73-95, y 160-268
    const c = l.objects.find((o) => o.kind === 'counter');
    if (c === undefined) throw new Error('no counter');
    // Drag the south end to y 300: w grows by 32 and the center moves 16 south.
    const r = clampResize({ ...c, w: 140, cy: c.cy + 16 }, plan, l);
    expect(r.status).toBe('clamped');
    expect(objectRect(okObj(r))).toEqual({ x: 73, y: 160, w: 22, h: 116 });
  });
  it('stretching past the north wall stops at the wall', () => {
    const l = starterLayout(plan);
    const c = l.objects.find((o) => o.kind === 'counter');
    if (c === undefined) throw new Error('no counter');
    // North end to y 100 (w 168) -> catalog max 124 -> wall at y 152.
    const r = clampResize({ ...c, w: 168, cy: (100 + 268) / 2 }, plan, l);
    expect(objectRect(okObj(r))).toEqual({ x: 73, y: 152, w: 22, h: 116 });
  });
  it('stretching west stops at the exterior wall, east at the green wall', () => {
    const c: PlacedObject = { id: 'c', kind: 'counter', cx: 50, cy: 230, w: 60, d: 22, rot: 0 }; // x 20-80
    const l = withObjs(c);
    expect(objectRect(okObj(clampResize({ ...c, w: 100, cx: 30 }, plan, l)))).toEqual({ x: 0, y: 219, w: 80, h: 22 });
    expect(objectRect(okObj(clampResize({ ...c, w: 100, cx: 70 }, plan, l)))).toEqual({ x: 20, y: 219, w: 75, h: 22 });
  });
  it('stretching into the stack wall stops at its face', () => {
    const t = toilet('t', 30, 200); // x 21-39, y 186-214
    const l = withObjs(t);
    // North edge to y 170: d 44 -> catalog max 32 (y 182) -> stack face y 184.
    const r = clampResize({ ...t, d: 44, cy: 192 }, plan, l);
    expect(r.status).toBe('clamped');
    const o = okObj(r);
    assertHard(o);
    expect(objectRect(o)).toEqual({ x: 21, y: 184, w: 18, h: 30 });
  });
  it('works for rotated objects (w runs N-S at 90/270)', () => {
    const t = toilet('t', 70, 214, 270); // x 56-84, y 205-223
    const l = withObjs(t);
    const r = clampResize({ ...t, d: 40, cx: 76 }, plan, l); // east edge to 96 -> max d 32 -> x 88
    expect(objectRect(okObj(r))).toEqual({ x: 56, y: 205, w: 32, h: 18 });
  });
  it('shrinking below the catalog minimum is clamped to the minimum', () => {
    const t = toilet('t', 60, 230);
    const r = clampResize({ ...t, w: 4 }, plan, withObjs(t)); // both edges move: keeps the center
    expect(okObj(r)).toMatchObject({ w: 14, cx: 60 });
  });
  it('a valid resize is ok', () => {
    const t = toilet('t', 60, 230);
    expect(clampResize({ ...t, w: 20 }, plan, withObjs(t))).toEqual({ status: 'ok', obj: { ...t, w: 20 } });
  });
  it('rejects unknown ids, kind changes and malformed input', () => {
    const t = toilet('t', 60, 230);
    const l = withObjs(t);
    expect(clampResize(toilet('nope', 60, 230), plan, l)).toEqual({ status: 'rejected', obj: null });
    expect(clampResize({ ...t, kind: 'bathtub' }, plan, l)).toEqual({ status: 'rejected', obj: t });
    expect(clampResize({ ...t, w: Number.NaN }, plan, l)).toEqual({ status: 'rejected', obj: t });
  });
  it('a rotation change is handled as a move', () => {
    const t = toilet('t', 60, 230);
    expect(clampResize({ ...t, rot: 90 }, plan, withObjs(t)).status).toBe('ok');
  });
});

describe('clampRotate', () => {
  it('rotates clockwise about the center', () => {
    const t = toilet('t', 60, 230);
    expect(clampRotate(t, plan, withObjs(t))).toEqual({ status: 'ok', obj: { ...t, rot: 90 } });
  });
  it('a tub against the west wall is pushed back inside after rotating', () => {
    const l = starterLayout(plan);
    const tub = l.objects.find((o) => o.kind === 'bathtub');
    if (tub === undefined) throw new Error('no tub');
    const r = clampRotate(tub, plan, l);
    expect(r.status).toBe('clamped');
    expect(objectRect(okObj(r))).toEqual({ x: 0, y: 199, w: 60, h: 30 });
  });
  it('rotating the 108" starter counter across the room is rejected', () => {
    const l = starterLayout(plan);
    const c = l.objects.find((o) => o.kind === 'counter');
    expect(clampRotate(c as PlacedObject, plan, l)).toEqual({ status: 'rejected', obj: c });
  });
});

describe('nearestValidCenter', () => {
  it('returns null when the footprint is larger than the region', () => {
    expect(nearestValidCenter({ x: 0, y: 0 }, 200, 10, bathroom)).toBeNull();
  });
  it('returns the point itself when it is free', () => {
    expect(nearestValidCenter({ x: 60, y: 230 }, 18, 28, bathroom)).toEqual({ x: 60, y: 230 });
  });
});

describe('placeNew', () => {
  it('places each kind validly in an empty layout', () => {
    for (const k of OBJECT_KINDS) {
      const o = placeNew(k, plan, emptyLayout());
      if (o === null) throw new Error(k);
      assertHard(o);
      expect(o.id).toBe(`${k}-1`);
    }
  });
  it('a new counter is flush to the green wall facing west', () => {
    const o = placeNew('counter', plan, emptyLayout());
    expect(o?.rot).toBe(90);
    expect(o && objectRect(o).x + objectRect(o).w).toBe(95);
  });
  it('avoids overlapping existing objects when there is room', () => {
    const l = starterLayout(plan);
    const o = placeNew('toilet', plan, l);
    if (o === null) throw new Error('no toilet');
    assertHard(o);
    expect(l.objects.some((x) => rectsOverlap(objectRect(x), objectRect(o)))).toBe(false);
  });
  it('honours an explicit position (clamped)', () => {
    expect(placeNew('toilet', plan, emptyLayout(), { x: -40, y: 230 })).toMatchObject({ cx: 9, cy: 230 });
  });
});

describe('validate', () => {
  it('the starter layout has no issues', () => {
    expect(validate(starterLayout(plan), plan)).toEqual([]);
  });

  it('flags overlap on both objects, but not touching edges', () => {
    const issues = validate(withObjs(toilet('a', 60, 230), toilet('b', 65, 230)), plan);
    const overlaps = issues.filter((i) => i.kind === 'overlap');
    expect(overlaps).toEqual([
      { kind: 'overlap', objectId: 'a', withIds: ['b'] },
      { kind: 'overlap', objectId: 'b', withIds: ['a'] },
    ]);
    expect(issueObjectIds(issues)).toEqual(new Set(['a', 'b']));
    expect(validate(withObjs(toilet('a', 60, 230), toilet('b', 78, 230)), plan).filter((i) => i.kind === 'overlap')).toEqual([]);
  });

  it('toilet side clearance: < 15" from center to a wall', () => {
    const issues = validate(withObjs(toilet('t', 10, 230)), plan);
    expect(issues).toContainEqual({ kind: 'toilet-side-clearance', objectId: 't', distance: 10, required: 15 });
    expect(validate(withObjs(toilet('t', 15, 230)), plan)).toEqual([]); // exactly 15: fine
    expect(validate(withObjs(toilet('t', 80, 230)), plan)).toEqual([]); // 15" to the green wall
    expect(validate(withObjs(toilet('t', 81, 230)), plan)).toContainEqual(
      { kind: 'toilet-side-clearance', objectId: 't', distance: 14, required: 15 },
    );
  });

  it('toilet side clearance: < 15" from center to another object', () => {
    // x 0-30, y 184-244: ends level with the toilet front (y 244), so it doesn't reach into the front zone.
    const tub: PlacedObject = { id: 'tub', kind: 'bathtub', cx: 15, cy: 214, w: 60, d: 30, rot: 90 };
    expect(validate(withObjs(tub, toilet('t', 46, 230)), plan)).toEqual([]);
    expect(validate(withObjs(tub, toilet('t', 44, 230)), plan)).toEqual([
      { kind: 'toilet-side-clearance', objectId: 't', distance: 14, required: 15 },
    ]);
  });

  it('toilet front clearance: < 21" clear in front (front faces south at rot 0)', () => {
    expect(validate(withObjs(toilet('t', 60, 250)), plan)).toEqual([
      { kind: 'toilet-front-clearance', objectId: 't', distance: 12, required: 21 },
    ]);
    expect(validate(withObjs(toilet('t', 60, 241)), plan)).toEqual([]); // exactly 21
  });

  it('front clearance follows rotation', () => {
    // rot 90 faces west: front edge x 16 -> 16" to the west wall.
    expect(validate(withObjs(toilet('t', 30, 230, 90)), plan)).toContainEqual(
      { kind: 'toilet-front-clearance', objectId: 't', distance: 16, required: 21 },
    );
    // rot 270 faces east: front edge x 84 -> 11" to the green wall.
    expect(validate(withObjs(toilet('t', 70, 230, 270)), plan)).toContainEqual(
      { kind: 'toilet-front-clearance', objectId: 't', distance: 11, required: 21 },
    );
    // rot 180 faces north: front edge y 161 -> 9" to the NW bedroom wall.
    expect(validate(withObjs(toilet('t', 70, 175, 180)), plan)).toContainEqual(
      { kind: 'toilet-front-clearance', objectId: 't', distance: 9, required: 21 },
    );
    // rot 180 under the stack wall: 2" to its south face.
    expect(validate(withObjs(toilet('t', 24, 200, 180)), plan)).toContainEqual(
      { kind: 'toilet-front-clearance', objectId: 't', distance: 2, required: 21 },
    );
  });

  it('side clearance follows rotation (sides are N/S at 90)', () => {
    expect(validate(withObjs(toilet('t', 70, 165, 90)), plan)).toContainEqual(
      { kind: 'toilet-side-clearance', objectId: 't', distance: 13, required: 15 },
    );
  });

  it('a side obstruction reaching past the toilet front intrudes on the 30" front zone', () => {
    const tub: PlacedObject = { id: 'tub', kind: 'bathtub', cx: 15, cy: 240, w: 60, d: 30, rot: 90 }; // x 0-30, y 210-270
    expect(validate(withObjs(tub, toilet('t', 44, 230)), plan)).toContainEqual(
      { kind: 'toilet-front-clearance', objectId: 't', distance: 0, required: 21 },
    );
    expect(validate(withObjs(tub, toilet('t', 45, 230)), plan)).toEqual([]); // band x 30-60 just touches the tub
  });

  it('an object in front of the toilet blocks front clearance; outside the 30" band it does not', () => {
    const c = (cx: number): PlacedObject => ({ id: 'c', kind: 'counter', cx, cy: 255, w: 30, d: 22, rot: 0 });
    // Toilet front edge y 222; counter y 244-266 -> 22" clear: fine.
    expect(validate(withObjs(toilet('t', 50, 208), c(50)), plan)).toEqual([]);
    // Toilet front edge y 232 -> 12".
    expect(validate(withObjs(toilet('t', 50, 218), c(50)), plan)).toContainEqual(
      { kind: 'toilet-front-clearance', objectId: 't', distance: 12, required: 21 },
    );
    // Counter x 65-95 is beyond the band x 35-65 (touching): no front issue.
    expect(validate(withObjs(toilet('t', 50, 218), c(80)), plan)).toEqual([]);
  });

  it('fixing the layout clears the issue', () => {
    let l = withObjs(toilet('t', 10, 250));
    expect(validate(l, plan).map((i) => i.kind)).toEqual(['toilet-side-clearance', 'toilet-front-clearance']);
    l = replaceObject(l, toilet('t', 40, 230));
    expect(validate(l, plan)).toEqual([]);
  });

  it('only toilets get clearance issues', () => {
    const tub: PlacedObject = { id: 'tub', kind: 'bathtub', cx: 15, cy: 260, w: 60, d: 30, rot: 0 };
    expect(validate(withObjs(tub), plan)).toEqual([]);
  });
});

describe('clearDistance', () => {
  const bounds = { x: 0, y: 0, w: 100, h: 100 };
  it('measures to the bounds and ignores obstacles outside the band or behind', () => {
    expect(clearDistance(50, 'e', 40, 60, bounds, [])).toBe(50);
    expect(clearDistance(50, 'w', 40, 60, bounds, [{ x: 70, y: 0, w: 5, h: 100 }])).toBe(50);
    expect(clearDistance(50, 'e', 40, 60, bounds, [{ x: 70, y: 0, w: 5, h: 30 }])).toBe(50);
    expect(clearDistance(50, 'e', 40, 60, bounds, [{ x: 70, y: 0, w: 5, h: 100 }])).toBe(20);
    expect(clearDistance(50, 'n', 40, 60, bounds, [{ x: 45, y: 10, w: 5, h: 5 }])).toBe(35);
  });
  it('an obstacle straddling the origin gives 0', () => {
    expect(clearDistance(50, 's', 40, 60, bounds, [{ x: 40, y: 45, w: 10, h: 10 }])).toBe(0);
  });
});
