/**
 * Bootstraps the app and owns the app state. Every state change goes through `setState`, which re-renders the plan
 * from `(plan, phase, view, grid, history.present, selection)`; the DOM is never patched ad hoc.
 *
 * The editable layout lives in `history` (history.ts) and every edit goes through `execute`; undo/redo (toolbar
 * buttons and Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z) step through it. Soft issues are recomputed from
 * `validate(history.present, plan)` on every render. Only the After phase is editable: Before draws its read-only
 * `fixture-*` symbols and ignores every edit.
 *
 * Named configurations (configs.ts panel, store/localStore.ts) save the After layout; loading one runs a
 * `replace-layout` edit, so a load is undoable like any other edit (undo restores the layout but keeps the loaded
 * plan active). Every change of the layout or the active config schedules a debounced (500 ms) autosave of the
 * working draft; on start-up the draft (layout and active plan name) is restored. Export downloads the working layout
 * as `<name>.bathroom-plan.json`; Import validates and migrates a file, stores it under a new id and loads it.
 *
 * The 2D/3D toggle (M5) swaps the plan for a view-only Three.js scene of the same `(plan, phase, layout)`. The 3D
 * renderer (three/view.ts, and Three.js with it) is loaded with a dynamic `import()` the first time 3D is shown, and
 * disposed every time the user returns to 2D. Nothing is editable in 3D; the layout and selection are kept for 2D.
 */

import { buildFloorPlan, ESTIMATES, keepClearZones, type FloorPlan, type Phase } from '../model/floorplan.ts';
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
import { keepClearToShow, renderPlan } from '../render/svgPlan.ts';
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
import { buildSceneModel, type SceneModel } from '../three/sceneModel.ts';
import { walkObstacles, walkStart } from '../three/walk.ts';
import type { ThreeView, WalkWorld } from '../three/view.ts';
import { activeFromDraft, draftConfig, exportFile, planSave, planSaveAs, type ActiveConfig } from '../store/draft.ts';
import {
  createConfigStore,
  randomConfigId,
  systemClock,
  type ConfigSummary,
  type StorageLike,
} from '../store/localStore.ts';
import type { SavedConfig } from '../store/schema.ts';
import { createConfigsPanel } from './configs.ts';
import { createDebouncer } from './debounce.ts';
import { createInfoPanel } from './info.ts';
import { createIssuesPanel } from './issues.ts';
import { createPalette } from './palette.ts';
import { attachObjectInput } from './pointer.ts';
import { createPropsPanel, type PropKey } from './props.ts';
import { createToast } from './toast.ts';
import { createToolbar, type ViewMode } from './toolbar.ts';
import { attachViewportInput } from './viewportInput.ts';

export interface AppState {
  readonly phase: Phase;
  /** The 2D plan (editable in After) or the view-only 3D scene. */
  readonly mode: ViewMode;
  readonly view: ViewState;
  readonly grid: boolean;
  /** The editable After layout and its undo/redo stacks; `history.present` is what After shows. */
  readonly history: History;
  /** Id of the selected object in `history.present` (always null in Before). */
  readonly selection: string | null;
  /** The named config the working layout belongs to (null: unsaved). */
  readonly active: ActiveConfig | null;
  /** The saved-configs index, as last read from storage. */
  readonly configs: readonly ConfigSummary[];
  /** Why the configs index could not be read, or null. */
  readonly configsError: string | null;
}

/** Autosave delay after the last change, in ms. */
export const AUTOSAVE_DELAY_MS = 500;

/** Shown in the edit panels while the 3D view is up. */
export const VIEW_ONLY_3D = '3D is view only. Switch to 2D to edit.';

/** Largest file accepted by Import, in bytes (a plan with dozens of objects is a few kB). */
export const MAX_IMPORT_BYTES = 1_000_000;

/** Key-value storage that lives only for this page, used when `localStorage` is unavailable. */
function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

/** `window.localStorage`, or null when the browser refuses access (e.g. storage disabled). */
function browserStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export interface App {
  getState(): AppState;
  setState(patch: Partial<AppState>): void;
}

