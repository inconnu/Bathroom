/**
 * The measured 2nd-floor plan. This is the ONLY module (with catalog.ts) allowed to hold measured or estimated
 * dimensions. Every value is in inches.
 *
 * Coordinates: origin (0,0) is the interior north-west corner of the NW bedroom, +x is east, +y is south.
 *
 * Source tags used in the comments below:
 * - `PDF central-measurements`: docs/sources/5547255_2nd_floor_central_measurements.pdf (room sizes)
 * - `PDF wall-measurements`: docs/sources/5547255_2nd_floor_wall_measurements.pdf (wall lengths)
 * - `ESTIMATE`: read off the drawings (about 1.59 px/in) or derived from the markup; verify in the field.
 * The PDFs are quoted at +/-5%.
 */

import type { Footprint, Rect, Region } from './geometry.ts';
import { rectFromBounds, rotateFootprint, unionBounds } from './geometry.ts';

// ---------------------------------------------------------------------------------------------------------------
// Reference geometry (architecture.md -> Reference Geometry)
// ---------------------------------------------------------------------------------------------------------------

/** Interior building width W-E, both bedrooms. PDF central-measurements (11'5"). */
export const INTERIOR_WIDTH = 137;
/** Interior partition wall thickness. ESTIMATE (typical 2x4 stud wall with drywall). */
export const PARTITION_T = 4;
/** Exterior wall thickness, drawn outside the interior box. ESTIMATE. */
export const EXTERIOR_T = 6;
/** NW bedroom depth N-S. PDF central-measurements (12'4"). */
export const NW_DEPTH = 148;
/** Central band depth N-S, which is also the hallway length. PDF central-measurements (hallway 10'4"). */
export const BAND_DEPTH = 124;
/** SW bedroom depth N-S. PDF central-measurements (13'3"). */
export const SW_DEPTH = 159;
/** Bathroom width W-E (west part of the band). PDF central-measurements (7'11"). */
export const BATH_WIDTH = 95;
/** Hallway width W-E. PDF central-measurements (3'2"). */
export const HALL_WIDTH = 38;
/** Original bathroom depth N-S. PDF central-measurements (5'0"). */
export const BATH_DEPTH_ORIG = 60;
/** Depth N-S of the north and south closets. ESTIMATE: (BAND_DEPTH - BATH_DEPTH_ORIG - 2 x PARTITION_T) / 2. */
export const CLOSET_DEPTH = 28;
/** Length of the immutable sewer-stack ("red") wall, measured east from the west wall. ESTIMATE from markup.png. */
export const STACK_WALL_LEN = 48;
/** Ceiling height, uniform. project_design.md (10 ft). */
export const CEILING_HEIGHT = 120;

// ---------------------------------------------------------------------------------------------------------------
// Closet partitions (Before only)
// ---------------------------------------------------------------------------------------------------------------

/** Width W-E of the north (NW-bedroom) closet, west wall to its divider. PDF wall-measurements (5'10"). */
export const CLOSET_N_WIDTH = 70;
/** Width W-E of the south (SW-bedroom) closet, west wall to its divider. PDF wall-measurements (5'8"). */
export const CLOSET_S_WIDTH = 68;

// ---------------------------------------------------------------------------------------------------------------
// Openings: windows, doors and stair. Positions are absolute model coordinates along the wall's long axis.
// ---------------------------------------------------------------------------------------------------------------

/** NW bedroom north window, start x. ESTIMATE from PDF drawing. */
export const WIN_NW_NORTH_X = 52;
/** NW bedroom north window, width. ESTIMATE from PDF drawing. */
export const WIN_NW_NORTH_WIDTH = 32;
/** NW bedroom west window, start y. ESTIMATE from PDF drawing. */
export const WIN_NW_WEST_Y = 88;
/** NW bedroom west window, width. ESTIMATE from PDF drawing. */
export const WIN_NW_WEST_WIDTH = 35;
/** Bathroom west window, start y. ESTIMATE from PDF drawing. */
export const WIN_BATH_WEST_Y = 201;
/** Bathroom west window, width. ESTIMATE from PDF drawing. */
export const WIN_BATH_WEST_WIDTH = 35;
/** SW bedroom west window, start y. ESTIMATE from PDF drawing. */
export const WIN_SW_WEST_Y = 292;
/** SW bedroom west window, width. ESTIMATE from PDF drawing. */
export const WIN_SW_WEST_WIDTH = 29;
/** SW bedroom south window, start x. ESTIMATE from PDF drawing. */
export const WIN_SW_SOUTH_X = 33;
/** SW bedroom south window, width. ESTIMATE from PDF drawing. */
export const WIN_SW_SOUTH_WIDTH = 60;

