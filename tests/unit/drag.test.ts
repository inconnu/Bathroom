import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/model/catalog.ts';
import {
  NUDGE_STEP,
  NUDGE_STEP_LARGE,
  RESIZE_HANDLES,
  isResizeHandle,
  moveProposal,
  nudgeDelta,
  numericResizeProposal,
  resizeProposal,
} from '../../src/model/drag.ts';
import { buildFloorPlan, stackWall } from '../../src/model/floorplan.ts';
import { rectBottom, rectRight, rectsOverlap } from '../../src/model/geometry.ts';
import { beginDrag, commitDrag, createHistory, execute, updateDrag } from '../../src/model/history.ts';
import { addObject, emptyLayout, findObject, objectRect, starterLayout, type PlacedObject } from '../../src/model/layout.ts';
import { clampMove, clampResize, isPlacementValid } from '../../src/model/rules.ts';

const plan = buildFloorPlan();
const STACK = stackWall(plan).rect;
// After bathroom: x 0-95, y 152-276.
const BATH = { x0: 0, x1: 95, y0: 152, y1: 276 };

const tub = (over: Partial<PlacedObject> = {}): PlacedObject => ({
  id: 'bathtub-1', kind: 'bathtub', cx: 40, cy: 230, w: 60, d: 30, rot: 0, ...over,
});
const toilet = (over: Partial<PlacedObject> = {}): PlacedObject => ({
  id: 'toilet-1', kind: 'toilet', cx: 40, cy: 230, w: 18, d: 28, rot: 0, ...over,
});

describe('nudgeDelta', () => {
  it('maps arrows to 1" steps and Shift to 6" steps (north is -y)', () => {
    expect(NUDGE_STEP).toBe(1);
    expect(NUDGE_STEP_LARGE).toBe(6);
    expect(nudgeDelta('ArrowUp', false)).toEqual({ dx: 0, dy: -1 });
    expect(nudgeDelta('ArrowDown', false)).toEqual({ dx: 0, dy: 1 });
    expect(nudgeDelta('ArrowLeft', true)).toEqual({ dx: -6, dy: 0 });
    expect(nudgeDelta('ArrowRight', true)).toEqual({ dx: 6, dy: 0 });
    expect(nudgeDelta('a', false)).toBeNull();
  });
});

describe('isResizeHandle', () => {
  it('knows the eight handles', () => {
    expect(RESIZE_HANDLES).toHaveLength(8);
    for (const h of RESIZE_HANDLES) expect(isResizeHandle(h)).toBe(true);
    expect(isResizeHandle('x')).toBe(false);
    expect(isResizeHandle(null)).toBe(false);
  });
});

describe('moveProposal', () => {
  it('snaps to whole inches', () => {
    const p = moveProposal(toilet(), 3.4, -2.7, plan);
    expect(p).toMatchObject({ cx: 43, cy: 227, w: 18, d: 28 });
  });
  it('snaps an edge flush to a wall face within 3"', () => {
    // West edge would land at x = 2 -> snaps to the west wall face (x = 0).
    const p = moveProposal(toilet({ cx: 40 }), -29, 0, plan);
    expect(objectRect(p).x).toBe(0);
    // East edge would land at x = 93 -> snaps to the green wall (x = 95).
    const q = moveProposal(toilet({ cx: 40 }), 44, 0, plan);
    expect(rectRight(objectRect(q))).toBe(95);
  });
});

describe('resizeProposal', () => {
  it('moves only the dragged side, on the grid', () => {
    const t = tub();
    const r0 = objectRect(t);
    const e = resizeProposal(t, 'e', 6.3, 50);
    expect(e.w).toBe(66);
    expect(e.d).toBe(30);
    expect(objectRect(e).x).toBe(r0.x);
    const nw = resizeProposal(t, 'nw', -2, -3);
    expect(nw).toMatchObject({ w: 62, d: 33 });
    expect(rectRight(objectRect(nw))).toBe(rectRight(r0));
    expect(rectBottom(objectRect(nw))).toBe(rectBottom(r0));
  });
  it('maps world sides back through the rotation', () => {
    // At rot 90 the tub's length (w) runs north-south: handle-s changes w, handle-e changes d.
    const t = tub({ rot: 90 });
    expect(resizeProposal(t, 's', 0, 4)).toMatchObject({ w: 64, d: 30 });
    expect(resizeProposal(t, 'e', 2, 0)).toMatchObject({ w: 60, d: 32 });
  });
  it('never drags a side past the catalog minimum', () => {
    const p = resizeProposal(tub(), 'w', 100, 0);
    expect(p.w).toBe(CATALOG.bathtub.minW);
    expect(rectRight(objectRect(p))).toBe(rectRight(objectRect(tub())));
  });
});

