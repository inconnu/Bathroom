/**
 * Draws the fixed building geometry as an SVG node tree: rooms (with labels), the optional grid, walls, openings
 * (windows, hinged doors with swings, barn doors with tracks, the stair), dimension callouts and a north arrow.
 *
 * `renderPlan` is a pure function of `(plan, phase, view, options)` (architecture invariant 5). Geometry is drawn in
 * model inches inside one transformed group; on-screen annotation sizes come from `viewport.ts` so that text and
 * symbols keep a constant screen size while zooming.
 */

import {
  fixturesFor,
  GREEN_WALL_ID,
  isHorizontal,
  openingRect,
  openingsFor,
  roomsFor,
  stairRunRect,
  wallsFor,
  type Direction,
  type FixtureSpec,
  type FloorPlan,
  type KeepClearZone,
  type Opening,
  type Phase,
  type Room,
  type Wall,
} from '../model/floorplan.ts';
import { rectBottom, rectRight, regionOutline, type Point, type Rect } from '../model/geometry.ts';
import { formatFtIn, INCHES_PER_FOOT } from '../model/units.ts';
import type { PlacedObject } from '../model/layout.ts';
import type { Issue } from '../model/rules.ts';
import { renderFixtures, renderPlacedObjects, renderResizeHandles } from './svgObjects.ts';
import { h, num, type SvgNode } from './svgNode.ts';
import {
  ANNOTATION_PX,
  pxToInches,
  showMinorGrid,
  viewTransform,
  zoomPercent,
  type ViewState,
} from './viewport.ts';

export interface PlanRenderOptions {
  /** Draw the 6" / 1 ft grid. */
  readonly grid: boolean;
  /**
   * Fixtures to draw. Defaults to the phase's plan fixtures: the read-only Before fixtures or the After "Starter"
   * preset (M2 passes the editable layout's objects instead).
   */
  readonly fixtures?: readonly FixtureSpec[];
  /**
   * Editable placed objects (the After layout), drawn as `obj-<id>` above the walls. Pass `fixtures: []` with them
   * so the Starter fixtures are not drawn twice.
   */
  readonly objects?: readonly PlacedObject[];
  /** Id of the selected placed object. */
  readonly selectedId?: string | null;
  /** Ids of placed objects flagged by soft issues (drawn with `data-issue="true"`). */
  readonly issueIds?: ReadonlySet<string>;
  /** Keep-clear zones to draw hatched (M4), usually from `keepClearToShow`. Omitted or empty: no zone layer. */
  readonly keepClear?: KeepClearView;
}

/** Which keep-clear zones are drawn, and why. */
export interface KeepClearView {
  readonly zones: readonly KeepClearZone[];
  /** Ids of zones an object currently intrudes on (drawn stronger, `data-intruded="true"`). */
  readonly intrudedIds: ReadonlySet<string>;
  /** `drag`: every zone, shown while an object is dragged; `issues`: only the zones some object blocks. */
  readonly mode: 'drag' | 'issues';
}

/**
 * The keep-clear zones to draw: all of them while an object is being dragged (move or resize), otherwise only the
 * zones a `blocks-window` / `blocks-barn-door` issue names. Null when there is nothing to draw.
 */
export function keepClearToShow(
  zones: readonly KeepClearZone[],
  issues: readonly Issue[],
  dragging: boolean,
): KeepClearView | null {
  const intrudedIds = new Set<string>();
  for (const i of issues) {
    if (i.kind === 'blocks-window' || i.kind === 'blocks-barn-door') for (const z of i.zoneIds) intrudedIds.add(z);
  }
  const shown = dragging ? zones : zones.filter((z) => intrudedIds.has(z.id));
  if (shown.length === 0) return null;
  return { zones: shown, intrudedIds, mode: dragging ? 'drag' : 'issues' };
}

/** Id of the hatch pattern used by keep-clear zones (one plan per document). */
export const KEEP_CLEAR_HATCH_ID = 'keep-clear-hatch';

