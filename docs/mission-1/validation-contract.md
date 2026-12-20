# Validation Contract: Bathroom Remodel Planner (Mission 1)

This contract is black-box and checks behavior only. "Browser" means Playwright/Chromium (or the harness's browser
automation) running against the **preview build on http://localhost:5318**. Geometry is read from the `data-*`
attributes defined in `architecture.md` → UI Contract. Each assertion lists its milestone and validators.

## Area: PLAN — measured floor plan (M1)

### VAL-PLAN-001: Plan renders with the measured rooms

On load, `plan-svg` shows labeled rooms `room-nw-bedroom`, `room-sw-bedroom`, `room-hallway` and `room-bathroom`.
The dimension labels read:

- NW bedroom: 12'4" × 11'5"
- SW bedroom: 13'3" × 11'5"
- Hallway: 10'4" × 3'2"

**Milestone:** 1 · **Validators:** scrutiny, user-testing
**Tool:** browser
**Evidence:** screenshot, text of the `dim-*` labels

### VAL-PLAN-002: Geometry constants trace to the sources

`src/model/floorplan.ts` exports the constants named in the architecture's Reference Geometry table.

- Each has a source comment (`PDF …` or `ESTIMATE`).
- Unit tests assert room sizes of 148×137, 159×137 and 124×38, and the Before bath of 60×95.
- No dimension literal appears outside `floorplan.ts` or `catalog.ts`. Grep for magic numbers in `src/render` and
  `src/ui`.

**Milestone:** 1 · **Validators:** scrutiny
**Tool:** code review, `npm test`
**Evidence:** test output, review notes

### VAL-PLAN-003: Windows, doors and stairs are drawn

The plan shows:

- windows `opening-*` on the NW north wall, the NW west wall, the bath west wall, the SW west wall and the SW south
  wall
- the bedroom doors from the hallway
- the stair opening on the east side

**Milestone:** 1 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshot, a count of the `[data-testid^=opening-]` elements per phase

### VAL-PLAN-004: Zoom, pan, grid and cursor readout

- `zoom-in` and `zoom-out` change the scale.
- `zoom-fit` frames the whole floor.
- Dragging on empty space pans the plan.
- `grid-toggle` shows and hides the grid.
- Moving the pointer over the NW bedroom's interior NW corner shows about `0'0", 0'0"` in `cursor-readout`, within 1"
  at the default zoom.

**Milestone:** 1 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshots at 3 zoom levels, readout text

### VAL-PLAN-005: Units formatting and parsing

`formatFtIn` and `parseFtIn` round-trip correctly:

- `148` ↔ `12'4"`
- `63.5` ↔ `5'3 1/2"`
- plain inches
- rounding to the nearest ¼"
- bad input is rejected

**Milestone:** 1 · **Validators:** scrutiny
**Tool:** `npm test`
**Evidence:** test output

## Area: VIEW — Before/After (M1)

### VAL-VIEW-001: Before shows the original layout

After clicking `phase-before`:

- `plan-svg[data-phase=before]` is set.
- The closet walls, the original N and S bath walls, the east bath door and the original tub, toilet and vanity are
  visible.
- No barn doors are drawn.
- The bathroom room is 5'0" × 7'11".

**Milestone:** 1 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshot, presence or absence of specific testids

### VAL-VIEW-002: After shows the remodel

After clicking `phase-after`:

- The closets and the old bath walls are gone, except the stack wall.
- The bathroom spans the full central band: 10'4" × 7'11".
- `opening-barn-n` and `opening-barn-s` are drawn, with their tracks on the bedroom side.
- The east bath door is walled in: the green wall is continuous.

**Milestone:** 1 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshot

### VAL-VIEW-003: The stack wall is highlighted in both phases

`wall-stack` exists in both phases at x 0–48, y 180–184 (inches, from the `data-*` attributes or its bbox in model
units). It is styled red in After and carries `data-immutable="true"`.

**Milestone:** 1 · **Validators:** scrutiny, user-testing
**Tool:** browser
**Evidence:** screenshot, attributes

### VAL-VIEW-004: Info panel lists estimated measurements

`info-panel` lists every constant marked ESTIMATE, with its value in ft-in, and notes the PDFs' ±5% caveat.

**Milestone:** 1 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshot

## Area: FIX — bathroom fixture editing (M2)

### VAL-FIX-001: Add each fixture type

In After:

- `add-bathtub` places an `obj-*` with `data-kind=bathtub` and default 60×30.
- `add-toilet` places a toilet at 18×28.
- `add-counter` places a counter 22" deep, flush to the green wall: its east edge is at x=95.

Each new object is fully inside the bathroom and selected.

**Milestone:** 2 · **Validators:** scrutiny, user-testing
**Tool:** browser
**Evidence:** screenshot, `data-*` values

