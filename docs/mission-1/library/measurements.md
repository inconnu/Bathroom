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
