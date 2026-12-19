---
name: model-logic
description: Implement pure, DOM-free TypeScript model/store logic (geometry, floor plan, catalog, rules, history, persistence schema) with exhaustive Vitest coverage.
---

# Feature type: model-logic

Use this for code in `src/model/` and `src/store/`. This code is the source of truth for geometry and rules.

## Procedure

1. Read `architecture.md` → Coordinate System, Reference Geometry, Components and Invariants. Use the exact names,
   types and constants it gives. If the architecture is ambiguous or wrong, hand off with `--needs-orchestrator`; do
   not invent a different design.
2. Write the tests first, in `tests/unit/<module>.test.ts`. Cover these cases from the fulfilled assertions:
   - the documented example values, e.g. `formatFtIn(148) === "12'4\""`
   - boundaries: exactly touching versus overlapping, objects at room edges
   - rotations of 0, 90, 180 and 270
   - invalid input
   - **the stack-wall invariant:** no API can produce a layout that intersects it
3. Keep the code pure and deterministic:
   - No DOM, `window`, `localStorage` or `Date.now()` in `src/model/`. Inject the clock or storage where needed.
   - In `src/store/`, `localStore.ts` may use `localStorage` through a small injectable `StorageLike` interface, so
     tests can use an in-memory fake.
4. Dimensions:
   - Every measured or estimated dimension goes in `floorplan.ts` or `catalog.ts` as a named export with a source
     comment.
   - Record any judgment call in `docs/mission-1/library/measurements.md`.
5. Export small, typed functions. Use discriminated unions for issue and command kinds. Don't use `any`.
6. Run `typecheck`, `lint` and `test`. All must pass. Aim for 90% or more line coverage on the touched modules
   (`vitest run --coverage` if it is configured; don't add a coverage dependency just for this).

## Done when

- The model behavior named in the fulfilled assertions is unit-tested and passing.
- The invariants in `architecture.md` are enforced inside the model, not left to the UI.