/** Grid spacings: 1 ft major lines and 6" minor lines (unit definitions, not measurements). */
export const GRID_MAJOR = INCHES_PER_FOOT;
export const GRID_MINOR = INCHES_PER_FOOT / 2;

/** Number of tread divisions drawn in the stair run (a drawing convention, not a measurement). */
export const STAIR_TREAD_DIVISIONS = 7;

type WidthSide = 'top' | 'bottom';
type DepthSide = 'left' | 'right';

/**
 * Rooms that get dimension callouts, and which edge each callout runs along (chosen to stay clear of door swings).
 * Width is the room's W-E size, depth its N-S size.
 */
export interface DimPlacement {
  readonly width: WidthSide;
  readonly depth: DepthSide;
  /** Where the depth text sits along its line, as a fraction from the north end (default 0.5). */
  readonly depthTextAt?: number;
}

export const DIMENSIONED_ROOMS: Readonly<Record<string, DimPlacement>> = Object.freeze({
  'nw-bedroom': { width: 'top', depth: 'left' },
  'sw-bedroom': { width: 'bottom', depth: 'left' },
  // The hallway label runs vertically through the middle, so its depth text sits near the north end.
  hallway: { width: 'bottom', depth: 'right', depthTextAt: 0.15 },
  bathroom: { width: 'bottom', depth: 'right' },
});

/** Rough average glyph width as a fraction of the font size, used to decide whether a label fits. */
const GLYPH_WIDTH_RATIO = 0.6;

interface Ctx {
  readonly view: ViewState;
  /** Converts an on-screen pixel size to inches at the current zoom. */
  readonly px: (n: number) => number;
}

