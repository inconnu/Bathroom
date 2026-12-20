# Measurement judgment calls (FEAT-002)

All values live in `src/model/floorplan.ts`. Anything tagged `ESTIMATE` there is listed in `ESTIMATES` (the info
panel source) and is the place to edit after field-measuring.

- **Closet widths come from the wall-measurements PDF.** The north closet is 5'10" (70") and the south closet is 5'8"
  (68"), so the closet dividers are `closet-n-div` at x 70–74 and `closet-s-div` at x 68–72. The small linen closets
  east of the dividers run up to the hallway wall (x 95).
- **Stair:** the width (3'0") and run (4'8") are from the wall-measurements PDF. Only the y position (205) is an
  estimate. The treads are drawn east of the east exterior wall's outer face: x 143–199.
- **Old doors (Before only):** the architecture's table bundles the closet doors and the bath door under "y 212–242,
  30"". I read that as: the east bath door is on the hallway wall at y 212–242 (30"), and the closet doors are 30"
  wide. From the drawing, the closet doors are on the bedroom walls at x 26–56 and swing into the bedrooms. The two
  linen-closet doors are 24" wide, on the hallway wall at y 154–178 and y 250–274.
- **Infill:** walls are continuous rects, and openings are phase-scoped gaps in them. So any opening that exists
  only in Before closes up automatically in After. Following the architecture, only the east bath door gets an
  explicit After-only `bath-door-infill` wall (`kind: 'new'`), which marks the new construction.
- **Opening `along`** is the absolute model coordinate where the opening starts along its wall's long axis (x for
  E–W walls, y for N–S walls). It is not an offset from the wall's start.
- **Door swings:** the bedroom doors are hinged at their east end and swing into the bedrooms. The old bath door
  swings west into the bath. All swings are taken from the PDF drawing.
- **Fixture orientation:** footprints are center-based (`cx, cy, w, d, rot`). At rot 0, `w` runs E–W and the front
  faces south. The tub (60×30 along the west wall) and the Starter counter (108 long × 22 deep on the green wall) use
  rot 90. The Before vanity is kind `counter` (29×19).
- **Barn doors:** each panel is 38" wide, which overlaps the 36" opening by 1" on each side. The track runs from
  x 12 to x 88 on the bedroom-side face. Both values are estimates.

# Object model judgment calls (FEAT-005)

Catalog sizes live in `src/model/catalog.ts`; defaults reuse the `floorplan.ts` fixture constants.

- **Size ranges** (catalog judgment, not from the PDFs): tub 48–72 × 27–42 (default 60×30), toilet 14–22 × 24–32
  (default 18×28), counter 24–124 long × 18–30 deep (default 60×22; 124" is the full N–S band).
- **New counters** go flush to the green wall at rot 90 (back east, facing west), via `snapToPreferredWall`.
- **Toilet side clearance** is the distance from the toilet's center to the nearest wall, stack wall or object on each
  side, counting only obstructions alongside the toilet's own back-to-front extent. The **front clearance** is the clear
  distance from the front edge across a 30"-wide band centered on the toilet. A side obstruction that reaches past the
  toilet's front edge and into that band counts as 0" of front clearance. Room edges count as walls, including the
  barn-door openings, which is the conservative choice.
- **Hard constraints:** `clampMove` moves only the center, to the exact nearest valid position. `clampResize` pulls back
  only the edges that moved: first to the catalog range, then to the room walls, then off the stack wall. Both return
  `{status: 'ok'|'clamped'|'rejected', obj}`. A rejection returns the current object from the layout, or null for an
  object that hasn't been placed yet. Intended UI order for a drag: `snapObject` → `clampMove`.
- **Ids:** the Starter objects keep their fixture ids (`starter-tub`, `starter-toilet`, `starter-counter`). New
  objects get `<kind>-<n>` from `nextObjectId`.

# Furniture and keep-clear zones (FEAT-013)

Furniture sizes live in `src/model/catalog.ts`; zone constants and `keepClearZones(plan, phase, {approachSides})` live
in `src/model/floorplan.ts`. Issues come from `validate` / `keepClearIssues` in `src/model/rules.ts`.

- **Kinds:** `FIXTURE_KINDS` (bathtub, toilet, counter: bathroom only) and `FURNITURE_KINDS` (king-bed,
  closet-module, couch, mirror). `OBJECT_KINDS` is both. The palette still lists only `FIXTURE_KINDS`; FEAT-014 adds
  the furniture palette.
- **Allowed rooms:** every furniture kind may be in **either** bedroom (`nw-bedroom`, `sw-bedroom`); the first room
  listed is where `placeNew` puts it. The king bed lists SW first; closet module, couch and mirror list NW first. The
  mission says "to the NW bedroom" for those three, but nothing forbids them in SW, and a single containment rule
  keeps clamp behaviour uniform (a dragged piece goes to the nearest bedroom). Hard containment uses the same
  `clampMove` / `clampResize` / `clampRotate` machinery as fixtures, driven by `allowedRooms`.
- **Sizes** (defaults from the contract; ranges are catalog judgment): king bed 76×80 (54–84 × 74–88), closet module
  36 wide × 24 deep (12–48 × 12–30), couch 72×34 (48–96 × 28–42, so a loveseat fits), mirror 30×2 (16–48 × 1–4).
- **Closet module wall:** it snaps to `ext-e` (the NW bedroom's east wall) at rot 90, back east, facing west. That is
  the only NW wall with no window, door or barn door. A new module lands at x 113–137, centred on the room's N–S
  midline; a second one stacks along the same wall.
- **Window zone:** 36" deep (`WINDOW_KEEP_CLEAR_DEPTH`, mission.md) across the window's own width: x 52–84, y 0–36.
  Only `win-nw-north` is protected (`KEEP_CLEAR_WINDOW_IDS`).
- **Barn-door slide path:** the full track span x 12–88 (`BARN_TRACK_X0/X1`), `BARN_PANEL_CLEARANCE` = 4" deep
  (ESTIMATE: 1¾" panel plus hardware standoff) on the bedroom-side face: y 144–148 (north) and y 280–284 (south).
- **Barn-door approach:** 36" deep (`BARN_APPROACH_DEPTH`) across the opening (x 50–86): y 112–148 in the NW bedroom
  and y 280–316 in the SW bedroom.
- **Bathroom-side approach: off by default** (`BARN_APPROACH_SIDES = ['bedroom']`). With it on
  (`keepClearZones(plan, 'after', {approachSides: ['bedroom', 'bathroom']})`) the zones are y 152–188 and y 240–276.
  These flag the Starter layout itself: the counter runs the full green wall (y 160–268, x 73–95, as markup.png
  intends) 8" from each opening, and the toilet at the existing plumbing clips the north zone by 5"×4". That would
  break the sealed M2 behaviour of an issue-free Starter. To turn it on, change the one constant and update the
  Starter-has-no-issues tests (unit `rules`, `issues`, `furniture`; e2e `history.spec`).
- **Soft, not hard:** objects may sit in any zone. Each object gets at most one `blocks-window` and one
  `blocks-barn-door` issue, listing the zone ids it overlaps. Touching a zone edge is not an intrusion. Zone ids:
  `keep-clear-win-nw-north`, `keep-clear-barn-<n|s>-slide`, `keep-clear-barn-<n|s>-approach-<side>`.
- **Persistence:** no schema bump. `validateConfig` checks kinds, sizes and rooms through the catalog, so v1 configs
  with furniture validate and old fixture-only configs are unchanged.

## 3D view heights (FEAT-015)

- **Opening heights** (all ESTIMATE, listed in the info panel under "Opening heights (3D)"): door, barn-door and
  stair openings are cut from the floor to `OPENING_DOOR_HEAD` = 80" (standard 6'8" door); windows from
  `OPENING_WINDOW_SILL` = 30" to `OPENING_WINDOW_HEAD` = 80". Walls are `CEILING_HEIGHT` = 120".
- **Object heights** live in `catalog.ts` (`height`, three-view skill values): tub 20, toilet 30, counter 36,
  king bed 24, closet module 84, couch 34, mirror 72.
- **Stack wall is red in both phases in 3D** (2D highlights it only in After). It is the one wall that can never
  move, so it is marked wherever it is drawn in 3D.
- **Mesh count:** `data-mesh-count` = 1 floor slab + wall pieces + one block per object. Each wall with n openings
  becomes n + 1 full-height pieces, a lintel per opening and a sill per window. `buildSceneModel` in
  `src/three/sceneModel.ts` gives the expected numbers without WebGL.
