/**
 * Undo/redo history over the layout, using the command pattern.
 *
 * Every user edit is a request (`EditRequest`) that `execute` turns into a recorded `Command`. Requests are
 * re-validated through the placement rules (`placeNew`, `clampMove`, `clampResize`, `clampRotate`) and applied with
 * the immutable layout functions (`addObject`, `replaceObject`, `removeObject`), so no command can produce a layout
 * that breaks a hard constraint or touches the sewer-stack wall. A rejected request (or one that changes nothing)
 * leaves the history untouched: no entry is pushed and the redo stack survives.
 *
 * Each history entry keeps the exact layouts before and after its command; undo and redo restore those snapshots,
 * so every command type round-trips exactly. Layouts are immutable, so snapshots share unchanged objects.
 *
 * A pointer drag is one undo step: `beginDrag` / `updateDrag` (any number of times) / `commitDrag` or `cancelDrag`.
 * While a drag is pending the present layout shows the live drag state but nothing is recorded until commit.
 *
 * Pure: the history is an immutable value; every function returns a new one.
 */
import type { ObjectKind } from './catalog.ts';
import type { FloorPlan } from './floorplan.ts';
import type { Point } from './geometry.ts';
import {
  addObject,
  findObject,
  isImmutableId,
  isLayout,
  removeObject,
  replaceObject,
  type Layout,
  type PlacedObject,
} from './layout.ts';
import { clampMove, clampResize, clampRotate, placeNew, type ClampResult } from './rules.ts';

/** Maximum number of undo steps kept; the oldest are dropped beyond this. */
export const HISTORY_MAX_DEPTH = 200;

// ---------------------------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------------------------

/** A user edit, before validation. */
export type EditRequest =
  /** Add a new object of `kind` (catalog default size) at `at`, or the room center; placed via `placeNew`. */
  | { readonly type: 'add'; readonly kind: ObjectKind; readonly at?: Point }
  /** Move an object's center; clamped via `clampMove`. */
  | { readonly type: 'move'; readonly id: string; readonly cx: number; readonly cy: number }
  /** Resize an object (center defaults to its current one); clamped via `clampResize`. */
  | {
      readonly type: 'resize';
      readonly id: string;
      readonly w: number;
      readonly d: number;
      readonly cx?: number;
      readonly cy?: number;
    }
  /** Rotate an object 90 degrees clockwise; clamped via `clampRotate`. */
  | { readonly type: 'rotate'; readonly id: string }
  /** Delete an object. The stack wall can never be deleted. */
  | { readonly type: 'delete'; readonly id: string }
  /** Replace the whole layout (load a config, reset to Starter); every object is re-checked via `clampMove`. */
  | { readonly type: 'replace-layout'; readonly layout: Layout; readonly label?: string };

/** A recorded, applied command. `from` / `to` are the object's exact states before and after. */
export type Command =
  | { readonly type: 'add'; readonly obj: PlacedObject }
  | { readonly type: 'move'; readonly id: string; readonly from: PlacedObject; readonly to: PlacedObject }
  | { readonly type: 'resize'; readonly id: string; readonly from: PlacedObject; readonly to: PlacedObject }
  | { readonly type: 'rotate'; readonly id: string; readonly from: PlacedObject; readonly to: PlacedObject }
  | { readonly type: 'delete'; readonly obj: PlacedObject }
  | { readonly type: 'replace-layout'; readonly label: string };

export type CommandType = Command['type'];

export interface HistoryEntry {
  readonly command: Command;
  /** The exact layout before the command (restored by undo). */
  readonly before: Layout;
  /** The exact layout after the command (restored by redo). */
  readonly after: Layout;
}

export type DragMode = 'move' | 'resize';

/** An in-progress drag: nothing is recorded until `commitDrag`. */
export interface PendingDrag {
  readonly mode: DragMode;
  readonly id: string;
  /** The layout when the drag began. */
  readonly base: Layout;
  /** The object's state when the drag began. */
  readonly start: PlacedObject;
  /** The object's latest valid state during the drag. */
  readonly current: PlacedObject;
}

export interface History {
  /** The current layout (including a pending drag's live state). */
  readonly present: Layout;
  /** Oldest first; the last entry is undone next. */
  readonly undoStack: readonly HistoryEntry[];
  /** Oldest first; the last entry is redone next. */
  readonly redoStack: readonly HistoryEntry[];
  readonly maxDepth: number;
  readonly drag: PendingDrag | null;
}

export interface HistoryOptions {
  readonly maxDepth?: number;
}

