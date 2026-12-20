# User-testing tips (for validators)

These notes were written by the milestone-2 user-testing validator. Add to them as later milestones arrive.

## Setup and isolation
- The orchestrator usually has the preview server running on http://localhost:5318. Check it with
  `curl -sf http://localhost:5318/`. Don't start or stop it yourself.
- No isolation rules are needed. Each Playwright `browser.newPage()` gets its own fresh context, so its
  `localStorage` is separate. To reset the app to the Starter layout, run
  `page.evaluate(() => localStorage.clear())` and then `page.reload()`.
- Load Playwright from the repo with
  `require('/Users/craigkelley/Projects/Bathroom/node_modules/playwright')`, so scripts can run from the scratchpad.
  Reusable helpers are in `validation/2/user-testing/scripts/lib.js`.

## Converting between screen and inches
`plan-svg` carries `data-scale`, `data-tx` and `data-ty`. To find the screen point for model point (x, y):

```
r = svg.getBoundingClientRect()
screenX = r.left + tx + x * scale
screenY = r.top  + ty + y * scale
```

At the default fit (1400×900 viewport), the scale is about 1.709 px/in. A drag of N inches is `N * scale` pixels.
To find a handle's model position, take the centre of `handle-<dir>`'s bounding box and invert the formula.

## Reading objects
- Read `[data-testid^="obj-"]` for `data-kind`, `data-cx`, `data-cy`, `data-w`, `data-d`, `data-rot`,
  `data-selected` and `data-issue`. AGENTS.md says `data-x`/`data-y`, but the built UI uses `data-cx`/`data-cy`,
  as architecture.md describes.
- To get the footprint, swap w and d when rot is 90 or 270. The footprint is the centre ± half of each side.
- The bathroom in After spans x 0–95, y 152–276. The stack wall spans x 0–48, y 180–184. The 28" gap north of the
  stack wall (y 152–180) is a legal spot, so a toilet pushed north "through" the stack wall can land there.

## Interaction gotchas
- To select an object, press and release on it without moving. A drag must move at least 4px to register.
- Keyboard shortcuts listen on `window` and are ignored while an input has focus. After typing in `prop-*`
  (commit with Enter), press keys only once focus is back on the plan, for example after clicking an object.
- Dragging in Before pans the view, because the fixtures are read-only. Click `zoom-fit` before you compare screen
  positions.
- Rotating can shift the centre, because the rotated footprint is clamped back inside the room.
- `add-toilet` lands in front of `starter-toilet`, which correctly raises a front-clearance issue. Overlapping
  objects report a side clearance of 0'0".
- `issues-panel` carries `data-count`. Each issue is an `issue-<kind>-<objectId>` element, and clicking it selects
  that object.

## Saved plans (M3)
- See `library/persistence.md` → "Configurations UI" for Save vs Save As semantics. Typing a *new* name and clicking
  `btn-save` creates a new plan; `btn-rename` is the way to rename.
- Delete needs a second click on `btn-confirm-delete` (no native dialog).
- `toast` hides itself after 4 s (errors 8 s); read it right after the action.

## Export / import (M3, FEAT-012)
- `btn-export` triggers a browser download (`page.waitForEvent('download')`); the name is
  `<active plan name>.bathroom-plan.json` (typed name / `Unsaved plan` when no plan is active).
- Import with `page.getByTestId('input-import').setInputFiles(path | {name, mimeType, buffer})`. A good import adds a
  list item with a new id, makes it active and loads it (undoable). Bad files show an error toast starting
  `Import failed:`; a corrupt `bathroom-planner:configs` index also blocks imports (error toast).
- A "cleared browser" is a fresh `browser.newContext()`.
