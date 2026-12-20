# Architecture: Bathroom Remodel Planner (Mission 1)

## System Overview

This is a static single-page app: Vite and strict TypeScript, with no framework and no backend. The core is the
**plan model** in `src/model/`. It is pure TypeScript with no DOM access, which makes it fully unit-testable, and it
describes the fixed building geometry in inches. On top of the model sits a **layout**: the user-editable list of
placed objects.

Rendering is a pure function:

```
render(plan: FloorPlan, phase: 'before'|'after', layout: Layout, view: ViewState) -> SVG DOM
```

User input is turned into **commands** on an undo/redo history. Every committed change re-renders the plan and
triggers a debounced autosave to `localStorage`. The 3D view (M5) is a second renderer over the same
`(plan, phase, layout)` data.

```
 ┌────────────┐   commands    ┌──────────────┐   state    ┌──────────────┐
 │  src/ui/*  │ ────────────▶ │ model/history│ ─────────▶ │ render/svg   │ ─▶ <svg>
 │ (toolbar,  │               │ + model/rules│            │ three/scene  │ ─▶ <canvas> (M5)
 │  panels,   │ ◀──────────── │ (validate)   │            └──────────────┘
 │  pointer)  │   issues       └──────┬───────┘
 └────────────┘                       │ debounced
                                      ▼
                               store/localStore ─▶ localStorage ("bathroom-planner:*")
```

## Coordinate System & Units