### VAL-FIX-002: Move by drag and keyboard with snapping

- Dragging a selected fixture changes `data-cx` and `data-cy` in whole inches.
- Arrow keys nudge by 1", and Shift+arrow nudges by 6".
- Dropping within 3" of a wall face snaps the edge flush to the wall.

**Milestone:** 2 · **Validators:** user-testing
**Tool:** browser
**Evidence:** before/after attribute values, screenshot

### VAL-FIX-003: Resize via handles and numeric inputs

- Dragging `handle-e` changes `data-w`.
- Typing `5'6"` into `prop-w` sets `data-w=66`.
- Sizes are clamped to the catalog minimum and maximum. For example, a tub can't shrink below 48".

**Milestone:** 2 · **Validators:** user-testing
**Tool:** browser
**Evidence:** attribute values

### VAL-FIX-004: Rotate and delete

- `btn-rotate` (or R) cycles `data-rot` through 0, 90, 180 and 270, and swaps the drawn footprint.
- `btn-delete` (or Delete/Backspace) removes the object.

**Milestone:** 2 · **Validators:** user-testing
**Tool:** browser
**Evidence:** attributes, the object count

### VAL-FIX-005: Fixtures stay inside the bathroom

- Dragging a fixture toward a bedroom, the hallway or past an exterior wall stops it at the bathroom boundary.
- Resizing past the boundary is clamped.
- Unit tests cover `clampMove` for each edge.

**Milestone:** 2 · **Validators:** scrutiny, user-testing
**Tool:** browser, `npm test`
**Evidence:** attribute values, test output

### VAL-FIX-006: The stack wall is immutable and impassable

- `wall-stack` can't be selected.
- No handles appear on it.
- Delete has no effect on it.
- No fixture can be moved or resized to overlap it. Attempts are clamped or rejected.
- The rule is enforced in the model (unit-tested), not only in the UI.

**Milestone:** 2 · **Validators:** scrutiny, user-testing
**Tool:** browser, `npm test`
**Evidence:** screenshot, test output

### VAL-FIX-007: Soft issues are flagged, not blocked

- Overlapping two fixtures is allowed. Both get `data-issue="true"` and `issues-panel` lists `issue-overlap-*`.
- A toilet with less than 15" from its center to a side obstruction, or less than 21" clear in front, lists the
  matching `issue-toilet-*`.
- Fixing the layout clears the issue.

**Milestone:** 2 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshots, issue list

### VAL-FIX-008: Before is read-only

In Before:

- The palette buttons are disabled.
- Objects can't be selected or dragged.
- Keyboard shortcuts don't change anything.
- Switching back to After shows the After layout unchanged.

**Milestone:** 2 · **Validators:** user-testing
**Tool:** browser
**Evidence:** attribute values before and after

## Area: HIST — undo/redo (M2)

### VAL-HIST-001: Undo/redo every edit type

- After add, move (a whole drag = 1 step), resize, rotate and delete, `btn-undo` / Cmd+Z restores each prior state
  exactly.
- `btn-redo` / Shift+Cmd+Z reapplies the edits.
- A new edit after an undo clears the redo stack.

**Milestone:** 2 · **Validators:** scrutiny, user-testing
**Tool:** browser, `npm test`
**Evidence:** attribute snapshots, test output

## Area: STORE — saved configurations (M3)

### VAL-STORE-001: Save and load named configurations

- Entering a name and clicking `btn-save` adds a `config-item-*` with that name.
- `localStorage` holds `bathroom-planner:config:<id>` and the index entry.
- Edit the layout, then click the config item: the saved layout is restored exactly.

**Milestone:** 3 · **Validators:** scrutiny, user-testing
**Tool:** browser
**Evidence:** screenshots, a `localStorage` dump

### VAL-STORE-002: Save As, rename and delete

- `btn-save-as` creates a second config, leaving the first unchanged.
- `btn-rename` changes the name shown in the list and in storage.
- `btn-delete-config` (after a confirmation) removes the item and its storage key.

**Milestone:** 3 · **Validators:** user-testing
**Tool:** browser
**Evidence:** list contents, `localStorage` dump

### VAL-STORE-003: Autosave draft survives reload

After an edit and about 1 s of waiting, reloading the page restores the identical After layout and the active config
name.

**Milestone:** 3 · **Validators:** user-testing
**Tool:** browser
**Evidence:** attribute snapshots before and after reload

### VAL-STORE-004: Export and import JSON

- `btn-export` downloads `<name>.bathroom-plan.json` containing `schemaVersion` and `layout`.
- Importing that file via `input-import` in a cleared browser recreates an equal layout under a new id.

**Milestone:** 3 · **Validators:** scrutiny, user-testing
**Tool:** browser
**Evidence:** downloaded file, attribute snapshots