export function createHistory(layout: Layout, opts: HistoryOptions = {}): History {
  const maxDepth = opts.maxDepth ?? HISTORY_MAX_DEPTH;
  if (!Number.isInteger(maxDepth) || maxDepth < 1) {
    throw new RangeError(`history depth must be a positive integer, got ${String(maxDepth)}`);
  }
  return { present: layout, undoStack: [], redoStack: [], maxDepth, drag: null };
}

export function canUndo(h: History): boolean {
  return h.undoStack.length > 0;
}

export function canRedo(h: History): boolean {
  return h.redoStack.length > 0;
}

/** How a request turned out. `rejected` and `noop` leave the history unchanged. */
export type EditStatus = 'ok' | 'clamped' | 'rejected' | 'noop';

export interface EditResult {
  readonly history: History;
  readonly status: EditStatus;
  /** The affected object as it now is (for add/move/resize/rotate), or as it was (delete); null otherwise. */
  readonly obj: PlacedObject | null;
  /** Why a request was rejected. */
  readonly reason?: string;
}

function sameObject(a: PlacedObject, b: PlacedObject): boolean {
  return a.id === b.id && a.kind === b.kind && a.cx === b.cx && a.cy === b.cy && a.w === b.w && a.d === b.d && a.rot === b.rot;
}

/** Structural equality of two layouts (same objects, same order). */
export function layoutsEqual(a: Layout, b: Layout): boolean {
  if (a === b) return true;
  if (a.schemaVersion !== b.schemaVersion || a.objects.length !== b.objects.length) return false;
  return a.objects.every((o, i) => {
    const other = b.objects[i];
    return other !== undefined && sameObject(o, other);
  });
}

/** Pushes an entry: clears the redo stack and drops the oldest entries beyond `maxDepth`. */
function record(h: History, command: Command, after: Layout): History {
  const entry: HistoryEntry = { command, before: h.present, after };
  const undoStack = [...h.undoStack, entry];
  return {
    ...h,
    present: after,
    undoStack: undoStack.length > h.maxDepth ? undoStack.slice(undoStack.length - h.maxDepth) : undoStack,
    redoStack: [],
  };
}

function reject(h: History, reason: string, obj: PlacedObject | null = null): EditResult {
  return { history: h, status: 'rejected', obj, reason };
}

/** Applies a clamp result for an existing object as a recorded move/resize/rotate. */
function applyObjectChange(
  h: History,
  type: 'move' | 'resize' | 'rotate',
  from: PlacedObject,
  result: ClampResult,
): EditResult {
  if (result.status === 'rejected' || result.obj === null) return reject(h, 'no valid placement', from);
  const to = result.obj;
  if (sameObject(from, to)) return { history: h, status: 'noop', obj: from };
  const after = replaceObject(h.present, to);
  return { history: record(h, { type, id: from.id, from, to }, after), status: result.status, obj: to };
}

function existing(h: History, id: string): PlacedObject | undefined {
  return isImmutableId(id) ? undefined : findObject(h.present, id);
}

/**
 * Validates and applies an edit, recording it as one undo step. A pending drag is committed first, so the edit
 * lands after it in the history.
 */
export function execute(history: History, request: EditRequest, plan: FloorPlan): EditResult {
  const h = commitDrag(history);
  switch (request.type) {
    case 'add': {
      const obj = placeNew(request.kind, plan, h.present, request.at);
      if (obj === null) return reject(h, `no room for a ${request.kind}`);
      const after = addObject(h.present, obj);
      const moved = request.at !== undefined && (obj.cx !== request.at.x || obj.cy !== request.at.y);
      return { history: record(h, { type: 'add', obj }, after), status: moved ? 'clamped' : 'ok', obj };
    }
    case 'move': {
      const from = existing(h, request.id);
      if (from === undefined) return reject(h, `cannot move ${request.id}`);
      return applyObjectChange(h, 'move', from, clampMove({ ...from, cx: request.cx, cy: request.cy }, plan, h.present));
    }
    case 'resize': {
      const from = existing(h, request.id);
      if (from === undefined) return reject(h, `cannot resize ${request.id}`);
      const proposed: PlacedObject = {
        ...from,
        w: request.w,
        d: request.d,
        cx: request.cx ?? from.cx,
        cy: request.cy ?? from.cy,
      };
      return applyObjectChange(h, 'resize', from, clampResize(proposed, plan, h.present));
    }
    case 'rotate': {
      const from = existing(h, request.id);
      if (from === undefined) return reject(h, `cannot rotate ${request.id}`);
      return applyObjectChange(h, 'rotate', from, clampRotate(from, plan, h.present));
    }
    case 'delete': {
      const obj = existing(h, request.id);
      if (obj === undefined) return reject(h, `cannot delete ${request.id}`);
      return { history: record(h, { type: 'delete', obj }, removeObject(h.present, obj.id)), status: 'ok', obj };
    }
    case 'replace-layout': {
      if (!isLayout(request.layout)) return reject(h, 'not a valid layout');
      let after: Layout = { ...request.layout, objects: [] };
      let clamped = false;
      for (const o of request.layout.objects) {
        const r = clampMove(o, plan, after);
        if (r.status === 'rejected' || r.obj === null) return reject(h, `object ${o.id} cannot be placed`, o);
        if (r.status === 'clamped') clamped = true;
        after = addObject(after, r.obj);
      }
      if (layoutsEqual(after, h.present)) return { history: h, status: 'noop', obj: null };
      const command: Command = { type: 'replace-layout', label: request.label ?? 'Replace layout' };
      return { history: record(h, command, after), status: clamped ? 'clamped' : 'ok', obj: null };
    }
  }
}

