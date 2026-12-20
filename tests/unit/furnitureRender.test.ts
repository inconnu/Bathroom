import { describe, expect, it } from 'vitest';
import { CATALOG, FURNITURE_KINDS } from '../../src/model/catalog.ts';
import { buildFloorPlan, keepClearZones } from '../../src/model/floorplan.ts';
import { addObject, createObject, starterLayout } from '../../src/model/layout.ts';
import { validate, type Issue } from '../../src/model/rules.ts';
import { findAll, type SvgNode } from '../../src/render/svgNode.ts';
import { renderFixtureSymbol } from '../../src/render/svgObjects.ts';
import { KEEP_CLEAR_HATCH_ID, keepClearToShow, renderPlan } from '../../src/render/svgPlan.ts';
import type { ViewState } from '../../src/render/viewport.ts';

const plan = buildFloorPlan();
const view: ViewState = { scale: 1.5, tx: 20, ty: 30 };
const zones = keepClearZones(plan, 'after');
const EPS = 1e-6;

/** Every coordinate in a path's `d` (M/L/H/V commands only), as x or y values. */
function pathPoints(d: string): { xs: number[]; ys: number[] } {
  const xs: number[] = [];
  const ys: number[] = [];
  const re = /([MLHV])([^MLHV]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d)) !== null) {
    const nums = (m[2] ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (m[1] === 'H') xs.push(...nums);
    else if (m[1] === 'V') ys.push(...nums);
    else for (let i = 0; i + 1 < nums.length; i += 2) {
      xs.push(nums[i] ?? 0);
      ys.push(nums[i + 1] ?? 0);
    }
  }
  return { xs, ys };
}

function expectInside(shapes: readonly SvgNode[], w: number, d: number): void {
  for (const s of shapes) {
    const a = s.attrs as Record<string, number | string>;
    if (s.tag === 'rect') {
      const x = Number(a.x);
      const y = Number(a.y);
      expect(x).toBeGreaterThanOrEqual(-w / 2 - EPS);
      expect(y).toBeGreaterThanOrEqual(-d / 2 - EPS);
      expect(x + Number(a.width)).toBeLessThanOrEqual(w / 2 + EPS);
      expect(y + Number(a.height)).toBeLessThanOrEqual(d / 2 + EPS);
    } else if (s.tag === 'path') {
      const { xs, ys } = pathPoints(String(a.d));
      for (const x of xs) expect(Math.abs(x)).toBeLessThanOrEqual(w / 2 + EPS);
      for (const y of ys) expect(Math.abs(y)).toBeLessThanOrEqual(d / 2 + EPS);
    } else {
      throw new Error(`unexpected shape ${s.tag}`);
    }
  }
}

const classesOf = (shapes: readonly SvgNode[]): string => shapes.map((s) => String(s.attrs.class)).join(' ');

describe('furniture plan symbols (FEAT-014)', () => {
  it.each(FURNITURE_KINDS)('%s symbol has detail and stays inside its default footprint', (kind) => {
    const e = CATALOG[kind];
    const shapes = renderFixtureSymbol(kind, e.defaultW, e.defaultD);
    expect(shapes.length).toBeGreaterThan(1);
    expect(shapes[0]?.attrs.class).toContain('fixture-body');
    expectInside(shapes, e.defaultW, e.defaultD);
  });

  it.each(FURNITURE_KINDS)('%s symbol stays inside its min and max footprints', (kind) => {
    const e = CATALOG[kind];
    expectInside(renderFixtureSymbol(kind, e.minW, e.minD), e.minW, e.minD);
    expectInside(renderFixtureSymbol(kind, e.maxW, e.maxD), e.maxW, e.maxD);
  });

  it('draws each kind with its recognizable parts', () => {
    const bed = renderFixtureSymbol('king-bed', 76, 80);
    expect(bed.filter((s) => String(s.attrs.class).includes('furniture-pillow'))).toHaveLength(2);
    expect(classesOf(bed)).toContain('furniture-headboard');
    // Pillows sit at the head (local -y, the back).
    for (const p of bed.filter((s) => String(s.attrs.class).includes('furniture-pillow'))) {
      expect(Number(p.attrs.y)).toBeLessThan(0);
    }
    const closet = classesOf(renderFixtureSymbol('closet-module', 36, 24));
    expect(closet).toContain('furniture-rod');
    expect(closet).toContain('furniture-shelf');
    expect(closet).toContain('furniture-hangers');
    const couch = renderFixtureSymbol('couch', 72, 34);
    expect(couch.filter((s) => String(s.attrs.class).includes('furniture-arm'))).toHaveLength(2);
    expect(classesOf(couch)).toContain('furniture-back');
    const mirror = renderFixtureSymbol('mirror', 30, 2);
    expect(classesOf(mirror)).toContain('furniture-glass');
    expect(classesOf(mirror)).toContain('furniture-glint');
  });

  it('symbols are deterministic', () => {
    for (const kind of FURNITURE_KINDS) {
      expect(renderFixtureSymbol(kind, 50, 30)).toEqual(renderFixtureSymbol(kind, 50, 30));
    }
  });
});

