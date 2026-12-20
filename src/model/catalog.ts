/**
 * Catalog of placeable objects: default and allowed sizes, allowed rooms, clearances and wall-snap preferences.
 * All values are inches. Footprint convention (see geometry.ts / floorplan.ts): at rot 0, `w` runs east-west and the
 * object's front faces south.
 */
import {
  COUNTER_DEPTH,
  GREEN_WALL_ID,
  TOILET_DEPTH,
  TOILET_WIDTH,
  TUB_LENGTH,
  TUB_WIDTH,
  type FixtureKind,
} from './floorplan.ts';
import type { Rotation } from './geometry.ts';

/** Bedroom furniture (M4). */
export type FurnitureKind = 'king-bed' | 'closet-module' | 'couch' | 'mirror';

/** Every kind of placeable object: the bathroom fixtures (M2) and the bedroom furniture (M4). */
export type ObjectKind = FixtureKind | FurnitureKind;

export const FIXTURE_KINDS: readonly FixtureKind[] = Object.freeze(['bathtub', 'toilet', 'counter']);
export const FURNITURE_KINDS: readonly FurnitureKind[] = Object.freeze(['king-bed', 'closet-module', 'couch', 'mirror']);
export const OBJECT_KINDS: readonly ObjectKind[] = Object.freeze([...FIXTURE_KINDS, ...FURNITURE_KINDS]);

/** Clearance requirements, measured from the object (toilets only in M2). */
export interface Clearances {
  /** Minimum distance from the object's center to an obstruction on either side. */
  readonly side: number;
  /** Minimum clear distance in front of the object's front edge. */
  readonly front: number;
  /** Width of the clear zone in front of the object, centered on it. */
  readonly clearWidth: number;
}

export interface CatalogEntry {
  readonly kind: ObjectKind;
  readonly label: string;
  /** Default size along local x (`w`) and local y (`d`). */
  readonly defaultW: number;
  readonly defaultD: number;
  readonly minW: number;
  readonly maxW: number;
  readonly minD: number;
  readonly maxD: number;
  /** Height above the floor (3D view block height, M5). */
  readonly height: number;
  /** Room ids (After phase) the object's footprint must lie inside. */
  readonly allowedRooms: readonly string[];
  readonly clearances?: Clearances;
  /** Wall id the object's back snaps flush to by default when added. */
  readonly snapToWall?: string;
  /** Rotation the object takes when snapped to `snapToWall` (back against the wall). */
  readonly snapRot?: Rotation;
}

/** Shortest bathtub allowed. mission/feature spec (min 48"). */
export const TUB_MIN_LENGTH = 48;
/** Longest bathtub allowed. Catalog judgment (largest common alcove tub). */
export const TUB_MAX_LENGTH = 72;
/** Narrowest / widest bathtub. Catalog judgment (common alcove tub range). */
export const TUB_MIN_WIDTH = 27;
export const TUB_MAX_WIDTH = 42;

/** Toilet size range. Catalog judgment (common two-piece and compact toilets). */
export const TOILET_MIN_WIDTH = 14;
export const TOILET_MAX_WIDTH = 22;
export const TOILET_MIN_DEPTH = 24;
export const TOILET_MAX_DEPTH = 32;
/** Minimum distance from toilet center to a side obstruction. mission.md (common code guidance, 15"). */
export const TOILET_SIDE_CLEARANCE = 15;
/** Minimum clear space in front of the toilet. mission.md (common code guidance, 21"). */
export const TOILET_FRONT_CLEARANCE = 21;
/** Clearance width the toilet needs (2 x side clearance). mission.md (30" clearance width). */
export const TOILET_CLEAR_WIDTH = 30;

/** Default counter length when added from the palette. Catalog judgment. */
export const COUNTER_DEFAULT_LENGTH = 60;
/** Counter length range. Catalog judgment; 124" is the full N-S band. */
export const COUNTER_MIN_LENGTH = 24;
export const COUNTER_MAX_LENGTH = 124;
/** Counter depth range. Catalog judgment. */
export const COUNTER_MIN_DEPTH = 18;
export const COUNTER_MAX_DEPTH = 30;

/** The After bathroom room id. */
export const BATHROOM_ROOM_ID = 'bathroom';
/** Bedroom room ids (both phases). */
export const NW_BEDROOM_ROOM_ID = 'nw-bedroom';
export const SW_BEDROOM_ROOM_ID = 'sw-bedroom';

