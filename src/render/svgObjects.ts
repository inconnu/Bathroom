/**
 * Draws fixtures as simple plan symbols: a tub outline with a drain circle, a toilet tank and bowl, and a counter
 * with a sink oval. Each symbol is drawn in the fixture's local frame (centered on the origin, `w` along local x,
 * `d` along local y, front facing +y) and placed with `translate(cx cy) rotate(rot)`, so rotation never moves the
 * fixture's center.
 *
 * M1 draws the read-only Before fixtures and the After "Starter" fixtures; M2 reuses `renderFixtureSymbol` for
 * editable placed objects.
 */

import { CATALOG, type ObjectKind } from '../model/catalog.ts';
import type { FixtureSpec, Phase } from '../model/floorplan.ts';
import { fixtureRect } from '../model/floorplan.ts';
import { RESIZE_HANDLES, type ResizeHandle } from '../model/drag.ts';
import { rectBottom, rectRight } from '../model/geometry.ts';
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

/** Display label per object kind (the catalog's labels). */
export const KIND_LABELS: Readonly<Record<ObjectKind, string>> = Object.freeze(
  Object.fromEntries(Object.values(CATALOG).map((e) => [e.kind, e.label])) as Record<ObjectKind, string>,
);

function rect(cls: string, x: number, y: number, w: number, hgt: number, rx?: number): SvgNode {
  return h('rect', { class: cls, x, y, width: w, height: hgt, rx });
}

/** The symbol's shapes in the local frame of a `w` × `d` footprint. */
export function renderFixtureSymbol(kind: ObjectKind, w: number, d: number): SvgNode[] {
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
    default:
      // Furniture (M4): a plain footprint until FEAT-014 adds dedicated symbols.
      return [rect('fixture-body', x0, y0, w, d)];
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
  /** Ids of objects with at least one soft issue (`issueObjectIds(validate(...))`); they get `data-issue="true"`. */
  readonly issueIds?: ReadonlySet<string>;
}

function placement(cx: number, cy: number, rot: number): string {
  return `translate(${num(cx)} ${num(cy)})${rot === 0 ? '' : ` rotate(${rot})`}`;
}

/**
 * One editable object as an `obj-<id>` group: focusable, excluded from panning, carrying its geometry (inches,
 * degrees) and selection in `data-*` hooks. Besides the symbol it holds a transparent hit area over the whole
 * footprint and an outline shown when selected or focused. The selected object's resize handles are drawn
 * separately, on top of the plan, by `renderResizeHandles`.
 */
export function renderPlacedObject(obj: PlacedObject, state: ObjectRenderState = {}): SvgNode {
  const r = objectRect(obj);
  const selected = state.selectedId === obj.id;
  const flagged = state.issueIds?.has(obj.id) === true;
  const label = KIND_LABELS[obj.kind];
  const x0 = -obj.w / 2;
  const y0 = -obj.d / 2;
  return h(
    'g',
    {
      'data-testid': `obj-${obj.id}`,
      class: `fixture obj fixture--${obj.kind}${selected ? ' is-selected' : ''}${flagged ? ' has-issue' : ''}`,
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
      'data-issue': flagged ? 'true' : undefined,
      tabindex: 0,
      role: 'button',
      'aria-pressed': String(selected),
      'aria-label': `${label} (${obj.id})${flagged ? ', has issues' : ''}`,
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

const HANDLE_LABELS: Readonly<Record<ResizeHandle, string>> = {
  n: 'north side',
  s: 'south side',
  e: 'east side',
  w: 'west side',
  ne: 'north-east corner',
  nw: 'north-west corner',
  se: 'south-east corner',
  sw: 'south-west corner',
};

/**
 * The eight resize handles (`handle-<n|s|e|w|ne|nw|se|sw>`) of the selected object, as squares of side `size`
 * (inches; the caller converts a constant on-screen size) centered on the sides and corners of its drawn footprint.
 * They are named by compass direction in the plan frame, whatever the object's rotation. Each carries the object id
 * and its handle name, and is excluded from panning.
 */
export function renderResizeHandles(obj: PlacedObject, size: number): SvgNode {
  const r = objectRect(obj);
  const xs = { w: r.x, c: r.x + r.w / 2, e: rectRight(r) };
  const ys = { n: r.y, c: r.y + r.h / 2, s: rectBottom(r) };
  return h(
    'g',
    { class: 'resize-handles', 'data-testid': 'resize-handles', 'data-id': obj.id, [NO_PAN]: 'true' },
    RESIZE_HANDLES.map((handle) => {
      const x = handle.includes('e') ? xs.e : handle.includes('w') ? xs.w : xs.c;
      const y = handle.includes('n') ? ys.n : handle.includes('s') ? ys.s : ys.c;
      return h(
        'rect',
        {
          class: `resize-handle resize-handle--${handle}`,
          'data-testid': `handle-${handle}`,
          'data-handle': handle,
          'data-id': obj.id,
          [NO_PAN]: 'true',
          x: num(x - size / 2),
          y: num(y - size / 2),
          width: num(size),
          height: num(size),
        },
        [h('title', {}, [], `Resize from the ${HANDLE_LABELS[handle]}`)],
      );
    }),
  );
}
