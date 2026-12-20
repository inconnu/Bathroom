import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as fp from '../../src/model/floorplan.ts';
import {
  buildFloorPlan,
  ESTIMATES,
  fixtureRect,
  fixturesFor,
  openingRect,
  openingsFor,
  roomFor,
  roomsFor,
  stackWall,
  stairRunRect,
  wallsFor,
  type Phase,
  type Room,
} from '../../src/model/floorplan.ts';
import { rectContains, rectsOverlap, regionContainsRect, type Rect } from '../../src/model/geometry.ts';
import { formatFtIn } from '../../src/model/units.ts';

const plan = buildFloorPlan();
const rect = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
const ids = (items: readonly { id: string }[]): string[] => items.map((i) => i.id);
const mustRoom = (id: string, phase: Phase): Room => {
  const room = roomFor(id, phase, plan);
  if (room === undefined) throw new Error(`missing room ${id} in ${phase}`);
  return room;
};

describe('reference constants', () => {
  it('match the architecture table', () => {
    expect(fp.INTERIOR_WIDTH).toBe(137);
    expect(fp.PARTITION_T).toBe(4);
    expect(fp.EXTERIOR_T).toBe(6);
    expect(fp.NW_DEPTH).toBe(148);
    expect(fp.BAND_DEPTH).toBe(124);
    expect(fp.SW_DEPTH).toBe(159);
    expect(fp.BATH_WIDTH).toBe(95);
    expect(fp.HALL_WIDTH).toBe(38);
    expect(fp.BATH_DEPTH_ORIG).toBe(60);
    expect(fp.CLOSET_DEPTH).toBe(28);
    expect(fp.STACK_WALL_LEN).toBe(48);
    expect(fp.CEILING_HEIGHT).toBe(120);
  });

  it('closet depth is consistent with the band and bath', () => {
    expect(fp.CLOSET_DEPTH).toBe((fp.BAND_DEPTH - fp.BATH_DEPTH_ORIG - 2 * fp.PARTITION_T) / 2);
  });

  it('bath + green wall + hallway span the interior width', () => {
    expect(fp.BATH_WIDTH + fp.PARTITION_T + fp.HALL_WIDTH).toBe(fp.INTERIOR_WIDTH);
  });

  it('derives the y-bands from north to south', () => {
    expect(fp.NW_BEDROOM_Y1).toBe(148);
    expect(fp.BAND_Y0).toBe(152);
    expect(fp.OLD_BATH_N_WALL_Y).toBe(180);
    expect(fp.BATH_Y0).toBe(184);
    expect(fp.BATH_Y1).toBe(244);
    expect(fp.SOUTH_CLOSET_Y0).toBe(248);
    expect(fp.BAND_Y1).toBe(276);
    expect(fp.SW_BEDROOM_Y0).toBe(280);
    expect(fp.INTERIOR_DEPTH).toBe(439);
    expect(fp.GREEN_WALL_X).toBe(95);
    expect(fp.HALL_X0).toBe(99);
  });

  it('every literal numeric export carries a PDF or ESTIMATE (or design-doc) source comment', () => {
    const src = readFileSync(new URL('../../src/model/floorplan.ts', import.meta.url), 'utf8');
    const lines = src.split('\n');
    const literal = /^export const ([A-Z0-9_]+) = -?\d+(?:\.\d+)?;/;
    let count = 0;
    lines.forEach((line, i) => {
      const m = literal.exec(line);
      if (m === null) return;
      count += 1;
      const comment = lines[i - 1] ?? '';
      expect(comment, `${m[1] ?? ''} needs a source comment`).toMatch(
        /PDF (central|wall)-measurements|ESTIMATE|mission\.md|project_design\.md/,
      );
    });
    expect(count).toBeGreaterThan(40);
  });
});

