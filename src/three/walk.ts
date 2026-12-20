/**
 * First-person walk mode as plain data and math (FEAT-016). Pure: no Three.js, no DOM, so movement, mouse-look and
 * wall collision are unit-tested without WebGL. `controls.ts` wires it to the keyboard, the mouse and the camera.
 *
 * The walker is a circle of `WALK_RADIUS` in plan inches, with the eye `EYE_HEIGHT` above the floor. It collides with
 * the **walls of the current phase**, split around the openings a person can walk through: doors and barn doors
 * (`walkObstacles`). The split uses sceneModel's `wallBoxes`, so the obstacles are exactly the full-height wall pieces
 * drawn in 3D; lintels above a door (80" and up) are overhead and never block. Windows (sill below) and the stair
 * opening in the east exterior wall (there is no floor beyond it) stay solid.
 *
 * Placed objects (fixtures and furniture) do **not** block by default: in the Starter layout the gap between the
 * toilet and the counter is exactly 18" (one walker diameter), so a solid toilet would make the bathroom nearly
 * impossible to cross. `walkObstacles(..., {objects: true})` adds their footprints for callers that want it.
 *
 * Plan axes: x east, y south. `yaw` is radians counter-clockwise seen from above, 0 = facing north (matching a Three.js
 * camera's rotation.y with the plan mapped x -> X, y -> Z). `pitch` is radians up from level.
 */

import {
  BARN_S_WIDTH,
  BARN_S_X,
  openingsFor,
  roomFor,
  wallsFor,
  type FloorPlan,
  type Phase,
} from '../model/floorplan.ts';
import { EPSILON, type Point, type Rect } from '../model/geometry.ts';
import { objectRect, type Layout } from '../model/layout.ts';
import { wallBoxes } from './sceneModel.ts';

/** Eye height above the floor in walk mode, inches. */
export const EYE_HEIGHT = 64;
/** Radius of the walker's collision circle, inches. */
export const WALK_RADIUS = 9;
/** Walking speed, inches per second (about 3.4 mph). */
export const WALK_SPEED = 60;
/** Speed multiplier while Shift is held. */
export const RUN_FACTOR = 2;
/** Mouse-look sensitivity, radians per CSS pixel. */
export const LOOK_SENSITIVITY = 0.004;
/** Pitch is limited to just short of straight up or down. */
export const MAX_PITCH = Math.PI / 2 - 0.05;
/** Longest straight step `moveCircle` takes before re-checking collisions (keeps fast moves from tunnelling). */
export const MAX_SUBSTEP = WALK_RADIUS / 3;

export interface WalkPose {
  /** Plan position of the walker's centre, inches. */
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly pitch: number;
}

/** Which movement keys are held. */
export interface WalkKeys {
  readonly forward: boolean;
  readonly back: boolean;
  readonly left: boolean;
  readonly right: boolean;
  readonly run: boolean;
}

export const NO_KEYS: WalkKeys = Object.freeze({ forward: false, back: false, left: false, right: false, run: false });

/** True when any movement key is held (`run` alone does not move). */
export function isMoving(keys: WalkKeys): boolean {
  return keys.forward !== keys.back || keys.left !== keys.right;
}

export interface WalkObstacleOptions {
  /** Also block on placed objects (After) or the measured fixtures (Before). Default false. */
  readonly objects?: boolean;
}

/**
 * The rects the walker collides with in a phase: every wall of the phase split around its door and barn-door openings
 * (full-height pieces only), plus, with `{objects: true}`, the footprints of the placed objects in After.
 */
export function walkObstacles(
  plan: FloorPlan,
  phase: Phase,
  layout?: Layout,
  options: WalkObstacleOptions = {},
): Rect[] {
  const passable = openingsFor(phase, plan).filter((o) => o.kind === 'door' || o.kind === 'barn-door');
  const walls = wallsFor(phase, plan)
    .flatMap((w) => wallBoxes(w, passable, phase, plan.ceilingHeight))
    .filter((b) => b.role === 'wall')
    .map((b) => b.rect);
  if (options.objects !== true || phase !== 'after' || layout === undefined) return walls;
  return [...walls, ...layout.objects.map(objectRect)];
}

/** Distance from a point to the nearest point of a rect (0 inside it). */
export function distanceToRect(p: Point, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/** True when a circle overlaps a rect. Touching (distance exactly `radius`) is not a hit. */
export function circleHitsRect(c: Point, radius: number, r: Rect): boolean {
  return distanceToRect(c, r) < radius - EPSILON;
}

/** True when a circle overlaps any of the rects. */
export function collides(c: Point, radius: number, rects: readonly Rect[]): boolean {
  return rects.some((r) => circleHitsRect(c, radius, r));
}

/** Bisection steps when clamping a blocked step to the contact point (2^-12 of a substep). */
const CLAMP_ITERATIONS = 12;

/**
 * Moves along one axis as far as possible up to `d`, stopping at first contact. Rects the circle already overlaps at
 * the start are ignored, so a walker that finds itself inside an obstacle (e.g. after a phase change) can walk out.
 */
function moveAxis(p: Point, axis: 'x' | 'y', d: number, radius: number, rects: readonly Rect[]): Point {
  if (d === 0) return p;
  const active = rects.filter((r) => !circleHitsRect(p, radius, r));
  const at = (t: number): Point => (axis === 'x' ? { x: p.x + d * t, y: p.y } : { x: p.x, y: p.y + d * t });
  if (!collides(at(1), radius, active)) return at(1);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < CLAMP_ITERATIONS; i++) {
    const mid = (lo + hi) / 2;
    if (collides(at(mid), radius, active)) hi = mid;
    else lo = mid;
  }
  return at(lo);
}

