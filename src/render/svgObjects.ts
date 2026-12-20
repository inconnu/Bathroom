/**
 * Draws fixtures as simple plan symbols: a tub outline with a drain circle, a toilet tank and bowl, and a counter
 * with a sink oval. Each symbol is drawn in the fixture's local frame (centered on the origin, `w` along local x,
 * `d` along local y, front facing +y) and placed with `translate(cx cy) rotate(rot)`, so rotation never moves the
 * fixture's center.
 *
 * M1 draws the read-only Before fixtures and the After "Starter" fixtures; M2 reuses `renderFixtureSymbol` for
 * editable placed objects.
 */

import type { FixtureKind, FixtureSpec, Phase } from '../model/floorplan.ts';
import { fixtureRect } from '../model/floorplan.ts';
import { objectRect, type PlacedObject } from '../model/layout.ts';
import { h, num, type SvgNode } from './svgNode.ts';

/**
 * Proportions of the plan symbols, as fractions of the fixture's own size. These are drawing conventions, not
 * measurements, so they scale with whatever size the fixture has.
 */
export const SYMBOL = Object.freeze({
  /** Tub basin inset from the outer rim, as a fraction of the tub's depth. */
  tubRimInset: 0.12,
  /** Drain circle radius and its distance from the tub's west (local -x) end, as fractions of depth. */
  tubDrainRadius: 0.07,
  tubDrainFromEnd: 0.3,
  /** Toilet tank depth as a fraction of the toilet's total depth. */
  toiletTankDepth: 0.3,
  /** Sink oval radii as fractions of the counter's width and depth, capped by `sinkMaxRxOfDepth`. */
  sinkRx: 0.3,
  sinkRy: 0.3,
  sinkMaxRxOfDepth: 0.45,
});

export const KIND_LABELS: Readonly<Record<FixtureKind, string>> = Object.freeze({
  bathtub: 'Bathtub',
  toilet: 'Toilet',
  counter: 'Vanity counter',
});

function rect(cls: string, x: number, y: number, w: number, hgt: number, rx?: number): SvgNode {
  return h('rect', { class: cls, x, y, width: w, height: hgt, rx });
}

/** The symbol's shapes in the local frame of a `w` × `d` footprint. */
export function renderFixtureSymbol(kind: FixtureKind, w: number, d: number): SvgNode[] {
  const x0 = -w / 2;
  const y0 = -d / 2;
  switch (kind) {
    case 'bathtub': {
      const inset = d * SYMBOL.tubRimInset;
      const r = d * SYMBOL.tubDrainRadius;
      return [
        rect('fixture-body', x0, y0, w, d),
        rect('fixture-detail', x0 + inset, y0 + inset, w - 2 * inset, d - 2 * inset, inset * 2),
        h('circle', { class: 'fixture-detail', cx: x0 + d * SYMBOL.tubDrainFromEnd, cy: 0, r }),
      ];
    }
    case 'toilet': {
      const tank = d * SYMBOL.toiletTankDepth;
      const bowlRy = (d - tank) / 2;
      return [
        rect('fixture-body', x0, y0, w, tank),
        h('ellipse', { class: 'fixture-body', cx: 0, cy: y0 + tank + bowlRy, rx: w / 2, ry: bowlRy }),
        h('ellipse', {
          class: 'fixture-detail',
          cx: 0,
          cy: y0 + tank + bowlRy * 1.1,
          rx: (w / 2) * 0.65,
          ry: bowlRy * 0.65,
        }),
      ];
    }
    case 'counter': {
      const rx = Math.min(w * SYMBOL.sinkRx, d * SYMBOL.sinkMaxRxOfDepth);
      return [
        rect('fixture-body', x0, y0, w, d),
        h('ellipse', { class: 'fixture-detail', cx: 0, cy: 0, rx, ry: d * SYMBOL.sinkRy }),
      ];
    }
  }
}

