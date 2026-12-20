/**
 * Snapping: a 1" grid and flush-to-wall snapping within 3". Pure; all values are inches.
 */
import { CATALOG } from './catalog.ts';
import { roomFor, wallsFor, type FloorPlan, type Wall } from './floorplan.ts';
import { rectBottom, rectCenter, rectRight, type Rect } from './geometry.ts';
import { objectRect, type PlacedObject } from './layout.ts';

/** Grid step objects snap to. */
export const GRID_STEP = 1;
/** An object edge within this distance of a wall face snaps flush to it. */
export const WALL_SNAP_DISTANCE = 3;

export interface SnapOptions {
  readonly grid?: number;
  readonly wallDistance?: number;
}

/** Rounds a value to the nearest multiple of `step`. */
export function snapValue(value: number, step: number = GRID_STEP): number {
  if (!(step > 0)) throw new RangeError(`grid step must be positive, got ${String(step)}`);
  const snapped = Math.round(value / step) * step;
  return Object.is(snapped, -0) ? 0 : snapped;
}

/** Snaps the object's north-west corner to the grid, so its edges land on grid lines. Size and rotation are kept. */
export function snapToGrid(obj: PlacedObject, step: number = GRID_STEP): PlacedObject {
  const r = objectRect(obj);
  const dx = snapValue(r.x, step) - r.x;
  const dy = snapValue(r.y, step) - r.y;
  return { ...obj, cx: obj.cx + dx, cy: obj.cy + dy };
}

function spansOverlap(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

/** Best shift (smallest magnitude within `maxDist`) that makes an object edge flush with a wall face, or 0. */
function bestShift(candidates: readonly number[], maxDist: number): number {
  let best = 0;
  let bestAbs = Infinity;
  for (const c of candidates) {
    const a = Math.abs(c);
    if (a <= maxDist && a < bestAbs) {
      best = c;
      bestAbs = a;
    }
  }
  return best;
}

/**
 * Snaps an object edge flush to a nearby After-phase wall face (within `maxDist`), independently on each axis. Only
 * faces the object sits outside of count: its east edge snaps to a wall's west face and so on.
 */
export function snapToWalls(
  obj: PlacedObject,
  plan: FloorPlan,
  maxDist: number = WALL_SNAP_DISTANCE,
): PlacedObject {
  const r = objectRect(obj);
  const walls = wallsFor('after', plan);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const w of walls) {
    const wr = w.rect;
    if (spansOverlap(r.y, rectBottom(r), wr.y, rectBottom(wr))) {
      xs.push(wr.x - rectRight(r)); // object east edge -> wall west face
      xs.push(rectRight(wr) - r.x); // object west edge -> wall east face
    }
    if (spansOverlap(r.x, rectRight(r), wr.x, rectRight(wr))) {
      ys.push(wr.y - rectBottom(r)); // object south edge -> wall north face
      ys.push(rectBottom(wr) - r.y); // object north edge -> wall south face
    }
  }
  return { ...obj, cx: obj.cx + bestShift(xs, maxDist), cy: obj.cy + bestShift(ys, maxDist) };
}

/** Grid snap followed by wall snap: the standard snap for a drag or nudge. */
export function snapObject(obj: PlacedObject, plan: FloorPlan, opts: SnapOptions = {}): PlacedObject {
  return snapToWalls(snapToGrid(obj, opts.grid ?? GRID_STEP), plan, opts.wallDistance ?? WALL_SNAP_DISTANCE);
}

/** The face of `wall` that faces `toward` (a rect on one side of it), as the edge coordinate and side. */
function facingFace(wall: Wall, toward: Rect): { axis: 'x' | 'y'; coord: number; sign: -1 | 1 } {
  const wr = wall.rect;
  const c = rectCenter(toward);
  const wc = rectCenter(wr);
  if (wr.h >= wr.w) {
    // N-S wall: face west or east.
    return c.x < wc.x ? { axis: 'x', coord: wr.x, sign: -1 } : { axis: 'x', coord: rectRight(wr), sign: 1 };
  }
  return c.y < wc.y ? { axis: 'y', coord: wr.y, sign: -1 } : { axis: 'y', coord: rectBottom(wr), sign: 1 };
}

/**
 * Places an object with a catalog `snapToWall` (the counter) flush against that wall, back to the wall and at the
 * catalog's `snapRot`, keeping its position along the wall. Objects without a preferred wall are returned unchanged.
 */
export function snapToPreferredWall(obj: PlacedObject, plan: FloorPlan): PlacedObject {
  const entry = CATALOG[obj.kind];
  if (entry.snapToWall === undefined) return obj;
  const wall = wallsFor('after', plan).find((w) => w.id === entry.snapToWall);
  const room = entry.allowedRooms[0] === undefined ? undefined : roomFor(entry.allowedRooms[0], 'after', plan);
  if (wall === undefined || room === undefined) return obj;
  const rotated: PlacedObject = { ...obj, rot: entry.snapRot ?? obj.rot };
  const r = objectRect(rotated);
  const face = facingFace(wall, room.rect);
  if (face.axis === 'x') {
    const half = r.w / 2;
    return { ...rotated, cx: face.sign < 0 ? face.coord - half : face.coord + half };
  }
  const half = r.h / 2;
  return { ...rotated, cy: face.sign < 0 ? face.coord - half : face.coord + half };
}
