import { describe, expect, it } from 'vitest';
import {
  footprintFromRect,
  isRotation,
  normalizeRotation,
  pointInRect,
  rectBottom,
  rectCenter,
  rectContains,
  rectFromBounds,
  rectIntersection,
  rectPoints,
  rectRight,
  rectsOverlap,
  regionContainsRect,
  regionOutline,
  rotateFootprint,
  unionBounds,
  type Footprint,
  type Rect,
  type Rotation,
} from '../../src/model/geometry.ts';

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

describe('rect basics', () => {
  it('rectFromBounds normalises corner order', () => {
    expect(rectFromBounds(10, 20, 0, 5)).toEqual(r(0, 5, 10, 15));
    expect(rectFromBounds(0, 5, 10, 20)).toEqual(r(0, 5, 10, 15));
  });

  it('computes right, bottom, center and corners', () => {
    const a = r(2, 3, 10, 4);
    expect(rectRight(a)).toBe(12);
    expect(rectBottom(a)).toBe(7);
    expect(rectCenter(a)).toEqual({ x: 7, y: 5 });
    expect(rectPoints(a)).toEqual([
      { x: 2, y: 3 },
      { x: 12, y: 3 },
      { x: 12, y: 7 },
      { x: 2, y: 7 },
    ]);
  });
});

describe('rectsOverlap', () => {
  const a = r(0, 0, 10, 10);

  it('detects interior overlap', () => {
    expect(rectsOverlap(a, r(5, 5, 10, 10))).toBe(true);
    expect(rectsOverlap(a, r(2, 2, 2, 2))).toBe(true);
    expect(rectsOverlap(r(2, 2, 2, 2), a)).toBe(true);
    expect(rectsOverlap(a, r(-5, 4, 20, 1))).toBe(true);
  });

  it('treats edge-touching rects as not overlapping', () => {
    expect(rectsOverlap(a, r(10, 0, 5, 10))).toBe(false);
    expect(rectsOverlap(a, r(0, 10, 10, 5))).toBe(false);
    expect(rectsOverlap(a, r(-5, 0, 5, 10))).toBe(false);
    expect(rectsOverlap(a, r(0, -5, 10, 5))).toBe(false);
  });

  it('treats corner-touching rects as not overlapping', () => {
    expect(rectsOverlap(a, r(10, 10, 5, 5))).toBe(false);
  });

  it('detects a sliver of overlap', () => {
    expect(rectsOverlap(a, r(9.75, 0, 5, 10))).toBe(true);
  });

  it('ignores floating-point noise at a shared edge', () => {
    expect(rectsOverlap(a, r(10 - 1e-12, 0, 5, 10))).toBe(false);
  });

  it('treats separated rects as not overlapping', () => {
    expect(rectsOverlap(a, r(20, 20, 1, 1))).toBe(false);
  });
});

describe('rectContains', () => {
  const outer = r(0, 0, 10, 10);

  it('contains itself and inner rects', () => {
    expect(rectContains(outer, outer)).toBe(true);
    expect(rectContains(outer, r(1, 1, 2, 2))).toBe(true);
  });

  it('contains rects flush with each edge', () => {
    expect(rectContains(outer, r(0, 0, 3, 3))).toBe(true);
    expect(rectContains(outer, r(7, 7, 3, 3))).toBe(true);
  });

  it('rejects rects that poke out of any edge', () => {
    expect(rectContains(outer, r(-0.25, 0, 3, 3))).toBe(false);
    expect(rectContains(outer, r(0, -0.25, 3, 3))).toBe(false);
    expect(rectContains(outer, r(7.25, 0, 3, 3))).toBe(false);
    expect(rectContains(outer, r(0, 7.25, 3, 3))).toBe(false);
    expect(rectContains(r(1, 1, 2, 2), outer)).toBe(false);
  });
});

describe('pointInRect', () => {
  it('includes the boundary', () => {
    const a = r(0, 0, 10, 10);
    expect(pointInRect({ x: 0, y: 0 }, a)).toBe(true);
    expect(pointInRect({ x: 10, y: 10 }, a)).toBe(true);
    expect(pointInRect({ x: 5, y: 5 }, a)).toBe(true);
    expect(pointInRect({ x: 10.5, y: 5 }, a)).toBe(false);
    expect(pointInRect({ x: 5, y: -0.5 }, a)).toBe(false);
  });
});

describe('rectIntersection', () => {
  it('returns the overlap area or null', () => {
    expect(rectIntersection(r(0, 0, 10, 10), r(5, 5, 10, 10))).toEqual(r(5, 5, 5, 5));
    expect(rectIntersection(r(0, 0, 10, 10), r(10, 0, 5, 5))).toBeNull();
  });
});

