import type { Phase } from '../model/floorplan.ts';

/** Which view fills the plan area: the editable 2D plan or the view-only 3D scene (M5). */
export type ViewMode = '2d' | '3d';

/**
 * The top toolbar: the Before/After phase toggle, the 2D/3D view toggle, undo/redo, zoom and grid controls plus the cursor readout. It holds no state of its own; `update` reflects
 * the app state and the callbacks report user intent back to the app.
 */

export interface ToolbarCallbacks {
  readonly onPhase: (phase: Phase) => void;
  readonly onMode: (mode: ViewMode) => void;
  /** Toggles first-person walk mode in the 3D view. */
  readonly onWalk: () => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onZoomFit: () => void;
  readonly onToggleGrid: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
}

export interface ToolbarView {
  readonly phase: Phase;
  readonly mode: ViewMode;
  /** The 3D view is in first-person walk mode. */
  readonly walk: boolean;
  /** Walk mode can be toggled (the 3D view is up and running). */
  readonly canWalk: boolean;
  readonly zoomPercent: number;
  readonly grid: boolean;
  /** Whether undo / redo have anything to do (both false in Before, which is read-only). */
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export interface Toolbar {
  readonly element: HTMLElement;
  update(view: ToolbarView): void;
  /** Shows the pointer position text, or clears it when `null`. */
  setCursor(text: string | null, x?: number, y?: number): void;
}

function button(testId: string, label: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tb-button';
  b.dataset.testid = testId;
  b.textContent = label;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.addEventListener('click', onClick);
  return b;
}

function group(label: string, ...children: HTMLElement[]): HTMLElement {
  const g = document.createElement('div');
  g.className = 'tb-group';
  g.setAttribute('role', 'group');
  g.setAttribute('aria-label', label);
  g.append(...children);
  return g;
}

export const CURSOR_EMPTY = '—';

export function createToolbar(cb: ToolbarCallbacks): Toolbar {
  const element = document.createElement('div');
  element.className = 'toolbar';
  element.setAttribute('role', 'toolbar');
  element.setAttribute('aria-label', 'Plan tools');
  element.dataset.testid = 'toolbar';

  const phaseBefore = button('phase-before', 'Before', 'Show the Before (current) layout', () => cb.onPhase('before'));
  const phaseAfter = button('phase-after', 'After', 'Show the After (remodel) layout', () => cb.onPhase('after'));

  const mode2d = button('mode-2d', '2D', 'Show the editable 2D plan', () => cb.onMode('2d'));
  const mode3d = button('mode-3d', '3D', 'Show a 3D view of the plan (view only)', () => cb.onMode('3d'));

  const walk = button(
    'walk-toggle',
    'Walk',
    'Walk through the 3D view in first person (W A S D to move, mouse to look, Escape to stop)',
    cb.onWalk,
  );

  const zoomOut = button('zoom-out', '−', 'Zoom out', cb.onZoomOut);
  const zoomIn = button('zoom-in', '+', 'Zoom in', cb.onZoomIn);
  const zoomFit = button('zoom-fit', 'Fit', 'Zoom to fit the whole floor', cb.onZoomFit);
  const zoomLevel = document.createElement('output');
  zoomLevel.className = 'tb-zoom-level';
  zoomLevel.dataset.testid = 'zoom-level';
  zoomLevel.setAttribute('aria-label', 'Zoom level');

  const undo = button('btn-undo', 'Undo', 'Undo the last edit (Ctrl/Cmd+Z)', cb.onUndo);
  const redo = button('btn-redo', 'Redo', 'Redo the last undone edit (Shift+Ctrl/Cmd+Z)', cb.onRedo);

  const grid = button('grid-toggle', 'Grid', 'Show or hide the 6" / 1 ft grid', cb.onToggleGrid);

  const cursorLabel = document.createElement('span');
  cursorLabel.className = 'tb-label';
  cursorLabel.textContent = 'Cursor';
  const cursor = document.createElement('output');
  cursor.className = 'tb-cursor';
  cursor.dataset.testid = 'cursor-readout';
  cursor.setAttribute('aria-label', 'Pointer position (east, south) from the NW bedroom corner');
  cursor.textContent = CURSOR_EMPTY;

  const spacer = document.createElement('div');
  spacer.className = 'tb-spacer';

  element.append(
    group('Layout phase', phaseBefore, phaseAfter),
    group('View', mode2d, mode3d, walk),
    group('Edit history', undo, redo),
    group('Zoom', zoomOut, zoomLevel, zoomIn, zoomFit),
    group('Display', grid),
    spacer,
    group('Cursor position', cursorLabel, cursor),
  );

  return {
    element,
    update(view) {
      phaseBefore.setAttribute('aria-pressed', String(view.phase === 'before'));
      phaseAfter.setAttribute('aria-pressed', String(view.phase === 'after'));
      mode2d.setAttribute('aria-pressed', String(view.mode === '2d'));
      mode3d.setAttribute('aria-pressed', String(view.mode === '3d'));
      walk.setAttribute('aria-pressed', String(view.walk));
      walk.disabled = !view.canWalk;
      zoomLevel.textContent = `${view.zoomPercent}%`;
      grid.setAttribute('aria-pressed', String(view.grid));
      // Zoom and grid act on the 2D plan only.
      const plan2d = view.mode === '2d';
      zoomOut.disabled = !plan2d;
      zoomIn.disabled = !plan2d;
      zoomFit.disabled = !plan2d;
      grid.disabled = !plan2d;
      undo.disabled = !view.canUndo;
      redo.disabled = !view.canRedo;
    },
    setCursor(text, x, y) {
      cursor.textContent = text ?? CURSOR_EMPTY;
      if (text === null || x === undefined || y === undefined) {
        delete cursor.dataset.x;
        delete cursor.dataset.y;
      } else {
        cursor.dataset.x = String(x);
        cursor.dataset.y = String(y);
      }
    },
  };
}
