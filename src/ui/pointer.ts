/**
 * Pointer and keyboard input for placed objects: click or Tab to select, click on empty plan space (without
 * dragging) or Escape to deselect, R to rotate and Delete/Backspace to delete the selection. The host decides
 * whether anything is editable (only the After phase is), so in Before every handler here is a no-op.
 *
 * Editing gestures:
 *  - dragging an object moves it; dragging one of the selected object's `handle-*` squares resizes it. Each drag is
 *    one undo step. The host turns the model-space delta into a snapped proposal and clamps it via the history.
 *  - Escape during a drag cancels it (the object returns to where it was); pointercancel does the same.
 *  - arrow keys nudge the selection by 1" (Shift: 6").
 *  - Ctrl/Cmd+Z undoes, Shift+Ctrl/Cmd+Z (or Ctrl+Y) redoes; these work with or without a selection. Undo during a
 *    drag cancels the drag. Typing in an input keeps the browser's own text undo.
 *
 * Screen positions become inches only through the host's `toModel` (which uses render/viewport.ts).
 */

import type { Point } from '../model/geometry.ts';
import { isResizeHandle, nudgeDelta, type ResizeHandle } from '../model/drag.ts';

/** Pointer travel (screen px) below which a press counts as a click: it clears the selection or moves nothing. */
export const CLICK_SLOP_PX = 4;

export interface ObjectInputHost {
  /** True when the layout can be edited (the After phase). */
  isEditable(): boolean;
  getSelection(): string | null;
  /** Selects an object (or clears the selection with null). `focus` asks to move keyboard focus to it. */
  select(id: string | null, focus: boolean): void;
  rotateSelected(): void;
  deleteSelected(): void;
  /** Model point (inches) under a client (viewport) position. */
  toModel(clientX: number, clientY: number): Point;
  /** Starts a move drag (`handle` null) or a resize drag of object `id`. Returns false if no drag started. */
  beginDrag(id: string, handle: ResizeHandle | null): boolean;
  /** Updates the pending drag with the pointer's travel since the drag began, in inches. */
  dragTo(dx: number, dy: number): void;
  /** Ends the pending drag, recording it as one undo step (nothing if the object didn't change). */
  endDrag(): void;
  /** Abandons the pending drag, restoring the object. */
  cancelDrag(): void;
  /** Moves the selection by `(dx, dy)` inches as one edit. */
  nudgeSelected(dx: number, dy: number): void;
  undo(): void;
  redo(): void;
}

export type HistoryShortcut = 'undo' | 'redo';

/**
 * The history action a key combination asks for: Ctrl/Cmd+Z undoes, Shift+Ctrl/Cmd+Z and Ctrl/Cmd+Y redo. Alt
 * combinations are left alone.
 */
export function historyShortcut(e: {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}): HistoryShortcut | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const key = e.key.toLowerCase();
  if (key === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && !e.shiftKey) return 'redo';
  return null;
}

/** The object id a DOM event target belongs to, if it is inside an `obj-<id>` group. */
export function objectIdOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const g = target.closest('[data-testid^="obj-"]');
  if (g === null) return null;
  const id = g.getAttribute('data-id');
  return id === null || id === '' ? null : id;
}

/** The resize handle a DOM event target is (or is inside), with its object id. */
export function handleOf(target: EventTarget | null): { id: string; handle: ResizeHandle } | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest('[data-handle]');
  if (el === null) return null;
  const handle = el.getAttribute('data-handle');
  const id = el.getAttribute('data-id');
  if (!isResizeHandle(handle) || id === null || id === '') return null;
  return { id, handle };
}

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

interface Gesture {
  readonly pointerId: number;
  /** Client position of the press. */
  readonly startClient: Point;
  /** Model position of the press. */
  readonly startModel: Point;
  /** Set once the pointer travels past CLICK_SLOP_PX; until then the drag proposes nothing. */
  moving: boolean;
}

