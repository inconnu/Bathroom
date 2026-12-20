import { describe, expect, it } from 'vitest';
import {
  BARN_S_WIDTH,
  BARN_S_X,
  buildFloorPlan,
  INTERIOR_WIDTH,
  OPENING_DOOR_HEAD,
  roomFor,
  wallsFor,
} from '../../src/model/floorplan.ts';
import type { Rect } from '../../src/model/geometry.ts';
import { addObject, starterLayout } from '../../src/model/layout.ts';
import {
  applyLook,
  circleHitsRect,
  collides,
  distanceToRect,
  EYE_HEIGHT,
  forwardVector,
  isMoving,
  MAX_PITCH,
  moveCircle,
  NO_KEYS,
  normalizeAngle,
  rightVector,
  RUN_FACTOR,
  stepWalk,
  walkDelta,
  walkObstacles,
  walkStart,
  WALK_RADIUS,
  WALK_SPEED,
  type WalkPose,
} from '../../src/three/walk.ts';

const plan = buildFloorPlan();
const after = walkObstacles(plan, 'after', starterLayout(plan));
const before = walkObstacles(plan, 'before');
const swRoom = roomFor('sw-bedroom', 'after', plan)!.rect;
const barnCx = BARN_S_X + BARN_S_WIDTH / 2;
const R = WALK_RADIUS;

const close = (a: number, b: number, digits = 6): void => expect(a).toBeCloseTo(b, digits);

describe('walk constants', () => {
  it('uses a 64" eye height and a 9" collision radius', () => {
    expect(EYE_HEIGHT).toBe(64);
    expect(WALK_RADIUS).toBe(9);
    // A person walks under a door head.
    expect(EYE_HEIGHT).toBeLessThan(OPENING_DOOR_HEAD);
  });
});

describe('distanceToRect / circleHitsRect / collides', () => {
  const r: Rect = { x: 10, y: 10, w: 20, h: 10 };
  it('measures to edges and corners, 0 inside', () => {
    expect(distanceToRect({ x: 15, y: 15 }, r)).toBe(0);
    expect(distanceToRect({ x: 0, y: 15 }, r)).toBe(10);
    expect(distanceToRect({ x: 15, y: 25 }, r)).toBe(5);
    expect(distanceToRect({ x: 33, y: 24 }, r)).toBe(5);
  });
  it('touching is not a hit; overlap is', () => {
    expect(circleHitsRect({ x: 0, y: 15 }, 10, r)).toBe(false);
    expect(circleHitsRect({ x: 0.5, y: 15 }, 10, r)).toBe(true);
    expect(circleHitsRect({ x: 33, y: 24 }, 5, r)).toBe(false);
    expect(circleHitsRect({ x: 33, y: 24 }, 5.1, r)).toBe(true);
    expect(collides({ x: 0, y: 15 }, 10, [r])).toBe(false);
    expect(collides({ x: 0, y: 15 }, 10, [{ x: -5, y: 0, w: 1, h: 30 }, r])).toBe(true);
  });
});

describe('moveCircle', () => {
  const wall: Rect = { x: 100, y: -1000, w: 4, h: 2000 };
  it('moves freely without obstacles', () => {
    const p = moveCircle({ x: 0, y: 0 }, 30, -40, R, []);
    close(p.x, 30);
    close(p.y, -40);
  });
  it('stops at contact with a wall', () => {
    const p = moveCircle({ x: 50, y: 0 }, 200, 0, R, [wall]);
    close(p.x, 100 - R, 2);
    expect(p.x).toBeLessThanOrEqual(100 - R);
    expect(p.y).toBe(0);
  });
  it('never tunnels through a thin wall, however large the step', () => {
    const p = moveCircle({ x: 50, y: 0 }, 5000, 0, R, [wall]);
    expect(p.x).toBeLessThanOrEqual(100 - R);
  });
  it('slides along a wall on a diagonal move', () => {
    const p = moveCircle({ x: 85, y: 0 }, 50, 50, R, [wall]);
    expect(p.x).toBeLessThanOrEqual(100 - R);
    close(p.x, 100 - R, 2);
    close(p.y, 50);
  });
  it('lets a walker already inside an obstacle walk out', () => {
    const p = moveCircle({ x: 102, y: 0 }, -30, 0, R, [wall]);
    close(p.x, 72);
  });
  it('fits through a gap exactly one diameter wide', () => {
    const left: Rect = { x: 0, y: 0, w: 50, h: 4 };
    const right: Rect = { x: 68, y: 0, w: 50, h: 4 };
    const p = moveCircle({ x: 59, y: 30 }, 0, -60, R, [left, right]);
    close(p.y, -30);
  });
});

