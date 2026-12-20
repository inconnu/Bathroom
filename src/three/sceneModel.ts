/**
 * The 3D scene as plain data: a list of axis-aligned boxes built from `(plan, phase, layout)`. This module is pure
 * (no Three.js, no DOM), so the geometry and the expected mesh count can be unit-tested without WebGL; the renderer
 * (view.ts) turns each box into exactly one mesh.
 *
 * Units are inches. Plan coordinates map to the scene as x -> X (east), y -> Z (south) and height -> Y (up).
 *
 * Walls are `CEILING_HEIGHT` tall. Each wall is split along its long axis around the openings that sit on it in the
 * phase: full-height pieces between openings, a lintel above every opening (door, barn door and stair heads at
 * `OPENING_DOOR_HEAD`, windows at `OPENING_WINDOW_HEAD`) and a sill piece below every window
 * (`OPENING_WINDOW_SILL`). Placed objects (After) or the read-only measured fixtures (Before) are blocks of their
 * footprint times the catalog `height`. One floor slab under the whole interior completes the scene.
 */

import { CATALOG, type ObjectKind } from '../model/catalog.ts';
import {
  fixtureRect,
  fixturesFor,
  GREEN_WALL_ID,
  INTERIOR_DEPTH,
  INTERIOR_WIDTH,
  isHorizontal,
  OPENING_DOOR_HEAD,
  OPENING_WINDOW_HEAD,
  OPENING_WINDOW_SILL,
  openingsFor,
  wallsFor,
  type FloorPlan,
  type Opening,
  type Phase,
  type Wall,
} from '../model/floorplan.ts';
import { EPSILON, type Rect } from '../model/geometry.ts';
import { objectRect, type Layout } from '../model/layout.ts';

/** What a box represents. `wall` pieces are full height; `lintel` and `sill` are the wall above/below an opening. */
export type SceneBoxRole = 'wall' | 'lintel' | 'sill' | 'object' | 'floor';

export interface SceneBox {
  /** Unique within the scene, e.g. `wall:ext-n:0`, `lintel:ext-n:win-nw-north`, `object:starter-tub`. */
  readonly id: string;
  readonly role: SceneBoxRole;
  /** Footprint in plan inches. */
  readonly rect: Rect;
  /** Bottom and top of the box above the floor, in inches. */
  readonly z0: number;
  readonly z1: number;
  /** sRGB colour as 0xRRGGBB, matching the 2D plan. */
  readonly color: number;
  /** For wall pieces: the wall id. */
  readonly wallId?: string;
  /** For lintels and sills: the opening id. */
  readonly openingId?: string;
  /** For objects: the object (or Before fixture) id and its kind. */
  readonly objectId?: string;
  readonly kind?: ObjectKind;
}

export interface SceneModel {
  readonly phase: Phase;
  readonly boxes: readonly SceneBox[];
  /** Number of wall pieces (`wall` + `lintel` + `sill`). */
  readonly wallMeshCount: number;
  readonly objectMeshCount: number;
  /** Total boxes, i.e. the number of meshes the renderer creates. */
  readonly meshCount: number;
  /** Wall height (the ceiling). */
  readonly height: number;
  /** Plan rect covering every box, for framing the camera. */
  readonly bounds: Rect;
}

/** Colours, matching the 2D plan's CSS (style.css). */
export const SCENE_COLORS = Object.freeze({
  wall: 0x3e4c59,
  /** Before-only closet and old bath partitions (`.wall--closet`, `.wall--bath`). */
  wallLight: 0x7b8794,
  /** The green wall and new infill in After. */
  green: 0x2e7d32,
  /** The immutable sewer-stack wall. */
  stack: 0xd32f2f,
  floor: 0xfdfcf8,
  fixture: 0xf5f7fa,
  bed: 0xbcccdc,
  closetModule: 0xd9e2ec,
  couch: 0x9fb3c8,
  mirror: 0xb3e0f2,
  background: 0xeef1f4,
});

/** Floor slab thickness, drawn just below y = 0 so objects stand on its top face. Rendering-only. */
export const FLOOR_THICKNESS = 1;

const OBJECT_COLORS: Readonly<Record<ObjectKind, number>> = Object.freeze({
  bathtub: SCENE_COLORS.fixture,
  toilet: SCENE_COLORS.fixture,
  counter: SCENE_COLORS.fixture,
  'king-bed': SCENE_COLORS.bed,
  'closet-module': SCENE_COLORS.closetModule,
  couch: SCENE_COLORS.couch,
  mirror: SCENE_COLORS.mirror,
});

/**
 * The colour of a wall in a phase. The stack wall is red in both phases (it is the one wall that can never move);
 * the green wall and the After infill are green in After; Before-only closet and bath walls are the lighter grey.
 */
export function wallColor(wall: Wall, phase: Phase): number {
  if (wall.immutable) return SCENE_COLORS.stack;
  if (phase === 'after' && (wall.id === GREEN_WALL_ID || wall.kind === 'new')) return SCENE_COLORS.green;
  if (wall.kind === 'closet' || wall.kind === 'bath') return SCENE_COLORS.wallLight;
  return SCENE_COLORS.wall;
}

/** Vertical gap an opening leaves in its wall: `[bottom, top]` in inches above the floor. */
export function openingSpan(o: Opening): { bottom: number; top: number } {
  return o.kind === 'window'
    ? { bottom: OPENING_WINDOW_SILL, top: OPENING_WINDOW_HEAD }
    : { bottom: 0, top: OPENING_DOOR_HEAD };
}

