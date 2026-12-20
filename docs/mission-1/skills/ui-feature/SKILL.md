---
name: ui-feature
description: Implement user-facing UI (SVG rendering, panels, pointer/keyboard interaction, config management UI) for the Bathroom Remodel Planner, with Playwright e2e coverage against the preview build.
---

# Feature type: ui-feature

Use this for `src/render/` and `src/ui/`, plus `index.html` and CSS.

## Procedure

1. Read `architecture.md` → Components, **UI Contract** and Invariants. The `data-testid` names and `data-*`
   attributes there are a fixed contract that validators depend on. Use them exactly.
2. Pixels:
   - Pixels exist only in `src/render/viewport.ts`.
   - Read geometry from the model in inches.
   - Never compute model positions from DOM measurements, except to turn the pointer's screen position into inches
     through the viewport.
3. Changes:
   - All layout mutations go through `src/model/history.ts` commands.
   - Rendering is a pure function of `(plan, phase, layout, viewState)`.
   - Re-render on state change. Don't patch the DOM ad hoc.
4. If the model API is missing something, add it in `src/model/` with unit tests. Don't put rules in UI code. The
   stack-wall and containment rules must come from `src/model/rules.ts`.
5. Accessibility:
   - Buttons are real `<button>`s with labels.
   - Selected objects are focusable (`tabindex="0"`) and show a visible focus ring.
   - Keyboard shortcuts follow the architecture.
6. Visual style:
   - Clean architectural look: walls in dark gray, a light fill for rooms and a muted grid.
   - The stack wall is red (#d32f2f) in After, the green wall is green (#2e7d32), and barn doors and tracks are blue
     (#1565c0), to match `markup.png`.
   - Fixtures use simple plan symbols: a tub outline with a drain circle, a toilet bowl and tank, and a counter with a
     sink oval.
   - The toolbar is at the top, the side panel on the right and the plan fills the rest.
7. Write Playwright tests in `tests/e2e/<feature>.spec.ts`:
   - Each fulfilled assertion has at least one test named with its id, e.g.
     `test('VAL-FIX-002 move by drag and keyboard', …)`.
   - Read geometry from `data-*` attributes.
   - Use `page.mouse` for drags.
8. Run `typecheck`, `lint`, `test` and `test_e2e`. All must pass. Then start the preview service on 5318, take one
   screenshot of the new behavior, save it in `docs/mission-1/library/screenshots/<FEAT-ID>.png`, and stop the
   server you started.

## Done when

- The UI behavior of every fulfilled assertion works in the preview build and is covered by e2e tests.
- There are no console errors.
