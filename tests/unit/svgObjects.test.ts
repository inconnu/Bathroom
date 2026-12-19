import { describe, expect, it } from 'vitest';
import { buildFloorPlan, fixtureRect, fixturesFor, type Phase } from '../../src/model/floorplan.ts';
import { findAll, type SvgNode } from '../../src/render/svgNode.ts';
import { renderFixture, renderFixtureSymbol } from '../../src/render/svgObjects.ts';
import { renderPlan } from '../../src/render/svgPlan.ts';
import type { ViewState } from '../../src/render/viewport.ts';

const plan = buildFloorPlan();
const view: ViewState = { scale: 1.5, tx: 20, ty: 30 };
const fixtureIds = (root: SvgNode): string[] =>
  findAll(root, (n) => String(n.attrs['data-testid'] ?? '').startsWith('fixture-')).map((n) =>
    String(n.attrs['data-testid']),
  );

describe('fixture symbols', () => {
  it.each(['bathtub', 'toilet', 'counter'] as const)('%s symbol stays inside its local footprint', (kind) => {
    const shapes = renderFixtureSymbol(kind, 60, 30);
    expect(shapes.length).toBeGreaterThan(1);
    for (const s of shapes) {
      const a = s.attrs as Record<string, number>;
      if (s.tag === 'rect') {
        expect(a.x).toBeGreaterThanOrEqual(-30);
        expect(a.y).toBeGreaterThanOrEqual(-15);
        expect((a.x ?? 0) + (a.width ?? 0)).toBeLessThanOrEqual(30 + 1e-9);
        expect((a.y ?? 0) + (a.height ?? 0)).toBeLessThanOrEqual(15 + 1e-9);
      } else {
        const rx = s.tag === 'circle' ? a.r : a.rx;
        const ry = s.tag === 'circle' ? a.r : a.ry;
        expect((a.cx ?? 0) - (rx ?? 0)).toBeGreaterThanOrEqual(-30 - 1e-9);
        expect((a.cx ?? 0) + (rx ?? 0)).toBeLessThanOrEqual(30 + 1e-9);
        expect((a.cy ?? 0) - (ry ?? 0)).toBeGreaterThanOrEqual(-15 - 1e-9);
        expect((a.cy ?? 0) + (ry ?? 0)).toBeLessThanOrEqual(15 + 1e-9);
      }
    }
  });

  it('places a fixture by center and rotation and exposes its geometry in inches', () => {
    const counter = plan.starterFixtures.find((f) => f.kind === 'counter');
    if (counter === undefined) throw new Error('no starter counter');
    const node = renderFixture(counter, 'after');
    const r = fixtureRect(counter);
    expect(node.attrs['data-testid']).toBe('fixture-starter-counter');
    expect(node.attrs['data-kind']).toBe('counter');
    expect(node.attrs['data-rot']).toBe(90);
    expect(node.attrs['data-x']).toBe(r.x);
    expect(node.attrs['data-y']).toBe(r.y);
    expect(node.attrs.transform).toBe(`translate(${counter.cx} ${counter.cy}) rotate(90)`);
  });
});

describe('renderPlan fixtures layer', () => {
  it.each(['before', 'after'] as Phase[])('%s draws exactly that phase fixtures', (phase) => {
    const ids = fixtureIds(renderPlan(plan, phase, view, { grid: false }));
    expect(ids).toEqual(fixturesFor(phase, plan).map((f) => `fixture-${f.id}`));
  });

  it('draws caller-supplied fixtures instead when given', () => {
    const ids = fixtureIds(renderPlan(plan, 'after', view, { grid: false, fixtures: [] }));
    expect(ids).toEqual([]);
  });

  it('is pure: same input, same tree', () => {
    expect(renderPlan(plan, 'before', view, { grid: true })).toEqual(renderPlan(plan, 'before', view, { grid: true }));
  });
});