describe('keepClearToShow (FEAT-014)', () => {
  const windowZone = zones.find((z) => z.kind === 'window');
  if (windowZone === undefined) throw new Error('no window zone');
  const blocking: Issue[] = [{ kind: 'blocks-window', objectId: 'couch-1', zoneIds: [windowZone.id] }];

  it('shows every zone while dragging', () => {
    const v = keepClearToShow(zones, [], true);
    expect(v?.mode).toBe('drag');
    expect(v?.zones.map((z) => z.id)).toEqual(zones.map((z) => z.id));
    expect(v?.intrudedIds.size).toBe(0);
  });

  it('shows only blocked zones when not dragging, and nothing when none is blocked', () => {
    expect(keepClearToShow(zones, [], false)).toBeNull();
    const overlap: Issue[] = [{ kind: 'overlap', objectId: 'a', withIds: ['b'] }];
    expect(keepClearToShow(zones, overlap, false)).toBeNull();
    const v = keepClearToShow(zones, blocking, false);
    expect(v?.mode).toBe('issues');
    expect(v?.zones.map((z) => z.id)).toEqual([windowZone.id]);
    expect([...(v?.intrudedIds ?? [])]).toEqual([windowZone.id]);
  });

  it('marks intruded zones while dragging too', () => {
    const v = keepClearToShow(zones, blocking, true);
    expect(v?.zones).toHaveLength(zones.length);
    expect(v?.intrudedIds.has(windowZone.id)).toBe(true);
  });

  it('the Starter layout blocks no zone', () => {
    expect(keepClearToShow(zones, validate(starterLayout(plan), plan), false)).toBeNull();
  });
});

describe('renderPlan keep-clear layer (VAL-FURN-003)', () => {
  const byTestId = (root: SvgNode, id: string): SvgNode | undefined =>
    findAll(root, (n) => n.attrs['data-testid'] === id)[0];

  it('draws no zone layer by default', () => {
    expect(byTestId(renderPlan(plan, 'after', view, { grid: false }), 'plan-keep-clear')).toBeUndefined();
  });

  it('draws each zone hatched with its geometry in inches', () => {
    const kc = keepClearToShow(zones, [], true);
    if (kc === null) throw new Error('no zones');
    const root = renderPlan(plan, 'after', view, { grid: false, keepClear: kc });
    const layer = byTestId(root, 'plan-keep-clear');
    expect(layer?.attrs['data-mode']).toBe('drag');
    expect(findAll(root, (n) => n.tag === 'pattern' && n.attrs.id === KEEP_CLEAR_HATCH_ID)).toHaveLength(1);
    for (const z of zones) {
      const n = byTestId(root, z.id);
      expect(n, z.id).toBeDefined();
      expect(n?.attrs.fill).toBe(`url(#${KEEP_CLEAR_HATCH_ID})`);
      expect(n?.attrs['data-x']).toBe(z.rect.x);
      expect(n?.attrs['data-y']).toBe(z.rect.y);
      expect(n?.attrs['data-w']).toBe(z.rect.w);
      expect(n?.attrs['data-h']).toBe(z.rect.h);
      expect(n?.attrs['data-zone-kind']).toBe(z.kind);
    }
    expect(zones.some((z) => z.id === 'keep-clear-win-nw-north')).toBe(true);
    expect(zones.some((z) => z.id === 'keep-clear-barn-n-slide')).toBe(true);
  });

  it('flags the zone a couch in front of the north window intrudes on', () => {
    const w = zones.find((z) => z.id === 'keep-clear-win-nw-north');
    if (w === undefined) throw new Error('no window zone');
    const couch = createObject(starterLayout(plan), 'couch', w.rect.x + w.rect.w / 2, w.rect.y + 17);
    const layout = addObject(starterLayout(plan), couch);
    const kc = keepClearToShow(zones, validate(layout, plan), false);
    const root = renderPlan(plan, 'after', view, { grid: false, keepClear: kc ?? undefined });
    expect(byTestId(root, 'keep-clear-win-nw-north')?.attrs['data-intruded']).toBe('true');
    expect(byTestId(root, 'keep-clear-barn-n-slide')).toBeUndefined();
  });
});