- All model values are **inches**.
- The origin `(0,0)` is the **interior NW corner of the NW bedroom**. +x points east and +y points south.
- Interior building width is `137"` (11'5"), from x=0 to x=137.
- All walls are **axis-aligned rectangles** `{x, y, w, h}`. Diagonal walls are not needed.
- Display uses ft-in to the nearest ¼", via `formatFtIn(inches)`. For example, `formatFtIn(148)` returns `12'4"`.

## Reference Geometry (`src/model/floorplan.ts`)

Each value below is a named, exported constant in `floorplan.ts`, with its source in a comment. Values marked **EST**
are estimated from the drawings; the info panel lists them as "estimated — verify in field".

| Constant | Value (in) | Source |
|---|---|---|
| `INTERIOR_WIDTH` | 137 | PDF (11'5") |
| `PARTITION_T` (interior wall thickness) | 4 | EST |
| `EXTERIOR_T` (drawn outside the interior box) | 6 | EST |
| `NW_DEPTH` (NW bedroom N–S) | 148 | PDF (12'4") |
| `BAND_DEPTH` (central band N–S, which is also the hallway length) | 124 | PDF (10'4") |
| `SW_DEPTH` (SW bedroom N–S) | 159 | PDF (13'3") |
| `BATH_WIDTH` (west part of band, W–E) | 95 | PDF (7'11") |
| `HALL_WIDTH` | 38 | PDF (3'2") |
| `BATH_DEPTH_ORIG` | 60 | PDF (5'0") |
| `CLOSET_DEPTH` (N and S closets) | 28 | EST: (124 − 60 − 2×4)/2 |
| `STACK_WALL_LEN` (red wall, measured from the west wall) | 48 | EST from markup |

Derived y-bands, from north to south:

| Band | y range |
|---|---|
| NW bedroom | 0–148 |
| North bedroom wall | 148–152 |
| North closet | 152–180 |
| **Old N bath wall** | 180–184 (red wall = x 0–48 of this) |
| Original bath | 184–244 |
| Old S bath wall | 244–248 |
| South closet | 248–276 |
| South bedroom wall | 276–280 |
| SW bedroom | 280–439 |

On x:

| Area | x range |
|---|---|
| Bath and closets | 0–95 |
| Hallway west wall (the **green wall** in After) | 95–99 |
| Hallway | 99–137 |

### Walls and openings

Each wall is `{ id, rect, kind, phases }`.

- `kind`: one of `exterior`, `partition`, `closet`, `bath`, `stack` or `new`.
- `phases`: a subset of `['before', 'after']`.

| Phase | Walls |
|---|---|
| Before only | Closet walls, the original N/S bath walls (except the stack segment), the small linen-closet walls by the hallway, and the east bath door |
| After only | Infill where the east bath door was (making the green wall solid), and the barn-door openings and tracks |
| Both | Exterior walls, both bedroom/band walls, the hallway west wall (x 95–99), and the stack wall `x 0–48, y 180–184` |

The stack wall has `kind: 'stack'`, `immutable: true` and is rendered red in After.

Each opening is `{ id, wallId, along: number, width, kind, phases }`. `kind` is `window`, `door`, `barn-door` or
`stair`. All window and door positions are **EST** from the PDF drawing at about 1.59 px/in:

| Opening | Position | Width | Phases |
|---|---|---|---|
| NW north window | x 52–84 | 32" | both |
| NW west window | y 88–123 | | both |
| Bath west window | y 201–236 | | both |
| SW west window | y 292–321 | | both |
| SW south window | x 33–93 | | both |
| NW bedroom door (from hallway, on wall y148) | x 99–135 | | both |
| SW bedroom door (on wall y276) | x 99–135 | | both |
| Old closet doors (bedroom side) and old bath door (east wall) | y 212–242 | 30" | before only |
| Stair opening (east exterior wall) | y 205–241 | 36" wide, 56" run east | both |
| **Barn doors** (after) | north on wall y148, south on wall y276, both x 50–86 | 36" | after |

Each barn-door panel is 38" wide and slides **west**, along the bedroom-side face of the wall. Its track is drawn from
x 12 to x 88. The opening position, width and slide direction are constants (`BARN_N_*`, `BARN_S_*`).

### Rooms (polygons, for labels and containment)

| Room | x | y | Phases |
|---|---|---|---|
| `nw-bedroom` | 0–137 | 0–148 | both |
| `sw-bedroom` | 0–137 | 280–439 | both |
| `hallway` | 99–137 | 152–276 | both |
| `bathroom` (Before) | 0–95 | 184–244 | before |
| `bathroom` (After) | 0–95 | 152–276, minus the stack wall rect | after |

### Default fixtures

- **Before** fixtures are fixed and read-only:
  - tub `x 0–30, y 184–244` (60×30, along the west wall)
  - toilet centered at x 46 against y 184, 18×28
  - vanity `x 55–84, y 186–205`
- **After** default layout (the "Starter" preset):
  - tub and toilet in their original positions (the plumbing is there)
  - counter 22" deep, flush to the green wall (`x 73–95`), y 160–268 (108" long)

## Components

| Module | Responsibility | Milestone |
|---|---|---|
| `src/model/units.ts` | `formatFtIn`, `parseFtIn` (accepts `5'3"`, `63`, `5' 3 1/2"`), rounding to ¼" | M1 |
| `src/model/geometry.ts` | Rect/point types, `rectsOverlap`, `rectContains`, `rotateFootprint(obj)` returning the axis-aligned rect at 0/90/180/270° | M1 |
| `src/model/floorplan.ts` | Constants above; `buildFloorPlan(): FloorPlan` returning walls, openings, rooms and defaults; `wallsFor(phase)` | M1 |
| `src/render/viewport.ts` | Inches↔screen transform, zoom (wheel, buttons, 25%–800%) and pan (drag on empty space or space+drag); the **only** place pixels exist | M1 |
| `src/render/svgPlan.ts` | Draws walls, openings (door swings, window lines, barn-door panels and tracks), room labels, dimension callouts, grid, north arrow and the stack wall highlight | M1 |
| `src/render/svgObjects.ts` | Draws placed objects as symbols (tub, toilet, counter with sink; furniture in M4), plus selection handles and issue highlights | M2 |
| `src/model/catalog.ts` | `ObjectKind` → `{label, defaultW, defaultD, minW, maxW, minD, maxD, allowedRooms, clearances, snapToWall?}` | M2 (extended M4) |
| `src/model/layout.ts` | `Layout = { schemaVersion: 1, objects: PlacedObject[] }`; `PlacedObject = { id, kind, cx, cy, w, d, rot: 0\|90\|180\|270 }`, with `(cx,cy)` the footprint center, `w` along local x and `d` along local y | M2 |
| `src/model/rules.ts` | `clampMove(obj, plan, layout)` for hard constraints; `validate(layout, plan): Issue[]` for soft issues | M2 |
| `src/model/snap.ts` | 1" grid snap; snaps an edge flush to a wall face within 3"; counter snaps to the green wall | M2 |
| `src/model/history.ts` | Command pattern (`AddObject`, `MoveObject`, `ResizeObject`, `RotateObject`, `DeleteObject`, `ReplaceLayout`), undo/redo stacks, max depth 200; one drag = one command | M2 |
| `src/store/schema.ts` | Versioned `SavedConfig = { schemaVersion, id, name, createdAt, updatedAt, layout }`; `validateConfig(unknown)`; `migrate()` | M3 |
| `src/store/localStore.ts` | CRUD over `localStorage` (keys below); handles quota and parse errors gracefully | M3 |
| `src/ui/app.ts` | Bootstraps the app and owns app state `{phase, mode2d3d, layout, selection, history, activeConfigId}` | M1+ |
| `src/ui/toolbar.ts`, `palette.ts`, `props.ts`, `issues.ts`, `configs.ts`, `info.ts` | Panels | M1–M3 |
| `src/ui/pointer.ts` | Pointer and keyboard interaction: select, drag, resize handles, arrow nudge (1", Shift = 6"), Delete/Backspace, R to rotate, Ctrl/Cmd+Z / Shift+Z | M2 |
| `src/three/scene.ts`, `src/three/controls.ts` | 3D scene from `(plan, phase, layout)`; orbit and walk (WASD + pointer lock, wall collision, eye height 64") | M5 |

**Rule details** (`src/model/rules.ts`):

- **Hard constraints** (`clampMove`):
  - A bathroom fixture's footprint must lie inside the After bathroom.
  - No footprint may intersect the stack wall.
  - Furniture must lie inside its allowed room.
  - A move or resize that would break a hard constraint is clamped to the nearest valid position. If that's
    impossible, it is rejected and the object stays where it was.
- **Soft issues** (`validate`), each with an `objectId` and a `kind`:
  - `overlap`
  - `toilet-side-clearance`: less than 15" from the toilet's center to a wall or object
  - `toilet-front-clearance`: less than 21" clear in front
  - `blocks-window`: M4, a keep-clear zone 36" deep in front of the NW north window
  - `blocks-barn-door`: M4, a barn-door panel's slide path or the area in front of an opening

### Persistence keys

| Key | Contents |
|---|---|
| `bathroom-planner:draft` | `SavedConfig`-shaped working draft (autosave, debounced 500 ms) |
| `bathroom-planner:configs` | `[{id, name, updatedAt}]` index |
| `bathroom-planner:config:<id>` | Full `SavedConfig` |

Export downloads `<name>.bathroom-plan.json`. Import validates the file, migrates it, assigns a new id and adds it to
the list.

## UI Contract (stable `data-testid`s, used by e2e and validators)

### Toolbar and viewport

| testid | Element |
|---|---|
| `phase-before`, `phase-after` | Toggle buttons. The active one has `aria-pressed="true"`. The default is **after**. |
| `plan-svg` | The root `<svg>`. It carries `data-phase`. |
| `zoom-in`, `zoom-out`, `zoom-fit` | Zoom buttons |
| `grid-toggle` | Grid on/off |
| `cursor-readout` | Pointer position in ft-in |
| `wall-<id>` | Each wall. The stack wall is `wall-stack` and carries `data-immutable="true"`. |
| `room-<id>` | Each room |
| `opening-<id>` | Each opening. Barn doors are `opening-barn-n` and `opening-barn-s`. |
| `dim-<room-id>-width`, `dim-<room-id>-depth` | Dimension labels |
| `info-panel` | Lists the estimated constants |

### Editing (M2)

| testid | Element |
|---|---|
| `add-bathtub`, `add-toilet`, `add-counter` | Palette buttons. They are disabled in Before. |
| `obj-<id>` | Each placed object. It carries `data-kind`, `data-cx`, `data-cy`, `data-w`, `data-d`, `data-rot` (inches/degrees) and `data-selected`. |
| `handle-<n\|s\|e\|w\|ne\|nw\|se\|sw>` | Resize handles on the selected object |
| `prop-w`, `prop-d`, `prop-cx`, `prop-cy` | Numeric inputs that accept ft-in or inches |
| `btn-rotate`, `btn-delete`, `btn-undo`, `btn-redo` | Action buttons |
| `issues-panel` | Has one `issue-<kind>-<objectId>` child per issue. Issue objects also get `data-issue="true"`. |

### Configurations (M3)

| testid | Element |
|---|---|
| `config-name` | Name input |
| `btn-save`, `btn-save-as`, `btn-rename`, `btn-delete-config` | Config actions |
| `config-list` | List of `config-item-<id>`, each with a `data-name` |
| `btn-export` | Export button |
| `input-import` | `<input type=file>` |
| `toast` | Status and error messages |

### Later milestones

| testid | Element |
|---|---|
| `add-king-bed`, `add-closet-module`, `add-couch`, `add-mirror` | Furniture palette buttons (M4) |
| `mode-2d`, `mode-3d`, `three-canvas`, `walk-toggle` | 3D view controls (M5) |

## Invariants

1. Every model value is in inches. No pixel value exists outside `render/viewport.ts`.
2. The stack wall is present in both phases, can't be edited, and no object footprint ever intersects it. This holds
   after any move, resize, undo, redo, load or import.
3. Before is a read-only view. Nothing in Before can be added, selected for editing, saved or changed.
4. After-phase fixtures always lie within the After bathroom polygon. In M4, furniture lies within its allowed room.
5. `render` is a pure function of its inputs. Re-rendering the same state produces the same SVG.
6. Every user mutation of the layout goes through `history`, so it is undoable.
7. A stored config always passes `validateConfig`. Corrupt or unknown data is reported and never silently dropped:
   it is kept in place and a toast is shown.
8. Measured or estimated dimensions exist only in `floorplan.ts` and `catalog.ts`.

## Key Decisions & Rationale

- **SVG over Canvas for 2D.** Pointer and hit-testing are native, it is crisp at any zoom, it is easy to test
  (DOM + `data-*`), and the scale is small (fewer than 100 objects).
- **No framework.** The app has one screen and a handful of panels. Plain TS modules keep dependencies to Vite and
  Three.js, and keep the rendering pure and testable.
- **Axis-aligned walls and 90° rotation.** The real floor plan is entirely rectilinear. This keeps the collision math
  trivial and exact.
- **Center-based object coordinates.** Rotation doesn't move an object's position, and the `data-cx/cy` test hooks
  stay stable.
- **Hard constraints are clamped; soft constraints are flagged.** The user should be able to explore layouts that
  are too tight, while physically impossible states (inside a wall, outside the room) never happen.
- **3D is view-only.** The editing UX stays in 2D and 3D is a derived renderer. The project doc notes that 3D
  complicates object creation.
- **Port 5317 / 5318 with strictPort.** This avoids clashing with other Vite apps on the default 5173.

## As-Built Notes (updated by the orchestrator from worker handoffs)

These decisions were made during FEAT-002. Later features must follow them.

### Fixtures
- Fixtures in `floorplan.ts` are `FixtureSpec = {id, kind, cx, cy, w, d, rot}`. They are built on `Footprint` from
  `geometry.ts`.
- At `rot: 0`, `w` runs east–west and the fixture's front faces south. The Before tub and the Starter counter use
  `rot: 90`.
- FEAT-005 maps `plan.starterFixtures` straight to `PlacedObject`.

### Openings
`Opening.along` is the **absolute** coordinate along the wall's long axis. It is not an offset from the wall's start.

### IDs
These ids become the testids `wall-<id>`, `opening-<id>` and `room-<id>`.

- **Walls:** `ext-n`, `ext-s`, `ext-w`, `ext-e`, `bed-n`, `bed-s`, `hall-west` (the green wall, exported as
  `GREEN_WALL_ID`), `stack`, `bath-n`, `bath-s`, `closet-n-div`, `closet-s-div`, and `bath-door-infill` (After only).
- **Openings:** `win-nw-north`, `win-nw-west`, `win-bath-west`, `win-sw-west`, `win-sw-south`, `door-nw`, `door-sw`,
  `door-closet-n`, `door-closet-s`, `door-linen-n`, `door-linen-s`, `door-bath-east`, `stair`, `barn-n`, `barn-s`.
- **Before-only rooms:** `closet-n`, `closet-s`, `linen-n`, `linen-s`.

### Helpers
`floorplan.ts` exports these helpers:

- `wallsFor`, `openingsFor`, `roomsFor`, `fixturesFor`
- `roomFor`, `stackWall`
- `openingRect`, `stairRunRect`, `fixtureRect`
- `ESTIMATES`: 42 entries. The info panel should group them by category.

### Measurement judgment calls
These are recorded in `library/measurements.md`.

### Renderer (FEAT-003)
- `src/render/svgNode.ts` is a virtual SVG tree, which makes `renderPlan(plan, phase, view, {grid})` pure. Apply it to
  the DOM with `renderInto(svg, node)`. That call keeps the root `<svg>` element, so pointer capture survives
  re-renders.
- `plan-svg` carries `data-phase`, `data-zoom`, `data-scale`, `data-tx`, `data-ty` and `data-grid`.
- `cursor-readout` shows the position as ft-in text and also carries `data-x` and `data-y` in inches.
- Zoom: 100% = 1 CSS px per inch. The default view is fit-to-floor.
- An element marked `data-no-pan` (or anything inside one) does not start a pan. Placed objects must use it.
- `src/ui/app.ts` owns state and exposes `app.setState(...)`. `src/ui/toolbar.ts` builds toolbar groups. The shell
  `main` holds `.plan-area`. Side panels go in an `<aside>` appended to `main`.
- Rooms that get dimensions are listed in `DIMENSIONED_ROOMS` in `svgPlan.ts`.

### Fixtures and info panel (FEAT-004)
- Read-only Before fixtures and Starter fixtures are drawn by `src/render/svgObjects.ts` as `fixture-<id>` groups,
  e.g. `fixture-before-tub`. Each carries `data-readonly`. They are separate from `obj-<id>`, which is reserved for
  editable placed objects (M2).
- `renderPlan` draws `fixturesFor(phase)` by default. `options.fixtures` overrides this.
- **M2 must** turn the Starter fixtures into layout objects. In After it must then pass `options.fixtures: []` (or
  equivalent), so the Starter fixtures are not drawn twice. Draw the editable objects with the shared
  `renderFixtureSymbol`.
- The info panel (`src/ui/info.ts`) groups the estimates by constant-name prefix, using `ESTIMATE_CATEGORIES`.

### Object model (FEAT-005)
- **Clamp functions** (`clampMove`, `clampResize`, `clampRotate`, `placeNew`) return
  `{status: 'ok'|'clamped'|'rejected', obj}`.
  - On `rejected`, `obj` is the object's current state, or `null` for a new object.
  - On a drag, run `snapObject` and then `clampMove`.
  - Handles and the W/D inputs use `clampResize`.
- **Layouts never change in place.** `addObject`, `replaceObject` and `removeObject` return a new layout. All three
  refuse the id `stack`.
  - `starterLayout(plan)` returns the initial After layout.
  - Its objects keep the ids `starter-tub`, `starter-toilet` and `starter-counter`.
  - New object ids are `<kind>-<n>`.
- **`validate(layout, plan)`** reports `overlap`, `toilet-side-clearance` and `toilet-front-clearance`. There is at
  most one issue per object per kind. `issueObjectIds(issues)` gives the set of objects that get `data-issue`.
- **For M3:** `isLayout` and `invalidObjectIds` exist so imports can be checked.

### History (FEAT-006)
- **Immutable value.** `history.ts` is `{present, undoStack, redoStack, maxDepth, drag}`. App state holds `history` and
  renders `history.present`.
- **`execute(history, request, plan)`** returns `{history, status: 'ok'|'clamped'|'rejected'|'noop', obj, reason?}`.
  A `rejected` or `noop` edit adds no history entry.
- **Requests:**
  - add: `{type:'add', kind, at?}`
  - move: `{type:'move', id, cx, cy}`
  - resize: `{type:'resize', id, w, d, cx?, cy?}`
  - rotate
  - delete
  - replace-layout: used for load and reset
- **Drags:** `beginDrag`, `updateDrag`, `commitDrag` and `cancelDrag` turn one drag into one history entry.
  - The UI runs `snapObject` before calling `updateDrag`.
  - Undo during a drag cancels it.
  - Redo, `execute` and `beginDrag` commit any pending drag first.

### Editing UI (FEAT-007)
- **App state** holds `history` (`createHistory(starterLayout(plan))`) and `selection`. In After, editable objects are
  drawn as `obj-<id>` through `renderPlan(..., {objects, selectedId, fixtures: []})`. The Starter objects appear as
  `obj-starter-*`.
- **New modules:** `ui/palette.ts`, `ui/props.ts` and `ui/pointer.ts`. Keyboard shortcuts listen on `window` and
  ignore typing in inputs and any Ctrl/Meta/Alt combination.
  - The FEAT-008 hook points are marked in `pointer.ts`: the drag start in `onPointerDown` and the arrow keys in
    `onKeyDown`.
  - `createPropsPanel({onProp})`: the inputs are read-only until `onProp` is given. They show ft-in text and carry
    `data-inches`.
  - Resize handles go into or beside the selected `obj-<id>` in `svgObjects.ts`.
- **Re-rendering** replaces the object elements. `app.ts` puts focus back on the selected object after each render.
  The plan `<svg>` has `tabindex="-1"`.
- **Layout:** the side panels sit inside a `.side-column`, with `edit-panel` (palette and props) above `info-panel`.

### Move/resize (FEAT-008)
- **New module:** `src/model/drag.ts` computes the drag, handle and resize intent.
- **Resize handles** sit in a `resize-handles` group. That name is deliberately not `obj-*`, so that
  `[data-testid^="obj-"]` matches only placed objects.
  - Handle names are compass directions in the plan frame. On a rot-90 object, `handle-e` changes `d`.
  - Handles carry `data-handle`, `data-id` and `data-no-pan`.
- **`ObjectInputHost`** (in `pointer.ts`) provides `toModel`, `beginDrag(id, handle|null)`, `dragTo`, `endDrag`,
  `cancelDrag` and `nudgeSelected`. `app.ts`'s `edit()` returns a boolean.
- **Nudges** are not wall-snapped. A drag starts only after the pointer moves 4px. Escape cancels a drag.
- **The props panel** is wired. Typed values commit on Enter or blur and revert on Escape. Text typed for one object
  is discarded if the selection changes.

### Undo UI and issues (FEAT-009)
- **Undo/redo buttons:** `btn-undo` and `btn-redo` sit in the toolbar's "Edit history" group.
  - `ToolbarView.canUndo` and `canRedo` control whether they are enabled.
  - `ObjectInputHost.undo` and `redo` back them.
  - `historyShortcut()` maps the keyboard shortcuts.
- **Issues panel:** `issues-panel` is inside `edit-panel`. It carries `data-count` and an `issues-status` text element.
  Clicking an issue selects its object.
  - `PlanRenderOptions.issueIds` sets `data-issue="true"`, drawn as an amber highlight.
- **Known behaviors validators should expect:**
  - A toilet added with `add-toilet` lands in front of `starter-toilet`, which correctly raises a
    `toilet-front-clearance` issue.
  - Overlapping objects report side clearance as 0'0".
  - A handle drag shorter than 4px is ignored, so test drags must be at least about 4".

### Persistence (FEAT-010)
- **Full API guide:** `library/persistence.md`. In the app, wire the store as
  `createConfigStore({storage: window.localStorage, now: systemClock, newId: randomConfigId, plan})`. Every method
  returns a typed `StoreResult`. The error kinds are `corrupt`, `invalid`, `quota`, `storage`, `not-found` and
  `invalid-name`. Nothing throws.
- **Corrupt draft:** `saveDraft` returns `corrupt` until it is called with `{replaceCorrupt: true}`. That call first
  copies the bad text to `bathroom-planner:draft:corrupt`.
  - UI: show a toast on load and start from Starter.
  - The first autosave after the user's first edit passes `replaceCorrupt`.
- **Corrupt index:** all writes fail with `corrupt`. Show a toast. Individual configs still load.
- **The draft** is shaped like `SavedConfig` and uses the active config's id and name, which lets reload restore the
  active config name.

### Configurations UI (FEAT-011)
- **Module:** `src/ui/configs.ts`, with its rules listed in `library/persistence.md` under "Configurations UI".
- **Saving:**
  - Save updates the active plan only if the typed name matches it. Otherwise it creates a new plan.
  - Save As always creates a new plan. If no new name is typed, it is called "<name> (copy)".
  - Rename and Delete act on the active plan.
- **Delete** asks for confirmation in the panel (`confirm-delete`, `btn-confirm-delete`, `btn-cancel-delete`).
- **Loading** goes through history replace-layout, so it can be undone. Loading also switches to After.
- **Toast:** `toast.show(msg, 'error'|...)` is created in `app.ts`. It hides after 4 s, or 8 s for errors.
- **Draft autosave** is debounced 500 ms and also flushes on pagehide. The draft id is the active plan's id, or the
  reserved id `unsaved`.
- **New app state fields:** `active`, `configs` and `configsError`.

### Export/import (FEAT-012)
- **Details:** `library/persistence.md`, "Export / import".
- **Export** (`btn-export`) downloads a file built by `exportFile()` in `src/store/draft.ts` through a Blob URL.
  - The file is named after the active plan, else the typed name, else "Unsaved plan".
- **Import** uses `input-import`, a hidden file input inside the "Import…" label.
  - The store validates and migrates the file and gives it a new id. The plan is then loaded as an undoable
    replace-layout and becomes the active plan.
  - Any failure shows an "Import failed: …" toast and changes nothing. Files over 1 MB are refused.
- **Shared loading:** loading goes through the `showConfig` helper in `app.ts`.

### Furniture and keep-clear zones (FEAT-013)
- **Catalog:** the furniture kinds `king-bed`, `closet-module`, `couch` and `mirror` are allowed in either bedroom.
  - The bed defaults to the SW bedroom. The others default to the NW bedroom.
  - The closet module snaps to the NW bedroom's `ext-e` wall at rot 90.
- **Containment:** handled by the same clamp and history functions, through `allowedRooms`. The palette's bathroom
  fixtures are listed in `FIXTURE_KINDS`.
- **Zones:** `keepClearZones(plan, phase, {approachSides})` builds them. Zone ids:
  - `keep-clear-win-nw-north`
  - `keep-clear-barn-<n|s>-slide`
  - `keep-clear-barn-<n|s>-approach-<side>`
- **Decisions made by the orchestrator, 2026-12-20:**
  - **Zones are soft.** They raise flagged issues and never block placement, as the validation contract and the
    rules section say. mission.md's wording was corrected to match.
  - **Barn-door approach zones are bedroom-side only** (`BARN_APPROACH_SIDES = ['bedroom']`). Furniture lives only
    in the bedrooms. Turning on the bathroom-side zones would flag the Starter layout's counter and toilet and
    contradict the sealed M2 behavior.
- **Temporary furniture drawing:** furniture currently renders as plain rectangles. FEAT-014 adds the proper plan
  symbols, the palette and the hatched zones.

### Furniture UI (FEAT-014)
- **Palette:** the `palette-furniture` group holds `add-king-bed`, `add-closet-module`, `add-couch` and `add-mirror`.
  The buttons are disabled in Before.
- **Symbols:** `renderFixtureSymbol` draws each furniture kind, with proportions from `SYMBOL`.
- **Keep-clear layer:** `plan-keep-clear` is drawn hatched and ignores pointer events.
  - Each zone's testid is its zone id. It carries `data-x/y/w/h`, `data-zone-kind`, `data-part` and `data-intruded`.
  - While dragging, the layer has `data-mode="drag"` and shows every zone.
  - Otherwise it has `data-mode="issues"` and shows only the blocked zones. With nothing blocked, the layer is not
    drawn.
  - `keepClearToShow()` and `PlanRenderOptions.keepClear` are in `svgPlan.ts`.

### 3D view (FEAT-015)
- **`src/three/sceneModel.ts`** builds the scene geometry. It is pure and doesn't import Three.js.
  - `data-mesh-count` = 1 floor + wall pieces + objects. A wall with n openings becomes n+1 pieces, plus a lintel for
    each opening and a sill for each window.
  - Opening heights come from the ESTIMATE constants `OPENING_DOOR_HEAD` (80), `OPENING_WINDOW_SILL` (30) and
    `OPENING_WINDOW_HEAD` (80). The info panel now lists 45 estimates.
- **`src/three/view.ts`** is lazy-loaded the first time `mode-3d` is clicked. Without WebGL2 it shows a
  `three-status` message.
  - Its `setCameraMode` hook, together with the `ViewControls.animating`/`update(dt)` frame loop, is where FEAT-016's
    walk mode plugs in.
- **`src/three/controls.ts`** wraps `OrbitControls` behind the `ViewControls` interface.
- **Toolbar:** the "View" group holds `mode-2d` and `mode-3d`. Nothing can be edited in 3D.
- **Canvas attributes:** `three-canvas` carries `data-mesh-count`, `data-wall-mesh-count`, `data-object-mesh-count`,
  `data-phase`, `data-camera-mode` and `data-camera`.
- **Chunk sizes:** the initial chunk is about 85 kB with no Three.js. The lazy view chunk is about 554 kB
  (`chunkSizeWarningLimit` is 700).
- **Decision (orchestrator, accepted):** in 3D the stack wall is red in both phases, because it is the one wall that
  can never move. In 2D it is red only in After. The contract (VAL-3D-001) just says "the stack wall in red".

### Walk mode (FEAT-016)
- **Details:** `library/walk-mode.md`.
- **`src/three/walk.ts`** is pure; it doesn't import Three.js.
  - It sets `EYE_HEIGHT` to 64 and `WALK_RADIUS` to 9.
  - The obstacles are the current phase's walls, split around door and barn-door openings. Windows and the stair stay
    solid.
  - The walker starts in the SW bedroom at (68, 359.5), facing north.
- **Controls:** `walk-toggle` sits in the View group.
  - WASD or the arrow keys move, and Shift runs.
  - Looking uses pointer lock when available and falls back to dragging.
  - Escape returns to orbit.
- **Canvas attributes:** while walking, `data-camera` reads `x,y,64`, and `data-camera-yaw` gives degrees CCW from
  north.
- **Decision (orchestrator, accepted):** placed objects don't block the walker. The gap between the Starter toilet
  and counter is exactly the walker's 18" diameter. `walkObstacles(..., {objects: true})` exists but isn't used.