export function attachObjectInput(svg: SVGSVGElement, host: ObjectInputHost): () => void {
  let press: { id: number; x: number; y: number } | null = null;
  let gesture: Gesture | null = null;
  // Set by a press on an object or handle; the following compatibility mousedown must not move focus.
  let objectPressed = false;

  const releaseCapture = (pointerId: number): void => {
    if (svg.hasPointerCapture(pointerId)) svg.releasePointerCapture(pointerId);
  };

  const startGesture = (e: PointerEvent, id: string, handle: ResizeHandle | null): void => {
    if (!host.beginDrag(id, handle)) return;
    gesture = {
      pointerId: e.pointerId,
      startClient: { x: e.clientX, y: e.clientY },
      startModel: host.toModel(e.clientX, e.clientY),
      moving: false,
    };
    // Keep receiving moves when the pointer leaves the plan; the root <svg> survives re-renders.
    svg.setPointerCapture(e.pointerId);
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !host.isEditable()) return;
    if (gesture !== null) return;
    const hit = handleOf(e.target);
    if (hit !== null) {
      press = null;
      objectPressed = true;
      startGesture(e, hit.id, hit.handle);
      return;
    }
    const id = objectIdOf(e.target);
    if (id === null) {
      press = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    press = null;
    objectPressed = true;
    host.select(id, true);
    startGesture(e, id, null);
  };

  const onPointerMove = (e: PointerEvent): void => {
    const g = gesture;
    if (g === null || g.pointerId !== e.pointerId) return;
    if (!g.moving && Math.hypot(e.clientX - g.startClient.x, e.clientY - g.startClient.y) <= CLICK_SLOP_PX) return;
    g.moving = true;
    const p = host.toModel(e.clientX, e.clientY);
    host.dragTo(p.x - g.startModel.x, p.y - g.startModel.y);
  };

  const onPointerUp = (e: PointerEvent): void => {
    const g = gesture;
    if (g !== null && g.pointerId === e.pointerId) {
      gesture = null;
      releaseCapture(e.pointerId);
      host.endDrag();
      return;
    }
    const p = press;
    press = null;
    if (p === null || p.id !== e.pointerId || !host.isEditable()) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= CLICK_SLOP_PX) host.select(null, false);
  };

  const onPointerCancel = (e: PointerEvent): void => {
    const g = gesture;
    if (g !== null && g.pointerId === e.pointerId) {
      gesture = null;
      releaseCapture(e.pointerId);
      host.cancelDrag();
      return;
    }
    press = null;
  };

  // The press re-renders the plan, which replaces the pressed element (so the mousedown may target an ancestor);
  // stop the browser's own mousedown focus handling so it doesn't blur the freshly focused replacement.
  const onMouseDown = (e: MouseEvent): void => {
    if (objectPressed || (host.isEditable() && (objectIdOf(e.target) !== null || handleOf(e.target) !== null))) {
      e.preventDefault();
    }
    objectPressed = false;
  };

  // Tab (or any focus move) onto an object selects it.
  const onFocusIn = (e: FocusEvent): void => {
    if (!host.isEditable()) return;
    const id = objectIdOf(e.target);
    if (id !== null && id !== host.getSelection()) host.select(id, true);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || isTypingTarget(e.target)) return;
    const shortcut = historyShortcut(e);
    if (shortcut !== null) {
      if (!host.isEditable()) return;
      e.preventDefault();
      if (gesture !== null) {
        // Undo during a drag cancels it (the drag was never recorded); redo waits until the drag ends.
        if (shortcut === 'redo') return;
        const g = gesture;
        gesture = null;
        releaseCapture(g.pointerId);
        host.cancelDrag();
        return;
      }
      if (shortcut === 'undo') host.undo();
      else host.redo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Escape during a drag cancels the drag (and keeps the selection).
    if (e.key === 'Escape' && gesture !== null) {
      e.preventDefault();
      const g = gesture;
      gesture = null;
      releaseCapture(g.pointerId);
      host.cancelDrag();
      return;
    }
    if (!host.isEditable() || host.getSelection() === null) return;
    // No other edits while a drag is in progress.
    if (gesture !== null) return;
    const nudge = nudgeDelta(e.key, e.shiftKey);
    if (nudge !== null) {
      e.preventDefault();
      host.nudgeSelected(nudge.dx, nudge.dy);
      return;
    }
    switch (e.key) {
      case 'r':
      case 'R':
        e.preventDefault();
        host.rotateSelected();
        break;
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        host.deleteSelected();
        break;
      case 'Escape':
        host.select(null, false);
        break;
    }
  };

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerup', onPointerUp);
  svg.addEventListener('pointercancel', onPointerCancel);
  svg.addEventListener('mousedown', onMouseDown);
  svg.addEventListener('focusin', onFocusIn);
  window.addEventListener('keydown', onKeyDown);

  return () => {
    svg.removeEventListener('pointerdown', onPointerDown);
    svg.removeEventListener('pointermove', onPointerMove);
    svg.removeEventListener('pointerup', onPointerUp);
    svg.removeEventListener('pointercancel', onPointerCancel);
    svg.removeEventListener('mousedown', onMouseDown);
    svg.removeEventListener('focusin', onFocusIn);
    window.removeEventListener('keydown', onKeyDown);
  };
}
