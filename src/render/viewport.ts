/**
 * The inches <-> screen transform. This is the ONLY module where pixel values exist (architecture invariant 1):
 * the model is in inches, and every on-screen size (zoom limits, annotation sizes, padding) is defined here.
 *
 * Screen coordinates are CSS pixels relative to the plan `<svg>`'s top-left corner:
 * `screen = model * scale + (tx, ty)`.
 */

import type { Point, Rect } from '../model/geometry.ts';

export interface ViewState {
  /** CSS pixels per inch. */
  readonly scale: number;
  /** Screen x of the model origin, in CSS pixels. */
  readonly tx: number;
  /** Screen y of the model origin, in CSS pixels. */
  readonly ty: number;
}

export interface ScreenSize {
  readonly width: number;
  readonly height: number;
}

/** Pixels per inch at 100% zoom. */
export const BASE_SCALE = 1;
/** Zoom range, as fractions of BASE_SCALE (25% to 800%). */
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 8;
/** Multiplicative step for the zoom buttons. */
export const ZOOM_STEP = 1.25;
/** Wheel sensitivity: zoom factor = exp(-deltaY * WHEEL_ZOOM_RATE). */
export const WHEEL_ZOOM_RATE = 0.0015;
/** Free space kept around the floor when fitting, in pixels. */
export const FIT_PADDING_PX = 24;
/** Minimum on-screen spacing for the 6" grid lines; below this only the 1 ft lines are drawn. */
export const MIN_MINOR_GRID_PX = 5;

/** On-screen sizes of plan annotations (text, ticks, symbols), in pixels. They stay constant while zooming. */
export const ANNOTATION_PX = Object.freeze({
  roomLabelFont: 13,
  dimFont: 11,
  /** Distance of a dimension line from the room edge it runs along. */
  dimInset: 16,
  /** Half-length of the 45° end ticks on a dimension line. */
  dimTick: 4,
  /** Gap between a dimension line and its text. */
  dimTextGap: 3,
  northArrow: 18,
  northFont: 12,
  stairFont: 10,
  barnPanelThickness: 4,
  barnTrackOffset: 7,
  /** Width of the light halo behind plan text. */
  textHalo: 3,
  /** Side of a resize handle on the selected object. */
  resizeHandle: 10,
  /** Spacing of the hatch lines in keep-clear zones (M4). */
  hatchSpacing: 8,
  /** Width of a keep-clear hatch line. */
  hatchLine: 1.5,
});

export const DEFAULT_VIEW: ViewState = Object.freeze({ scale: BASE_SCALE, tx: FIT_PADDING_PX, ty: FIT_PADDING_PX });

export function clampScale(scale: number): number {
  return Math.min(MAX_ZOOM * BASE_SCALE, Math.max(MIN_ZOOM * BASE_SCALE, scale));
}

/** Zoom level as a whole percentage of BASE_SCALE (e.g. 125). */
export function zoomPercent(view: ViewState): number {
  return Math.round((view.scale / BASE_SCALE) * 100);
}

export function toScreen(view: ViewState, p: Point): Point {
  return { x: p.x * view.scale + view.tx, y: p.y * view.scale + view.ty };
}

export function toModel(view: ViewState, p: Point): Point {
  return { x: (p.x - view.tx) / view.scale, y: (p.y - view.ty) / view.scale };
}

/** Converts an on-screen length in pixels to inches at the current zoom. */
export function pxToInches(view: ViewState, px: number): number {
  return px / view.scale;
}

/** Zooms by `factor` (clamped to the zoom range) keeping the model point under `anchor` (screen px) fixed. */
export function zoomAt(view: ViewState, factor: number, anchor: Point): ViewState {
  const scale = clampScale(view.scale * factor);
  const k = scale / view.scale;
  return { scale, tx: anchor.x - (anchor.x - view.tx) * k, ty: anchor.y - (anchor.y - view.ty) * k };
}

/** Zooms about the center of the screen area. */
export function zoomCentered(view: ViewState, factor: number, size: ScreenSize): ViewState {
  return zoomAt(view, factor, { x: size.width / 2, y: size.height / 2 });
}

export function zoomIn(view: ViewState, size: ScreenSize): ViewState {
  return zoomCentered(view, ZOOM_STEP, size);
}

export function zoomOut(view: ViewState, size: ScreenSize): ViewState {
  return zoomCentered(view, 1 / ZOOM_STEP, size);
}

/** Zoom factor for a wheel event's deltaY (negative delta zooms in). */
export function wheelFactor(deltaY: number): number {
  return Math.exp(-deltaY * WHEEL_ZOOM_RATE);
}

/** Moves the view by a screen-space delta. */
export function pan(view: ViewState, dx: number, dy: number): ViewState {
  return { scale: view.scale, tx: view.tx + dx, ty: view.ty + dy };
}

/** The view that frames `bounds` (inches) centered in `size`, with FIT_PADDING_PX around it. */
export function fitView(bounds: Rect, size: ScreenSize): ViewState {
  const availW = Math.max(1, size.width - 2 * FIT_PADDING_PX);
  const availH = Math.max(1, size.height - 2 * FIT_PADDING_PX);
  const scale = clampScale(Math.min(availW / bounds.w, availH / bounds.h));
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  return { scale, tx: size.width / 2 - cx * scale, ty: size.height / 2 - cy * scale };
}

/** SVG `transform` attribute that maps model inches to screen pixels. */
export function viewTransform(view: ViewState): string {
  return `matrix(${view.scale} 0 0 ${view.scale} ${view.tx} ${view.ty})`;
}

/** True when 6" grid lines are far enough apart on screen to be worth drawing. */
export function showMinorGrid(view: ViewState, minorSpacingInches: number): boolean {
  return minorSpacingInches * view.scale >= MIN_MINOR_GRID_PX;
}