// Furniture (M4). Defaults come from mission.md / the validation contract; ranges are catalog judgment.

/** King bed, E-W (headboard side). mission.md (76" x 80" US king). */
export const KING_BED_WIDTH = 76;
/** King bed, head to foot. mission.md (76" x 80" US king). */
export const KING_BED_LENGTH = 80;
/** Bed width range: full (54") up to a wide king. Catalog judgment. */
export const KING_BED_MIN_WIDTH = 54;
export const KING_BED_MAX_WIDTH = 84;
/** Bed length range: standard (74") up to California king plus frame. Catalog judgment. */
export const KING_BED_MIN_LENGTH = 74;
export const KING_BED_MAX_LENGTH = 88;

/** Closet cabinetry module, default width. validation contract (36"). */
export const CLOSET_MODULE_WIDTH = 36;
/** Closet cabinetry module, default depth. validation contract (24"). */
export const CLOSET_MODULE_DEPTH = 24;
/** Closet module ranges (single narrow tower up to a wide wardrobe; shallow shelf to deep wardrobe). Catalog judgment. */
export const CLOSET_MODULE_MIN_WIDTH = 12;
export const CLOSET_MODULE_MAX_WIDTH = 48;
export const CLOSET_MODULE_MIN_DEPTH = 12;
export const CLOSET_MODULE_MAX_DEPTH = 30;

/** Couch, default length and depth. validation contract (72" x 34"). */
export const COUCH_WIDTH = 72;
export const COUCH_DEPTH = 34;
/** Couch ranges (a 48" loveseat up to a 96" sofa). Catalog judgment. */
export const COUCH_MIN_WIDTH = 48;
export const COUCH_MAX_WIDTH = 96;
export const COUCH_MIN_DEPTH = 28;
export const COUCH_MAX_DEPTH = 42;

/** Full-length mirror, default width and depth. validation contract (30" x 2"). */
export const MIRROR_WIDTH = 30;
export const MIRROR_DEPTH = 2;
/** Mirror ranges. Catalog judgment. */
export const MIRROR_MIN_WIDTH = 16;
export const MIRROR_MAX_WIDTH = 48;
export const MIRROR_MIN_DEPTH = 1;
export const MIRROR_MAX_DEPTH = 4;

/**
 * Wall closet modules snap flush to when added: the NW bedroom's east (exterior) wall, the one wall of that room with
 * no window, door or barn door. Judgment (see library/measurements.md).
 */
export const CLOSET_MODULE_WALL_ID = 'ext-e';

// Heights (M5 3D view). Typical product heights from the three-view skill; catalog judgment.

/** Bathtub rim height. */
export const TUB_HEIGHT = 20;
/** Toilet height (top of the tank). */
export const TOILET_HEIGHT = 30;
/** Vanity counter height. */
export const COUNTER_HEIGHT = 36;
/** King bed height (top of the mattress). */
export const KING_BED_HEIGHT = 24;
/** Closet cabinetry module height. */
export const CLOSET_MODULE_HEIGHT = 84;
/** Couch height (top of the back). */
export const COUCH_HEIGHT = 34;
/** Full-length mirror height. */
export const MIRROR_HEIGHT = 72;

/** Furniture may go in either bedroom; the first room listed is where a new piece is placed. */
const SW_FIRST: readonly string[] = Object.freeze([SW_BEDROOM_ROOM_ID, NW_BEDROOM_ROOM_ID]);
const NW_FIRST: readonly string[] = Object.freeze([NW_BEDROOM_ROOM_ID, SW_BEDROOM_ROOM_ID]);