/** True when the layout can be edited: the After phase, in the 2D plan. */
export function isEditable(state: Pick<AppState, 'phase' | 'mode'>): boolean {
  return state.phase === 'after' && state.mode === '2d';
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
  // Keep-clear zones (M4) are fixed by the plan; they are drawn hatched while dragging or when something blocks one.
  const zones = keepClearZones(plan, 'after');
  const shell = mountAppShell(root);
  const toast = createToast();
  const startupMessages: { text: string; kind: 'info' | 'error' }[] = [];

  const storage = browserStorage();
  if (storage === null) {
    startupMessages.push({ text: 'Browser storage is unavailable; plans will not be kept after this page closes.', kind: 'error' });
  }
  const store = createConfigStore({
    storage: storage ?? memoryStorage(),
    now: systemClock,
    newId: randomConfigId,
    plan,
  });

  // Restore the configs index and the autosaved draft (layout + active plan).
  const index = store.listConfigs();
  if (!index.ok) startupMessages.push({ text: index.error.message, kind: 'error' });
  const draft = store.loadDraft();
  let initialLayout = starterLayout(plan);
  let initialActive: ActiveConfig | null = null;
  let restoredName = '';
  // A corrupt draft is left in place (and autosave paused) until the user's first edit replaces it.
  let replaceCorruptDraft = false;
  if (!draft.ok) {
    replaceCorruptDraft = true;
    startupMessages.push({ text: `${draft.error.message} Starting from the Starter layout.`, kind: 'error' });
  } else if (draft.value !== null) {
    initialLayout = draft.value.layout;
    const restored = activeFromDraft(draft.value, index.ok ? index.value : null);
    initialActive = restored.active;
    restoredName = restored.name;
  }

  let state: AppState = {
    phase: 'after',
    mode: '2d',
    view: DEFAULT_VIEW,
    grid: true,
    history: createHistory(initialLayout),
    selection: null,
    active: initialActive,
    configs: index.ok ? index.value : [],
    configsError: index.ok ? null : index.error.message,
  };
  // Set when the selection was just chosen by the user, so the next render moves keyboard focus to it.
  let focusSelection = false;
  // Until the user zooms or pans, resizing the window keeps the whole floor framed.
  let autoFit = true;

  const planArea = document.createElement('div');
  planArea.className = 'plan-area';
  const svg = document.createElementNS(SVG_NS, 'svg');
  // The 3D view fills the plan area in place of the SVG; its status line reports loading and WebGL failures.
  const threeArea = document.createElement('div');
  threeArea.className = 'three-area';
  threeArea.dataset.testid = 'three-area';
  threeArea.hidden = true;
  const threeStatus = document.createElement('p');
  threeStatus.className = 'three-status';
  threeStatus.dataset.testid = 'three-status';
  threeStatus.setAttribute('role', 'status');
  threeArea.append(threeStatus);
  planArea.append(svg, threeArea);
  shell.main.append(planArea);

  const editable = (): boolean => isEditable(state);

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
  editPanel.setAttribute('aria-label', 'Edit fixtures and furniture');
  editPanel.append(palette.element, props.element, issuesPanel.element);

  // --- Saved configurations ------------------------------------------------------------------------------------

  const refreshConfigs = (): { configs: readonly ConfigSummary[]; configsError: string | null } => {
    const r = store.listConfigs();
    return r.ok ? { configs: r.value, configsError: null } : { configs: state.configs, configsError: r.error.message };
  };

  let lastAutosaveError: string | null = null;
  const autosave = createDebouncer(() => {
    // Only committed states are saved: wait for a pending drag to end.
    if (state.history.drag !== null) {
      autosave.schedule();
      return;
    }
    const r = store.saveDraft(draftConfig(state.history.present, state.active, systemClock()), {
      replaceCorrupt: replaceCorruptDraft,
    });
    if (r.ok) {
      replaceCorruptDraft = false;
      lastAutosaveError = null;
    } else if (r.error.message !== lastAutosaveError) {
      // Report each distinct autosave failure once rather than on every edit.
      lastAutosaveError = r.error.message;
      toast.show(r.error.message, 'error');
    }
  }, AUTOSAVE_DELAY_MS);
  // Never lose the last edit to a reload or tab close inside the debounce window.
  window.addEventListener('pagehide', () => autosave.flush());

  const saveAs = (name: string, verb: string): void => {
    const r = store.saveConfig({ name, layout: state.history.present });
    if (!r.ok) {
      toast.show(r.error.message, 'error');
      return;
    }
    setState({ active: { id: r.value.id, name: r.value.name }, ...refreshConfigs() });
    toast.show(`${verb} “${r.value.name}”.`);
  };

  /**
   * Makes a stored config the working layout and active plan. Loading is an undoable `replace-layout` edit of the
   * After layout (it switches to After to show it). Returns false (after an error toast) if the layout was refused.
   */
  const showConfig = (config: SavedConfig, patch: Partial<AppState> = {}): boolean => {
    const result = execute(state.history, { type: 'replace-layout', layout: config.layout, label: `Load ${config.name}` }, plan);
    if (result.status === 'rejected') {
      toast.show(`Could not load “${config.name}”: ${result.reason ?? 'invalid layout'}.`, 'error');
      if (Object.keys(patch).length > 0) setState(patch);
      return false;
    }
    dragHandle = null;
    setState({
      ...patch,
      phase: 'after',
      history: result.history,
      selection: null,
      active: { id: config.id, name: config.name },
    });
    return true;
  };

  /** Downloads `text` as a file, without any network request (a Blob object URL on a temporary link). */
  const download = (fileName: string, text: string): void => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.hidden = true;
    document.body.append(a);
    a.click();
    a.remove();
    // Some browsers read the URL after click() returns; release it a moment later.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const configsPanel = createConfigsPanel({
    onSave: (typed) => {
      const p = planSave(typed, state.active);
      if (p.kind === 'error') {
        toast.show(p.message, 'error');
        return;
      }
      if (p.kind === 'create') {
        saveAs(p.name, 'Saved');
        return;
      }
      const r = store.saveConfig({ id: p.id, name: p.name, layout: state.history.present });
      if (!r.ok) {
        toast.show(r.error.message, 'error');
        return;
      }
      setState({ active: { id: r.value.id, name: r.value.name }, ...refreshConfigs() });
      toast.show(`Saved “${r.value.name}”.`);
    },
    onSaveAs: (typed) => {
      const p = planSaveAs(typed, state.active);
      if (p.kind === 'error') toast.show(p.message, 'error');
      else saveAs(p.name, 'Saved new plan');
    },
    onRename: (typed) => {
      const active = state.active;
      if (active === null) return;
      const r = store.renameConfig(active.id, typed);
      if (!r.ok) {
        toast.show(r.error.message, 'error');
        return;
      }
      setState({ active: { id: r.value.id, name: r.value.name }, ...refreshConfigs() });
      toast.show(`Renamed “${active.name}” to “${r.value.name}”.`);
    },
    onLoad: (id) => {
      const r = store.loadConfig(id);
      if (!r.ok) {
        toast.show(r.error.message, 'error');
        setState(refreshConfigs());
        return;
      }
      if (showConfig(r.value)) toast.show(`Loaded “${r.value.name}”.`);
    },
    onDelete: (id) => {
      const entry = state.configs.find((c) => c.id === id);
      const r = store.deleteConfig(id);
      if (!r.ok) {
        toast.show(r.error.message, 'error');
        return;
      }
      setState({ active: state.active?.id === id ? null : state.active, ...refreshConfigs() });
      toast.show(`Deleted “${entry?.name ?? 'plan'}”. The layout is still on the plan, unsaved.`);
    },
    onExport: (typed) => {
      const r = exportFile(state.history.present, state.active, typed, systemClock(), plan);
      if (!r.ok) {
        toast.show(r.message, 'error');
        return;
      }
      download(r.value.fileName, r.value.text);
      toast.show(`Exported “${r.value.config.name}” as ${r.value.fileName}.`);
    },
    onImport: (file) => {
      if (file.size > MAX_IMPORT_BYTES) {
        toast.show(`Import failed: ${file.name} is too large to be a bathroom plan.`, 'error');
        return;
      }
      file.text().then(
        (text) => {
          // Validated and migrated by the store, which stores it under a new id; nothing changes on failure.
          const r = store.importConfig(text);
          if (!r.ok) {
            toast.show(r.error.message, 'error');
            return;
          }
          if (showConfig(r.value, refreshConfigs())) toast.show(`Imported “${r.value.name}” from ${file.name}.`);
        },
        () => toast.show(`Import failed: could not read ${file.name}.`, 'error'),
      );
    },
  });

  const sideColumn = document.createElement('div');
  sideColumn.className = 'side-column';
  sideColumn.append(editPanel, configsPanel.element, createInfoPanel(ESTIMATES));
  shell.main.append(sideColumn);
  root.append(toast.element);

  const screenSize = (): ScreenSize => {
    const r = svg.getBoundingClientRect();
    return { width: r.width, height: r.height };
  };

  // --- 3D view (lazy) ------------------------------------------------------------------------------------------

  let threeModule: Promise<typeof import('../three/view.ts')> | null = null;
  let threeView: ThreeView | null = null;
  let threeLoading = false;
  // The (phase, layout) the 3D meshes were built from, so unrelated renders don't rebuild the scene.
  let threeShown: { phase: Phase; layout: unknown } | null = null;
  // First-person walk mode in the 3D view (FEAT-016). Always reset to orbit when the 3D view is torn down.
  let walking = false;

  /** Walls to collide with (current phase, doors and barn doors open) and the start pose, for walk mode. */
  const walkWorld = (): WalkWorld => {
    const obstacles = walkObstacles(plan, state.phase, state.history.present);
    return { obstacles, start: walkStart(plan, state.phase, obstacles) };
  };

  const toggleWalk = (): void => {
    if (threeView === null) return;
    const next = !walking;
    if (threeView.setCameraMode(next ? 'walk' : 'orbit')) {
      walking = next;
      if (walking) threeView.canvas.focus({ preventScroll: true });
      render();
    }
  };

  const showThreeStatus = (text: string | null, kind: 'loading' | 'error' = 'loading'): void => {
    threeStatus.hidden = text === null;
    threeStatus.textContent = text ?? '';
    threeStatus.dataset.kind = kind;
  };

  const sceneModel = (): SceneModel => {
    threeShown = { phase: state.phase, layout: state.history.present };
    return buildSceneModel(plan, state.phase, state.history.present);
  };

  /** Shows, updates or tears down the 3D view to match `state.mode`. */
  const syncThree = (): void => {
    const show3d = state.mode === '3d';
    svg.style.display = show3d ? 'none' : '';
    threeArea.hidden = !show3d;
    if (!show3d) {
      if (threeView !== null) {
        threeView.dispose();
        threeView = null;
      }
      threeShown = null;
      walking = false;
      return;
    }
    if (threeView !== null) {
      if (threeShown?.phase !== state.phase || threeShown.layout !== state.history.present) threeView.setModel(sceneModel());
      return;
    }
    if (threeLoading) return;
    threeLoading = true;
    showThreeStatus('Loading the 3D view…');
    threeModule ??= import('../three/view.ts');
    threeModule.then(
      (m) => {
        threeLoading = false;
        if (state.mode !== '3d' || threeView !== null) return;
        const r = m.mountThreeView(threeArea, sceneModel(), {
          walkWorld,
          onCameraMode: (mode) => {
            walking = mode === 'walk';
            render();
          },
        });
        if (r.ok) {
          threeView = r.view;
          showThreeStatus(null);
          // Enables the walk toggle now that the view exists.
          render();
        } else {
          showThreeStatus(r.reason, 'error');
        }
      },
      () => {
        threeLoading = false;
        threeModule = null;
        showThreeStatus('The 3D view could not be loaded. The 2D plan still works.', 'error');
      },
    );
  };

  const render = (): void => {
    const after = state.phase === 'after';
    const canEdit = editable();
    const readOnlyReason = after ? VIEW_ONLY_3D : undefined;
    const active = document.activeElement;
    const hadObjectFocus = active instanceof SVGElement && svg.contains(active) && active.closest('.obj') !== null;
    const layout = state.history.present;
    const issues = after ? validate(layout, plan) : [];
    const keepClear = after ? keepClearToShow(zones, issues, state.history.drag !== null) : null;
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
              keepClear: keepClear ?? undefined,
            }
          : { grid: state.grid },
      ),
    );
    toolbar.update({
      phase: state.phase,
      mode: state.mode,
      walk: state.mode === '3d' && walking,
      canWalk: state.mode === '3d' && threeView !== null,
      zoomPercent: zoomPercent(state.view),
      grid: state.grid,
      canUndo: canEdit && canUndo(state.history),
      canRedo: canEdit && canRedo(state.history),
    });
    palette.update({ editable: canEdit, readOnlyReason });
    props.update({ editable: canEdit, selected: selectedObject(state), readOnlyReason });
    issuesPanel.update({ editable: after, issues, objects: layout.objects });
    configsPanel.update({ configs: state.configs, listError: state.configsError, active: state.active });
    // Re-rendering replaces the object elements; keep keyboard focus on the selection across renders.
    syncThree();
    if ((hadObjectFocus || focusSelection) && canEdit && state.selection !== null) {
      const el = svg.querySelector<SVGElement>(`[data-testid="obj-${CSS.escape(state.selection)}"]`);
      el?.focus({ preventScroll: true });
    }
    focusSelection = false;
  };

  const setState = (patch: Partial<AppState>): void => {
    const prev = state;
    state = { ...state, ...patch };
    // The selection only exists in the editable After phase and must name an existing object.
    if (state.selection !== null && selectedObject(state) === null) state = { ...state, selection: null };
    render();
    if (state.history.present !== prev.history.present || state.active !== prev.active) autosave.schedule();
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
    onMode: (mode) => {
      if (mode === state.mode) return;
      // Cancel any drag in progress before leaving the 2D plan.
      const history = state.history.drag !== null ? cancelDrag(state.history) : state.history;
      dragHandle = null;
      setState({ mode, history });
      // The SVG had no size while hidden; frame it again if the user hasn't zoomed or panned.
      if (mode === '2d' && autoFit) fit();
    },
    onZoomIn: () => userView(zoomIn(state.view, screenSize())),
    onZoomOut: () => userView(zoomOut(state.view, screenSize())),
    onZoomFit: () => {
      autoFit = true;
      fit();
    },
    onWalk: toggleWalk,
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
  if (restoredName !== '' && state.active === null) configsPanel.setName(restoredName);
  if (startupMessages.length > 0) {
    const kind = startupMessages.some((m) => m.kind === 'error') ? 'error' : 'info';
    toast.show(startupMessages.map((m) => m.text).join(' '), kind);
  }
  new ResizeObserver(() => {
    if (autoFit) fit();
  }).observe(planArea);
  fit();

  return { getState: () => state, setState };
}
