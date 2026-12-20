import { describe, expect, it } from 'vitest';
import { buildFloorPlan, fixtureRect, fixturesFor, type Phase } from '../../src/model/floorplan.ts';
import { findAll, type SvgNode } from '../../src/render/svgNode.ts';
import { objectRect, starterLayout, type PlacedObject } from '../../src/model/layout.ts';
import {
  renderFixture,
  renderFixtureSymbol,
  renderPlacedObject,
  renderPlacedObjects,
  renderResizeHandles,
} from '../../src/render/svgObjects.ts';
import { renderPlan } from '../../src/render/svgPlan.ts';
import { ANNOTATION_PX, type ViewState } from '../../src/render/viewport.ts';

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

describe('editable placed objects', () => {
  const tub: PlacedObject = { id: 'bathtub-1', kind: 'bathtub', cx: 40, cy: 200, w: 60, d: 30, rot: 90 };

  it('renders obj-<id> with geometry hooks in inches, no-pan and focusable', () => {
    const node = renderPlacedObject(tub);
    const r = objectRect(tub);
    expect(node.attrs).toMatchObject({
      'data-testid': 'obj-bathtub-1',
      'data-id': 'bathtub-1',
      'data-kind': 'bathtub',
      'data-cx': 40,
      'data-cy': 200,
      'data-w': 60,
      'data-d': 30,
      'data-rot': 90,
      'data-x': r.x,
      'data-y': r.y,
      'data-selected': 'false',
      'data-no-pan': 'true',
      tabindex: 0,
      transform: 'translate(40 200) rotate(90)',
    });
    expect(r).toEqual({ x: 25, y: 170, w: 30, h: 60 });
  });

  it('marks only the selected object', () => {
    const layer = renderPlacedObjects([tub, { ...tub, id: 'bathtub-2', rot: 0 }], { selectedId: 'bathtub-2' });
    const sel = findAll(layer, (n) => n.attrs['data-selected'] === 'true').map((n) => n.attrs['data-testid']);
    expect(sel).toEqual(['obj-bathtub-2']);
    expect(findAll(layer, (n) => n.attrs['data-selected'] === 'false')).toHaveLength(1);
  });

  it('renderPlan draws placed objects (and no duplicate starter fixtures) when given', () => {
    const layout = starterLayout(plan);
    const root = renderPlan(plan, 'after', view, {
      grid: false,
      fixtures: [],
      objects: layout.objects,
      selectedId: 'starter-toilet',
    });
    expect(fixtureIds(root)).toEqual([]);
    const objs = findAll(root, (n) => String(n.attrs['data-testid'] ?? '').startsWith('obj-'));
    expect(objs.map((n) => n.attrs['data-testid'])).toEqual(layout.objects.map((o) => `obj-${o.id}`));
    expect(objs.find((n) => n.attrs['data-selected'] === 'true')?.attrs['data-testid']).toBe('obj-starter-toilet');
  });

  it('draws no placed objects unless asked', () => {
    const root = renderPlan(plan, 'before', view, { grid: false });
    expect(findAll(root, (n) => String(n.attrs['data-testid'] ?? '').startsWith('obj-'))).toEqual([]);
  });
});

describe('resize handles', () => {
  const tub: PlacedObject = { id: 'bathtub-1', kind: 'bathtub', cx: 40, cy: 230, w: 60, d: 30, rot: 90 };
  const ids = (root: SvgNode): string[] =>
    findAll(root, (n) => String(n.attrs['data-testid'] ?? '').startsWith('handle-')).map((n) =>
      String(n.attrs['data-testid']),
    );

  it('draws eight handles on the drawn (rotated) footprint, in the plan frame', () => {
    const g = renderResizeHandles(tub, 2);
    expect(ids(g).sort()).toEqual(
      ['handle-e', 'handle-n', 'handle-ne', 'handle-nw', 'handle-s', 'handle-se', 'handle-sw', 'handle-w'].sort(),
    );
    const r = objectRect(tub); // x 25-55, y 200-260
    const at = (name: string): { x: number; y: number } => {
      const n = findAll(g, (m) => m.attrs['data-testid'] === `handle-${name}`)[0];
      const a = (n?.attrs ?? {}) as Record<string, number>;
      return { x: (a.x ?? NaN) + 1, y: (a.y ?? NaN) + 1 };
    };
    expect(at('nw')).toEqual({ x: r.x, y: r.y });
    expect(at('e')).toEqual({ x: r.x + r.w, y: r.y + r.h / 2 });
    expect(at('s')).toEqual({ x: r.x + r.w / 2, y: r.y + r.h });
    for (const n of findAll(g, (m) => m.attrs['data-handle'] !== undefined)) {
      expect(n.attrs['data-id']).toBe('bathtub-1');
      expect(n.attrs['data-no-pan']).toBe('true');
    }
  });

  it('renderPlan draws handles only for the selected object, at a constant on-screen size', () => {
    const objects = starterLayout(plan).objects;
    expect(ids(renderPlan(plan, 'after', view, { grid: false, fixtures: [], objects, selectedId: null }))).toEqual([]);
    const svg = renderPlan(plan, 'after', view, { grid: false, fixtures: [], objects, selectedId: 'starter-toilet' });
    expect(ids(svg)).toHaveLength(8);
    const h = findAll(svg, (n) => n.attrs['data-testid'] === 'handle-n')[0];
    expect(Number(h?.attrs.width) * view.scale).toBeCloseTo(ANNOTATION_PX.resizeHandle, 2);
    expect(findAll(svg, (n) => n.attrs['data-id'] === 'stack')).toEqual([]);
  });
});

describe('issue highlight (FEAT-009)', () => {
  const objs = starterLayout(plan).objects;
  it('marks only flagged objects with data-issue="true"', () => {
    const flagged = objs[0];
    if (flagged === undefined) throw new Error('starter layout is empty');
    const root = renderPlacedObjects(objs, { issueIds: new Set([flagged.id]) });
    const groups = findAll(root, (n) => String(n.attrs['data-testid'] ?? '').startsWith('obj-'));
    expect(groups).toHaveLength(objs.length);
    for (const g of groups) {
      const isFlagged = g.attrs['data-id'] === flagged.id;
      expect(g.attrs['data-issue']).toBe(isFlagged ? 'true' : undefined);
      expect(String(g.attrs.class).includes('has-issue')).toBe(isFlagged);
    }
  });

  it('renderPlan passes issueIds through to the objects layer', () => {
    const ids = new Set(objs.map((o) => o.id));
    const root = renderPlan(plan, 'after', view, { grid: false, fixtures: [], objects: objs, issueIds: ids });
    const flagged = findAll(root, (n) => n.attrs['data-issue'] === 'true');
    expect(flagged).toHaveLength(objs.length);
  });
});
