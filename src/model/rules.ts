/**
 * Placement rules.
 *
 * Hard constraints (enforced by `clampMove` / `clampResize`, never representable in a layout they produce):
 *  - an object's footprint lies inside one of its catalog's allowed After-phase rooms (the bathroom for fixtures);
 *  - no footprint intersects the sewer-stack wall.
 * A violating proposal is clamped to the nearest valid state; if none exists it is rejected and the object keeps its
 * current state.
 *
 * Soft issues (reported by `validate`, never blocked): overlap, toilet side clearance, toilet front clearance, and
 * (M4) intrusion into a keep-clear zone: `blocks-window` (in front of the NW north window) and `blocks-barn-door` (a
 * barn-door panel's slide path or the approach in front of an opening, on either side). Keep-clear zones come from
 * `keepClearZones` in floorplan.ts.
 */
import { CATALOG, type ObjectKind } from './catalog.ts';
import {
  keepClearZones,
  roomFor,
  stackWall,
  type Direction,
  type FloorPlan,
  type KeepClearKind,
  type KeepClearZone,
  type Room,
} from './floorplan.ts';
import {
  EPSILON,
  rectBottom,
  rectCenter,
  rectFromBounds,
  rectRight,
  rectsOverlap,
  regionContainsRect,
  type Point,
  type Rect,
  type Region,
} from './geometry.ts';
import {
  createObject,
  findObject,
  frontDirection,
  isPlacedObject,
  objectRect,
  rotateClockwise,
  type Layout,
  type PlacedObject,
} from './layout.ts';
import { snapToGrid, snapToPreferredWall } from './snap.ts';

// ---------------------------------------------------------------------------------------------------------------
// Hard constraints
// ---------------------------------------------------------------------------------------------------------------

export type ClampResult =
  | { readonly status: 'ok' | 'clamped'; readonly obj: PlacedObject }
  /** No valid state near the proposal: `obj` is the object's current state (null for an object not yet placed). */
  | { readonly status: 'rejected'; readonly obj: PlacedObject | null };

/** The After-phase rooms an object kind may occupy. */
export function allowedRegions(kind: ObjectKind, plan: FloorPlan): readonly Room[] {
  return CATALOG[kind].allowedRooms
    .map((id) => roomFor(id, 'after', plan))
    .filter((r): r is Room => r !== undefined);
}

/** Rects no object may ever intersect, whatever room it is in: the sewer-stack wall. */
export function forbiddenRects(plan: FloorPlan): readonly Rect[] {
  return [stackWall(plan).rect];
}

/** True when the object satisfies every hard constraint. */
export function isPlacementValid(obj: PlacedObject, plan: FloorPlan): boolean {
  if (!isPlacedObject(obj)) return false;
  const r = objectRect(obj);
  if (forbiddenRects(plan).some((f) => rectsOverlap(f, r))) return false;
  return allowedRegions(obj.kind, plan).some((room) => regionContainsRect(room, r));
}

/** Ids of objects in the layout that break a hard constraint (should be empty for any layout the model produced). */
export function invalidObjectIds(layout: Layout, plan: FloorPlan): string[] {
  return layout.objects.filter((o) => !isPlacementValid(o, plan)).map((o) => o.id);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * The center nearest `p` at which a `sx` x `sy` rect lies inside `region` and clear of `forbidden`, or null. The free
 * set of centers is a box minus open rects, so the nearest point has each coordinate equal to `p`'s or to one of the
 * box / obstacle bounds; every such candidate is tested.
 */
export function nearestValidCenter(
  p: Point,
  sx: number,
  sy: number,
  region: Region,
  forbidden: readonly Rect[] = [],
): Point | null {
  const r = region.rect;
  const bx0 = r.x + sx / 2;
  const bx1 = rectRight(r) - sx / 2;
  const by0 = r.y + sy / 2;
  const by1 = rectBottom(r) - sy / 2;
  if (bx0 > bx1 + EPSILON || by0 > by1 + EPSILON) return null;
  // Obstacles in center space: each grown by half the footprint (open, so touching is allowed).
  const obstacles = [...region.cutouts, ...forbidden].map((o) =>
    rectFromBounds(o.x - sx / 2, o.y - sy / 2, rectRight(o) + sx / 2, rectBottom(o) + sy / 2),
  );
  const xs = [p.x, bx0, bx1, ...obstacles.flatMap((o) => [o.x, rectRight(o)])].map((x) => clamp(x, bx0, bx1));
  const ys = [p.y, by0, by1, ...obstacles.flatMap((o) => [o.y, rectBottom(o)])].map((y) => clamp(y, by0, by1));
  const blocked = (x: number, y: number): boolean =>
    obstacles.some((o) => x > o.x + EPSILON && x < rectRight(o) - EPSILON && y > o.y + EPSILON && y < rectBottom(o) - EPSILON);
  let best: Point | null = null;
  let bestD = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      if (blocked(x, y)) continue;
      const d = (x - p.x) ** 2 + (y - p.y) ** 2;
      if (d < bestD - EPSILON) {
        best = { x, y };
        bestD = d;
      }
    }
  }
  return best;
}