describe('resize drags clamp through the rules', () => {
  const layout = addObject(emptyLayout(), tub());
  it('stop at the bathroom boundary', () => {
    const res = clampResize(resizeProposal(tub(), 'e', 200, 0), plan, layout);
    expect(res.status).toBe('clamped');
    expect(res.obj).not.toBeNull();
    if (res.obj === null) return;
    expect(rectRight(objectRect(res.obj))).toBeLessThanOrEqual(BATH.x1);
    expect(res.obj.w).toBeLessThanOrEqual(CATALOG.bathtub.maxW);
  });
  it('stop at the stack wall face', () => {
    const t = tub({ cx: 30, cy: 200 }); // y 185-215, x 0-60, just south of the stack wall
    const l = addObject(emptyLayout(), t);
    const res = clampResize(resizeProposal(t, 'n', 0, -20), plan, l);
    expect(res.obj).not.toBeNull();
    if (res.obj === null) return;
    expect(rectsOverlap(objectRect(res.obj), STACK)).toBe(false);
    expect(objectRect(res.obj).y).toBe(rectBottom(STACK));
  });
});

describe('numericResizeProposal', () => {
  it('grows about the center when there is room', () => {
    const t = tub();
    const layout = addObject(emptyLayout(), t);
    const p = numericResizeProposal(t, 66, 30, plan, layout);
    expect(p).toMatchObject({ cx: 40, cy: 230, w: 66, d: 30 });
  });
  it('grows away from a blocking wall to reach the typed size', () => {
    // The Starter tub (rot 90) sits against the stack wall to the north: growing must extend it south.
    const layout = starterLayout(plan);
    const st = findObject(layout, 'starter-tub');
    expect(st).toBeDefined();
    if (st === undefined) return;
    const p = numericResizeProposal(st, 66, st.d, plan, layout);
    const res = clampResize(p, plan, layout);
    expect(res.obj?.w).toBe(66);
    expect(objectRect(res.obj ?? st).y).toBe(objectRect(st).y);
  });
  it('requests past the catalog range still clamp to it', () => {
    const t = tub();
    const layout = addObject(emptyLayout(), t);
    expect(clampResize(numericResizeProposal(t, 20, 30, plan, layout), plan, layout).obj?.w).toBe(48);
    expect(clampResize(numericResizeProposal(t, 200, 30, plan, layout), plan, layout).obj?.w).toBe(72);
  });
});

describe('drags through the history never produce invalid states', () => {
  it('a move toward every edge and into the stack wall is clamped', () => {
    const layout = addObject(emptyLayout(), toilet());
    for (const [dx, dy] of [[-500, 0], [500, 0], [0, -500], [0, 500], [-20, -40]] as const) {
      let h = beginDrag(createHistory(layout), 'toilet-1', 'move');
      const start = h.drag?.start ?? toilet();
      const p = moveProposal(start, dx, dy, plan);
      h = updateDrag(h, { cx: p.cx, cy: p.cy }, plan).history;
      h = commitDrag(h);
      const obj = findObject(h.present, 'toilet-1');
      expect(obj).toBeDefined();
      if (obj === undefined) continue;
      expect(isPlacementValid(obj, plan)).toBe(true);
      const r = objectRect(obj);
      expect(r.x).toBeGreaterThanOrEqual(BATH.x0);
      expect(rectRight(r)).toBeLessThanOrEqual(BATH.x1);
      expect(r.y).toBeGreaterThanOrEqual(BATH.y0);
      expect(rectBottom(r)).toBeLessThanOrEqual(BATH.y1);
      expect(rectsOverlap(r, STACK)).toBe(false);
      expect(h.undoStack).toHaveLength(1);
    }
  });
  it('a nudge into the stack wall is clamped or a no-op', () => {
    const layout = starterLayout(plan);
    const st = findObject(layout, 'starter-toilet');
    if (st === undefined) throw new Error('no starter toilet');
    const res = execute(createHistory(layout), { type: 'move', id: st.id, cx: st.cx, cy: st.cy - 1 }, plan);
    const after = findObject(res.history.present, st.id);
    expect(after).toBeDefined();
    if (after !== undefined) expect(rectsOverlap(objectRect(after), STACK)).toBe(false);
    expect(clampMove({ ...st, cy: st.cy - 1 }, plan, layout).obj).not.toBeNull();
  });
  it('the stack wall cannot be dragged', () => {
    const h = beginDrag(createHistory(starterLayout(plan)), 'stack', 'move');
    expect(h.drag).toBeNull();
    const r = beginDrag(createHistory(starterLayout(plan)), 'stack', 'resize');
    expect(r.drag).toBeNull();
  });
});