/** Bedroom doors from the hallway (NW and SW), start x. ESTIMATE from PDF drawing. */
export const BEDROOM_DOOR_X = 99;
/** Bedroom doors from the hallway, width. ESTIMATE from PDF drawing. */
export const BEDROOM_DOOR_WIDTH = 36;

/** Old closet doors on the bedroom walls (Before), start x. ESTIMATE from PDF drawing. */
export const CLOSET_DOOR_X = 26;
/** Old closet doors, width. ESTIMATE (architecture: 30"). */
export const CLOSET_DOOR_WIDTH = 30;
/** Old linen-closet door from the hallway into the north linen closet (Before), start y. ESTIMATE from PDF drawing. */
export const LINEN_N_DOOR_Y = 154;
/** Old linen-closet door into the south linen closet (Before), start y. ESTIMATE from PDF drawing. */
export const LINEN_S_DOOR_Y = 250;
/** Old linen-closet doors, width. ESTIMATE from PDF drawing. */
export const LINEN_DOOR_WIDTH = 24;
/** Old east bathroom door from the hallway (Before), start y. ESTIMATE from PDF drawing. */
export const BATH_DOOR_Y = 212;
/** Old east bathroom door, width. ESTIMATE from PDF drawing. */
export const BATH_DOOR_WIDTH = 30;

/** Stair opening on the east exterior wall, start y. ESTIMATE from PDF drawing. */
export const STAIR_Y = 205;
/** Stair width. PDF wall-measurements (3'0"). */
export const STAIR_WIDTH = 36;
/** Stair run drawn east of the opening. PDF wall-measurements (4'8"). */
export const STAIR_RUN = 56;

// ---------------------------------------------------------------------------------------------------------------
// Barn doors (After). Each panel slides west along the bedroom-side face of its wall.
// ---------------------------------------------------------------------------------------------------------------

/** North barn-door opening (wall between NW bedroom and bathroom), start x. ESTIMATE from markup.png. */
export const BARN_N_X = 50;
/** North barn-door opening width. ESTIMATE from markup.png. */
export const BARN_N_WIDTH = 36;
/** North barn-door slide direction. markup.png (blue line runs west of the opening). */
export const BARN_N_SLIDE = 'w' as const;
/** South barn-door opening (wall between bathroom and SW bedroom), start x. ESTIMATE from markup.png. */
export const BARN_S_X = 50;
/** South barn-door opening width. ESTIMATE from markup.png. */
export const BARN_S_WIDTH = 36;
/** South barn-door slide direction. markup.png (blue line runs west of the opening). */
export const BARN_S_SLIDE = 'w' as const;
/** Barn-door panel width (overlaps the opening by 1" each side). ESTIMATE. */
export const BARN_PANEL_WIDTH = 38;
/** Barn-door track start x (west end). ESTIMATE. */
export const BARN_TRACK_X0 = 12;
/** Barn-door track end x (east end). ESTIMATE. */
export const BARN_TRACK_X1 = 88;

// ---------------------------------------------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------------------------------------------

/** Existing bathtub length (along the west wall, N-S). ESTIMATE from PDF drawing (fills the 5'0" bath). */
export const TUB_LENGTH = 60;
/** Existing bathtub width W-E. ESTIMATE from PDF drawing. */
export const TUB_WIDTH = 30;
/** Existing toilet width W-E. ESTIMATE from PDF drawing. */
export const TOILET_WIDTH = 18;
/** Existing toilet depth N-S (tank against the north bath wall). ESTIMATE from PDF drawing. */
export const TOILET_DEPTH = 28;
/** Existing toilet center x (the toilet drain position). ESTIMATE from PDF drawing. */
export const TOILET_CENTER_X = 46;
/** Existing vanity west edge. ESTIMATE from PDF drawing. */
export const VANITY_X0 = 55;
/** Existing vanity east edge. ESTIMATE from PDF drawing. */
export const VANITY_X1 = 84;
/** Existing vanity north edge. ESTIMATE from PDF drawing. */
export const VANITY_Y0 = 186;
/** Existing vanity south edge. ESTIMATE from PDF drawing. */
export const VANITY_Y1 = 205;
/** New counter depth W-E. mission.md (22" deep). */
export const COUNTER_DEPTH = 22;
/** Starter counter north end. ESTIMATE (leaves room for the barn-door openings). */
export const STARTER_COUNTER_Y0 = 160;
/** Starter counter south end. ESTIMATE (108" run along the green wall). */
export const STARTER_COUNTER_Y1 = 268;