/** The wall's extent along its long axis. */
function wallSpan(w: Wall): [number, number] {
  const r = w.rect;
  return isHorizontal(w) ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
}

/** A slice `[s0, s1]` (along the long axis) of a wall's rect, at full thickness. */
function sliceRect(w: Wall, s0: number, s1: number): Rect {
  const r = w.rect;
  return isHorizontal(w) ? { x: s0, y: r.y, w: s1 - s0, h: r.h } : { x: r.x, y: s0, w: r.w, h: s1 - s0 };
}

/**
 * The boxes of one wall: full-height pieces between its openings, plus a lintel above and (for windows) a sill
 * below each opening. Openings are clipped to the wall; a wall with no openings is one box.
 */
export function wallBoxes(wall: Wall, openings: readonly Opening[], phase: Phase, height: number): SceneBox[] {
  const color = wallColor(wall, phase);
  const [w0, w1] = wallSpan(wall);
  const cuts = openings
    .filter((o) => o.wallId === wall.id)
    .map((o) => ({ o, s0: Math.max(w0, o.along), s1: Math.min(w1, o.along + o.width) }))
    .filter((c) => c.s1 - c.s0 > EPSILON)
    .sort((a, b) => a.s0 - b.s0);
  const boxes: SceneBox[] = [];
  let cursor = w0;
  let piece = 0;
  const solid = (s0: number, s1: number): void => {
    if (s1 - s0 <= EPSILON) return;
    boxes.push({
      id: `wall:${wall.id}:${piece++}`, role: 'wall', rect: sliceRect(wall, s0, s1), z0: 0, z1: height, color,
      wallId: wall.id,
    });
  };
  for (const { o, s0, s1 } of cuts) {
    solid(cursor, s0);
    cursor = Math.max(cursor, s1);
    const span = openingSpan(o);
    const rect = sliceRect(wall, s0, s1);
    if (span.top < height) {
      boxes.push({
        id: `lintel:${wall.id}:${o.id}`, role: 'lintel', rect, z0: span.top, z1: height, color, wallId: wall.id,
        openingId: o.id,
      });
    }
    if (span.bottom > 0) {
      boxes.push({
        id: `sill:${wall.id}:${o.id}`, role: 'sill', rect, z0: 0, z1: span.bottom, color, wallId: wall.id,
        openingId: o.id,
      });
    }
  }
  solid(cursor, w1);
  return boxes;
}

function objectBox(id: string, kind: ObjectKind, rect: Rect): SceneBox {
  return {
    id: `object:${id}`, role: 'object', rect, z0: 0, z1: CATALOG[kind].height, color: OBJECT_COLORS[kind],
    objectId: id, kind,
  };
}

/**
 * Builds the scene for a phase. After shows `layout`'s placed objects; Before shows the measured read-only fixtures
 * (its layout is never editable), so `layout` is ignored there.
 */
export function buildSceneModel(plan: FloorPlan, phase: Phase, layout: Layout): SceneModel {
  const height = plan.ceilingHeight;
  const openings = openingsFor(phase, plan);
  const walls = wallsFor(phase, plan).flatMap((w) => wallBoxes(w, openings, phase, height));
  const objects =
    phase === 'after'
      ? layout.objects.map((o) => objectBox(o.id, o.kind, objectRect(o)))
      : fixturesFor('before', plan).map((f) => objectBox(f.id, f.kind, fixtureRect(f)));
  const floor: SceneBox = {
    id: 'floor', role: 'floor', rect: { x: 0, y: 0, w: INTERIOR_WIDTH, h: INTERIOR_DEPTH }, z0: -FLOOR_THICKNESS,
    z1: 0, color: SCENE_COLORS.floor,
  };
  const boxes = [floor, ...walls, ...objects];
  return {
    phase,
    boxes,
    wallMeshCount: walls.length,
    objectMeshCount: objects.length,
    meshCount: boxes.length,
    height,
    bounds: plan.bounds,
  };
}

/** Where a plan point at a height lands in the scene: `[X, Y, Z]` with Y up. */
export function toScene(x: number, y: number, z: number): [number, number, number] {
  return [x, z, y];
}

/** The scene-space centre and size of a box: `{center: [X, Y, Z], size: [sx, sy, sz]}`. */
export function boxTransform(b: SceneBox): { center: [number, number, number]; size: [number, number, number] } {
  const r = b.rect;
  return {
    center: toScene(r.x + r.w / 2, r.y + r.h / 2, (b.z0 + b.z1) / 2),
    size: [r.w, b.z1 - b.z0, r.h],
  };
}

/** Orbit target and camera position (scene coordinates, Y up) that frame a plan rect from the south-east, above. */
export interface OrbitHome {
  readonly target: [number, number, number];
  readonly position: [number, number, number];
}

/** Fraction of the wall height the orbit target sits at. */
const TARGET_HEIGHT_FRACTION = 0.25;

/**
 * The default orbit framing for a plan rect and wall height: the target at the rect's centre, the camera south-east of
 * it and high enough to see over the walls, at a distance that keeps the whole floor in a 50 degree view.
 */
export function orbitHome(bounds: Rect, wallHeight: number): OrbitHome {
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  const span = Math.max(bounds.w, bounds.h);
  const target = toScene(cx, cy, wallHeight * TARGET_HEIGHT_FRACTION);
  // Looking down at about 50 degrees from the south-east.
  const dist = span * 1.15;
  const position = toScene(cx + dist * 0.35, cy + dist * 0.55, wallHeight + dist * 0.75);
  return { target, position };
}