describe('unionBounds', () => {
  it('covers every rect', () => {
    expect(unionBounds([r(0, 0, 1, 1), r(-5, 2, 1, 10), r(3, -4, 2, 1)])).toEqual(rectFromBounds(-5, -4, 5, 12));
  });

  it('throws on an empty list', () => {
    expect(() => unionBounds([])).toThrow(RangeError);
  });
});

describe('rotations', () => {
  it('isRotation accepts only 0/90/180/270', () => {
    for (const v of [0, 90, 180, 270]) expect(isRotation(v)).toBe(true);
    for (const v of [45, 360, -90, '90', null, undefined, 1]) expect(isRotation(v)).toBe(false);
  });

  it('normalizeRotation wraps multiples of 90', () => {
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(360)).toBe(0);
    expect(normalizeRotation(450)).toBe(90);
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(-180)).toBe(180);
    expect(normalizeRotation(-720)).toBe(0);
  });

  it('normalizeRotation rejects other angles', () => {
    expect(() => normalizeRotation(45)).toThrow(RangeError);
    expect(() => normalizeRotation(NaN)).toThrow(RangeError);
    expect(() => normalizeRotation(Infinity)).toThrow(RangeError);
  });
});

describe('rotateFootprint', () => {
  const base: Footprint = { cx: 50, cy: 100, w: 60, d: 30, rot: 0 };

  it.each<[Rotation, Rect]>([
    [0, r(20, 85, 60, 30)],
    [90, r(35, 70, 30, 60)],
    [180, r(20, 85, 60, 30)],
    [270, r(35, 70, 30, 60)],
  ])('rot %d gives the right axis-aligned rect', (rot, expected) => {
    expect(rotateFootprint({ ...base, rot })).toEqual(expected);
  });

  it('keeps the center fixed at every rotation', () => {
    for (const rot of [0, 90, 180, 270] as const) {
      expect(rectCenter(rotateFootprint({ ...base, rot }))).toEqual({ x: 50, y: 100 });
    }
  });

  it('is unchanged by rotation for square footprints', () => {
    const sq: Footprint = { cx: 0, cy: 0, w: 20, d: 20, rot: 0 };
    expect(rotateFootprint({ ...sq, rot: 90 })).toEqual(rotateFootprint(sq));
  });

  it('rejects invalid rotations', () => {
    expect(() => rotateFootprint({ ...base, rot: 45 as Rotation })).toThrow(RangeError);
  });

  it('footprintFromRect inverts rotateFootprint', () => {
    for (const rot of [0, 90, 180, 270] as const) {
      const f = { ...base, rot };
      expect(footprintFromRect(rotateFootprint(f), rot)).toEqual(f);
    }
    expect(footprintFromRect(r(0, 0, 10, 4))).toEqual({ cx: 5, cy: 2, w: 10, d: 4, rot: 0 });
  });
});

describe('regions', () => {
  // Shaped like the After bathroom: a band with a thin bar attached to its west edge.
  const region = { rect: r(0, 152, 95, 124), cutouts: [r(0, 180, 48, 4)] };

  it('contains rects that avoid the cut-out', () => {
    expect(regionContainsRect(region, r(0, 184, 30, 60))).toBe(true);
    expect(regionContainsRect(region, r(0, 152, 48, 28))).toBe(true);
    expect(regionContainsRect(region, r(48, 170, 10, 20))).toBe(true);
  });

  it('rejects rects that overlap the cut-out or leave the rect', () => {
    expect(regionContainsRect(region, r(0, 178, 30, 10))).toBe(false);
    expect(regionContainsRect(region, r(47, 170, 10, 20))).toBe(false);
    expect(regionContainsRect(region, r(80, 150, 10, 10))).toBe(false);
    expect(regionContainsRect(region, r(90, 200, 10, 10))).toBe(false);
  });

  it('outlines a west-edge cut-out as a notch', () => {
    const { outer, holes } = regionOutline(region);
    expect(holes).toEqual([]);
    expect(outer).toEqual([
      { x: 0, y: 152 },
      { x: 95, y: 152 },
      { x: 95, y: 276 },
      { x: 0, y: 276 },
      { x: 0, y: 184 },
      { x: 48, y: 184 },
      { x: 48, y: 180 },
      { x: 0, y: 180 },
    ]);
  });

  it('outlines a plain rect and returns interior cut-outs as holes', () => {
    expect(regionOutline({ rect: r(0, 0, 10, 10), cutouts: [] }).outer).toHaveLength(4);
    const out = regionOutline({ rect: r(0, 0, 10, 10), cutouts: [r(2, 2, 2, 2), r(50, 50, 1, 1)] });
    expect(out.holes).toEqual([rectPoints(r(2, 2, 2, 2))]);
  });
});
