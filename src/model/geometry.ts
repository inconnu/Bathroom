/**
 * Pure 2D geometry for the plan model. All values are inches; +x is east and +y is south (SVG orientation).
 * Every shape is axis-aligned.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Axis-aligned rectangle: `(x, y)` is the north-west corner, `w` extends east and `h` extends south. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Allowed rotations in degrees, clockwise on screen. */
export type Rotation = 0 | 90 | 180 | 270;

export const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

/**
 * A rotatable footprint. `(cx, cy)` is the center, `w` lies along the object's local x axis and `d` along its local
 * y axis. At rotation 0 local x is east and local y is south.
 */
export interface Footprint {
  readonly cx: number;
  readonly cy: number;
  readonly w: number;
  readonly d: number;
  readonly rot: Rotation;
}

/**
 * A region: a bounding rectangle minus a set of cut-out rectangles (e.g. the After bathroom minus the stack wall).
 */
export interface Region {
  readonly rect: Rect;
  readonly cutouts: readonly Rect[];
}

/** Floating-point tolerance used when comparing edges. */
export const EPSILON = 1e-9;

export function isRotation(value: unknown): value is Rotation {
  return value === 0 || value === 90 || value === 180 || value === 270;
}

/** Normalises any multiple of 90 (including negatives and values >= 360) to a Rotation; throws otherwise. */
export function normalizeRotation(degrees: number): Rotation {
  if (!Number.isFinite(degrees) || degrees % 90 !== 0) {
    throw new RangeError(`Rotation must be a multiple of 90 degrees, got ${String(degrees)}`);
  }
  const r = ((degrees % 360) + 360) % 360;
  if (!isRotation(r)) throw new RangeError(`Unexpected rotation ${String(degrees)}`);
  return r;
}

/** Builds a rect from its two corners (any order). */
export function rectFromBounds(x0: number, y0: number, x1: number, y1: number): Rect {
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
}

export function rectRight(r: Rect): number {
  return r.x + r.w;
}

export function rectBottom(r: Rect): number {
  return r.y + r.h;
}

export function rectCenter(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/**
 * True when the two rects share interior area. Rects that only touch along an edge or at a corner do not overlap.
 */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < rectRight(b) - EPSILON &&
    b.x < rectRight(a) - EPSILON &&
    a.y < rectBottom(b) - EPSILON &&
    b.y < rectBottom(a) - EPSILON
  );
}

/** True when `inner` lies entirely within `outer`. Shared edges count as contained. */
export function rectContains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x - EPSILON &&
    inner.y >= outer.y - EPSILON &&
    rectRight(inner) <= rectRight(outer) + EPSILON &&
    rectBottom(inner) <= rectBottom(outer) + EPSILON
  );
}

/** True when the point lies inside the rect or on its boundary. */
export function pointInRect(p: Point, r: Rect): boolean {
  return (
    p.x >= r.x - EPSILON &&
    p.x <= rectRight(r) + EPSILON &&
    p.y >= r.y - EPSILON &&
    p.y <= rectBottom(r) + EPSILON
  );
}

/** The overlapping area of two rects, or null when they do not overlap. */
export function rectIntersection(a: Rect, b: Rect): Rect | null {
  if (!rectsOverlap(a, b)) return null;
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(rectRight(a), rectRight(b));
  const y1 = Math.min(rectBottom(a), rectBottom(b));
  return rectFromBounds(x0, y0, x1, y1);
}

/** True when `r` lies inside the region's rect and overlaps none of its cut-outs. */
export function regionContainsRect(region: Region, r: Rect): boolean {
  return rectContains(region.rect, r) && region.cutouts.every((c) => !rectsOverlap(c, r));
}

/**
 * The axis-aligned rect a footprint occupies at its rotation. At 0/180 `w` runs east-west; at 90/270 the footprint
 * is turned a quarter, so `w` runs north-south. The center never moves.
 */
export function rotateFootprint(f: Footprint): Rect {
  if (!isRotation(f.rot)) {
    throw new RangeError(`Rotation must be 0, 90, 180 or 270, got ${String(f.rot)}`);
  }
  const quarter = f.rot === 90 || f.rot === 270;
  const spanX = quarter ? f.d : f.w;
  const spanY = quarter ? f.w : f.d;
  return { x: f.cx - spanX / 2, y: f.cy - spanY / 2, w: spanX, h: spanY };
}

/** The footprint (rotation 0) whose rect equals `r`. */
export function footprintFromRect(r: Rect, rot: Rotation = 0): Footprint {
  const c = rectCenter(r);
  const quarter = rot === 90 || rot === 270;
  return { cx: c.x, cy: c.y, w: quarter ? r.h : r.w, d: quarter ? r.w : r.h, rot };
}

/**
 * The outline of a region as a polygon ring (clockwise in screen space). Cut-outs attached to the region's west edge
 * (such as the stack wall in the After bathroom) become notches in `outer`; any other cut-out is clipped to the
 * region and returned in `holes` (render those with the even-odd fill rule).
 */
export function regionOutline(region: Region): { outer: Point[]; holes: Point[][] } {
  const { rect } = region;
  const x0 = rect.x;
  const y0 = rect.y;
  const x1 = rectRight(rect);
  const y1 = rectBottom(rect);
  const onWest: Rect[] = [];
  const holes: Point[][] = [];
  for (const c of region.cutouts) {
    const clipped = rectIntersection(rect, c);
    if (clipped === null) continue;
    if (Math.abs(clipped.x - x0) <= EPSILON && rectRight(clipped) < x1 - EPSILON) {
      onWest.push(clipped);
    } else {
      holes.push(rectPoints(clipped));
    }
  }
  onWest.sort((a, b) => b.y - a.y); // walk the west edge from south to north
  const outer: Point[] = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  for (const c of onWest) {
    outer.push({ x: x0, y: rectBottom(c) }, { x: rectRight(c), y: rectBottom(c) }, { x: rectRight(c), y: c.y }, {
      x: x0,
      y: c.y,
    });
  }
  return { outer, holes };
}

/** The four corners of a rect, clockwise from the north-west corner. */
export function rectPoints(r: Rect): Point[] {
  return [
    { x: r.x, y: r.y },
    { x: rectRight(r), y: r.y },
    { x: rectRight(r), y: rectBottom(r) },
    { x: r.x, y: rectBottom(r) },
  ];
}

/** Smallest rect covering every input rect. Throws on an empty list. */
export function unionBounds(rects: readonly Rect[]): Rect {
  const first = rects[0];
  if (first === undefined) throw new RangeError('unionBounds needs at least one rect');
  let x0 = first.x;
  let y0 = first.y;
  let x1 = rectRight(first);
  let y1 = rectBottom(first);
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, rectRight(r));
    y1 = Math.max(y1, rectBottom(r));
  }
  return rectFromBounds(x0, y0, x1, y1);
}