// ---------------------------------------------------------------------------------------------------------------
// Derived bands (no new measurements below this line: everything is computed from the constants above)
// ---------------------------------------------------------------------------------------------------------------

/** South face of the NW bedroom = north face of the north bedroom/band wall. */
export const NW_BEDROOM_Y1 = NW_DEPTH; // 148
/** Start of the central band (south face of the north bedroom wall). */
export const BAND_Y0 = NW_BEDROOM_Y1 + PARTITION_T; // 152
/** End of the central band (north face of the south bedroom wall). */
export const BAND_Y1 = BAND_Y0 + BAND_DEPTH; // 276
/** North face of the old north bath wall (and of the stack wall). */
export const OLD_BATH_N_WALL_Y = BAND_Y0 + CLOSET_DEPTH; // 180
/** North edge of the original bathroom. */
export const BATH_Y0 = OLD_BATH_N_WALL_Y + PARTITION_T; // 184
/** South edge of the original bathroom. */
export const BATH_Y1 = BATH_Y0 + BATH_DEPTH_ORIG; // 244
/** North edge of the south closet (south face of the old south bath wall). */
export const SOUTH_CLOSET_Y0 = BATH_Y1 + PARTITION_T; // 248
/** North edge of the SW bedroom. */
export const SW_BEDROOM_Y0 = BAND_Y1 + PARTITION_T; // 280
/** South interior edge of the building. */
export const INTERIOR_DEPTH = SW_BEDROOM_Y0 + SW_DEPTH; // 439
/** West face of the hallway west wall (the green wall in After). */
export const GREEN_WALL_X = BATH_WIDTH; // 95
/** West edge of the hallway. */
export const HALL_X0 = GREEN_WALL_X + PARTITION_T; // 99

// ---------------------------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------------------------

export type Phase = 'before' | 'after';
export const PHASES: readonly Phase[] = ['before', 'after'];
export const BOTH: readonly Phase[] = ['before', 'after'];

export type Direction = 'n' | 's' | 'e' | 'w';

export type WallKind = 'exterior' | 'partition' | 'closet' | 'bath' | 'stack' | 'new';

export interface Wall {
  readonly id: string;
  readonly rect: Rect;
  readonly kind: WallKind;
  readonly phases: readonly Phase[];
  /** True only for the sewer-stack wall. Immutable walls can never be selected, moved, resized or deleted. */
  readonly immutable: boolean;
}

export type OpeningKind = 'window' | 'door' | 'barn-door' | 'stair';

export interface DoorSwing {
  /** Which end of the opening carries the hinge: `start` = the lower coordinate along the wall. */
  readonly hinge: 'start' | 'end';
  /** The side of the wall the leaf swings into. */
  readonly into: Direction;
}

export interface BarnSlide {
  readonly panelWidth: number;
  /** Direction the panel slides to open. */
  readonly direction: Direction;
  /** The face of the wall the panel and track hang on (the bedroom side). */
  readonly side: Direction;
  readonly trackStart: number;
  readonly trackEnd: number;
}

export interface StairRun {
  readonly direction: Direction;
  readonly length: number;
}

export interface Opening {
  readonly id: string;
  readonly wallId: string;
  /** Start of the opening as an absolute coordinate along the wall's long axis (x for E-W walls, y for N-S). */
  readonly along: number;
  readonly width: number;
  readonly kind: OpeningKind;
  readonly phases: readonly Phase[];
  readonly swing?: DoorSwing;
  readonly slide?: BarnSlide;
  readonly run?: StairRun;
}

export interface Room extends Region {
  readonly id: string;
  readonly label: string;
  readonly phases: readonly Phase[];
}

export type FixtureKind = 'bathtub' | 'toilet' | 'counter';