describe('walkDelta / vectors / look', () => {
  it('faces north at yaw 0 and turns right toward the east', () => {
    close(forwardVector(0).x, 0);
    close(forwardVector(0).y, -1);
    close(rightVector(0).x, 1);
    close(rightVector(0).y, 0);
    const turned = applyLook({ x: 0, y: 0, yaw: 0, pitch: 0 }, Math.PI / 2 / 0.004, 0);
    close(forwardVector(turned.yaw).x, 1);
    close(forwardVector(turned.yaw).y, 0);
  });
  it('W/S/A/D move forward, back, left and right at walking speed', () => {
    const k = { ...NO_KEYS };
    close(walkDelta(0, { ...k, forward: true }, 1).y, -WALK_SPEED);
    close(walkDelta(0, { ...k, back: true }, 1).y, WALK_SPEED);
    close(walkDelta(0, { ...k, left: true }, 1).x, -WALK_SPEED);
    close(walkDelta(0, { ...k, right: true }, 1).x, WALK_SPEED);
    close(walkDelta(0, { ...k, forward: true, run: true }, 1).y, -WALK_SPEED * RUN_FACTOR);
    const diag = walkDelta(0, { ...k, forward: true, right: true }, 1);
    close(Math.hypot(diag.x, diag.y), WALK_SPEED);
    expect(walkDelta(0, { ...k, forward: true, back: true }, 1)).toEqual({ x: 0, y: 0 });
    expect(walkDelta(0, { ...k, forward: true }, 0)).toEqual({ x: 0, y: 0 });
  });
  it('isMoving ignores run alone and opposing keys', () => {
    expect(isMoving(NO_KEYS)).toBe(false);
    expect(isMoving({ ...NO_KEYS, run: true })).toBe(false);
    expect(isMoving({ ...NO_KEYS, left: true, right: true })).toBe(false);
    expect(isMoving({ ...NO_KEYS, left: true })).toBe(true);
  });
  it('mouse up looks up; pitch is clamped; yaw wraps', () => {
    const p: WalkPose = { x: 0, y: 0, yaw: 0, pitch: 0 };
    expect(applyLook(p, 0, -10).pitch).toBeGreaterThan(0);
    expect(applyLook(p, 0, -1e6).pitch).toBe(MAX_PITCH);
    expect(applyLook(p, 0, 1e6).pitch).toBe(-MAX_PITCH);
    const y = applyLook(p, -1e5, 0).yaw;
    expect(y).toBeGreaterThan(-Math.PI);
    expect(y).toBeLessThanOrEqual(Math.PI);
    close(normalizeAngle(3 * Math.PI), Math.PI);
    close(normalizeAngle(-3 * Math.PI), Math.PI);
  });
});