function rejected(layout: Layout, id: string): ClampResult {
  return { status: 'rejected', obj: findObject(layout, id) ?? null };
}

function sameObject(a: PlacedObject, b: PlacedObject): boolean {
  return a.cx === b.cx && a.cy === b.cy && a.w === b.w && a.d === b.d && a.rot === b.rot;
}

/**
 * Applies the hard constraints to a proposed object state (a move, a rotation, or a new object). Size and rotation
 * are kept; only the center is moved, to the nearest valid position. If none exists the proposal is rejected and the
 * object's current state in `layout` (or null) is returned.
 */
export function clampMove(proposed: PlacedObject, plan: FloorPlan, layout: Layout): ClampResult {
  // Guards untyped input (e.g. NaN from a text field): such a proposal is never applied.
  const id: string = proposed.id;
  if (!isPlacedObject(proposed)) return rejected(layout, id);
  if (isPlacementValid(proposed, plan)) return { status: 'ok', obj: proposed };
  const r = objectRect(proposed);
  const p = { x: proposed.cx, y: proposed.cy };
  let best: Point | null = null;
  let bestD = Infinity;
  for (const room of allowedRegions(proposed.kind, plan)) {
    const c = nearestValidCenter(p, r.w, r.h, room, forbiddenRects(plan));
    if (c === null) continue;
    const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  if (best === null) return rejected(layout, proposed.id);
  const obj: PlacedObject = { ...proposed, cx: best.x, cy: best.y };
  return isPlacementValid(obj, plan) ? { status: 'clamped', obj } : rejected(layout, proposed.id);
}

interface Edges {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Clamps one axis span to [lo, hi] by moving only the edges that moved (both: about the center). */
function clampSpan(a0: number, a1: number, moved0: boolean, moved1: boolean, lo: number, hi: number): [number, number] {
  const len = a1 - a0;
  const target = clamp(len, lo, hi);
  if (Math.abs(target - len) <= EPSILON) return [a0, a1];
  if (moved1 && !moved0) return [a0, a0 + target];
  if (moved0 && !moved1) return [a1 - target, a1];
  const mid = (a0 + a1) / 2;
  return [mid - target / 2, mid + target / 2];
}

/**
 * Applies the hard constraints (and the catalog size range) to a proposed resize of an existing object. Only the
 * edges that moved relative to the current state are pulled back: a resize past a wall stops at the wall, and a
 * resize into the stack wall stops at its face. If no valid size remains the proposal is rejected. A proposal that
 * changes the rotation is treated as a move (`clampMove`).
 */
export function clampResize(proposed: PlacedObject, plan: FloorPlan, layout: Layout): ClampResult {
  const current = findObject(layout, proposed.id);
  if (current === undefined || !isPlacedObject(proposed) || proposed.kind !== current.kind) {
    return rejected(layout, proposed.id);
  }
  if (proposed.rot !== current.rot) return clampMove(proposed, plan, layout);
  const cur = objectRect(current);
  const prop = objectRect(proposed);
  const moved = {
    x0: Math.abs(prop.x - cur.x) > EPSILON,
    y0: Math.abs(prop.y - cur.y) > EPSILON,
    x1: Math.abs(rectRight(prop) - rectRight(cur)) > EPSILON,
    y1: Math.abs(rectBottom(prop) - rectBottom(cur)) > EPSILON,
  };
  const entry = CATALOG[proposed.kind];
  const quarter = proposed.rot === 90 || proposed.rot === 270;
  const [minX, maxX] = quarter ? [entry.minD, entry.maxD] : [entry.minW, entry.maxW];
  const [minY, maxY] = quarter ? [entry.minW, entry.maxW] : [entry.minD, entry.maxD];

  const e: Edges = { x0: prop.x, y0: prop.y, x1: rectRight(prop), y1: rectBottom(prop) };
  [e.x0, e.x1] = clampSpan(e.x0, e.x1, moved.x0, moved.x1, minX, maxX);
  [e.y0, e.y1] = clampSpan(e.y0, e.y1, moved.y0, moved.y1, minY, maxY);

  // The room the object is in now; resizing never moves an object to another room.
  const room = allowedRegions(proposed.kind, plan).find((rm) => regionContainsRect(rm, cur));
  if (room === undefined) return rejected(layout, proposed.id);
  const R = room.rect;
  if (moved.x0) e.x0 = Math.max(e.x0, R.x);
  if (moved.y0) e.y0 = Math.max(e.y0, R.y);
  if (moved.x1) e.x1 = Math.min(e.x1, rectRight(R));
  if (moved.y1) e.y1 = Math.min(e.y1, rectBottom(R));

  // Pull moved edges back out of any obstacle, choosing the cut that keeps the most area.
  const obstacles = [...room.cutouts, ...forbiddenRects(plan)];
  for (let guard = 0; guard < obstacles.length * 4 + 1; guard += 1) {
    const rect = rectFromBounds(e.x0, e.y0, e.x1, e.y1);
    const hit = obstacles.find((o) => rectsOverlap(o, rect));
    if (hit === undefined) break;
    const options: Edges[] = [];
    if (moved.x0) options.push({ ...e, x0: Math.max(e.x0, rectRight(hit)) });
    if (moved.x1) options.push({ ...e, x1: Math.min(e.x1, hit.x) });
    if (moved.y0) options.push({ ...e, y0: Math.max(e.y0, rectBottom(hit)) });
    if (moved.y1) options.push({ ...e, y1: Math.min(e.y1, hit.y) });
    const area = (c: Edges): number => Math.max(0, c.x1 - c.x0) * Math.max(0, c.y1 - c.y0);
    const viable = options.filter((c) => !rectsOverlap(hit, rectFromBounds(c.x0, c.y0, c.x1, c.y1)));
    viable.sort((a, b) => area(b) - area(a));
    const pick = viable[0];
    if (pick === undefined) return rejected(layout, proposed.id);
    Object.assign(e, pick);
  }

  const sx = e.x1 - e.x0;
  const sy = e.y1 - e.y0;
  if (sx < minX - EPSILON || sy < minY - EPSILON) return rejected(layout, proposed.id);
  const obj: PlacedObject = {
    ...proposed,
    cx: (e.x0 + e.x1) / 2,
    cy: (e.y0 + e.y1) / 2,
    w: quarter ? sy : sx,
    d: quarter ? sx : sy,
  };
  if (!isPlacementValid(obj, plan)) return rejected(layout, proposed.id);
  return { status: sameObject(obj, proposed) ? 'ok' : 'clamped', obj };
}

/** Rotates an object 90 degrees clockwise about its center, then applies `clampMove`. */
export function clampRotate(obj: PlacedObject, plan: FloorPlan, layout: Layout): ClampResult {
  return clampMove({ ...obj, rot: rotateClockwise(obj.rot) }, plan, layout);
}

/** Spacing of the search for a free spot when placing a new object. */
const PLACE_SEARCH_STEP = 6;

/**
 * A new object of `kind` (catalog default size, fresh id) placed validly: at `at` or the center of its first
 * allowed room, snapped to the grid, flush to its preferred wall if it has one, and nudged to the nearest spot that
 * overlaps no other object when one exists. Returns null if the object can't fit at all.
 */
export function placeNew(kind: ObjectKind, plan: FloorPlan, layout: Layout, at?: Point): PlacedObject | null {
  const room = allowedRegions(kind, plan)[0];
  if (room === undefined) return null;
  const c = at ?? rectCenter(room.rect);
  let obj = snapToPreferredWall(snapToGrid(createObject(layout, kind, c.x, c.y)), plan);
  const first = clampMove(obj, plan, layout);
  if (first.obj === null || first.status === 'rejected') return null;
  obj = first.obj;
  const overlapsOthers = (o: PlacedObject): boolean =>
    layout.objects.some((other) => rectsOverlap(objectRect(other), objectRect(o)));
  if (!overlapsOthers(obj)) return obj;
  const alongWallOnly = CATALOG[kind].snapToWall !== undefined;
  let best: PlacedObject | null = null;
  let bestD = Infinity;
  const R = room.rect;
  for (let y = R.y; y <= rectBottom(R); y += PLACE_SEARCH_STEP) {
    for (let x = alongWallOnly ? obj.cx : R.x; x <= (alongWallOnly ? obj.cx : rectRight(R)); x += PLACE_SEARCH_STEP) {
      const cand = snapToGrid({ ...obj, cx: x, cy: y });
      if (!isPlacementValid(cand, plan) || overlapsOthers(cand)) continue;
      const d = (cand.cx - obj.cx) ** 2 + (cand.cy - obj.cy) ** 2;
      if (d < bestD) {
        best = cand;
        bestD = d;
      }
    }
  }
  return best ?? obj;
}

// ---------------------------------------------------------------------------------------------------------------
// Soft issues
// ---------------------------------------------------------------------------------------------------------------

export type Issue =
  | { readonly kind: 'overlap'; readonly objectId: string; readonly withIds: readonly string[] }
  | {
      readonly kind: 'toilet-side-clearance';
      readonly objectId: string;
      /** Smaller of the two center-to-obstruction distances. */
      readonly distance: number;
      readonly required: number;
    }
  | {
      readonly kind: 'toilet-front-clearance';
      readonly objectId: string;
      /** Clear distance in front of the front edge. */
      readonly distance: number;
      readonly required: number;
    }
  | {
      readonly kind: 'blocks-window';
      readonly objectId: string;
      /** Ids of the keep-clear zones the object intrudes on. */
      readonly zoneIds: readonly string[];
    }
  | {
      readonly kind: 'blocks-barn-door';
      readonly objectId: string;
      /** Ids of the keep-clear zones the object intrudes on (slide path and/or approaches). */
      readonly zoneIds: readonly string[];
    };

export type IssueKind = Issue['kind'];

const AXIS: Readonly<Record<Direction, { axis: 'x' | 'y'; sign: 1 | -1 }>> = {
  e: { axis: 'x', sign: 1 },
  w: { axis: 'x', sign: -1 },
  s: { axis: 'y', sign: 1 },
  n: { axis: 'y', sign: -1 },
};

/**
 * Clear distance from `origin` (a coordinate on the travel axis) travelling in `dir`, within the band [b0, b1] on the
 * cross axis, before reaching the `bounds` edge or an obstacle overlapping the band. An obstacle already straddling
 * the origin gives 0.
 */
export function clearDistance(
  origin: number,
  dir: Direction,
  b0: number,
  b1: number,
  bounds: Rect,
  obstacles: readonly Rect[],
): number {
  const { axis, sign } = AXIS[dir];
  const lo = (r: Rect): number => (axis === 'x' ? r.x : r.y);
  const hi = (r: Rect): number => (axis === 'x' ? rectRight(r) : rectBottom(r));
  const crossLo = (r: Rect): number => (axis === 'x' ? r.y : r.x);
  const crossHi = (r: Rect): number => (axis === 'x' ? rectBottom(r) : rectRight(r));
  let dist = sign > 0 ? hi(bounds) - origin : origin - lo(bounds);
  for (const o of obstacles) {
    if (!(crossLo(o) < b1 - EPSILON && b0 < crossHi(o) - EPSILON)) continue;
    if (sign > 0) {
      if (hi(o) <= origin + EPSILON) continue;
      dist = Math.min(dist, lo(o) - origin);
    } else {
      if (lo(o) >= origin - EPSILON) continue;
      dist = Math.min(dist, origin - hi(o));
    }
  }
  return Math.max(0, dist);
}

const OPPOSITE: Readonly<Record<Direction, Direction>> = { n: 's', s: 'n', e: 'w', w: 'e' };
const LEFT_OF: Readonly<Record<Direction, Direction>> = { s: 'e', n: 'w', e: 'n', w: 's' };

function toiletIssues(toilet: PlacedObject, layout: Layout, plan: FloorPlan): Issue[] {
  const clearances = CATALOG[toilet.kind].clearances;
  if (clearances === undefined) return [];
  const r = objectRect(toilet);
  const room = allowedRegions(toilet.kind, plan).find((rm) => regionContainsRect(rm, r)) ?? allowedRegions(toilet.kind, plan)[0];
  if (room === undefined) return [];
  const obstacles = [
    ...room.cutouts,
    ...forbiddenRects(plan),
    ...layout.objects.filter((o) => o.id !== toilet.id).map(objectRect),
  ];
  const front = frontDirection(toilet.rot);
  const frontAxisX = AXIS[front].axis === 'x';
  const issues: Issue[] = [];

  // Sides: from the center, across the toilet's own front-to-back extent.
  const [s0, s1] = frontAxisX ? [r.x, rectRight(r)] : [r.y, rectBottom(r)];
  const centerCross = frontAxisX ? toilet.cy : toilet.cx;
  const left = LEFT_OF[front];
  const sideDist = Math.min(
    clearDistance(centerCross, left, s0, s1, room.rect, obstacles),
    clearDistance(centerCross, OPPOSITE[left], s0, s1, room.rect, obstacles),
  );
  if (sideDist < clearances.side - EPSILON) {
    issues.push({ kind: 'toilet-side-clearance', objectId: toilet.id, distance: sideDist, required: clearances.side });
  }

  // Front: from the front edge, across the clearance width centered on the toilet.
  const frontEdge =
    front === 's' ? rectBottom(r) : front === 'n' ? r.y : front === 'e' ? rectRight(r) : r.x;
  const half = clearances.clearWidth / 2;
  const frontDist = clearDistance(frontEdge, front, centerCross - half, centerCross + half, room.rect, obstacles);
  if (frontDist < clearances.front - EPSILON) {
    issues.push({ kind: 'toilet-front-clearance', objectId: toilet.id, distance: frontDist, required: clearances.front });
  }
  return issues;
}

const KEEP_CLEAR_ISSUE: Readonly<Record<KeepClearKind, 'blocks-window' | 'blocks-barn-door'>> = {
  window: 'blocks-window',
  'barn-door': 'blocks-barn-door',
};

/**
 * Keep-clear issues for one footprint: at most one `blocks-window` and one `blocks-barn-door`, each listing the zones
 * the footprint overlaps. Touching a zone's edge is not an intrusion.
 */
export function keepClearIssues(objectId: string, rect: Rect, zones: readonly KeepClearZone[]): Issue[] {
  const issues: Issue[] = [];
  for (const kind of ['window', 'barn-door'] as const) {
    const zoneIds = zones.filter((z) => z.kind === kind && rectsOverlap(z.rect, rect)).map((z) => z.id);
    if (zoneIds.length > 0) issues.push({ kind: KEEP_CLEAR_ISSUE[kind], objectId, zoneIds });
  }
  return issues;
}

/** Soft issues for a layout, in layout order (per object: overlap, clearances, then keep-clear zones). */
export function validate(layout: Layout, plan: FloorPlan): Issue[] {
  const zones = keepClearZones(plan, 'after');
  const rects = new Map(layout.objects.map((o) => [o.id, objectRect(o)] as const));
  const issues: Issue[] = [];
  for (const o of layout.objects) {
    const r = rects.get(o.id);
    if (r === undefined) continue;
    const withIds = layout.objects
      .filter((other) => other.id !== o.id && rectsOverlap(r, rects.get(other.id) ?? r))
      .map((other) => other.id);
    if (withIds.length > 0) issues.push({ kind: 'overlap', objectId: o.id, withIds });
    issues.push(...toiletIssues(o, layout, plan));
    issues.push(...keepClearIssues(o.id, r, zones));
  }
  return issues;
}

/** Ids of objects with at least one issue (these get `data-issue="true"`). */
export function issueObjectIds(issues: readonly Issue[]): Set<string> {
  return new Set(issues.map((i) => i.objectId));
}