/** A fixture placement in the same center-based shape as `PlacedObject` (layout.ts). */
export interface FixtureSpec extends Footprint {
  readonly id: string;
  readonly kind: FixtureKind;
}

export interface FloorPlan {
  readonly walls: readonly Wall[];
  readonly openings: readonly Opening[];
  readonly rooms: readonly Room[];
  /** Read-only Before fixtures (tub, toilet, vanity) as measured. */
  readonly beforeFixtures: readonly FixtureSpec[];
  /** The After "Starter" preset layout. */
  readonly starterFixtures: readonly FixtureSpec[];
  /** Outer extents of everything drawn (exterior walls and the stair run), for zoom-to-fit. */
  readonly bounds: Rect;
  readonly ceilingHeight: number;
}

export interface EstimateEntry {
  /** Exported constant name in this module. */
  readonly name: string;
  readonly label: string;
  readonly inches: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Well-known ids
// ---------------------------------------------------------------------------------------------------------------

export const STACK_WALL_ID = 'stack';
export const GREEN_WALL_ID = 'hall-west';
export const BARN_N_ID = 'barn-n';
export const BARN_S_ID = 'barn-s';

// ---------------------------------------------------------------------------------------------------------------
// Estimated constants (listed in the UI info panel as "estimated — verify in field")
// ---------------------------------------------------------------------------------------------------------------

export const ESTIMATES: readonly EstimateEntry[] = Object.freeze(
  [
    { name: 'PARTITION_T', label: 'Interior wall thickness', inches: PARTITION_T },
    { name: 'EXTERIOR_T', label: 'Exterior wall thickness', inches: EXTERIOR_T },
    { name: 'CLOSET_DEPTH', label: 'Closet depth (N and S)', inches: CLOSET_DEPTH },
    { name: 'STACK_WALL_LEN', label: 'Sewer-stack (red) wall length', inches: STACK_WALL_LEN },
    { name: 'WIN_NW_NORTH_X', label: 'NW north window start (x)', inches: WIN_NW_NORTH_X },
    { name: 'WIN_NW_NORTH_WIDTH', label: 'NW north window width', inches: WIN_NW_NORTH_WIDTH },
    { name: 'WIN_NW_WEST_Y', label: 'NW west window start (y)', inches: WIN_NW_WEST_Y },
    { name: 'WIN_NW_WEST_WIDTH', label: 'NW west window width', inches: WIN_NW_WEST_WIDTH },
    { name: 'WIN_BATH_WEST_Y', label: 'Bath west window start (y)', inches: WIN_BATH_WEST_Y },
    { name: 'WIN_BATH_WEST_WIDTH', label: 'Bath west window width', inches: WIN_BATH_WEST_WIDTH },
    { name: 'WIN_SW_WEST_Y', label: 'SW west window start (y)', inches: WIN_SW_WEST_Y },
    { name: 'WIN_SW_WEST_WIDTH', label: 'SW west window width', inches: WIN_SW_WEST_WIDTH },
    { name: 'WIN_SW_SOUTH_X', label: 'SW south window start (x)', inches: WIN_SW_SOUTH_X },
    { name: 'WIN_SW_SOUTH_WIDTH', label: 'SW south window width', inches: WIN_SW_SOUTH_WIDTH },
    { name: 'BEDROOM_DOOR_X', label: 'Bedroom doors start (x)', inches: BEDROOM_DOOR_X },
    { name: 'BEDROOM_DOOR_WIDTH', label: 'Bedroom door width', inches: BEDROOM_DOOR_WIDTH },
    { name: 'CLOSET_DOOR_X', label: 'Old closet doors start (x)', inches: CLOSET_DOOR_X },
    { name: 'CLOSET_DOOR_WIDTH', label: 'Old closet door width', inches: CLOSET_DOOR_WIDTH },
    { name: 'LINEN_N_DOOR_Y', label: 'Old north linen door start (y)', inches: LINEN_N_DOOR_Y },
    { name: 'LINEN_S_DOOR_Y', label: 'Old south linen door start (y)', inches: LINEN_S_DOOR_Y },
    { name: 'LINEN_DOOR_WIDTH', label: 'Old linen door width', inches: LINEN_DOOR_WIDTH },
    { name: 'BATH_DOOR_Y', label: 'Old east bath door start (y)', inches: BATH_DOOR_Y },
    { name: 'BATH_DOOR_WIDTH', label: 'Old east bath door width', inches: BATH_DOOR_WIDTH },
    { name: 'STAIR_Y', label: 'Stair opening start (y)', inches: STAIR_Y },
    { name: 'BARN_N_X', label: 'North barn door start (x)', inches: BARN_N_X },
    { name: 'BARN_N_WIDTH', label: 'North barn door width', inches: BARN_N_WIDTH },
    { name: 'BARN_S_X', label: 'South barn door start (x)', inches: BARN_S_X },
    { name: 'BARN_S_WIDTH', label: 'South barn door width', inches: BARN_S_WIDTH },
    { name: 'BARN_PANEL_WIDTH', label: 'Barn door panel width', inches: BARN_PANEL_WIDTH },
    { name: 'BARN_TRACK_X0', label: 'Barn door track west end (x)', inches: BARN_TRACK_X0 },
    { name: 'BARN_TRACK_X1', label: 'Barn door track east end (x)', inches: BARN_TRACK_X1 },
    { name: 'TUB_LENGTH', label: 'Existing tub length', inches: TUB_LENGTH },
    { name: 'TUB_WIDTH', label: 'Existing tub width', inches: TUB_WIDTH },
    { name: 'TOILET_WIDTH', label: 'Existing toilet width', inches: TOILET_WIDTH },
    { name: 'TOILET_DEPTH', label: 'Existing toilet depth', inches: TOILET_DEPTH },
    { name: 'TOILET_CENTER_X', label: 'Toilet drain center (x)', inches: TOILET_CENTER_X },
    { name: 'VANITY_X0', label: 'Existing vanity west edge (x)', inches: VANITY_X0 },
    { name: 'VANITY_X1', label: 'Existing vanity east edge (x)', inches: VANITY_X1 },
    { name: 'VANITY_Y0', label: 'Existing vanity north edge (y)', inches: VANITY_Y0 },
    { name: 'VANITY_Y1', label: 'Existing vanity south edge (y)', inches: VANITY_Y1 },
    { name: 'STARTER_COUNTER_Y0', label: 'Starter counter north end (y)', inches: STARTER_COUNTER_Y0 },
    { name: 'STARTER_COUNTER_Y1', label: 'Starter counter south end (y)', inches: STARTER_COUNTER_Y1 },
  ].map((e) => Object.freeze(e)),
);

// ---------------------------------------------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------------------------------------------

const BEFORE: readonly Phase[] = ['before'];
const AFTER: readonly Phase[] = ['after'];

function wall(id: string, rect: Rect, kind: WallKind, phases: readonly Phase[]): Wall {
  return { id, rect, kind, phases, immutable: kind === 'stack' };
}

function buildWalls(): Wall[] {
  const W = INTERIOR_WIDTH;
  const D = INTERIOR_DEPTH;
  const E = EXTERIOR_T;
  const T = PARTITION_T;
  return [
    // Exterior shell, drawn outside the interior box. N and S run the full outer width to close the corners.
    wall('ext-n', rectFromBounds(-E, -E, W + E, 0), 'exterior', BOTH),
    wall('ext-s', rectFromBounds(-E, D, W + E, D + E), 'exterior', BOTH),
    wall('ext-w', rectFromBounds(-E, 0, 0, D), 'exterior', BOTH),
    wall('ext-e', rectFromBounds(W, 0, W + E, D), 'exterior', BOTH),
    // Bedroom/band walls.
    wall('bed-n', rectFromBounds(0, NW_BEDROOM_Y1, W, BAND_Y0), 'partition', BOTH),
    wall('bed-s', rectFromBounds(0, BAND_Y1, W, SW_BEDROOM_Y0), 'partition', BOTH),
    // Hallway west wall: becomes the green (vanity) wall in After.
    wall(GREEN_WALL_ID, rectFromBounds(GREEN_WALL_X, BAND_Y0, HALL_X0, BAND_Y1), 'partition', BOTH),
    // The sewer-stack segment of the old north bath wall. Immutable, present in both phases.
    wall(STACK_WALL_ID, rectFromBounds(0, OLD_BATH_N_WALL_Y, STACK_WALL_LEN, BATH_Y0), 'stack', BOTH),
    // Before only: the rest of the old bath walls and the closet dividers (linen closets sit east of the dividers).
    wall('bath-n', rectFromBounds(STACK_WALL_LEN, OLD_BATH_N_WALL_Y, GREEN_WALL_X, BATH_Y0), 'bath', BEFORE),
    wall('bath-s', rectFromBounds(0, BATH_Y1, GREEN_WALL_X, SOUTH_CLOSET_Y0), 'bath', BEFORE),
    wall('closet-n-div', rectFromBounds(CLOSET_N_WIDTH, BAND_Y0, CLOSET_N_WIDTH + T, OLD_BATH_N_WALL_Y), 'closet', BEFORE),
    wall('closet-s-div', rectFromBounds(CLOSET_S_WIDTH, SOUTH_CLOSET_Y0, CLOSET_S_WIDTH + T, BAND_Y1), 'closet', BEFORE),
    // After only: infill where the east bath door was, so the green wall is solid.
    wall('bath-door-infill', rectFromBounds(GREEN_WALL_X, BATH_DOOR_Y, HALL_X0, BATH_DOOR_Y + BATH_DOOR_WIDTH), 'new', AFTER),
  ];
}

function buildOpenings(): Opening[] {
  const barnSlide = (direction: Direction, side: Direction): BarnSlide => ({
    panelWidth: BARN_PANEL_WIDTH,
    direction,
    side,
    trackStart: BARN_TRACK_X0,
    trackEnd: BARN_TRACK_X1,
  });
  return [
    // Windows (both phases).
    { id: 'win-nw-north', wallId: 'ext-n', along: WIN_NW_NORTH_X, width: WIN_NW_NORTH_WIDTH, kind: 'window', phases: BOTH },
    { id: 'win-nw-west', wallId: 'ext-w', along: WIN_NW_WEST_Y, width: WIN_NW_WEST_WIDTH, kind: 'window', phases: BOTH },
    { id: 'win-bath-west', wallId: 'ext-w', along: WIN_BATH_WEST_Y, width: WIN_BATH_WEST_WIDTH, kind: 'window', phases: BOTH },
    { id: 'win-sw-west', wallId: 'ext-w', along: WIN_SW_WEST_Y, width: WIN_SW_WEST_WIDTH, kind: 'window', phases: BOTH },
    { id: 'win-sw-south', wallId: 'ext-s', along: WIN_SW_SOUTH_X, width: WIN_SW_SOUTH_WIDTH, kind: 'window', phases: BOTH },
    // Bedroom doors from the hallway (both phases); hinged at the east end, swinging into the bedroom.
    {
      id: 'door-nw', wallId: 'bed-n', along: BEDROOM_DOOR_X, width: BEDROOM_DOOR_WIDTH, kind: 'door', phases: BOTH,
      swing: { hinge: 'end', into: 'n' },
    },
    {
      id: 'door-sw', wallId: 'bed-s', along: BEDROOM_DOOR_X, width: BEDROOM_DOOR_WIDTH, kind: 'door', phases: BOTH,
      swing: { hinge: 'end', into: 's' },
    },
    // Old doors (Before only).
    {
      id: 'door-closet-n', wallId: 'bed-n', along: CLOSET_DOOR_X, width: CLOSET_DOOR_WIDTH, kind: 'door', phases: BEFORE,
      swing: { hinge: 'start', into: 'n' },
    },
    {
      id: 'door-closet-s', wallId: 'bed-s', along: CLOSET_DOOR_X, width: CLOSET_DOOR_WIDTH, kind: 'door', phases: BEFORE,
      swing: { hinge: 'start', into: 's' },
    },
    {
      id: 'door-linen-n', wallId: GREEN_WALL_ID, along: LINEN_N_DOOR_Y, width: LINEN_DOOR_WIDTH, kind: 'door',
      phases: BEFORE, swing: { hinge: 'start', into: 'e' },
    },
    {
      id: 'door-linen-s', wallId: GREEN_WALL_ID, along: LINEN_S_DOOR_Y, width: LINEN_DOOR_WIDTH, kind: 'door',
      phases: BEFORE, swing: { hinge: 'end', into: 'e' },
    },
    {
      id: 'door-bath-east', wallId: GREEN_WALL_ID, along: BATH_DOOR_Y, width: BATH_DOOR_WIDTH, kind: 'door',
      phases: BEFORE, swing: { hinge: 'start', into: 'w' },
    },
    // Stair opening off the hallway through the east exterior wall (both phases).
    {
      id: 'stair', wallId: 'ext-e', along: STAIR_Y, width: STAIR_WIDTH, kind: 'stair', phases: BOTH,
      run: { direction: 'e', length: STAIR_RUN },
    },
    // Barn doors (After only); panels hang on the bedroom side and slide west.
    {
      id: BARN_N_ID, wallId: 'bed-n', along: BARN_N_X, width: BARN_N_WIDTH, kind: 'barn-door', phases: AFTER,
      slide: barnSlide(BARN_N_SLIDE, 'n'),
    },
    {
      id: BARN_S_ID, wallId: 'bed-s', along: BARN_S_X, width: BARN_S_WIDTH, kind: 'barn-door', phases: AFTER,
      slide: barnSlide(BARN_S_SLIDE, 's'),
    },
  ];
}

function room(id: string, label: string, rect: Rect, phases: readonly Phase[], cutouts: readonly Rect[] = []): Room {
  return { id, label, rect, cutouts, phases };
}

function buildRooms(stackRect: Rect): Room[] {
  const W = INTERIOR_WIDTH;
  const T = PARTITION_T;
  return [
    room('nw-bedroom', 'Bedroom, Upper NW', rectFromBounds(0, 0, W, NW_BEDROOM_Y1), BOTH),
    room('sw-bedroom', 'Bedroom, Upper SW', rectFromBounds(0, SW_BEDROOM_Y0, W, INTERIOR_DEPTH), BOTH),
    room('hallway', 'Upper Hallway', rectFromBounds(HALL_X0, BAND_Y0, W, BAND_Y1), BOTH),
    room('bathroom', 'Bathroom', rectFromBounds(0, BATH_Y0, GREEN_WALL_X, BATH_Y1), BEFORE),
    room('bathroom', 'Bathroom', rectFromBounds(0, BAND_Y0, GREEN_WALL_X, BAND_Y1), AFTER, [stackRect]),
    room('closet-n', 'Closet', rectFromBounds(0, BAND_Y0, CLOSET_N_WIDTH, OLD_BATH_N_WALL_Y), BEFORE),
    room('linen-n', 'Linen', rectFromBounds(CLOSET_N_WIDTH + T, BAND_Y0, GREEN_WALL_X, OLD_BATH_N_WALL_Y), BEFORE),
    room('closet-s', 'Closet', rectFromBounds(0, SOUTH_CLOSET_Y0, CLOSET_S_WIDTH, BAND_Y1), BEFORE),
    room('linen-s', 'Linen', rectFromBounds(CLOSET_S_WIDTH + T, SOUTH_CLOSET_Y0, GREEN_WALL_X, BAND_Y1), BEFORE),
  ];
}

function buildBeforeFixtures(): FixtureSpec[] {
  return [
    // Tub along the west wall, filling the original bath N-S; its long side (w) runs N-S, so rot 90.
    { id: 'before-tub', kind: 'bathtub', cx: TUB_WIDTH / 2, cy: BATH_Y0 + TUB_LENGTH / 2, w: TUB_LENGTH, d: TUB_WIDTH, rot: 90 },
    // Toilet with its tank against the old north bath wall, facing south.
    {
      id: 'before-toilet', kind: 'toilet', cx: TOILET_CENTER_X, cy: BATH_Y0 + TOILET_DEPTH / 2, w: TOILET_WIDTH,
      d: TOILET_DEPTH, rot: 0,
    },
    {
      id: 'before-vanity', kind: 'counter', cx: (VANITY_X0 + VANITY_X1) / 2, cy: (VANITY_Y0 + VANITY_Y1) / 2,
      w: VANITY_X1 - VANITY_X0, d: VANITY_Y1 - VANITY_Y0, rot: 0,
    },
  ];
}

function buildStarterFixtures(): FixtureSpec[] {
  const counterLen = STARTER_COUNTER_Y1 - STARTER_COUNTER_Y0;
  return [
    { id: 'starter-tub', kind: 'bathtub', cx: TUB_WIDTH / 2, cy: BATH_Y0 + TUB_LENGTH / 2, w: TUB_LENGTH, d: TUB_WIDTH, rot: 90 },
    {
      id: 'starter-toilet', kind: 'toilet', cx: TOILET_CENTER_X, cy: BATH_Y0 + TOILET_DEPTH / 2, w: TOILET_WIDTH,
      d: TOILET_DEPTH, rot: 0,
    },
    // Counter flush to the green wall: length (w) runs N-S, back against the wall, facing west (rot 90).
    {
      id: 'starter-counter', kind: 'counter', cx: GREEN_WALL_X - COUNTER_DEPTH / 2,
      cy: (STARTER_COUNTER_Y0 + STARTER_COUNTER_Y1) / 2, w: counterLen, d: COUNTER_DEPTH, rot: 90,
    },
  ];
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/** Builds the complete, deeply frozen floor plan. Elements carry `phases`; filter with the `*For(phase)` helpers. */
export function buildFloorPlan(): FloorPlan {
  const walls = buildWalls();
  const stack = walls.find((w) => w.id === STACK_WALL_ID);
  if (stack === undefined) throw new Error('stack wall missing');
  const openings = buildOpenings();
  const bounds = unionBounds([...walls.map((w) => w.rect), runRect(openings, walls)]);
  return deepFreeze({
    walls,
    openings,
    rooms: buildRooms(stack.rect),
    beforeFixtures: buildBeforeFixtures(),
    starterFixtures: buildStarterFixtures(),
    bounds,
    ceilingHeight: CEILING_HEIGHT,
  });
}

/** True when an element exists in the given phase. */
export function inPhase(item: { readonly phases: readonly Phase[] }, phase: Phase): boolean {
  return item.phases.includes(phase);
}

export function wallsFor(phase: Phase, plan: FloorPlan = buildFloorPlan()): readonly Wall[] {
  return plan.walls.filter((w) => inPhase(w, phase));
}

export function openingsFor(phase: Phase, plan: FloorPlan = buildFloorPlan()): readonly Opening[] {
  return plan.openings.filter((o) => inPhase(o, phase));
}

export function roomsFor(phase: Phase, plan: FloorPlan = buildFloorPlan()): readonly Room[] {
  return plan.rooms.filter((r) => inPhase(r, phase));
}

/** The fixtures shown for a phase: the measured originals in Before, the Starter preset in After. */
export function fixturesFor(phase: Phase, plan: FloorPlan = buildFloorPlan()): readonly FixtureSpec[] {
  return phase === 'before' ? plan.beforeFixtures : plan.starterFixtures;
}

/** Finds a room by id for a phase (e.g. the After bathroom), or undefined. */
export function roomFor(id: string, phase: Phase, plan: FloorPlan = buildFloorPlan()): Room | undefined {
  return plan.rooms.find((r) => r.id === id && inPhase(r, phase));
}

/** The immutable sewer-stack wall. */
export function stackWall(plan: FloorPlan = buildFloorPlan()): Wall {
  const w = plan.walls.find((x) => x.id === STACK_WALL_ID);
  if (w === undefined) throw new Error('stack wall missing');
  return w;
}

/** True when the wall runs east-west (its long axis is x). */
export function isHorizontal(w: Wall): boolean {
  return w.rect.w >= w.rect.h;
}

/**
 * The rect an opening cuts through its wall (full wall thickness). For a stair this is the opening in the wall
 * only; see `stairRunRect` for the treads.
 */
export function openingRect(opening: Opening, walls: readonly Wall[]): Rect {
  const host = walls.find((w) => w.id === opening.wallId);
  if (host === undefined) throw new Error(`opening ${opening.id} references unknown wall ${opening.wallId}`);
  const r = host.rect;
  return isHorizontal(host)
    ? { x: opening.along, y: r.y, w: opening.width, h: r.h }
    : { x: r.x, y: opening.along, w: r.w, h: opening.width };
}

/** The rect covered by the stair treads, starting at the outer face of the east wall. */
export function stairRunRect(plan: FloorPlan = buildFloorPlan()): Rect {
  return runRect(plan.openings, plan.walls);
}

function runRect(openings: readonly Opening[], walls: readonly Wall[]): Rect {
  const stair = openings.find((o) => o.kind === 'stair');
  if (stair?.run === undefined) throw new Error('stair missing');
  const r = openingRect(stair, walls);
  return { x: r.x + r.w, y: r.y, w: stair.run.length, h: r.h };
}

/** Axis-aligned rect of a fixture. */
export function fixtureRect(f: FixtureSpec): Rect {
  return rotateFootprint(f);
}