describe('walkObstacles', () => {
  it('splits walls around doors and barn doors but not windows or the stair', () => {
    // Every obstacle is a slice of a wall of the phase.
    const walls = wallsFor('after', plan);
    for (const r of after) {
      expect(walls.some((w) => r.x >= w.rect.x - 1e-9 && r.x + r.w <= w.rect.x + w.rect.w + 1e-9 && r.y >= w.rect.y - 1e-9 && r.y + r.h <= w.rect.y + w.rect.h + 1e-9)).toBe(true);
    }
    // The south barn door's centre line is open in After and closed in Before.
    const inBarnS = { x: barnCx, y: 278 };
    expect(collides(inBarnS, R, after)).toBe(false);
    expect(collides(inBarnS, R, before)).toBe(true);
    expect(collides({ x: barnCx, y: 150 }, R, after)).toBe(false);
    // The SW bedroom door from the hallway is open in both phases.
    expect(collides({ x: 117, y: 278 }, R, before)).toBe(false);
    // The west windows, the south window and the stair opening stay solid.
    expect(collides({ x: 2, y: 306 }, R, after)).toBe(true);
    expect(collides({ x: 63, y: 437 }, R, after)).toBe(true);
    expect(collides({ x: INTERIOR_WIDTH + 2, y: 223 }, R, after)).toBe(true);
  });
  it('ignores objects unless asked, and only in After', () => {
    const layout = starterLayout(plan);
    const withObjects = walkObstacles(plan, 'after', layout, { objects: true });
    expect(withObjects.length).toBe(after.length + layout.objects.length);
    expect(walkObstacles(plan, 'before', layout, { objects: true }).length).toBe(before.length);
  });
});

describe('walking through the floor', () => {
  const start = walkStart(plan, 'after', after);
  const hold = (pose: WalkPose, keys: Partial<typeof NO_KEYS>, seconds: number, rects: readonly Rect[]): WalkPose => {
    let p = pose;
    for (let t = 0; t < seconds; t += 1 / 60) p = stepWalk(p, { ...NO_KEYS, ...keys }, 1 / 60, rects);
    return p;
  };

  it('starts in the SW bedroom in line with the south barn door, facing north', () => {
    expect(start.x).toBe(barnCx);
    expect(start.y).toBeGreaterThan(swRoom.y + R);
    expect(start.y).toBeLessThan(swRoom.y + swRoom.h - R);
    expect(start.yaw).toBe(0);
    expect(start.pitch).toBe(0);
    expect(collides(start, R, after)).toBe(false);
  });
  it('walks north through both barn doors into the NW bedroom in After', () => {
    const p = hold(start, { forward: true }, 6, after);
    expect(p.y).toBeLessThan(148 - R);
    close(p.x, barnCx);
  });
  it('is stopped by the SW bedroom wall in Before (no barn door)', () => {
    const p = hold(walkStart(plan, 'before', before), { forward: true }, 6, before);
    close(p.y, swRoom.y + R, 2);
    expect(p.y).toBeGreaterThanOrEqual(swRoom.y + R);
  });
  it('is stopped by the west exterior wall and the south wall', () => {
    close(hold(start, { left: true }, 4, after).x, R, 2);
    close(hold(start, { back: true }, 4, after).y, swRoom.y + swRoom.h - R, 2);
  });
  it('never ends up inside a wall on a long random walk', () => {
    let p = start;
    let seed = 7;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 400; i++) {
      p = applyLook(p, (rnd() - 0.5) * 400, 0);
      p = hold(p, { forward: true, run: rnd() < 0.3 }, 0.25, after);
      expect(collides(p, R, after)).toBe(false);
    }
  });
  it('moves the start off an obstacle that covers the preferred spot', () => {
    const blocker: Rect = { x: barnCx - 20, y: swRoom.y + swRoom.h / 2 - 20, w: 40, h: 40 };
    const s = walkStart(plan, 'after', [...after, blocker]);
    expect(collides(s, R, [...after, blocker])).toBe(false);
    const room = swRoom;
    expect(s.x - R).toBeGreaterThanOrEqual(room.x);
    expect(s.y + R).toBeLessThanOrEqual(room.y + room.h);
    // A bed placed with the furniture palette does not block (objects are not obstacles by default).
    const bedLayout = addObject(starterLayout(plan), { id: 'bed', kind: 'king-bed', cx: barnCx, cy: 360, w: 76, d: 80, rot: 0 });
    const s2 = walkStart(plan, 'after', walkObstacles(plan, 'after', bedLayout));
    expect(s2.x).toBe(barnCx);
  });
});