describe('ESTIMATES list', () => {
  const src = readFileSync(new URL('../../src/model/floorplan.ts', import.meta.url), 'utf8');
  const lines = src.split('\n');

  it('includes the architecture EST constants', () => {
    const names = ESTIMATES.map((e) => e.name);
    for (const n of ['PARTITION_T', 'EXTERIOR_T', 'CLOSET_DEPTH', 'STACK_WALL_LEN']) expect(names).toContain(n);
  });

  it('maps each entry to an exported constant with the same value', () => {
    const exports = fp as unknown as Record<string, unknown>;
    for (const e of ESTIMATES) {
      expect(exports[e.name], e.name).toBe(e.inches);
      expect(() => formatFtIn(e.inches)).not.toThrow();
      expect(e.label.length).toBeGreaterThan(0);
    }
  });

  it('lists every constant whose source comment says ESTIMATE, and nothing else', () => {
    const estimated: string[] = [];
    lines.forEach((line, i) => {
      const m = /^export const ([A-Z0-9_]+) = -?\d/.exec(line);
      if (m?.[1] !== undefined && (lines[i - 1] ?? '').includes('ESTIMATE')) estimated.push(m[1]);
    });
    expect(ESTIMATES.map((e) => e.name).sort()).toEqual(estimated.sort());
  });

  it('has unique names and is frozen', () => {
    const names = ESTIMATES.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
    expect(Object.isFrozen(ESTIMATES)).toBe(true);
  });
});

