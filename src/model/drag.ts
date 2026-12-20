/**
 * Edit proposals for pointer and keyboard editing: what a drag-move, a resize-handle drag, an arrow nudge or a typed
 * W/D value proposes. Pure; all values are inches. Proposals are never applied directly: the UI passes them to
 * `history.updateDrag` / `history.execute`, which run them through the hard constraints in rules.ts.
 */
import { CATALOG } from './catalog.ts';
import type { FloorPlan } from './floorplan.ts';
import { rectBottom, rectRight } from './geometry.ts';
import type { Layout, PlacedObject } from './layout.ts';
import { objectRect } from './layout.ts';
import { clampResize } from './rules.ts';
import { GRID_STEP, snapObject, snapValue } from './snap.ts';

/** Arrow-key nudge step, and the Shift+arrow step (UI conventions, not measurements). */
export const NUDGE_STEP = 1;
export const NUDGE_STEP_LARGE = 6;

/** The eight resize handles, named by the compass side or corner of the drawn (world-frame) footprint they move. */
export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const RESIZE_HANDLES: readonly ResizeHandle[] = Object.freeze(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']);

export function isResizeHandle(value: unknown): value is ResizeHandle {
  return typeof value === 'string' && (RESIZE_HANDLES as readonly string[]).includes(value);
}

/** The nudge delta for an arrow key (`ArrowUp` moves north, i.e. -y), or null for any other key. */
export function nudgeDelta(key: string, large: boolean): { dx: number; dy: number } | null {
  const s = large ? NUDGE_STEP_LARGE : NUDGE_STEP;
  switch (key) {
    case 'ArrowUp':
      return { dx: 0, dy: -s };
    case 'ArrowDown':
      return { dx: 0, dy: s };
    case 'ArrowLeft':
      return { dx: -s, dy: 0 };
    case 'ArrowRight':
      return { dx: s, dy: 0 };
    default:
      return null;
  }
}

/** A drag-move proposal: the start state moved by `(dx, dy)`, snapped to the 1" grid and flush to walls within 3". */
export function moveProposal(start: PlacedObject, dx: number, dy: number, plan: FloorPlan): PlacedObject {
  return snapObject({ ...start, cx: start.cx + dx, cy: start.cy + dy }, plan);
}

/** True when the object's local w runs north-south (rot 90 / 270). */
function quarterTurned(obj: PlacedObject): boolean {
  return obj.rot === 90 || obj.rot === 270;
}

/**
 * A resize-handle drag proposal. The handle's sides of the drawn footprint move by `(dx, dy)` and land on the grid;
 * the opposite sides stay put. A side is never dragged past the catalog minimum size (so edges can't cross).
 * `w` / `d` are mapped back through the rotation. The catalog maximum and the walls are left to `clampResize`.
 */
export function resizeProposal(
  start: PlacedObject,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  grid: number = GRID_STEP,
): PlacedObject {
  const r = objectRect(start);
  let x0 = r.x;
  let y0 = r.y;
  let x1 = rectRight(r);
  let y1 = rectBottom(r);
  const entry = CATALOG[start.kind];
  const quarter = quarterTurned(start);
  const minX = quarter ? entry.minD : entry.minW;
  const minY = quarter ? entry.minW : entry.minD;
  if (handle.includes('e')) x1 = Math.max(snapValue(x1 + dx, grid), x0 + minX);
  if (handle.includes('w')) x0 = Math.min(snapValue(x0 + dx, grid), x1 - minX);
  if (handle.includes('s')) y1 = Math.max(snapValue(y1 + dy, grid), y0 + minY);
  if (handle.includes('n')) y0 = Math.min(snapValue(y0 + dy, grid), y1 - minY);
  const sx = x1 - x0;
  const sy = y1 - y0;
  return {
    ...start,
    cx: (x0 + x1) / 2,
    cy: (y0 + y1) / 2,
    w: quarter ? sy : sx,
    d: quarter ? sx : sy,
  };
}

type Anchor = 'center' | 'start' | 'end';
const ANCHORS: readonly Anchor[] = ['center', 'start', 'end'];

function anchoredStart(a0: number, a1: number, size: number, anchor: Anchor): number {
  if (anchor === 'start') return a0;
  if (anchor === 'end') return a1 - size;
  return (a0 + a1) / 2 - size / 2;
}

/**
 * The resize proposal for typed W / D values. It grows or shrinks about the center when that fits; when a wall or
 * the stack wall blocks one side, it keeps that side fixed and grows the other way instead, so the typed size is
 * reached whenever any placement of the edges allows it. Candidates are checked with `clampResize`; the one whose
 * clamped size comes closest to the request wins (ties keep the center-anchored one). The result is a proposal
 * (pre-clamp) for a `resize` request.
 */
export function numericResizeProposal(
  obj: PlacedObject,
  w: number,
  d: number,
  plan: FloorPlan,
  layout: Layout,
): PlacedObject {
  const r = objectRect(obj);
  const quarter = quarterTurned(obj);
  const tx = quarter ? d : w;
  const ty = quarter ? w : d;
  const centered: PlacedObject = { ...obj, w, d };
  if (!Number.isFinite(w) || !Number.isFinite(d)) return centered;
  let best = centered;
  let bestErr = Infinity;
  for (const ax of ANCHORS) {
    for (const ay of ANCHORS) {
      const x0 = anchoredStart(r.x, rectRight(r), tx, ax);
      const y0 = anchoredStart(r.y, rectBottom(r), ty, ay);
      const proposal: PlacedObject = { ...obj, w, d, cx: x0 + tx / 2, cy: y0 + ty / 2 };
      const res = clampResize(proposal, plan, layout);
      if (res.status === 'rejected' || res.obj === null) continue;
      const err = Math.abs(res.obj.w - w) + Math.abs(res.obj.d - d);
      if (err < bestErr - 1e-9) {
        best = proposal;
        bestErr = err;
      }
    }
  }
  return best;
}
