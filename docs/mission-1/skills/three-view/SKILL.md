---
name: three-view
description: Implement the optional Three.js 3D walk-through renderer derived from the plan model (M5).
---

# Feature type: three-view

Use this for `src/three/` and the 2D/3D toggle.

## Procedure

1. Read `architecture.md` → System Overview, Components (`src/three/*`) and Invariants. 3D is a **view-only** second
   renderer of `(plan, phase, layout)`.
2. Add `three` as the only runtime dependency, plus `@types/three` if it is needed. **Lazy-load** it with dynamic
   `import()` when `mode-3d` is first clicked, so the 2D bundle stays free of it. Verify the split in the
   `npm run build` output.
3. Build the scene:
   - Model units are inches. Use 1 scene unit = 1 inch.
   - Walls are extruded rects 120" high.
   - Openings are cut by splitting wall segments:
     - doors 80" high
     - windows sill 30" to head 80" (constants in `floorplan.ts`)
     - barn-door openings full door height
   - Objects are boxes of footprint × a catalog `height`. Add `height` to the catalog with unit tests if it is
     missing: tub 20, toilet 30, counter 36, bed 24, closet module 84, couch 34, mirror 72.
   - Colors match 2D. The stack wall is red.
   - Use hemisphere and directional lights. No external assets or textures, and no network.
4. Controls:
   - Orbit uses `three/examples/jsm/controls/OrbitControls`.
   - Walk mode uses PointerLock with WASD. Eye height is 64".
   - Walk-mode collision is a circle of 9" radius against the wall rects of the current phase, using the model's
     geometry helpers (unit-tested).
5. Dispose of geometries, materials and the renderer when returning to 2D, so there are no leaks across 10 toggles.
6. Expose `data-testid="three-canvas"` and, for tests, a `data-mesh-count` attribute on it.
7. Run all `services.yaml` commands. Playwright checks the canvas appears, the mesh count matches the walls plus
   objects, and the console stays clean.

## Done when

- `VAL-3D-*` behaviors work in the preview build.
- The initial bundle contains no Three.js code.
