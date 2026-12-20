# Bathroom

Remodel Time!

**Bathroom Remodel Planner** is a static web app that runs entirely in the browser. It shows a measured top-down plan
of the 2nd floor, so we can plan the bathroom remodel and the two bedrooms around it.

- Built with Vite and strict TypeScript. There is no framework and no backend.
- Saved plans live in the browser's `localStorage`.
- The planning docs are in `docs/mission-1/`.

## Quick start

You need Node.js 20 or newer, and npm.

```sh
npm install
npm run dev
```

Then open **http://localhost:5317**.

To run the production build locally instead:

```sh
npm run build
npm run preview          # http://localhost:5318
```

`npm run build` writes static files to `dist/`. The files use relative paths, so you can also open them from any
static host. Opening `dist/index.html` directly from disk may not work, because browsers restrict module scripts on
`file://`.

## Using the planner

### Plan view
- Use **Before / After** in the toolbar to switch between the original layout and the remodel.
- In **After**, the closets are gone and the bathroom fills the central band.
  - The red wall holds the sewer stack. It can't be moved or edited.
  - The green wall is where the vanity goes.
  - The blue lines are the barn doors, which slide on the bedroom side.
- **Zoom** with the toolbar buttons or the mouse wheel. **Pan** by dragging empty space. **Fit** reframes the whole
  floor.
- **Grid** shows or hides the grid. The cursor position is shown in feet and inches.
- The info panel lists every measurement that was **estimated** from the drawings. Verify these in the field.

### Editing (After only)
- The palette adds a **bathtub**, **toilet** or **counter** to the bathroom.
- The **Furniture** group adds a king bed, a closet module, a couch or a mirror to the bedrooms.
- Click an object to select it. **Tab** cycles through objects.
- To move an object, drag it or use the arrow keys (1" steps; Shift moves 6"). Objects snap to whole inches and to
  nearby walls.
- To resize, drag the handles or type a size in the W / D fields. `5'6"` and `66` both work.
- **R** or **Rotate** turns the object 90°. **Delete**, **Backspace** or the **Delete** button removes it.
- **Undo / Redo:** the buttons, Cmd/Ctrl+Z, or Shift+Cmd/Ctrl+Z.
- Objects always stay inside their room and never overlap the sewer-stack wall.
- The **Issues** panel lists overlaps, toilet clearance problems, and objects blocking the north window or a barn
  door. These are warnings; nothing is blocked.

### Saving
- Type a name, then click **Save** or **Save As**. Click a saved plan in the list to load it. You can also
  **Rename** or **Delete** a plan.
- Your work autosaves, so reloading the page picks up where you left off.
- **Export** downloads `<name>.bathroom-plan.json`. **Import** loads that file into another browser.

### 3D
- **3D** shows an orbit view: drag to rotate, scroll to zoom.
- **Walk** starts a first-person walk-through. W/A/S/D or the arrow keys move you, and Shift runs.
  - To look around, click to capture the mouse, or drag.
  - Esc goes back to the orbit view.
- 3D is view-only. Switch back to **2D** to edit.

## Development commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the Vite dev server on http://localhost:5317 (strict port) |
| `npm run build` | Type-checks, then builds static files into `dist/` |
| `npm run preview` | Serves the production build on http://localhost:5318 (strict port) |
| `npm run typecheck` | Runs `tsc --noEmit` |
| `npm run lint` | Runs ESLint |
| `npm test` | Runs the Vitest unit tests (`tests/unit/`) |
| `npm run test:e2e` | Runs the Playwright (Chromium) tests (`tests/e2e/`) against the preview build on port 5318 |

The end-to-end tests need a one-time browser install: `npx playwright install chromium`.

## Layout

- `src/model/`: geometry, the floor plan (all measurements live in `floorplan.ts`), the catalog, rules and undo
  history.
- `src/render/`: the SVG plan renderer.
- `src/ui/`: the toolbar, panels and input handling.
- `src/store/`: the saved-plan schema and `localStorage` persistence.
- `src/three/`: the lazy-loaded 3D view and walk mode.
- `tests/unit/`, `tests/e2e/`: Vitest and Playwright tests.
- `docs/mission-1/`: the mission plan, architecture, validation contract and reports.
