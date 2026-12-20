/**
 * The user-editable layout: a versioned list of placed objects. Pure, immutable data operations only; geometric
 * constraints live in rules.ts. All values are inches.
 */
import { CATALOG, isObjectKind, type ObjectKind } from './catalog.ts';
import { STACK_WALL_ID, type Direction, type FloorPlan } from './floorplan.ts';
import { isRotation, rotateFootprint, type Rect, type Rotation } from './geometry.ts';

export const LAYOUT_SCHEMA_VERSION = 1 as const;

/**
 * An object on the plan. `(cx, cy)` is the footprint center, `w` lies along local x and `d` along local y. At rot 0
 * local x is east and the front faces south; rotation is clockwise in 90 degree steps.
 */
export interface PlacedObject {
  readonly id: string;
  readonly kind: ObjectKind;
  readonly cx: number;
  readonly cy: number;
  readonly w: number;
  readonly d: number;
  readonly rot: Rotation;
}

export interface Layout {
  readonly schemaVersion: typeof LAYOUT_SCHEMA_VERSION;
  readonly objects: readonly PlacedObject[];
}

export type ObjectPatch = Partial<Pick<PlacedObject, 'cx' | 'cy' | 'w' | 'd' | 'rot'>>;

export function emptyLayout(): Layout {
  return { schemaVersion: LAYOUT_SCHEMA_VERSION, objects: [] };
}

/** The After "Starter" layout: the plan's starter fixtures, mapped one-to-one to placed objects (same ids). */
export function starterLayout(plan: FloorPlan): Layout {
  return {
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    objects: plan.starterFixtures.map((f) => ({ id: f.id, kind: f.kind, cx: f.cx, cy: f.cy, w: f.w, d: f.d, rot: f.rot })),
  };
}

/** The axis-aligned rect an object occupies at its rotation. */
export function objectRect(obj: PlacedObject): Rect {
  return rotateFootprint(obj);
}

const FRONT_BY_ROT: Readonly<Record<Rotation, Direction>> = { 0: 's', 90: 'w', 180: 'n', 270: 'e' };

/** The direction the object's front faces: south at rot 0, turning clockwise (90 = west, 180 = north, 270 = east). */
export function frontDirection(rot: Rotation): Direction {
  return FRONT_BY_ROT[rot];
}

/** The next clockwise rotation. */
export function rotateClockwise(rot: Rotation): Rotation {
  return ((rot + 90) % 360) as Rotation;
}

/** True when an id names something that can never be edited (the sewer-stack wall). */
export function isImmutableId(id: string): boolean {
  return id === STACK_WALL_ID;
}

/**
 * A new unique id for an object of `kind`: `<kind>-<n>`, where n is one more than the highest n already used for
 * that kind. Deterministic (depends only on the layout).
 */
export function nextObjectId(layout: Layout, kind: ObjectKind): string {
  const prefix = `${kind}-`;
  const used = new Set(layout.objects.map((o) => o.id));
  let n = 0;
  for (const o of layout.objects) {
    if (!o.id.startsWith(prefix)) continue;
    const tail = o.id.slice(prefix.length);
    if (/^\d+$/.test(tail)) n = Math.max(n, Number(tail));
  }
  let id = `${prefix}${String(n + 1)}`;
  while (used.has(id) || isImmutableId(id)) {
    n += 1;
    id = `${prefix}${String(n + 1)}`;
  }
  return id;
}

/** A new object of `kind` with catalog default size, rot 0, centered at (cx, cy) and a fresh id. */
export function createObject(layout: Layout, kind: ObjectKind, cx: number, cy: number, rot: Rotation = 0): PlacedObject {
  const e = CATALOG[kind];
  return { id: nextObjectId(layout, kind), kind, cx, cy, w: e.defaultW, d: e.defaultD, rot };
}

export function findObject(layout: Layout, id: string): PlacedObject | undefined {
  return layout.objects.find((o) => o.id === id);
}

/** Adds an object. Throws if the id is already used or is immutable. */
export function addObject(layout: Layout, obj: PlacedObject): Layout {
  if (isImmutableId(obj.id)) throw new Error(`id ${obj.id} is reserved`);
  if (findObject(layout, obj.id) !== undefined) throw new Error(`duplicate object id ${obj.id}`);
  return { ...layout, objects: [...layout.objects, obj] };
}

/** Replaces the object with the same id. Unknown ids leave the layout unchanged. */
export function replaceObject(layout: Layout, obj: PlacedObject): Layout {
  if (findObject(layout, obj.id) === undefined) return layout;
  return { ...layout, objects: layout.objects.map((o) => (o.id === obj.id ? obj : o)) };
}

/** Removes an object. Unknown ids (including the stack wall's) leave the layout unchanged. */
export function removeObject(layout: Layout, id: string): Layout {
  if (isImmutableId(id) || findObject(layout, id) === undefined) return layout;
  return { ...layout, objects: layout.objects.filter((o) => o.id !== id) };
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Structural check for a placed object (for imports). Does not check placement rules. */
export function isPlacedObject(value: unknown): value is PlacedObject {
  if (value === null || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    o.id.length > 0 &&
    !isImmutableId(o.id) &&
    isObjectKind(o.kind) &&
    isFiniteNumber(o.cx) &&
    isFiniteNumber(o.cy) &&
    isFiniteNumber(o.w) &&
    o.w > 0 &&
    isFiniteNumber(o.d) &&
    o.d > 0 &&
    isRotation(o.rot)
  );
}

/** Structural check for a layout: right version, valid objects, unique ids. Does not check placement rules. */
export function isLayout(value: unknown): value is Layout {
  if (value === null || typeof value !== 'object') return false;
  const l = value as Record<string, unknown>;
  if (l.schemaVersion !== LAYOUT_SCHEMA_VERSION || !Array.isArray(l.objects)) return false;
  const objects: unknown[] = l.objects;
  if (!objects.every(isPlacedObject)) return false;
  return new Set(objects.map((o) => (o as PlacedObject).id)).size === objects.length;
}
