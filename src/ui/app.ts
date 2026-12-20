/**
 * Bootstraps the app and owns the app state. Every state change goes through `setState`, which re-renders the plan
 * from `(plan, phase, view, grid, history.present, selection)`; the DOM is never patched ad hoc.
 *
 * The editable layout lives in `history` (history.ts) and every edit goes through `execute`; undo/redo (toolbar
 * buttons and Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z) step through it. Soft issues are recomputed from
 * `validate(history.present, plan)` on every render. Only the After phase is editable: Before draws its read-only
 * `fixture-*` symbols and ignores every edit.
 */

import { buildFloorPlan, ESTIMATES, type FloorPlan, type Phase } from '../model/floorplan.ts';
import type { ObjectKind } from '../model/catalog.ts';
import type { Point } from '../model/geometry.ts';
import {
  moveProposal,
  numericResizeProposal,
  resizeProposal,
  type ResizeHandle,
} from '../model/drag.ts';
import {
  beginDrag,
  canRedo,
  canUndo,
  cancelDrag,
  commitDrag,
  createHistory,
  execute,
  redo,
  undo,
  updateDrag,
  type EditRequest,
  type History,
} from '../model/history.ts';
import { findObject, starterLayout, type PlacedObject } from '../model/layout.ts';
import { issueObjectIds, validate } from '../model/rules.ts';
import { formatFtIn, parseFtIn, roundToQuarter } from '../model/units.ts';
import { renderInto, SVG_NS } from '../render/svgNode.ts';
import { renderPlan } from '../render/svgPlan.ts';
import {
  DEFAULT_VIEW,
  fitView,
  zoomIn,
  zoomOut,
  zoomPercent,
  toModel,
  type ScreenSize,
  type ViewState,
} from '../render/viewport.ts';
import { mountAppShell } from '../shell.ts';
import { createInfoPanel } from './info.ts';
import { createIssuesPanel } from './issues.ts';
import { createPalette } from './palette.ts';
import { attachObjectInput } from './pointer.ts';
import { createPropsPanel, type PropKey } from './props.ts';
import { createToolbar } from './toolbar.ts';
import { attachViewportInput } from './viewportInput.ts';

export interface AppState {
  readonly phase: Phase;
  readonly view: ViewState;
  readonly grid: boolean;
  /** The editable After layout and its undo/redo stacks; `history.present` is what After shows. */
  readonly history: History;
  /** Id of the selected object in `history.present` (always null in Before). */
  readonly selection: string | null;
}

export interface App {
  getState(): AppState;
  setState(patch: Partial<AppState>): void;
}

/** The selected object, if the selection names one that exists. */
export function selectedObject(state: AppState): PlacedObject | null {
  if (state.phase !== 'after' || state.selection === null) return null;
  return findObject(state.history.present, state.selection) ?? null;
}

/** Formats a model point for the cursor readout, e.g. `0'0", 12'4"` (east, south). */
export function formatCursor(p: Point): string {
  return `${formatFtIn(p.x)}, ${formatFtIn(p.y)}`;
}