/** Restores the layout before the last command. A pending drag is cancelled first (and counts as the undo). */
export function undo(history: History): History {
  if (history.drag !== null) return cancelDrag(history);
  const entry = history.undoStack[history.undoStack.length - 1];
  if (entry === undefined) return history;
  return {
    ...history,
    present: entry.before,
    undoStack: history.undoStack.slice(0, -1),
    redoStack: [...history.redoStack, entry],
  };
}

/** Reapplies the last undone command. A pending drag is committed first, which clears the redo stack. */
export function redo(history: History): History {
  const h = commitDrag(history);
  const entry = h.redoStack[h.redoStack.length - 1];
  if (entry === undefined) return h;
  return {
    ...h,
    present: entry.after,
    undoStack: [...h.undoStack, entry],
    redoStack: h.redoStack.slice(0, -1),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Drag coalescing
// ---------------------------------------------------------------------------------------------------------------

/**
 * Starts a drag of object `id`. Any pending drag is committed first. Unknown ids and the stack wall start no drag
 * (the returned history has `drag === null`).
 */
export function beginDrag(history: History, id: string, mode: DragMode): History {
  const h = commitDrag(history);
  const start = existing(h, id);
  if (start === undefined) return h;
  return { ...h, drag: { mode, id, base: h.present, start, current: start } };
}

/** A drag proposal: the object's new center (move) or center and size (resize), in inches. */
export interface DragProposal {
  readonly cx: number;
  readonly cy: number;
  readonly w?: number;
  readonly d?: number;
}

export interface DragUpdate {
  readonly history: History;
  /** `rejected` keeps the last valid drag state; `noop` means no drag is pending. */
  readonly status: EditStatus;
}

/**
 * Updates the pending drag. The proposal is clamped against the layout as it was when the drag began (`clampMove`
 * for a move, `clampResize` for a resize), and the present layout shows the result. Nothing is recorded.
 */
export function updateDrag(history: History, proposal: DragProposal, plan: FloorPlan): DragUpdate {
  const drag = history.drag;
  if (drag === null) return { history, status: 'noop' };
  const s = drag.start;
  const result =
    drag.mode === 'move'
      ? clampMove({ ...s, cx: proposal.cx, cy: proposal.cy }, plan, drag.base)
      : clampResize(
          { ...s, cx: proposal.cx, cy: proposal.cy, w: proposal.w ?? s.w, d: proposal.d ?? s.d },
          plan,
          drag.base,
        );
  if (result.status === 'rejected' || result.obj === null) return { history, status: 'rejected' };
  const current = result.obj;
  return {
    history: { ...history, present: replaceObject(drag.base, current), drag: { ...drag, current } },
    status: result.status,
  };
}

/** Ends the pending drag, recording it as a single move or resize command (nothing if the object didn't change). */
export function commitDrag(history: History): History {
  const drag = history.drag;
  if (drag === null) return history;
  const h: History = { ...history, present: drag.base, drag: null };
  if (sameObject(drag.start, drag.current)) return h;
  const command: Command = { type: drag.mode, id: drag.id, from: drag.start, to: drag.current };
  return record(h, command, replaceObject(drag.base, drag.current));
}

/** Abandons the pending drag, restoring the layout from before it. */
export function cancelDrag(history: History): History {
  if (history.drag === null) return history;
  return { ...history, present: history.drag.base, drag: null };
}
