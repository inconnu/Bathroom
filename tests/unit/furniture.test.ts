import { describe, expect, it } from 'vitest';
import { CATALOG, FURNITURE_KINDS, type FurnitureKind } from '../../src/model/catalog.ts';
import {
  BARN_APPROACH_DEPTH,
  BARN_APPROACH_SIDES,
  BARN_PANEL_CLEARANCE,
  WINDOW_KEEP_CLEAR_DEPTH,
  buildFloorPlan,
  keepClearZones,
  roomFor,
  stackWall,
  type KeepClearZone,
} from '../../src/model/floorplan.ts';
import { rectFromBounds, rectsOverlap, regionContainsRect, type Rect, type Rotation } from '../../src/model/geometry.ts';
import { createHistory, execute, redo, undo } from '../../src/model/history.ts';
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
  isPlacementValid,
  keepClearIssues,
  placeNew,
  validate,
  type Issue,
} from '../../src/model/rules.ts';
import { snapObject } from '../../src/model/snap.ts';
import { makeConfig, parseConfigJson, serializeConfig, validateConfig } from '../../src/store/schema.ts';

const plan = buildFloorPlan();
const nw = roomFor('nw-bedroom', 'after', plan);
const sw = roomFor('sw-bedroom', 'after', plan);
if (nw === undefined || sw === undefined) throw new Error('bedrooms missing');
const stack = stackWall(plan).rect;

const obj = (kind: FurnitureKind, cx: number, cy: number, rot: Rotation = 0, over: Partial<PlacedObject> = {}): PlacedObject => ({
  id: `${kind}-x`,
  kind,
  cx,
  cy,
  w: CATALOG[kind].defaultW,
  d: CATALOG[kind].defaultD,
  rot,
  ...over,
});
const withObjs = (...objs: PlacedObject[]): Layout => objs.reduce(addObject, emptyLayout());
const zoneRect = (zones: readonly KeepClearZone[], id: string): Rect | undefined => zones.find((z) => z.id === id)?.rect;
const kinds = (issues: readonly Issue[], id: string): string[] => issues.filter((i) => i.objectId === id).map((i) => i.kind);
const inBedroom = (o: PlacedObject): 'nw' | 'sw' | null => {
  const r = objectRect(o);
  if (regionContainsRect(nw, r)) return 'nw';
  if (regionContainsRect(sw, r)) return 'sw';
  return null;
};

// ---------------------------------------------------------------------------------------------------------------

