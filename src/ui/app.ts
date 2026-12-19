/**
 * Bootstraps the app and owns the app state. Every state change goes through `setState`, which re-renders the plan
 * from `(plan, phase, view, grid)`; the DOM is never patched ad hoc.
 */

import { buildFloorPlan, ESTIMATES, type FloorPlan, type Phase } from '../model/floorplan.ts';
import type { Point } from '../model/geometry.ts';
import { formatFtIn, roundToQuarter } from '../model/units.ts';
import { renderInto, SVG_NS } from '../render/svgNode.ts';
import { renderPlan } from '../render/svgPlan.ts';
import {
  DEFAULT_VIEW,
  fitView,
  zoomIn,
  zoomOut,
  zoomPercent,
  type ScreenSize,
  type ViewState,
} from '../render/viewport.ts';
import { mountAppShell } from '../shell.ts';
import { createInfoPanel } from './info.ts';
import { createToolbar } from './toolbar.ts';
import { attachViewportInput } from './viewportInput.ts';

export interface AppState {
  readonly phase: Phase;
  readonly view: ViewState;
  readonly grid: boolean;
}

export interface App {
  getState(): AppState;
  setState(patch: Partial<AppState>): void;
}

/** Formats a model point for the cursor readout, e.g. `0'0", 12'4"` (east, south). */
export function formatCursor(p: Point): string {
  return `${formatFtIn(p.x)}, ${formatFtIn(p.y)}`;
}

export function mountApp(root: HTMLElement): App {
  const plan: FloorPlan = buildFloorPlan();
  const shell = mountAppShell(root);

  let state: AppState = { phase: 'after', view: DEFAULT_VIEW, grid: true };
  // Until the user zooms or pans, resizing the window keeps the whole floor framed.
  let autoFit = true;

  const planArea = document.createElement('div');
  planArea.className = 'plan-area';
  const svg = document.createElementNS(SVG_NS, 'svg');
  planArea.append(svg);
  shell.main.append(planArea);
  shell.main.append(createInfoPanel(ESTIMATES));

  const screenSize = (): ScreenSize => {
    const r = svg.getBoundingClientRect();
    return { width: r.width, height: r.height };
  };

  const render = (): void => {
    renderInto(svg, renderPlan(plan, state.phase, state.view, { grid: state.grid }));
    toolbar.update({ phase: state.phase, zoomPercent: zoomPercent(state.view), grid: state.grid });
  };

  const setState = (patch: Partial<AppState>): void => {
    state = { ...state, ...patch };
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

  render();
  new ResizeObserver(() => {
    if (autoFit) fit();
  }).observe(planArea);
  fit();

  return { getState: () => state, setState };
}