### VAL-STORE-005: Bad data is handled safely

Each of these shows an error `toast` and changes no existing data:

- importing malformed JSON
- importing a wrong schema
- importing a layout with an object overlapping the stack wall or outside the bathroom
- a corrupted `localStorage` value

The app still loads. Unit tests cover `validateConfig` and `migrate`.

**Milestone:** 3 · **Validators:** scrutiny, user-testing
**Tool:** browser, `npm test`
**Evidence:** toast text, test output

## Area: FURN — bedroom furnishings (M4, stretch)

### VAL-FURN-001: Add a king bed

`add-king-bed` places `data-kind=king-bed` at 76×80 in the SW bedroom by default. It can be moved, rotated, resized and
deleted with the same tools, and it stays inside a bedroom.

**Milestone:** 4 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshot, attributes

### VAL-FURN-002: Closet furnishings in the NW bedroom

`add-closet-module`, `add-couch` and `add-mirror` place their objects in the NW bedroom, with catalog sizes:

- closet module: 24" deep, 36" wide by default
- couch: 72×34
- mirror: 30×2

Closet modules snap flush to walls.

**Milestone:** 4 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshot, attributes

### VAL-FURN-003: Keep-clear zones

- Placing any object within 36" in front of the NW north window flags `issue-blocks-window-*`.
- Placing an object in a barn-door panel's slide path, or in front of its opening, flags `issue-blocks-barn-door-*`.
- Both zones are drawn hatched while an object is being dragged.

**Milestone:** 4 · **Validators:** scrutiny, user-testing
**Tool:** browser, `npm test`
**Evidence:** screenshots, test output

### VAL-FURN-004: Furniture persists

Furniture is included in save, load, autosave, export and import, and in undo/redo.

**Milestone:** 4 · **Validators:** user-testing
**Tool:** browser
**Evidence:** `localStorage` dump, attribute snapshots

## Area: 3D — walk-through (M5, stretch)

### VAL-3D-001: 3D view matches the plan

`mode-3d` shows `three-canvas` with:

- 10 ft walls for the current phase
- window and door openings cut out
- the stack wall in red
- every placed object as a block with the right footprint and a catalog height

`mode-2d` returns to the plan, with the same layout and selection.

**Milestone:** 5 · **Validators:** scrutiny, user-testing
**Tool:** browser
**Evidence:** screenshots of 2D and 3D from above, scene object count vs layout count

### VAL-3D-002: Orbit and walk modes

- The default orbit view rotates and zooms around the floor.
- `walk-toggle` enters first-person: WASD moves at an eye height of 64", the mouse looks around, and walls block
  movement. The barn-door openings are passable.

**Milestone:** 5 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshots after scripted moves, the camera position not passing through a wall

### VAL-3D-003: 3D is view-only and lazy-loaded

- No editing controls are active in 3D.
- Three.js is code-split, so the initial 2D bundle doesn't include it. Check the build output chunk sizes.
- There are no console errors when toggling 2D/3D 10 times.

**Milestone:** 5 · **Validators:** scrutiny, user-testing
**Tool:** browser, build output
**Evidence:** build log, console log

## Area: QUAL — engineering quality (all milestones)

### VAL-QUAL-001: Green build per milestone

These all pass with zero errors:

- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run build`
- `npm run test:e2e`

**Milestone:** 1 · **Validators:** scrutiny
**Tool:** services.yaml commands
**Evidence:** command output

### VAL-QUAL-002: No console errors, no network calls

Over a full session, these produce zero console errors and no requests other than to `localhost:5318`:

- toggle the phase
- add and edit each fixture type
- save, reload and load

**Milestone:** 3 · **Validators:** user-testing
**Tool:** browser
**Evidence:** console and network logs

## Cross-Area Flows

### VAL-CROSS-001: Design → save → compare → restore

1. In After, delete the starter counter and add a new counter flush to the green wall, 96" long.
2. Move the toilet 6" south and save the layout as "Option A".
3. Toggle to Before, then back. "Option A" is unchanged.
4. Save As "Option B" and rotate the tub.
5. Load "Option A": the tub is unrotated.
6. Reload the page: the "Option A" draft is restored.

**Milestone:** 3 · **Validators:** user-testing
**Tool:** browser
**Evidence:** screenshots at each step, `localStorage` dump

### VAL-CROSS-002: The stack wall survives every path

The stack wall is still present, unchanged and unoverlapped after all of these:

- adding fixtures
- an attempted overlap via drag
- an attempted overlap via numeric input
- undo and redo
- importing a crafted file that overlaps it (rejected)
- reload

**Milestone:** 3 · **Validators:** scrutiny, user-testing
**Tool:** browser
**Evidence:** `wall-stack` attributes at each step, toast text