describe('keepClearZones', () => {
  const zones = keepClearZones(plan);

  it('After has the window zone, two slide paths and the two bedroom-side approaches by default', () => {
    expect(BARN_APPROACH_SIDES).toEqual(['bedroom']);
    expect(zones.map((z) => z.id).sort()).toEqual([
      'keep-clear-barn-n-approach-n',
      'keep-clear-barn-n-slide',
      'keep-clear-barn-s-approach-s',
      'keep-clear-barn-s-slide',
      'keep-clear-win-nw-north',
    ]);
  });

  it('the window zone is 36" deep inside the NW bedroom, in front of the north window (x 52-84)', () => {
    expect(WINDOW_KEEP_CLEAR_DEPTH).toBe(36);
    const z = zones.find((x) => x.id === 'keep-clear-win-nw-north');
    expect(z).toMatchObject({ kind: 'window', part: 'window', openingId: 'win-nw-north', side: 's' });
    expect(z?.rect).toEqual(rectFromBounds(52, 0, 84, 36));
    expect(z && regionContainsRect(nw, z.rect)).toBe(true);
  });

  it('slide paths run the full track (x 12-88) on the bedroom-side face, panel-clearance deep', () => {
    expect(BARN_PANEL_CLEARANCE).toBe(4);
    expect(zoneRect(zones, 'keep-clear-barn-n-slide')).toEqual(rectFromBounds(12, 144, 88, 148));
    expect(zoneRect(zones, 'keep-clear-barn-s-slide')).toEqual(rectFromBounds(12, 280, 88, 284));
    for (const id of ['keep-clear-barn-n-slide', 'keep-clear-barn-s-slide']) {
      expect(zones.find((z) => z.id === id)).toMatchObject({ kind: 'barn-door', part: 'slide-path' });
    }
  });

  it('bedroom-side approaches are 36" deep across each opening (x 50-86)', () => {
    expect(BARN_APPROACH_DEPTH).toBe(36);
    expect(zoneRect(zones, 'keep-clear-barn-n-approach-n')).toEqual(rectFromBounds(50, 112, 86, 148));
    expect(zoneRect(zones, 'keep-clear-barn-s-approach-s')).toEqual(rectFromBounds(50, 280, 86, 316));
  });

  it('bathroom-side approaches are available on request', () => {
    const both = keepClearZones(plan, 'after', { approachSides: ['bedroom', 'bathroom'] });
    expect(both).toHaveLength(7);
    expect(zoneRect(both, 'keep-clear-barn-n-approach-s')).toEqual(rectFromBounds(50, 152, 86, 188));
    expect(zoneRect(both, 'keep-clear-barn-s-approach-n')).toEqual(rectFromBounds(50, 240, 86, 276));
    const bathOnly = keepClearZones(plan, 'after', { approachSides: ['bathroom', 'bathroom'] });
    expect(bathOnly.filter((z) => z.part === 'approach').map((z) => z.side).sort()).toEqual(['n', 's']);
    expect(keepClearZones(plan, 'after', { approachSides: [] }).filter((z) => z.part === 'approach')).toEqual([]);
  });

  it('Before has only the window zone (no barn doors)', () => {
    expect(keepClearZones(plan, 'before').map((z) => z.id)).toEqual(['keep-clear-win-nw-north']);
  });

  it('every zone lies inside a room and clear of every After wall', () => {
    const walls = plan.walls.filter((w) => w.phases.includes('after'));
    for (const z of keepClearZones(plan, 'after', { approachSides: ['bedroom', 'bathroom'] })) {
      expect(walls.some((w) => rectsOverlap(w.rect, z.rect)), z.id).toBe(false);
      expect(plan.rooms.some((r) => r.phases.includes('after') && regionContainsRect(r, z.rect)), z.id).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------

describe('keep-clear issues', () => {
  it('the starter layout still has no issues', () => {
    expect(validate(starterLayout(plan), plan)).toEqual([]);
  });

  it('a couch within 36" of the north window flags blocks-window; touching the zone edge does not', () => {
    const inZone = obj('couch', 68, 17); // y 0-34
    expect(validate(withObjs(inZone), plan)).toEqual([
      { kind: 'blocks-window', objectId: inZone.id, zoneIds: ['keep-clear-win-nw-north'] },
    ]);
    expect(validate(withObjs(obj('couch', 68, 36 + 17)), plan)).toEqual([]); // y 36-70, touches
    expect(validate(withObjs(obj('couch', 84 + 36, 17)), plan)).toEqual([]); // x 84-156: touches the zone's east edge
  });

  it('flags the window zone at every rotation', () => {
    for (const rot of [0, 90, 180, 270] as const) {
      const c = obj('couch', 68, 40, rot);
      expect(kinds(validate(withObjs(c), plan), c.id), String(rot)).toContain('blocks-window');
    }
  });

  it('a bed against the SW barn-door wall blocks the slide path and the approach', () => {
    const bed = obj('king-bed', 68, 280 + 40); // y 280-360, x 30-106
    const issues = validate(withObjs(bed), plan);
    expect(issues).toEqual([
      {
        kind: 'blocks-barn-door',
        objectId: bed.id,
        zoneIds: ['keep-clear-barn-s-slide', 'keep-clear-barn-s-approach-s'],
      },
    ]);
  });

  it('a closet module flush to the NW barn wall west of the opening blocks only the slide path', () => {
    const c = obj('closet-module', 30, 148 - 12); // x 12-48, y 124-148
    expect(validate(withObjs(c), plan)).toEqual([
      { kind: 'blocks-barn-door', objectId: c.id, zoneIds: ['keep-clear-barn-n-slide'] },
    ]);
    // East of the track end (x 88) it is clear: touching is not an intrusion.
    expect(validate(withObjs(obj('closet-module', 88 + 18, 136)), plan)).toEqual([]);
  });

  it('an object in front of the NW opening but past the slide path depth blocks the approach only', () => {
    const m = obj('mirror', 68, 120); // y 119-121
    expect(validate(withObjs(m), plan)).toEqual([
      { kind: 'blocks-barn-door', objectId: m.id, zoneIds: ['keep-clear-barn-n-approach-n'] },
    ]);
  });

  it('keep-clear issues come after overlap and are one per kind per object', () => {
    const a = obj('couch', 68, 30, 0, { id: 'a' });
    const b = obj('couch', 68, 30, 0, { id: 'b' });
    const issues = validate(withObjs(a, b), plan);
    expect(kinds(issues, 'a')).toEqual(['overlap', 'blocks-window']);
    expect(kinds(issues, 'b')).toEqual(['overlap', 'blocks-window']);
  });

  it('an object can block both the window and a barn door', () => {
    const tall = obj('king-bed', 68, 74, 0, { d: 148 }); // spans the whole NW depth
    expect(kinds(keepClearIssues(tall.id, objectRect(tall), keepClearZones(plan)), tall.id)).toEqual([
      'blocks-window',
      'blocks-barn-door',
    ]);
  });

  it('keepClearIssues honours a custom zone set', () => {
    expect(keepClearIssues('x', rectFromBounds(0, 0, 10, 10), [])).toEqual([]);
    const both = keepClearZones(plan, 'after', { approachSides: ['bedroom', 'bathroom'] });
    const counter = starterLayout(plan).objects.find((o) => o.kind === 'counter');
    if (counter === undefined) throw new Error('no counter');
    expect(keepClearIssues(counter.id, objectRect(counter), both)).toEqual([
      {
        kind: 'blocks-barn-door',
        objectId: counter.id,
        zoneIds: ['keep-clear-barn-n-approach-s', 'keep-clear-barn-s-approach-n'],
      },
    ]);
  });
});

// ---------------------------------------------------------------------------------------------------------------

describe('furniture placement', () => {
  it('placeNew puts the king bed in the SW bedroom at 76x80, and the rest in the NW bedroom', () => {
    const bed = placeNew('king-bed', plan, emptyLayout());
    expect(bed).toMatchObject({ id: 'king-bed-1', w: 76, d: 80, rot: 0 });
    expect(bed && inBedroom(bed)).toBe('sw');
    for (const k of ['closet-module', 'couch', 'mirror'] as const) {
      const o = placeNew(k, plan, emptyLayout());
      expect(o, k).not.toBeNull();
      expect(o && inBedroom(o), k).toBe('nw');
      expect(o && [o.w, o.d], k).toEqual([CATALOG[k].defaultW, CATALOG[k].defaultD]);
    }
  });

  it('a new closet module is flush to the NW east wall, facing west', () => {
    const c = placeNew('closet-module', plan, emptyLayout());
    if (c === null) throw new Error('no closet module');
    expect(c.rot).toBe(90);
    const r = objectRect(c);
    expect(r.x + r.w).toBe(137);
    expect(r.w).toBe(24);
    expect(r.h).toBe(36);
  });

  it('new furniture in an empty layout raises no issues', () => {
    let l = emptyLayout();
    for (const k of FURNITURE_KINDS) {
      const o = placeNew(k, plan, l);
      if (o === null) throw new Error(k);
      l = addObject(l, o);
    }
    expect(validate(l, plan)).toEqual([]);
  });

  it('a second closet module is placed along the wall without overlapping the first', () => {
    const a = placeNew('closet-module', plan, emptyLayout());
    if (a === null) throw new Error('no closet');
    const l = withObjs(a);
    const b = placeNew('closet-module', plan, l);
    if (b === null) throw new Error('no second closet');
    expect(b.id).toBe('closet-module-2');
    expect(b.cx).toBe(a.cx);
    expect(rectsOverlap(objectRect(a), objectRect(b))).toBe(false);
  });

  it('furniture is valid in either bedroom but nowhere else', () => {
    expect(isPlacementValid(obj('king-bed', 68, 340), plan)).toBe(true);
    expect(isPlacementValid(obj('king-bed', 68, 74), plan)).toBe(true);
    expect(isPlacementValid(obj('couch', 50, 214), plan)).toBe(false); // bathroom
    expect(isPlacementValid(obj('mirror', 118, 214), plan)).toBe(false); // hallway
    expect(isPlacementValid(obj('couch', 68, 140), plan)).toBe(false); // into the bed-n wall
    expect(isPlacementValid(obj('couch', 120, 74), plan)).toBe(false); // past the east wall
  });

  it('bathroom fixtures can never be clamped into a bedroom', () => {
    const t: PlacedObject = { id: 't', kind: 'toilet', cx: 60, cy: 230, w: 18, d: 28, rot: 0 };
    const r = clampMove({ ...t, cy: 60 }, plan, withObjs(t));
    expect(r.status).toBe('clamped');
    expect(r.obj && regionContainsRect(roomFor('bathroom', 'after', plan) ?? nw, objectRect(r.obj))).toBe(true);
  });

  it('clampMove keeps furniture in a bedroom: a bed dragged into the bathroom goes to the nearest bedroom', () => {
    const bed = obj('king-bed', 68, 340);
    const l = withObjs(bed);
    const r = clampMove({ ...bed, cy: 200 }, plan, l); // NW edge at cy 108 (92 away), SW at 320 (120 away)
    expect(r).toEqual({ status: 'clamped', obj: { ...bed, cy: 108 } });
    const r2 = clampMove({ ...bed, cy: 240 }, plan, l); // now SW is nearer
    expect(r2).toEqual({ status: 'clamped', obj: { ...bed, cy: 320 } });
    expect(clampMove({ ...bed, cy: 74 }, plan, l).status).toBe('ok'); // NW is allowed
  });

  it('clampMove stops furniture at bedroom walls', () => {
    const c = obj('couch', 68, 74);
    expect(clampMove({ ...c, cx: 130 }, plan, withObjs(c)).obj).toMatchObject({ cx: 137 - 36, cy: 74 });
    expect(clampMove({ ...c, cy: -20 }, plan, withObjs(c)).obj).toMatchObject({ cx: 68, cy: 17 });
  });

  it('keep-clear zones are soft: moving into one is allowed (not clamped)', () => {
    const c = obj('couch', 68, 74);
    expect(clampMove({ ...c, cy: 17 }, plan, withObjs(c))).toEqual({ status: 'ok', obj: { ...c, cy: 17 } });
  });

  it('clampResize stops a bed at the bedroom wall and at the catalog max', () => {
    const bed = obj('king-bed', 38, 320); // x 0-76, y 280-360
    const l = withObjs(bed);
    const west = clampResize({ ...bed, w: 90, cx: 31 }, plan, l); // west edge to -14: stops at the wall
    expect(west.status).toBe('clamped');
    expect(west.obj && objectRect(west.obj).x).toBe(0);
    const east = clampResize({ ...bed, w: 120, cx: 60 }, plan, l); // east edge only: capped at 84
    expect(east.obj).toMatchObject({ w: 84 });
    expect(east.obj && objectRect(east.obj).x).toBe(0);
  });

  it('clampRotate keeps a cornered bed inside the room', () => {
    const bed = obj('king-bed', 38, 320); // x 0-76 at rot 0
    const r = clampRotate(bed, plan, withObjs(bed));
    expect(r.status).toBe('clamped');
    expect(r.obj).toMatchObject({ rot: 90, cx: 40, cy: 320 });
  });

  it('randomised: furniture moves, resizes and rotations always end inside a bedroom and off the stack wall', () => {
    let seed = 987;
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const rots: Rotation[] = [0, 90, 180, 270];
    let checked = 0;
    for (let i = 0; i < 800; i += 1) {
      const kind = FURNITURE_KINDS[i % FURNITURE_KINDS.length] ?? 'couch';
      const base = placeNew(kind, plan, emptyLayout());
      if (base === null) throw new Error(kind);
      const l = withObjs(base);
      const moved = clampMove(
        { ...base, rot: rots[Math.floor(rand() * 4)] ?? 0, cx: rand() * 200 - 30, cy: rand() * 500 - 30 },
        plan,
        l,
      );
      const results = [moved];
      if (moved.obj !== null) {
        const o = moved.obj;
        const l2 = replaceObject(l, o);
        results.push(
          clampResize({ ...o, w: o.w + rand() * 60 - 20, d: o.d + rand() * 40 - 10, cx: o.cx + rand() * 30 - 15 }, plan, l2),
          clampRotate(o, plan, l2),
        );
      }
      for (const r of results) {
        if (r.obj === null) continue;
        expect(inBedroom(r.obj)).not.toBeNull();
        expect(rectsOverlap(objectRect(r.obj), stack)).toBe(false);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(1600);
  });

  it('snapObject snaps furniture flush to a bedroom wall within 3"', () => {
    const c = obj('closet-module', 68, 136 - 2, 0); // south edge at 146, 2" off the bed-n wall
    expect(objectRect(snapObject(c, plan)).y + 24).toBe(148);
  });
});

// ---------------------------------------------------------------------------------------------------------------

describe('furniture through history and persistence', () => {
  it('add, move, rotate, resize, delete, undo and redo a king bed', () => {
    let h = createHistory(starterLayout(plan));
    const add = execute(h, { type: 'add', kind: 'king-bed' }, plan);
    expect(add.status).toBe('ok');
    h = add.history;
    const bed = add.obj;
    if (bed === null) throw new Error('no bed');
    expect(inBedroom(bed)).toBe('sw');
    h = execute(h, { type: 'move', id: bed.id, cx: 68, cy: 74 }, plan).history;
    h = execute(h, { type: 'rotate', id: bed.id }, plan).history;
    h = execute(h, { type: 'resize', id: bed.id, w: 60, d: 80 }, plan).history;
    const now = h.present.objects.find((o) => o.id === bed.id);
    expect(now).toMatchObject({ rot: 90, w: 60, d: 80 });
    expect(now && inBedroom(now)).toBe('nw');
    h = execute(h, { type: 'delete', id: bed.id }, plan).history;
    expect(h.present.objects.some((o) => o.id === bed.id)).toBe(false);
    h = undo(h);
    expect(h.present.objects.find((o) => o.id === bed.id)).toEqual(now);
    h = redo(h);
    expect(h.present.objects.some((o) => o.id === bed.id)).toBe(false);
  });

  it('replace-layout (load) keeps furniture and clamps nothing for a valid layout', () => {
    const l = withObjs(...starterLayout(plan).objects, obj('king-bed', 68, 340), obj('couch', 68, 74));
    const r = execute(createHistory(starterLayout(plan)), { type: 'replace-layout', layout: l }, plan);
    expect(r.status).toBe('ok');
    expect(r.history.present).toEqual(l);
  });

  it('a schemaVersion-1 config with furniture validates and round-trips through JSON', () => {
    const l = withObjs(...starterLayout(plan).objects, obj('king-bed', 68, 340), obj('closet-module', 125, 74, 90));
    const cfg = makeConfig(l, { id: 'cfg-f', name: 'Furnished', createdAt: '2026-12-19T00:00:00.000Z', updatedAt: '2026-12-19T00:00:00.000Z' });
    const v = validateConfig(cfg, plan);
    expect(v.ok).toBe(true);
    const parsed = parseConfigJson(serializeConfig(cfg), plan);
    expect(parsed.ok && parsed.value.layout).toEqual(l);
  });

  it('existing fixture-only configs still validate', () => {
    const cfg = makeConfig(starterLayout(plan), { id: 'old', name: 'Old', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
    expect(validateConfig(JSON.parse(JSON.stringify(cfg)), plan).ok).toBe(true);
  });

  it('rejects furniture outside the bedrooms and out-of-range furniture sizes', () => {
    const base = { id: 'c', name: 'Bad', createdAt: '2026-12-19T00:00:00.000Z', updatedAt: '2026-12-19T00:00:00.000Z' };
    const inBath = validateConfig(makeConfig(withObjs(obj('couch', 50, 214)), base), plan);
    expect(inBath.ok).toBe(false);
    if (!inBath.ok) {
      expect(inBath.error.kind).toBe('placement');
      expect(inBath.error.message).toContain('bedroom, upper nw / bedroom, upper sw');
    }
    const huge = validateConfig(makeConfig(withObjs(obj('mirror', 68, 74, 0, { d: 20 })), base), plan);
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.error.kind).toBe('invalid-layout');
  });
});
