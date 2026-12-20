import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFloorPlan, openingsFor, type Phase } from '../../src/model/floorplan.ts';
import { findAll, textOf, type SvgNode } from '../../src/render/svgNode.ts';
import { renderPlan } from '../../src/render/svgPlan.ts';
import type { ViewState } from '../../src/render/viewport.ts';

const plan = buildFloorPlan();
const view: ViewState = { scale: 1.5, tx: 20, ty: 30 };

const render = (phase: Phase, grid = true): SvgNode => renderPlan(plan, phase, view, { grid });
const byTestId = (root: SvgNode, id: string): SvgNode | undefined =>
  findAll(root, (n) => n.attrs['data-testid'] === id)[0];
const testIds = (root: SvgNode, prefix: string): string[] =>
  findAll(root, (n) => String(n.attrs['data-testid'] ?? '').startsWith(prefix)).map((n) =>
    String(n.attrs['data-testid']),
  );
const mustText = (root: SvgNode, id: string): string => {
  const n = byTestId(root, id);
  if (n === undefined) throw new Error(`missing ${id}`);
  return textOf(n);
};

describe('renderPlan root', () => {
  it('is the plan-svg with phase, zoom and transform hooks', () => {
    const svg = render('after');
    expect(svg.tag).toBe('svg');
    expect(svg.attrs['data-testid']).toBe('plan-svg');
    expect(svg.attrs['data-phase']).toBe('after');
    expect(svg.attrs['data-zoom']).toBe(150);
    expect(svg.attrs['data-scale']).toBe(1.5);
    expect(byTestId(svg, 'plan-content')?.attrs.transform).toBe('matrix(1.5 0 0 1.5 20 30)');
    expect(byTestId(svg, 'north-arrow')).toBeDefined();
  });

  it('is a pure function of its inputs', () => {
    expect(JSON.stringify(render('before'))).toBe(JSON.stringify(render('before')));
  });

  it('toggles the grid', () => {
    expect(byTestId(render('after', true), 'plan-grid')).toBeDefined();
    expect(byTestId(render('after', false), 'plan-grid')).toBeUndefined();
    expect(render('after', false).attrs['data-grid']).toBe('off');
  });
});

describe('rooms and dimension callouts (VAL-PLAN-001)', () => {
  it('labels the main rooms in After', () => {
    const svg = render('after');
    for (const id of ['nw-bedroom', 'sw-bedroom', 'hallway', 'bathroom']) {
      expect(byTestId(svg, `room-${id}`), id).toBeDefined();
    }
    expect(mustText(svg, 'room-nw-bedroom')).toBe('Bedroom, Upper NW');
  });

  it('shows the measured dimensions', () => {
    const svg = render('after');
    expect(mustText(svg, 'dim-nw-bedroom-depth')).toBe(`12'4"`);
    expect(mustText(svg, 'dim-nw-bedroom-width')).toBe(`11'5"`);
    expect(mustText(svg, 'dim-sw-bedroom-depth')).toBe(`13'3"`);
    expect(mustText(svg, 'dim-sw-bedroom-width')).toBe(`11'5"`);
    expect(mustText(svg, 'dim-hallway-depth')).toBe(`10'4"`);
    expect(mustText(svg, 'dim-hallway-width')).toBe(`3'2"`);
    expect(mustText(svg, 'dim-bathroom-depth')).toBe(`10'4"`);
    expect(mustText(svg, 'dim-bathroom-width')).toBe(`7'11"`);
  });

  it('dimensions the original bathroom in Before', () => {
    const svg = render('before');
    expect(mustText(svg, 'dim-bathroom-depth')).toBe(`5'0"`);
    expect(mustText(svg, 'dim-bathroom-width')).toBe(`7'11"`);
    expect(byTestId(svg, 'room-closet-n')).toBeDefined();
  });
});

describe('walls and openings (VAL-PLAN-003)', () => {
  it('draws every wall of the phase with geometry hooks; the stack wall is immutable', () => {
    const svg = render('after');
    const stack = byTestId(svg, 'wall-stack');
    expect(stack?.attrs).toMatchObject({ 'data-immutable': 'true', 'data-x': 0, 'data-y': 180, 'data-w': 48, 'data-h': 4 });
    expect(String(stack?.attrs.class)).toContain('wall--stack-highlight');
    expect(String(byTestId(svg, 'wall-hall-west')?.attrs.class)).toContain('wall--green');
    expect(byTestId(svg, 'wall-closet-n-div')).toBeUndefined();
    expect(byTestId(render('before'), 'wall-closet-n-div')).toBeDefined();
    expect(String(byTestId(render('before'), 'wall-stack')?.attrs.class)).not.toContain('highlight');
  });

  it.each(['before', 'after'] as const)('draws one opening-* per %s opening', (phase) => {
    const svg = render(phase);
    const expected = openingsFor(phase, plan).map((o) => `opening-${o.id}`).sort();
    expect(testIds(svg, 'opening-').sort()).toEqual(expected);
    for (const id of ['win-nw-north', 'win-nw-west', 'win-bath-west', 'win-sw-west', 'win-sw-south', 'door-nw', 'door-sw', 'stair']) {
      expect(byTestId(svg, `opening-${id}`), id).toBeDefined();
    }
  });

  it('draws door swings as a leaf plus a quarter arc of the door width', () => {
    const door = byTestId(render('after'), 'opening-door-nw');
    if (door === undefined) throw new Error('missing door');
    const arc = findAll(door, (n) => n.attrs.class === 'door-swing')[0];
    // Hinged at the east end (x 135) on the north face of bed-n (y 148), swinging north into the NW bedroom.
    expect(arc?.attrs.d).toBe('M135 112A36 36 0 0 0 99 148');
    const leaf = findAll(door, (n) => n.attrs.class === 'door-leaf')[0];
    expect(leaf?.attrs.d).toBe('M135 148L135 112');
  });

  it('draws barn doors with a track on the bedroom side only in After', () => {
    const after = render('after');
    expect(byTestId(after, 'opening-barn-n')).toBeDefined();
    expect(byTestId(after, 'opening-barn-s')).toBeDefined();
    expect(testIds(render('before'), 'opening-barn')).toEqual([]);
    const n = byTestId(after, 'opening-barn-n');
    if (n === undefined) throw new Error('missing barn-n');
    const track = findAll(n, (x) => x.attrs.class === 'barn-track')[0];
    // North barn door: track hangs north of bed-n (y < 148), from x 12 to x 88.
    expect(track?.attrs.d).toMatch(/^M12 (\d+(\.\d+)?)H88$/);
    const y = Number(/^M12 ([\d.]+)H88$/.exec(String(track?.attrs.d))?.[1]);
    expect(y).toBeLessThan(148);
  });
});

describe('no magic dimensions in render/ui (VAL-PLAN-002 support)', () => {
  it('does not import measurement constants by value or hard-code room sizes', () => {
    const dirs = ['src/render', 'src/ui'];
    const banned = /\b(137|148|124|159|95|38|60|439)\b/;
    for (const dir of dirs) {
      for (const f of readdirSync(dir)) {
        const src = readFileSync(join(dir, f), 'utf8');
        expect(banned.test(src), `${dir}/${f}`).toBe(false);
      }
    }
  });
});
