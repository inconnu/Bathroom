import { describe, expect, it } from 'vitest';
import {
  BASE_SCALE,
  clampScale,
  FIT_PADDING_PX,
  fitView,
  MAX_ZOOM,
  MIN_ZOOM,
  pan,
  pxToInches,
  showMinorGrid,
  toModel,
  toScreen,
  viewTransform,
  wheelFactor,
  zoomAt,
  zoomIn,
  zoomOut,
  zoomPercent,
  type ViewState,
} from '../../src/render/viewport.ts';

const view: ViewState = { scale: 2, tx: 30, ty: 40 };

describe('viewport transform', () => {
  it('maps inches to screen and back', () => {
    expect(toScreen(view, { x: 0, y: 0 })).toEqual({ x: 30, y: 40 });
    expect(toScreen(view, { x: 10, y: 5 })).toEqual({ x: 50, y: 50 });
    expect(toModel(view, { x: 50, y: 50 })).toEqual({ x: 10, y: 5 });
    const p = { x: 137.25, y: -6 };
    const back = toModel(view, toScreen(view, p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });

  it('converts pixel sizes to inches', () => {
    expect(pxToInches(view, 10)).toBe(5);
  });

  it('builds an SVG matrix transform', () => {
    expect(viewTransform(view)).toBe('matrix(2 0 0 2 30 40)');
  });
});

describe('zoom', () => {
  it('reports zoom as a percentage of the base scale', () => {
    expect(zoomPercent({ scale: BASE_SCALE, tx: 0, ty: 0 })).toBe(100);
    expect(zoomPercent({ scale: BASE_SCALE * 1.25, tx: 0, ty: 0 })).toBe(125);
  });

  it('clamps to 25%..800%', () => {
    expect(clampScale(0.01)).toBe(MIN_ZOOM * BASE_SCALE);
    expect(clampScale(1000)).toBe(MAX_ZOOM * BASE_SCALE);
    expect(zoomPercent({ scale: clampScale(0), tx: 0, ty: 0 })).toBe(25);
    expect(zoomPercent({ scale: clampScale(99), tx: 0, ty: 0 })).toBe(800);
  });

  it('keeps the anchor point fixed while zooming', () => {
    const anchor = { x: 200, y: 120 };
    const before = toModel(view, anchor);
    const z = zoomAt(view, 1.7, anchor);
    expect(z.scale).toBeCloseTo(3.4, 9);
    const after = toModel(z, anchor);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('zoom in/out buttons step about the screen center and are inverse', () => {
    const size = { width: 800, height: 600 };
    const zi = zoomIn(view, size);
    expect(zi.scale).toBeGreaterThan(view.scale);
    const back = zoomOut(zi, size);
    expect(back.scale).toBeCloseTo(view.scale, 9);
    expect(back.tx).toBeCloseTo(view.tx, 9);
    expect(back.ty).toBeCloseTo(view.ty, 9);
  });

  it('never leaves the zoom range when stepping repeatedly', () => {
    const size = { width: 800, height: 600 };
    let v = view;
    for (let i = 0; i < 50; i++) v = zoomIn(v, size);
    expect(zoomPercent(v)).toBe(800);
    for (let i = 0; i < 50; i++) v = zoomOut(v, size);
    expect(zoomPercent(v)).toBe(25);
  });

  it('wheel up zooms in, wheel down zooms out', () => {
    expect(wheelFactor(-100)).toBeGreaterThan(1);
    expect(wheelFactor(100)).toBeLessThan(1);
    expect(wheelFactor(0)).toBe(1);
  });
});

describe('pan and fit', () => {
  it('pans by a screen delta without changing scale', () => {
    expect(pan(view, 5, -7)).toEqual({ scale: 2, tx: 35, ty: 33 });
  });

  it('fits bounds inside the screen with padding, centered', () => {
    const bounds = { x: -6, y: -6, w: 205, h: 451 };
    const size = { width: 1000, height: 600 };
    const v = fitView(bounds, size);
    const tl = toScreen(v, { x: bounds.x, y: bounds.y });
    const br = toScreen(v, { x: bounds.x + bounds.w, y: bounds.y + bounds.h });
    expect(tl.y).toBeCloseTo(FIT_PADDING_PX, 6);
    expect(br.y).toBeCloseTo(size.height - FIT_PADDING_PX, 6);
    expect(tl.x).toBeGreaterThanOrEqual(FIT_PADDING_PX);
    expect(br.x).toBeLessThanOrEqual(size.width - FIT_PADDING_PX);
    expect((tl.x + br.x) / 2).toBeCloseTo(size.width / 2, 6);
  });

  it('hides minor grid lines when they would be too dense', () => {
    expect(showMinorGrid({ scale: 0.25, tx: 0, ty: 0 }, 6)).toBe(false);
    expect(showMinorGrid({ scale: 2, tx: 0, ty: 0 }, 6)).toBe(true);
  });
});