describe('rooms', () => {
  it('NW bedroom is 148 x 137 in both phases', () => {
    for (const phase of fp.PHASES) {
      expect(mustRoom('nw-bedroom', phase).rect).toEqual(rect(0, 0, 137, 148));
    }
  });

  it('SW bedroom is 159 x 137 in both phases', () => {
    for (const phase of fp.PHASES) {
      const room = mustRoom('sw-bedroom', phase).rect;
      expect(room).toEqual(rect(0, 280, 137, 439));
      expect([room.h, room.w]).toEqual([159, 137]);
    }
  });

  it('hallway is 124 x 38 in both phases', () => {
    for (const phase of fp.PHASES) {
      const room = mustRoom('hallway', phase).rect;
      expect(room).toEqual(rect(99, 152, 137, 276));
      expect([room.h, room.w]).toEqual([124, 38]);
    }
  });

  it('Before bathroom is 60 x 95', () => {
    const bath = mustRoom('bathroom', 'before');
    expect(bath.rect).toEqual(rect(0, 184, 95, 244));
    expect([bath.rect.h, bath.rect.w]).toEqual([60, 95]);
    expect(bath.cutouts).toEqual([]);
  });

  it('After bathroom spans the band (124 x 95) minus the stack wall', () => {
    const bath = mustRoom('bathroom', 'after');
    expect(bath.rect).toEqual(rect(0, 152, 95, 276));
    expect(bath.cutouts).toEqual([rect(0, 180, 48, 184)]);
  });

  it('dimension labels read as expected in ft-in (N-S x W-E)', () => {
    const label = (id: string, phase: Phase): string => {
      const r = mustRoom(id, phase).rect;
      return `${formatFtIn(r.h)} x ${formatFtIn(r.w)}`;
    };
    expect(label('nw-bedroom', 'after')).toBe(`12'4" x 11'5"`);
    expect(label('sw-bedroom', 'after')).toBe(`13'3" x 11'5"`);
    expect(label('hallway', 'after')).toBe(`10'4" x 3'2"`);
    expect(label('bathroom', 'before')).toBe(`5'0" x 7'11"`);
    expect(label('bathroom', 'after')).toBe(`10'4" x 7'11"`);
  });

  it('closets exist only in Before', () => {
    expect(ids(roomsFor('before', plan))).toEqual(
      expect.arrayContaining(['closet-n', 'closet-s', 'linen-n', 'linen-s']),
    );
    expect(ids(roomsFor('after', plan))).toEqual(['nw-bedroom', 'sw-bedroom', 'hallway', 'bathroom']);
  });

  it('room ids are unique within each phase', () => {
    for (const phase of fp.PHASES) {
      const list = ids(roomsFor(phase, plan));
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it('rooms in a phase never overlap each other or that phase’s walls', () => {
    for (const phase of fp.PHASES) {
      const rooms = roomsFor(phase, plan);
      const walls = wallsFor(phase, plan);
      rooms.forEach((a, i) => {
        rooms.slice(i + 1).forEach((b) => expect(rectsOverlap(a.rect, b.rect), `${a.id}/${b.id}`).toBe(false));
        for (const w of walls) {
          const hit = rectsOverlap(a.rect, w.rect) && !a.cutouts.some((c) => rectContains(c, w.rect));
          expect(hit, `${phase}: room ${a.id} vs wall ${w.id}`).toBe(false);
        }
      });
    }
  });
});

describe('walls', () => {
  it('stack wall is x 0-48, y 180-184, immutable, in both phases', () => {
    const stack = stackWall(plan);
    expect(stack.id).toBe('stack');
    expect(stack.kind).toBe('stack');
    expect(stack.immutable).toBe(true);
    expect(stack.rect).toEqual(rect(0, 180, 48, 184));
    expect(stack.phases).toEqual(['before', 'after']);
    for (const phase of fp.PHASES) expect(ids(wallsFor(phase, plan))).toContain('stack');
  });

  it('only the stack wall is immutable', () => {
    expect(plan.walls.filter((w) => w.immutable).map((w) => w.id)).toEqual(['stack']);
  });

  it('wall ids are unique', () => {
    expect(new Set(ids(plan.walls)).size).toBe(plan.walls.length);
  });

  it('Before has the closet and old bath walls; After does not', () => {
    const before = ids(wallsFor('before', plan));
    const after = ids(wallsFor('after', plan));
    for (const id of ['bath-n', 'bath-s', 'closet-n-div', 'closet-s-div']) {
      expect(before).toContain(id);
      expect(after).not.toContain(id);
    }
    expect(after).toContain('bath-door-infill');
    expect(before).not.toContain('bath-door-infill');
  });

  it('shared walls are in both phases', () => {
    for (const id of ['ext-n', 'ext-s', 'ext-w', 'ext-e', 'bed-n', 'bed-s', 'hall-west', 'stack']) {
      expect(ids(wallsFor('before', plan))).toContain(id);
      expect(ids(wallsFor('after', plan))).toContain(id);
    }
  });

  it('places walls at the documented bands', () => {
    const byId = new Map(plan.walls.map((w) => [w.id, w.rect]));
    expect(byId.get('bed-n')).toEqual(rect(0, 148, 137, 152));
    expect(byId.get('bed-s')).toEqual(rect(0, 276, 137, 280));
    expect(byId.get('hall-west')).toEqual(rect(95, 152, 99, 276));
    expect(byId.get('bath-n')).toEqual(rect(48, 180, 95, 184));
    expect(byId.get('bath-s')).toEqual(rect(0, 244, 95, 248));
    expect(byId.get('ext-n')).toEqual(rect(-6, -6, 143, 0));
    expect(byId.get('ext-s')).toEqual(rect(-6, 439, 143, 445));
    expect(byId.get('ext-w')).toEqual(rect(-6, 0, 0, 439));
    expect(byId.get('ext-e')).toEqual(rect(137, 0, 143, 439));
    expect(byId.get('bath-door-infill')).toEqual(rect(95, 212, 99, 242));
  });

  it('the stack wall plus bath-n reconstruct the old north bath wall', () => {
    const bathN = plan.walls.find((w) => w.id === 'bath-n');
    expect(bathN).toBeDefined();
    const s = stackWall(plan).rect;
    expect(s.x + s.w).toBe(bathN?.rect.x);
    expect(bathN && bathN.rect.x + bathN.rect.w).toBe(95);
  });
});

describe('openings', () => {
  it('opening ids are unique and reference existing walls', () => {
    expect(new Set(ids(plan.openings)).size).toBe(plan.openings.length);
    for (const o of plan.openings) expect(() => openingRect(o, plan.walls)).not.toThrow();
  });

  it('every opening lies within its host wall', () => {
    for (const o of plan.openings) {
      const host = plan.walls.find((w) => w.id === o.wallId);
      expect(host).toBeDefined();
      if (host) expect(rectContains(host.rect, openingRect(o, plan.walls)), o.id).toBe(true);
    }
  });

  it('has the five windows in both phases', () => {
    for (const phase of fp.PHASES) {
      const windows = openingsFor(phase, plan).filter((o) => o.kind === 'window');
      expect(ids(windows).sort()).toEqual(
        ['win-bath-west', 'win-nw-north', 'win-nw-west', 'win-sw-south', 'win-sw-west'].sort(),
      );
    }
  });

  it('places windows at the documented positions', () => {
    const get = (id: string): Rect => {
      const o = plan.openings.find((x) => x.id === id);
      if (!o) throw new Error(id);
      return openingRect(o, plan.walls);
    };
    expect(get('win-nw-north')).toEqual(rect(52, -6, 84, 0));
    expect(get('win-nw-west')).toEqual(rect(-6, 88, 0, 123));
    expect(get('win-bath-west')).toEqual(rect(-6, 201, 0, 236));
    expect(get('win-sw-west')).toEqual(rect(-6, 292, 0, 321));
    expect(get('win-sw-south')).toEqual(rect(33, 439, 93, 445));
    expect(get('door-nw')).toEqual(rect(99, 148, 135, 152));
    expect(get('door-sw')).toEqual(rect(99, 276, 135, 280));
    expect(get('door-bath-east')).toEqual(rect(95, 212, 99, 242));
    expect(get('stair')).toEqual(rect(137, 205, 143, 241));
  });

  it('Before has the old doors and no barn doors', () => {
    const before = ids(openingsFor('before', plan));
    expect(before).toEqual(expect.arrayContaining(['door-bath-east', 'door-closet-n', 'door-closet-s']));
    expect(before).not.toContain('barn-n');
    expect(before).not.toContain('barn-s');
  });

  it('After has both barn doors and none of the old doors', () => {
    const after = ids(openingsFor('after', plan));
    expect(after).toEqual(expect.arrayContaining(['barn-n', 'barn-s', 'door-nw', 'door-sw', 'stair']));
    for (const id of ['door-bath-east', 'door-closet-n', 'door-closet-s', 'door-linen-n', 'door-linen-s']) {
      expect(after).not.toContain(id);
    }
  });

  it('barn doors sit at x 50-86 on the bedroom walls and slide west on the bedroom side', () => {
    const n = plan.openings.find((o) => o.id === 'barn-n');
    const s = plan.openings.find((o) => o.id === 'barn-s');
    expect(n && openingRect(n, plan.walls)).toEqual(rect(50, 148, 86, 152));
    expect(s && openingRect(s, plan.walls)).toEqual(rect(50, 276, 86, 280));
    expect(n?.slide).toEqual({ panelWidth: 38, direction: 'w', side: 'n', trackStart: 12, trackEnd: 88 });
    expect(s?.slide).toEqual({ panelWidth: 38, direction: 'w', side: 's', trackStart: 12, trackEnd: 88 });
  });

  it('barn-door openings do not overlap the stack wall or each other', () => {
    const stack = stackWall(plan).rect;
    for (const id of ['barn-n', 'barn-s']) {
      const o = plan.openings.find((x) => x.id === id);
      if (!o) throw new Error(id);
      expect(rectsOverlap(openingRect(o, plan.walls), stack)).toBe(false);
    }
  });

  it('the stair runs 56" east of the east wall', () => {
    expect(stairRunRect(plan)).toEqual(rect(143, 205, 199, 241));
  });

  it('openingRect rejects an unknown wall', () => {
    const bogus = { ...plan.openings[0], wallId: 'nope' } as fp.Opening;
    expect(() => openingRect(bogus, plan.walls)).toThrow(/unknown wall/);
  });
});

describe('fixtures', () => {
  it('Before fixtures match the documented positions', () => {
    const before = new Map(fixturesFor('before', plan).map((f) => [f.kind, fixtureRect(f)]));
    expect(before.get('bathtub')).toEqual(rect(0, 184, 30, 244));
    expect(before.get('toilet')).toEqual(rect(37, 184, 55, 212));
    expect(before.get('counter')).toEqual(rect(55, 186, 84, 205));
  });

  it('After Starter keeps the tub and toilet and puts a 22"-deep counter on the green wall', () => {
    const starter = new Map(fixturesFor('after', plan).map((f) => [f.kind, f]));
    const tub = starter.get('bathtub');
    const toilet = starter.get('toilet');
    const counter = starter.get('counter');
    expect(tub && fixtureRect(tub)).toEqual(rect(0, 184, 30, 244));
    expect(toilet && fixtureRect(toilet)).toEqual(rect(37, 184, 55, 212));
    expect(counter && fixtureRect(counter)).toEqual(rect(73, 160, 95, 268));
    expect(counter?.d).toBe(22);
    expect(counter?.w).toBe(108);
  });

  it('Before fixtures lie inside the Before bathroom', () => {
    const bath = mustRoom('bathroom', 'before');
    for (const f of fixturesFor('before', plan)) expect(regionContainsRect(bath, fixtureRect(f)), f.id).toBe(true);
  });

  it('Starter fixtures lie inside the After bathroom and never intersect the stack wall', () => {
    const bath = mustRoom('bathroom', 'after');
    const stack = stackWall(plan).rect;
    for (const f of fixturesFor('after', plan)) {
      expect(regionContainsRect(bath, fixtureRect(f)), f.id).toBe(true);
      expect(rectsOverlap(fixtureRect(f), stack), f.id).toBe(false);
    }
  });

  it('Starter fixtures do not overlap each other', () => {
    const rects = fixturesFor('after', plan).map(fixtureRect);
    rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => expect(rectsOverlap(a, b)).toBe(false)));
  });

  it('fixture ids are unique', () => {
    const all = [...plan.beforeFixtures, ...plan.starterFixtures];
    expect(new Set(ids(all)).size).toBe(all.length);
  });
});

describe('plan object', () => {
  it('is deeply frozen, so the stack wall cannot be mutated', () => {
    const stack = stackWall(plan);
    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(plan.walls)).toBe(true);
    expect(Object.isFrozen(stack)).toBe(true);
    expect(Object.isFrozen(stack.rect)).toBe(true);
    expect(() => {
      (stack.rect as { x: number }).x = 10;
    }).toThrow(TypeError);
    expect(() => {
      (plan.walls as fp.Wall[]).pop();
    }).toThrow(TypeError);
    expect(stackWall(plan).rect).toEqual(rect(0, 180, 48, 184));
  });

  it('is deterministic', () => {
    expect(buildFloorPlan()).toEqual(plan);
  });

  it('bounds cover the exterior walls and the stair run', () => {
    expect(plan.bounds).toEqual(rect(-6, -6, 199, 445));
    for (const w of plan.walls) expect(rectContains(plan.bounds, w.rect)).toBe(true);
  });

  it('helpers default to a fresh plan', () => {
    expect(wallsFor('after')).toEqual(wallsFor('after', plan));
    expect(openingsFor('before')).toEqual(openingsFor('before', plan));
    expect(roomsFor('after')).toEqual(roomsFor('after', plan));
    expect(fixturesFor('before')).toEqual(plan.beforeFixtures);
    expect(stackWall()).toEqual(stackWall(plan));
    expect(stairRunRect()).toEqual(stairRunRect(plan));
    expect(roomFor('bathroom', 'after')).toEqual(mustRoom('bathroom', 'after'));
    expect(roomFor('nope', 'after')).toBeUndefined();
  });

  it('ceiling height is 10 ft', () => {
    expect(plan.ceilingHeight).toBe(120);
  });
});