/** Renders the whole plan as an `<svg>` node. */
export function renderPlan(plan: FloorPlan, phase: Phase, view: ViewState, options: PlanRenderOptions): SvgNode {
  const ctx: Ctx = { view, px: (n) => pxToInches(view, n) };
  const walls = wallsFor(phase, plan);
  const rooms = roomsFor(phase, plan);
  const openings = openingsFor(phase, plan);

  const layers: SvgNode[] = [];
  if (options.grid) layers.push(renderGrid(plan.bounds, view));
  layers.push(h('g', { class: 'plan-rooms' }, rooms.map((r) => renderRoom(r, ctx))));
  layers.push(renderFixtures(options.fixtures ?? fixturesFor(phase, plan), phase));
  layers.push(h('g', { class: 'plan-walls' }, walls.map((w) => renderWall(w, phase))));
  layers.push(h('g', { class: 'plan-openings' }, openings.map((o) => renderOpening(o, plan, walls, ctx))));
  if (options.keepClear !== undefined && options.keepClear.zones.length > 0) {
    layers.push(renderKeepClear(options.keepClear, ctx));
  }
  if (options.objects !== undefined) {
    const objectState = { selectedId: options.selectedId ?? null, issueIds: options.issueIds };
    layers.push(renderPlacedObjects(options.objects, objectState));
  }
  layers.push(h('g', { class: 'plan-dims' }, rooms.flatMap((r) => renderRoomDims(r, ctx))));
  layers.push(renderNorthArrow(plan.bounds, ctx));
  // Resize handles go on top of everything so dimension labels never cover them.
  const selected = options.objects?.find((o) => o.id === options.selectedId);
  if (selected !== undefined) layers.push(renderResizeHandles(selected, ctx.px(ANNOTATION_PX.resizeHandle)));

  return h(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      class: 'plan-svg',
      role: 'img',
      'aria-label': `Floor plan, ${phase === 'before' ? 'Before' : 'After'} layout`,
      'data-testid': 'plan-svg',
      'data-phase': phase,
      'data-zoom': zoomPercent(view),
      'data-scale': num(view.scale),
      'data-tx': num(view.tx),
      'data-ty': num(view.ty),
      'data-grid': options.grid ? 'on' : 'off',
      // Chrome makes the overflowing root a keyboard-focusable scroller; keep it out of the Tab order so Tab goes
      // straight to the placed objects.
      tabindex: -1,
    },
    [h('g', { 'data-testid': 'plan-content', class: 'plan-content', transform: viewTransform(view) }, layers)],
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Keep-clear zones (M4)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Hatched keep-clear zones (`keep-clear-<opening>…` test ids, the zone ids themselves). The hatch spacing and line
 * width are constant on screen. The layer never takes pointer events, so it can't get in the way of a drag.
 */
function renderKeepClear(view: KeepClearView, ctx: Ctx): SvgNode {
  const step = ctx.px(ANNOTATION_PX.hatchSpacing);
  const pattern = h(
    'pattern',
    {
      id: KEEP_CLEAR_HATCH_ID,
      patternUnits: 'userSpaceOnUse',
      width: num(step),
      height: num(step),
      patternTransform: 'rotate(45)',
    },
    [h('path', { class: 'keep-clear-hatch-line', d: `M0 0V${num(step)}`, 'stroke-width': num(ctx.px(ANNOTATION_PX.hatchLine)) })],
  );
  return h(
    'g',
    { class: 'plan-keep-clear', 'data-testid': 'plan-keep-clear', 'data-mode': view.mode, 'aria-hidden': 'true' },
    [
      h('defs', {}, [pattern]),
      ...view.zones.map((z) => {
        const intruded = view.intrudedIds.has(z.id);
        return h(
          'rect',
          {
            class: `keep-clear keep-clear--${z.kind}${intruded ? ' is-intruded' : ''}`,
            'data-testid': z.id,
            'data-zone-kind': z.kind,
            'data-part': z.part,
            'data-opening': z.openingId,
            'data-intruded': String(intruded),
            'data-x': num(z.rect.x),
            'data-y': num(z.rect.y),
            'data-w': num(z.rect.w),
            'data-h': num(z.rect.h),
            x: num(z.rect.x),
            y: num(z.rect.y),
            width: num(z.rect.w),
            height: num(z.rect.h),
            fill: `url(#${KEEP_CLEAR_HATCH_ID})`,
          },
          [h('title', {}, [], z.kind === 'window' ? 'Keep clear: window' : 'Keep clear: barn door')],
        );
      }),
    ],
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Grid
// ---------------------------------------------------------------------------------------------------------------

function renderGrid(bounds: Rect, view: ViewState): SvgNode {
  const x0 = Math.floor(bounds.x / GRID_MAJOR) * GRID_MAJOR;
  const y0 = Math.floor(bounds.y / GRID_MAJOR) * GRID_MAJOR;
  const x1 = Math.ceil(rectRight(bounds) / GRID_MAJOR) * GRID_MAJOR;
  const y1 = Math.ceil(rectBottom(bounds) / GRID_MAJOR) * GRID_MAJOR;
  const major: string[] = [];
  const minor: string[] = [];
  const withMinor = showMinorGrid(view, GRID_MINOR);
  for (let x = x0; x <= x1; x += GRID_MINOR) {
    const isMajor = x % GRID_MAJOR === 0;
    if (isMajor || withMinor) (isMajor ? major : minor).push(`M${x} ${y0}V${y1}`);
  }
  for (let y = y0; y <= y1; y += GRID_MINOR) {
    const isMajor = y % GRID_MAJOR === 0;
    if (isMajor || withMinor) (isMajor ? major : minor).push(`M${x0} ${y}H${x1}`);
  }
  const children: SvgNode[] = [];
  if (minor.length > 0) children.push(h('path', { class: 'grid-minor', d: minor.join('') }));
  children.push(h('path', { class: 'grid-major', d: major.join('') }));
  return h('g', { 'data-testid': 'plan-grid', class: 'plan-grid', 'data-minor': withMinor }, children);
}

// ---------------------------------------------------------------------------------------------------------------
// Rooms and labels
// ---------------------------------------------------------------------------------------------------------------

function ringPath(points: readonly Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${num(p.x)} ${num(p.y)}`).join('') + 'Z';
}

function renderRoom(room: Room, ctx: Ctx): SvgNode {
  const { outer, holes } = regionOutline(room);
  const r = room.rect;
  const font = ctx.px(ANNOTATION_PX.roomLabelFont);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  // Turn the label sideways when it does not fit across a tall, narrow room (e.g. the hallway).
  const textW = room.label.length * font * GLYPH_WIDTH_RATIO;
  const vertical = textW > r.w && r.h > r.w;
  return h(
    'g',
    {
      'data-testid': `room-${room.id}`,
      class: `room room--${room.id}`,
      'data-label': room.label,
      'data-x': r.x,
      'data-y': r.y,
      'data-w': r.w,
      'data-h': r.h,
    },
    [
      h('path', { class: 'room-fill', d: [outer, ...holes].map(ringPath).join(''), 'fill-rule': 'evenodd' }),
      h(
        'text',
        {
          class: 'plan-text room-label',
          x: cx,
          y: cy,
          'font-size': font,
          'stroke-width': ctx.px(ANNOTATION_PX.textHalo),
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          transform: vertical ? `rotate(-90 ${num(cx)} ${num(cy)})` : undefined,
        },
        [],
        room.label,
      ),
    ],
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Dimension callouts
// ---------------------------------------------------------------------------------------------------------------

function renderRoomDims(room: Room, ctx: Ctx): SvgNode[] {
  const placement = DIMENSIONED_ROOMS[room.id];
  if (placement === undefined) return [];
  const r = room.rect;
  const inset = ctx.px(ANNOTATION_PX.dimInset);
  const y = placement.width === 'top' ? r.y + inset : rectBottom(r) - inset;
  const x = placement.depth === 'left' ? r.x + inset : rectRight(r) - inset;
  return [
    renderDim(`dim-${room.id}-width`, { x: r.x, y }, { x: rectRight(r), y }, placement.width === 'top' ? 1 : -1, ctx),
    renderDim(
      `dim-${room.id}-depth`,
      { x, y: r.y },
      { x, y: rectBottom(r) },
      placement.depth === 'left' ? 1 : -1,
      ctx,
      placement.depthTextAt,
    ),
  ];
}

/**
 * A dimension line from `a` to `b` (axis-aligned) with 45° end ticks and its length in ft-in. `textSide` is +1 to
 * put the text on the +y / +x side of the line, -1 for the other side; `textAt` is the text's position along the
 * line as a fraction from `a`.
 */
function renderDim(testId: string, a: Point, b: Point, textSide: 1 | -1, ctx: Ctx, textAt = 0.5): SvgNode {
  const horizontal = a.y === b.y;
  const length = horizontal ? Math.abs(b.x - a.x) : Math.abs(b.y - a.y);
  const tick = ctx.px(ANNOTATION_PX.dimTick);
  const font = ctx.px(ANNOTATION_PX.dimFont);
  const offset = textSide * (ctx.px(ANNOTATION_PX.dimTextGap) + font / 2);
  const tickPath = (p: Point): string =>
    `M${num(p.x - tick)} ${num(p.y + tick)}L${num(p.x + tick)} ${num(p.y - tick)}`;
  const mid = { x: a.x + (b.x - a.x) * textAt, y: a.y + (b.y - a.y) * textAt };
  const t = horizontal ? { x: mid.x, y: mid.y + offset } : { x: mid.x + offset, y: mid.y };
  return h('g', { 'data-testid': testId, class: 'dim', 'data-inches': num(length) }, [
    h('path', {
      class: 'dim-line',
      d: `M${num(a.x)} ${num(a.y)}L${num(b.x)} ${num(b.y)}${tickPath(a)}${tickPath(b)}`,
    }),
    h(
      'text',
      {
        class: 'plan-text dim-text',
        x: t.x,
        y: t.y,
        'font-size': font,
        'stroke-width': ctx.px(ANNOTATION_PX.textHalo),
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        transform: horizontal ? undefined : `rotate(-90 ${num(t.x)} ${num(t.y)})`,
      },
      [],
      formatFtIn(length),
    ),
  ]);
}

// ---------------------------------------------------------------------------------------------------------------
// Walls
// ---------------------------------------------------------------------------------------------------------------

function wallClass(wall: Wall, phase: Phase): string {
  const classes = ['wall', `wall--${wall.kind}`];
  if (phase === 'after' && wall.immutable) classes.push('wall--stack-highlight');
  if (phase === 'after' && (wall.id === GREEN_WALL_ID || wall.kind === 'new')) classes.push('wall--green');
  return classes.join(' ');
}

function renderWall(wall: Wall, phase: Phase): SvgNode {
  const r = wall.rect;
  return h('rect', {
    'data-testid': `wall-${wall.id}`,
    class: wallClass(wall, phase),
    'data-kind': wall.kind,
    'data-immutable': wall.immutable ? 'true' : undefined,
    'data-x': r.x,
    'data-y': r.y,
    'data-w': r.w,
    'data-h': r.h,
    x: r.x,
    y: r.y,
    width: r.w,
    height: r.h,
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Openings
// ---------------------------------------------------------------------------------------------------------------

function rectNode(cls: string, r: Rect): SvgNode {
  return h('rect', { class: cls, x: r.x, y: r.y, width: r.w, height: r.h });
}

function renderOpening(o: Opening, plan: FloorPlan, walls: readonly Wall[], ctx: Ctx): SvgNode {
  const host = walls.find((w) => w.id === o.wallId);
  if (host === undefined) throw new Error(`opening ${o.id} has no wall ${o.wallId} in this phase`);
  const gap = openingRect(o, walls);
  let children: SvgNode[];
  switch (o.kind) {
    case 'window':
      children = renderWindow(gap, isHorizontal(host));
      break;
    case 'door':
      children = renderDoor(o, host, gap);
      break;
    case 'barn-door':
      children = renderBarnDoor(o, host, gap, ctx);
      break;
    case 'stair':
      children = renderStair(gap, stairRunRect(plan), ctx);
      break;
  }
  return h(
    'g',
    {
      'data-testid': `opening-${o.id}`,
      class: `opening opening--${o.kind}`,
      'data-kind': o.kind,
      'data-wall': o.wallId,
      'data-along': o.along,
      'data-width': o.width,
    },
    children,
  );
}

function renderWindow(gap: Rect, horizontal: boolean): SvgNode[] {
  // A glazing line along the middle of the wall.
  const d = horizontal
    ? `M${num(gap.x)} ${num(gap.y + gap.h / 2)}H${num(rectRight(gap))}`
    : `M${num(gap.x + gap.w / 2)} ${num(gap.y)}V${num(rectBottom(gap))}`;
  return [rectNode('window-frame', gap), h('path', { class: 'window-glass', d })];
}

/** The wall face on side `dir` and the unit normal pointing away from the wall on that side. */
function face(host: Rect, dir: Direction): { at: number; sign: 1 | -1 } {
  switch (dir) {
    case 'n':
      return { at: host.y, sign: -1 };
    case 's':
      return { at: rectBottom(host), sign: 1 };
    case 'w':
      return { at: host.x, sign: -1 };
    case 'e':
      return { at: rectRight(host), sign: 1 };
  }
}

function renderDoor(o: Opening, host: Wall, gap: Rect): SvgNode[] {
  const nodes: SvgNode[] = [rectNode('opening-gap', gap)];
  if (o.swing === undefined) return nodes;
  const horizontal = isHorizontal(host);
  const { at, sign } = face(host.rect, o.swing.into);
  const start = o.along;
  const end = o.along + o.width;
  const hingeAlong = o.swing.hinge === 'start' ? start : end;
  const otherAlong = o.swing.hinge === 'start' ? end : start;
  // Points as (along, across) mapped to (x, y) for the wall's orientation.
  const pt = (along: number, across: number): Point => (horizontal ? { x: along, y: across } : { x: across, y: along });
  const hinge = pt(hingeAlong, at);
  const leafEnd = pt(hingeAlong, at + sign * o.width);
  const jamb = pt(otherAlong, at);
  const cross = (leafEnd.x - hinge.x) * (jamb.y - hinge.y) - (leafEnd.y - hinge.y) * (jamb.x - hinge.x);
  const sweep = cross > 0 ? 1 : 0;
  return [
    ...nodes,
    h('path', { class: 'door-leaf', d: `M${num(hinge.x)} ${num(hinge.y)}L${num(leafEnd.x)} ${num(leafEnd.y)}` }),
    h('path', {
      class: 'door-swing',
      d: `M${num(leafEnd.x)} ${num(leafEnd.y)}A${num(o.width)} ${num(o.width)} 0 0 ${sweep} ${num(jamb.x)} ${num(jamb.y)}`,
    }),
  ];
}

function renderBarnDoor(o: Opening, host: Wall, gap: Rect, ctx: Ctx): SvgNode[] {
  const nodes: SvgNode[] = [rectNode('opening-gap', gap)];
  const slide = o.slide;
  if (slide === undefined || !isHorizontal(host)) return nodes;
  const { at, sign } = face(host.rect, slide.side);
  const t = ctx.px(ANNOTATION_PX.barnPanelThickness);
  const trackY = at + sign * ctx.px(ANNOTATION_PX.barnTrackOffset);
  const panelY = sign > 0 ? at : at - t;
  const overlap = (slide.panelWidth - o.width) / 2;
  const closedX = o.along - overlap;
  const openX = slide.direction === 'w' ? slide.trackStart : slide.trackEnd - slide.panelWidth;
  return [
    ...nodes,
    h('path', { class: 'barn-track', d: `M${num(slide.trackStart)} ${num(trackY)}H${num(slide.trackEnd)}` }),
    rectNode('barn-panel-open', { x: openX, y: panelY, w: slide.panelWidth, h: t }),
    h('rect', {
      class: 'barn-panel',
      'data-testid': `barn-panel-${o.id}`,
      x: closedX,
      y: panelY,
      width: slide.panelWidth,
      height: t,
    }),
  ];
}

function renderStair(gap: Rect, run: Rect, ctx: Ctx): SvgNode[] {
  const step = run.w / STAIR_TREAD_DIVISIONS;
  const treads: string[] = [];
  for (let i = 1; i < STAIR_TREAD_DIVISIONS; i++) {
    treads.push(`M${num(run.x + i * step)} ${num(run.y)}V${num(rectBottom(run))}`);
  }
  const font = ctx.px(ANNOTATION_PX.stairFont);
  return [
    rectNode('opening-gap', gap),
    rectNode('stair-run', run),
    h('path', { class: 'stair-tread', d: treads.join('') }),
    h(
      'text',
      {
        class: 'plan-text stair-text',
        x: run.x + run.w / 2,
        y: run.y + run.h / 2,
        'font-size': font,
        'stroke-width': ctx.px(ANNOTATION_PX.textHalo),
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      },
      [],
      'DN',
    ),
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// North arrow
// ---------------------------------------------------------------------------------------------------------------

function renderNorthArrow(bounds: Rect, ctx: Ctx): SvgNode {
  const s = ctx.px(ANNOTATION_PX.northArrow);
  const font = ctx.px(ANNOTATION_PX.northFont);
  const gap = ctx.px(ANNOTATION_PX.dimTextGap);
  const cx = rectRight(bounds) - s;
  const cy = bounds.y + font + gap + s;
  const pts: Point[] = [
    { x: cx, y: cy - s },
    { x: cx + s / 2, y: cy + s / 2 },
    { x: cx, y: cy + s / 4 },
    { x: cx - s / 2, y: cy + s / 2 },
  ];
  return h('g', { 'data-testid': 'north-arrow', class: 'north-arrow' }, [
    h('path', { class: 'north-arrow-shape', d: ringPath(pts) }),
    h(
      'text',
      {
        class: 'plan-text north-arrow-text',
        x: cx,
        y: cy - s - gap - font / 2,
        'font-size': font,
        'stroke-width': ctx.px(ANNOTATION_PX.textHalo),
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      },
      [],
      'N',
    ),
  ]);
}
