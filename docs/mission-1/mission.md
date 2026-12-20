# Bathroom Remodel Planner (Mission 1)

## Plan Overview

We are remodeling the 2nd floor of the new house. Today it has two bedrooms (Upper NW and Upper SW). Between them sit a small
bathroom (5'0" × 7'11"), four closets and the west half of the upper hallway. The remodel:

- Removes every closet in the central band. The bathroom grows to fill the band from the west exterior wall to a new
  east wall (the **green line**).
- Adds a sliding **barn door** on each bedroom wall of the bathroom (the **blue lines**). Each door slides along the
  bedroom side of the wall.
- Closes the current east-side bathroom door from the hallway. The new east wall carries the countertop and sink and
  runs as long as possible.
- Keeps the short wall segment that holds the sewer stack (the **red line**). This segment can't move.
- Uses the SW bedroom for the bed. The NW bedroom becomes a walk-in closet with built-in cabinetry, a sitting area and a
  large mirror. Nothing may block the north window.
- Has a uniform 10 ft ceiling.

Mission 1 builds a **static, browser-only web app**. It shows a measured top-down plan of this floor, toggles between
the **Before** layout and the **After** layout, and lets us add, delete, move and resize the bathtub, toilet and vanity
counter in the After layout. Named configurations are saved in browser storage. There is no backend.

Stretch milestones add furniture (king bed, closet cabinetry, couch, mirror) and a 3D walk-through.

Sources: `docs/project_design.md`, `docs/sources/*.pdf` (Pillar To Post measurements, quoted at ±5%),
`docs/sources/markup.png` (desired outcome) and `docs/sources/example-closet.png` (closet inspiration).

## Expected Functionality (milestones)

### Milestone 1: Measured floor plan with Before/After toggle
- Encode the 2nd-floor geometry in inches, in one data module: exterior walls, interior walls, windows, doors, the
  stair opening and the hallway. Every value comes from the PDFs and can be traced back to them.
- Render the plan as scalable SVG with a north arrow, room labels, dimension callouts and an optional 6" / 1 ft grid.
  The plan supports zoom and pan.
- A **Before / After** toggle:
  - **Before:** the closets, the original bathroom walls, the east bathroom door and the original fixtures (tub, toilet,
    sink) as measured.
  - **After:** the closets are removed, the bathroom is enlarged to the green wall, both barn doors are drawn with
    their slide tracks, the east door is walled in and the red sewer-stack wall is highlighted.
- The cursor position is shown in feet and inches.

### Milestone 2: Edit the bathroom fixtures in the After layout
- A palette for adding a **bathtub**, **toilet** and **vanity counter** (with sink). Each has a realistic default
  size: tub 60"×30", toilet 28"×18" with 30" clearance width, counter 22" deep.
- Select, **move** (drag or arrow keys, snapping to 1" and to walls), **resize** (handles plus numeric W/D inputs),
  **rotate** in 90° steps and **delete**.
- Constraints:
  - The red sewer-stack wall can't be selected, moved, resized or deleted, and fixtures can't overlap it.
  - Fixtures stay inside the bathroom.
  - The counter snaps flush to the green wall by default.
  - Overlaps and clearance problems are flagged visually but still allowed: toilet clearance of 15" from center to
    the side, and a 21" front clearance per common code guidance.
- Undo/redo for edits.
- The Before layout stays read-only.

### Milestone 3: Saved configurations
- Save, Save As, load, rename and delete **named configurations** in `localStorage`.
- Autosave the working draft, so a reload restores the last state.
- Export and import a configuration as a JSON file, so one can be shared between browsers. Imports are
  schema-validated and the stored format is versioned.

### Milestone 4 (stretch): Bedroom furnishings
- Add a king bed (76"×80") to either bedroom, normally the SW bedroom.
- Add closet cabinetry modules, a couch or loveseat, and a full-length mirror to the NW bedroom.
- The same move, resize, rotate and delete tools apply. A keep-clear zone in front of the north window
  flags any object placed there. The object can still be placed.
- The barn-door slide paths are drawn as keep-clear zones too.

### Milestone 5 (stretch): 3D walk-through
- A **2D / 3D** toggle builds a Three.js scene from the same plan model: 10 ft walls, window and door openings, and
  extruded blocks for the fixtures and furniture.
- Orbit view and first-person walk mode (WASD and mouse-look, with collision against walls).
- Objects are still created and edited only in 2D. 3D is view-only, which keeps editing simple.

## Environment Setup

- Node.js 20+ and npm, on macOS.
- The app lives at the repo root (`/Users/craigkelley/Projects/Bathroom`):
  - Vite + TypeScript (strict)
  - Source in `src/`, tests in `tests/`
- There's no framework. Plain TypeScript modules render to SVG; Three.js is added only in Milestone 5.
- `npm install` sets everything up. `docs/mission-1/init.sh` is idempotent and runs it.

## Infrastructure

- **Dev server:** Vite on **port 5317**, with `strictPort` set so it never falls back to a random port.
- **Preview server** (production build, used by validators): **port 5318**.
- **No backend, no network APIs, no accounts.** All persistence is `localStorage` under a single namespaced key
  prefix (`bathroom-planner:`).
- Off-limits:
  - `docs/sources/` (read-only inputs)
  - `docs/project_design.md`
  - deploying or publishing anything externally

## Testing Strategy

- **Unit tests (Vitest):**
  - geometry model
  - unit conversion (inches ↔ ft-in)
  - collision and containment rules
  - the red-wall immutability rule
  - snapping
  - undo/redo stack
  - serialization: schema validation and version migration
- **End-to-end tests (Playwright, Chromium):** run against the Vite preview build.
  - Toggle Before/After.
  - Add, move, resize and delete each fixture type.
  - Try to edit the red wall.
  - Save, reload and load configurations.
  - Export and import.
- `npm run typecheck`, `npm run lint` (ESLint) and `npm test` must pass for every feature. `npm run test:e2e` must
  pass at each milestone.

## User Testing Strategy

A user-testing validator drives the built app in a real browser (Playwright / browser automation) at the end of each
milestone and collects evidence:

- screenshots of Before and After
- screenshots before and after each edit
- console-error capture
- `localStorage` contents after saves

It checks the plan against the source PDFs: room dimensions in the rendered SVG must be within 1" of the encoded
values, and the encoded values must match the PDFs.

## Non-Functional Requirements

- Runs as static files. `npm run build` produces `dist/`, which can be opened from any static host.
- Supports current Chrome, Safari and Firefox on desktop. Mobile is not required, but the layout must not break on a
  tablet-width viewport.
- Accuracy: all model geometry is stored in inches, with no pixel values in the model. Display is ft-in to ¼".
- Performance: dragging stays smooth (no visible lag) with 50 objects on the plan.
- Accessibility: keyboard-operable selection and movement, plus visible focus indicators.
- No runtime dependencies beyond Three.js (M5). Dev dependencies are limited to Vite, TypeScript, Vitest, Playwright
  and ESLint.
- **Measurement caveat:** the PDFs are ±5%. Some interior positions are estimated from the drawings: the exact red
  wall length, the closet depths and the wall thicknesses. Each of these lives in a single, clearly named constant so
  it can be corrected after field-measuring, and each is marked as estimated in the UI's info panel.