/**
 * Moves a circle by `(dx, dy)` against axis-aligned rects and returns where it ends up. The move is split into
 * substeps of at most `MAX_SUBSTEP`; each substep moves along x and then y, stopping at contact on each axis, so the
 * walker slides along a wall instead of sticking to it and never passes through one.
 */
export function moveCircle(
  start: Point,
  dx: number,
  dy: number,
  radius: number,
  rects: readonly Rect[],
): Point {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / MAX_SUBSTEP));
  let p = start;
  for (let i = 0; i < steps; i++) {
    p = moveAxis(p, 'x', dx / steps, radius, rects);
    p = moveAxis(p, 'y', dy / steps, radius, rects);
  }
  return p;
}

/** Unit vector (plan x, y) the walker faces at `yaw` (0 = north, i.e. -y). */
export function forwardVector(yaw: number): Point {
  return { x: -Math.sin(yaw), y: -Math.cos(yaw) };
}

/** Unit vector (plan x, y) to the walker's right at `yaw`. */
export function rightVector(yaw: number): Point {
  return { x: Math.cos(yaw), y: -Math.sin(yaw) };
}

/**
 * The intended displacement for held keys over `dt` seconds: W/S along the facing direction, A/D sideways, diagonal
 * moves normalised to the same speed, doubled while running. Pitch never affects movement.
 */
export function walkDelta(yaw: number, keys: WalkKeys, dt: number, speed: number = WALK_SPEED): Point {
  const f = (keys.forward ? 1 : 0) - (keys.back ? 1 : 0);
  const s = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const len = Math.hypot(f, s);
  if (len === 0 || dt <= 0) return { x: 0, y: 0 };
  const dist = (speed * (keys.run ? RUN_FACTOR : 1) * dt) / len;
  const fw = forwardVector(yaw);
  const rt = rightVector(yaw);
  return { x: (fw.x * f + rt.x * s) * dist, y: (fw.y * f + rt.y * s) * dist };
}

/** Advances the walker by `dt` seconds of held keys, colliding with `rects`. */
export function stepWalk(
  pose: WalkPose,
  keys: WalkKeys,
  dt: number,
  rects: readonly Rect[],
  radius: number = WALK_RADIUS,
): WalkPose {
  const d = walkDelta(pose.yaw, keys, dt);
  if (d.x === 0 && d.y === 0) return pose;
  const p = moveCircle({ x: pose.x, y: pose.y }, d.x, d.y, radius, rects);
  return { ...pose, x: p.x, y: p.y };
}

/** Turns the view by a mouse movement in CSS pixels: right turns right, up looks up; pitch is clamped. */
export function applyLook(pose: WalkPose, movementX: number, movementY: number, sensitivity = LOOK_SENSITIVITY): WalkPose {
  const yaw = normalizeAngle(pose.yaw - movementX * sensitivity);
  const pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pose.pitch - movementY * sensitivity));
  return { ...pose, yaw, pitch };
}

/** An angle wrapped to (-PI, PI]. */
export function normalizeAngle(a: number): number {
  const t = a % (2 * Math.PI);
  if (t > Math.PI) return t - 2 * Math.PI;
  if (t <= -Math.PI) return t + 2 * Math.PI;
  return t;
}

/** Search step and reach when the preferred start point is blocked. */
const START_SEARCH_STEP = 3;
const START_SEARCH_RINGS = 40;

/**
 * Where walk mode starts: in the SW bedroom, in line with the south barn door, halfway down the room, facing north
 * toward the door. If that spot is blocked (it never is by walls alone), the nearest free point inside the room is used.
 */
export function walkStart(plan: FloorPlan, phase: Phase, rects: readonly Rect[], radius = WALK_RADIUS): WalkPose {
  const room = roomFor('sw-bedroom', phase, plan) ?? plan.rooms[0];
  const b = room?.rect ?? plan.bounds;
  const preferred = { x: BARN_S_X + BARN_S_WIDTH / 2, y: b.y + b.h / 2 };
  const inside = (p: Point): boolean =>
    p.x - radius >= b.x - EPSILON &&
    p.x + radius <= b.x + b.w + EPSILON &&
    p.y - radius >= b.y - EPSILON &&
    p.y + radius <= b.y + b.h + EPSILON;
  const free = (p: Point): boolean => inside(p) && !collides(p, radius, rects);
  let spot = preferred;
  if (!free(preferred)) {
    search: for (let ring = 1; ring <= START_SEARCH_RINGS; ring++) {
      const d = ring * START_SEARCH_STEP;
      for (let i = -ring; i <= ring; i++) {
        for (const p of [
          { x: preferred.x + i * START_SEARCH_STEP, y: preferred.y - d },
          { x: preferred.x + i * START_SEARCH_STEP, y: preferred.y + d },
          { x: preferred.x - d, y: preferred.y + i * START_SEARCH_STEP },
          { x: preferred.x + d, y: preferred.y + i * START_SEARCH_STEP },
        ]) {
          if (free(p)) {
            spot = p;
            break search;
          }
        }
      }
    }
  }
  return { x: spot.x, y: spot.y, yaw: 0, pitch: 0 };
}