export const CATALOG: Readonly<Record<ObjectKind, CatalogEntry>> = Object.freeze({
  bathtub: Object.freeze({
    kind: 'bathtub',
    label: 'Bathtub',
    defaultW: TUB_LENGTH,
    defaultD: TUB_WIDTH,
    minW: TUB_MIN_LENGTH,
    maxW: TUB_MAX_LENGTH,
    minD: TUB_MIN_WIDTH,
    maxD: TUB_MAX_WIDTH,
    height: TUB_HEIGHT,
    allowedRooms: Object.freeze([BATHROOM_ROOM_ID]),
  }),
  toilet: Object.freeze({
    kind: 'toilet',
    label: 'Toilet',
    defaultW: TOILET_WIDTH,
    defaultD: TOILET_DEPTH,
    minW: TOILET_MIN_WIDTH,
    maxW: TOILET_MAX_WIDTH,
    minD: TOILET_MIN_DEPTH,
    maxD: TOILET_MAX_DEPTH,
    height: TOILET_HEIGHT,
    allowedRooms: Object.freeze([BATHROOM_ROOM_ID]),
    clearances: Object.freeze({
      side: TOILET_SIDE_CLEARANCE,
      front: TOILET_FRONT_CLEARANCE,
      clearWidth: TOILET_CLEAR_WIDTH,
    }),
  }),
  counter: Object.freeze({
    kind: 'counter',
    label: 'Vanity counter',
    defaultW: COUNTER_DEFAULT_LENGTH,
    defaultD: COUNTER_DEPTH,
    minW: COUNTER_MIN_LENGTH,
    maxW: COUNTER_MAX_LENGTH,
    minD: COUNTER_MIN_DEPTH,
    maxD: COUNTER_MAX_DEPTH,
    height: COUNTER_HEIGHT,
    allowedRooms: Object.freeze([BATHROOM_ROOM_ID]),
    // Back against the green wall (east), facing west: rot 90.
    snapToWall: GREEN_WALL_ID,
    snapRot: 90,
  }),
  'king-bed': Object.freeze({
    kind: 'king-bed',
    label: 'King bed',
    defaultW: KING_BED_WIDTH,
    defaultD: KING_BED_LENGTH,
    minW: KING_BED_MIN_WIDTH,
    maxW: KING_BED_MAX_WIDTH,
    minD: KING_BED_MIN_LENGTH,
    maxD: KING_BED_MAX_LENGTH,
    height: KING_BED_HEIGHT,
    allowedRooms: SW_FIRST,
  }),
  'closet-module': Object.freeze({
    kind: 'closet-module',
    label: 'Closet module',
    defaultW: CLOSET_MODULE_WIDTH,
    defaultD: CLOSET_MODULE_DEPTH,
    minW: CLOSET_MODULE_MIN_WIDTH,
    maxW: CLOSET_MODULE_MAX_WIDTH,
    minD: CLOSET_MODULE_MIN_DEPTH,
    maxD: CLOSET_MODULE_MAX_DEPTH,
    height: CLOSET_MODULE_HEIGHT,
    allowedRooms: NW_FIRST,
    // Back against the NW bedroom's east wall, facing west: rot 90.
    snapToWall: CLOSET_MODULE_WALL_ID,
    snapRot: 90,
  }),
  couch: Object.freeze({
    kind: 'couch',
    label: 'Couch',
    defaultW: COUCH_WIDTH,
    defaultD: COUCH_DEPTH,
    minW: COUCH_MIN_WIDTH,
    maxW: COUCH_MAX_WIDTH,
    minD: COUCH_MIN_DEPTH,
    maxD: COUCH_MAX_DEPTH,
    height: COUCH_HEIGHT,
    allowedRooms: NW_FIRST,
  }),
  mirror: Object.freeze({
    kind: 'mirror',
    label: 'Mirror',
    defaultW: MIRROR_WIDTH,
    defaultD: MIRROR_DEPTH,
    minW: MIRROR_MIN_WIDTH,
    maxW: MIRROR_MAX_WIDTH,
    minD: MIRROR_MIN_DEPTH,
    maxD: MIRROR_MAX_DEPTH,
    height: MIRROR_HEIGHT,
    allowedRooms: NW_FIRST,
  }),
} satisfies Record<ObjectKind, CatalogEntry>);

export function isObjectKind(value: unknown): value is ObjectKind {
  return typeof value === 'string' && (OBJECT_KINDS as readonly string[]).includes(value);
}

export function isFurnitureKind(value: unknown): value is FurnitureKind {
  return typeof value === 'string' && (FURNITURE_KINDS as readonly string[]).includes(value);
}

export function isFixtureKind(value: unknown): value is FixtureKind {
  return typeof value === 'string' && (FIXTURE_KINDS as readonly string[]).includes(value);
}

export function catalogEntry(kind: ObjectKind): CatalogEntry {
  return CATALOG[kind];
}

/** Clamps a size to the catalog's range for a kind. */
export function clampSize(kind: ObjectKind, w: number, d: number): { w: number; d: number } {
  const e = CATALOG[kind];
  return { w: Math.min(e.maxW, Math.max(e.minW, w)), d: Math.min(e.maxD, Math.max(e.minD, d)) };
}