export function mountApp(root: HTMLElement): App {
  const plan: FloorPlan = buildFloorPlan();
  const shell = mountAppShell(root);

  let state: AppState = {
    phase: 'after',
    view: DEFAULT_VIEW,
    grid: true,
    history: createHistory(starterLayout(plan)),
    selection: null,
  };
  // Set when the selection was just chosen by the user, so the next render moves keyboard focus to it.
  let focusSelection = false;
  // Until the user zooms or pans, resizing the window keeps the whole floor framed.
  let autoFit = true;

  const planArea = document.createElement('div');
  planArea.className = 'plan-area';
  const svg = document.createElementNS(SVG_NS, 'svg');
  planArea.append(svg);
  shell.main.append(planArea);

  const editable = (): boolean => state.phase === 'after';

  /**
   * Runs one edit through the history; selects the affected object if it still exists. Returns false (and changes
   * nothing) when the edit was rejected or changed nothing.
   */
  const edit = (request: EditRequest, focus: boolean): boolean => {
    if (!editable()) return false;
    const result = execute(state.history, request, plan);
    if (result.status === 'rejected' || result.status === 'noop') return false;
    const id = result.obj?.id ?? null;
    const selection = id !== null && findObject(result.history.present, id) !== undefined ? id : null;
    focusSelection = focus && selection !== null;
    setState({ history: result.history, selection });
    return true;
  };

  // The handle of the pending resize drag (null for a move drag).
  let dragHandle: ResizeHandle | null = null;

  /** Commits typed W/D/X/Y text: W and D resize, X and Y move. Unparseable text is reverted. */
  const editProp = (key: PropKey, text: string): void => {
    const obj = selectedObject(state);
    const v = parseFtIn(text);
    let changed = false;
    if (obj !== null && v !== null) {
      if (key === 'w' || key === 'd') {
        const p = numericResizeProposal(
          obj,
          key === 'w' ? v : obj.w,
          key === 'd' ? v : obj.d,
          plan,
          state.history.present,
        );
        changed = edit({ type: 'resize', id: obj.id, w: p.w, d: p.d, cx: p.cx, cy: p.cy }, false);
      } else {
        changed = edit({ type: 'move', id: obj.id, cx: key === 'cx' ? v : obj.cx, cy: key === 'cy' ? v : obj.cy }, false);
      }
    }
    // A rejected, clamped-to-nothing or unparseable value: show the model value again.
    if (!changed) render();
  };

  const select = (id: string | null, focus: boolean): void => {
    if (!editable()) return;
    const selection = id !== null && findObject(state.history.present, id) !== undefined ? id : null;
    focusSelection = focus && selection !== null;
    if (selection === state.selection && !focusSelection) return;
    setState({ selection });
  };

  /** Steps the history back or forward; the selection is kept if its object still exists (setState clears it). */
  const stepHistory = (dir: 'undo' | 'redo'): void => {
    if (!editable()) return;
    const h = state.history;
    if (h.drag === null && !(dir === 'undo' ? canUndo(h) : canRedo(h))) return;
    dragHandle = null;
    setState({ history: dir === 'undo' ? undo(h) : redo(h) });
  };

  const palette = createPalette((kind: ObjectKind) => edit({ type: 'add', kind }, false));
  const props = createPropsPanel({
    onRotate: () => {
      if (state.selection !== null) edit({ type: 'rotate', id: state.selection }, false);
    },
    onDelete: () => {
      if (state.selection !== null) edit({ type: 'delete', id: state.selection }, false);
    },
    onProp: editProp,
  });
  const issuesPanel = createIssuesPanel((id) => select(id, true));
  const editPanel = document.createElement('aside');
  editPanel.className = 'side-panel edit-panel';
  editPanel.dataset.testid = 'edit-panel';
  editPanel.setAttribute('aria-label', 'Edit fixtures');
  editPanel.append(palette.element, props.element, issuesPanel.element);

  const sideColumn = document.createElement('div');
  sideColumn.className = 'side-column';
  sideColumn.append(editPanel, createInfoPanel(ESTIMATES));
  shell.main.append(sideColumn);

  const screenSize = (): ScreenSize => {
    const r = svg.getBoundingClientRect();
    return { width: r.width, height: r.height };
  };

  const render = (): void => {
    const after = state.phase === 'after';
    const active = document.activeElement;
    const hadObjectFocus = active instanceof SVGElement && svg.contains(active) && active.closest('.obj') !== null;
    const layout = state.history.present;
    const issues = after ? validate(layout, plan) : [];
    renderInto(
      svg,
      renderPlan(
        plan,
        state.phase,
        state.view,
        after
          ? {
              grid: state.grid,
              fixtures: [],
              objects: layout.objects,
              selectedId: state.selection,
              issueIds: issueObjectIds(issues),
            }
          : { grid: state.grid },
      ),
    );
    toolbar.update({
      phase: state.phase,
      zoomPercent: zoomPercent(state.view),
      grid: state.grid,
      canUndo: after && canUndo(state.history),
      canRedo: after && canRedo(state.history),
    });
    palette.update({ editable: after });
    props.update({ editable: after, selected: selectedObject(state) });
    issuesPanel.update({ editable: after, issues, objects: layout.objects });
    // Re-rendering replaces the object elements; keep keyboard focus on the selection across renders.
    if ((hadObjectFocus || focusSelection) && after && state.selection !== null) {
      const el = svg.querySelector<SVGElement>(`[data-testid="obj-${CSS.escape(state.selection)}"]`);
      el?.focus({ preventScroll: true });
    }
    focusSelection = false;
  };

  const setState = (patch: Partial<AppState>): void => {
    state = { ...state, ...patch };
    // The selection only exists in the editable After phase and must name an existing object.
    if (state.selection !== null && selectedObject(state) === null) state = { ...state, selection: null };
    render();
  };

  const userView = (view: ViewState): void => {
    autoFit = false;
    setState({ view });
  };

  const fit = (): void => {
    const size = screenSize();
    if (size.width > 0 && size.height > 0) setState({ view: fitView(plan.bounds, size) });
  };

  const toolbar = createToolbar({
    onPhase: (phase) => setState({ phase }),
    onZoomIn: () => userView(zoomIn(state.view, screenSize())),
    onZoomOut: () => userView(zoomOut(state.view, screenSize())),
    onZoomFit: () => {
      autoFit = true;
      fit();
    },
    onToggleGrid: () => setState({ grid: !state.grid }),
    onUndo: () => stepHistory('undo'),
    onRedo: () => stepHistory('redo'),
  });
  shell.toolbarSlot.append(toolbar.element);

  attachViewportInput(svg, {
    getView: () => state.view,
    setView: userView,
    onCursor: (p) => {
      if (p === null) toolbar.setCursor(null);
      else toolbar.setCursor(formatCursor(p), roundToQuarter(p.x), roundToQuarter(p.y));
    },
  });

  attachObjectInput(svg, {
    isEditable: editable,
    getSelection: () => state.selection,
    select,
    rotateSelected: () => {
      if (state.selection !== null) edit({ type: 'rotate', id: state.selection }, false);
    },
    deleteSelected: () => {
      if (state.selection !== null) edit({ type: 'delete', id: state.selection }, false);
    },
    toModel: (clientX, clientY) => {
      const r = svg.getBoundingClientRect();
      return toModel(state.view, { x: clientX - r.left, y: clientY - r.top });
    },
    beginDrag: (id, handle) => {
      if (!editable()) return false;
      const history = beginDrag(state.history, id, handle === null ? 'move' : 'resize');
      if (history.drag === null) return false;
      dragHandle = handle;
      setState({ history });
      return true;
    },
    dragTo: (dx, dy) => {
      const drag = state.history.drag;
      if (drag === null) return;
      const p =
        dragHandle === null ? moveProposal(drag.start, dx, dy, plan) : resizeProposal(drag.start, dragHandle, dx, dy);
      const u = updateDrag(state.history, { cx: p.cx, cy: p.cy, w: p.w, d: p.d }, plan);
      const next = u.history.drag;
      if (u.status === 'rejected' || u.status === 'noop' || next === null) return;
      // Skip re-rendering when the clamped state didn't change (keeps dragging smooth).
      const c = drag.current;
      const n = next.current;
      if (c.cx === n.cx && c.cy === n.cy && c.w === n.w && c.d === n.d) return;
      setState({ history: u.history });
    },
    endDrag: () => {
      dragHandle = null;
      if (state.history.drag !== null) setState({ history: commitDrag(state.history) });
    },
    cancelDrag: () => {
      dragHandle = null;
      if (state.history.drag !== null) setState({ history: cancelDrag(state.history) });
    },
    nudgeSelected: (dx, dy) => {
      const obj = selectedObject(state);
      if (obj !== null) edit({ type: 'move', id: obj.id, cx: obj.cx + dx, cy: obj.cy + dy }, false);
    },
    undo: () => stepHistory('undo'),
    redo: () => stepHistory('redo'),
  });

  render();
  new ResizeObserver(() => {
    if (autoFit) fit();
  }).observe(planArea);
  fit();

  return { getState: () => state, setState };
}
