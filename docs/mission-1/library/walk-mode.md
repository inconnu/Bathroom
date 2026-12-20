# Walk mode (FEAT-016)

- Pure logic: `src/three/walk.ts` (no Three.js). Constants `EYE_HEIGHT` 64, `WALK_RADIUS` 9, `WALK_SPEED` 60 in/s,
  Shift = x2. Unit tests: `tests/unit/walk.test.ts`.
- Obstacles: `walkObstacles(plan, phase, layout?, {objects?})` = the phase's walls split (via sceneModel `wallBoxes`)
  around **door and barn-door** openings only, full-height pieces only. Windows and the stair opening stay solid.
- **Objects do not collide** by default (decision): the Starter toilet-to-counter gap is exactly 18" (one diameter),
  so solid fixtures make the bathroom nearly uncrossable. `{objects: true}` exists and is tested but is not used.
- Collision: `moveCircle` substeps (<= 3") and moves x then y, bisecting to contact, so it slides along walls and never
  tunnels. Rects already overlapped at a step's start are ignored (walk out after a phase change).
- Start: `walkStart` = SW bedroom, x = south barn-door centre (68), y = room middle (359.5), yaw 0 (north). Falls back
  to the nearest free spot in the room if blocked.
- Controls (`controls.ts` `createWalkControls`): keys by `KeyboardEvent.code` (WASD + arrows, Shift). Click (no drag)
  requests pointer lock; dragging on the canvas looks around when unlocked (headless Playwright). Escape, or losing a
  held pointer lock, exits to orbit (orbit resets to its home framing).
- UI: `walk-toggle` in the toolbar View group; disabled until the 3D view is mounted; `aria-pressed` reflects walk.
  Returning to 2D resets to orbit. Canvas: `data-camera-mode="walk"`, `data-camera` = `x,y,64`, new
  `data-camera-yaw` (degrees CCW from north; turning right makes it negative).
- e2e: `tests/e2e/walk.spec.ts` (hold keys with `keyboard.down/up` and poll `data-camera`).