/** One fixture as a group carrying its geometry (inches, degrees) in `data-*` hooks. */
export function renderFixture(f: FixtureSpec, phase: Phase): SvgNode {
  const r = fixtureRect(f);
  return h(
    'g',
    {
      'data-testid': `fixture-${f.id}`,
      class: `fixture fixture--${f.kind} fixture--${phase}`,
      'data-kind': f.kind,
      'data-readonly': 'true',
      'data-cx': num(f.cx),
      'data-cy': num(f.cy),
      'data-w': num(f.w),
      'data-d': num(f.d),
      'data-rot': f.rot,
      'data-x': num(r.x),
      'data-y': num(r.y),
      'aria-label': KIND_LABELS[f.kind],
      transform: `translate(${num(f.cx)} ${num(f.cy)})${f.rot === 0 ? '' : ` rotate(${f.rot})`}`,
    },
    [h('title', {}, [], KIND_LABELS[f.kind]), ...renderFixtureSymbol(f.kind, f.w, f.d)],
  );
}

export function renderFixtures(fixtures: readonly FixtureSpec[], phase: Phase): SvgNode {
  return h(
    'g',
    { class: 'plan-fixtures', 'data-testid': 'plan-fixtures' },
    fixtures.map((f) => renderFixture(f, phase)),
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Editable placed objects (M2)
// ---------------------------------------------------------------------------------------------------------------

/** Marks elements that must not start a viewport pan (mirrors `NO_PAN_ATTR` in ui/viewportInput.ts). */
const NO_PAN = 'data-no-pan';

export interface ObjectRenderState {
  /** Id of the selected object, if any. */
  readonly selectedId?: string | null;
}

function placement(cx: number, cy: number, rot: number): string {
  return `translate(${num(cx)} ${num(cy)})${rot === 0 ? '' : ` rotate(${rot})`}`;
}

/**
 * One editable object as an `obj-<id>` group: focusable, excluded from panning, carrying its geometry (inches,
 * degrees) and selection in `data-*` hooks. Besides the symbol it holds a transparent hit area over the whole
 * footprint and an outline shown when selected or focused. Resize handles (FEAT-008) are appended for the selected
 * object by `renderPlacedObjects`.
 */
export function renderPlacedObject(obj: PlacedObject, state: ObjectRenderState = {}): SvgNode {
  const r = objectRect(obj);
  const selected = state.selectedId === obj.id;
  const label = KIND_LABELS[obj.kind];
  const x0 = -obj.w / 2;
  const y0 = -obj.d / 2;
  return h(
    'g',
    {
      'data-testid': `obj-${obj.id}`,
      class: `fixture obj fixture--${obj.kind}${selected ? ' is-selected' : ''}`,
      [NO_PAN]: 'true',
      'data-id': obj.id,
      'data-kind': obj.kind,
      'data-cx': num(obj.cx),
      'data-cy': num(obj.cy),
      'data-w': num(obj.w),
      'data-d': num(obj.d),
      'data-rot': obj.rot,
      'data-x': num(r.x),
      'data-y': num(r.y),
      'data-selected': String(selected),
      tabindex: 0,
      role: 'button',
      'aria-pressed': String(selected),
      'aria-label': `${label} (${obj.id})`,
      transform: placement(obj.cx, obj.cy, obj.rot),
    },
    [
      h('title', {}, [], label),
      h('rect', { class: 'obj-hit', x: x0, y: y0, width: obj.w, height: obj.d }),
      ...renderFixtureSymbol(obj.kind, obj.w, obj.d),
      h('rect', { class: 'obj-outline', x: x0, y: y0, width: obj.w, height: obj.d }),
    ],
  );
}

/** The editable objects layer (`plan-objects`), in layout order (which is also the Tab order). */
export function renderPlacedObjects(objects: readonly PlacedObject[], state: ObjectRenderState = {}): SvgNode {
  return h(
    'g',
    { class: 'plan-objects', 'data-testid': 'plan-objects' },
    objects.map((o) => renderPlacedObject(o, state)),
  );
}
