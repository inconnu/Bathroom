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

/** Every kind of placeable object. M2 has only the bathroom fixtures; M4 extends this with furniture. */
export type ObjectKind = FixtureKind;

export const OBJECT_KINDS: readonly ObjectKind[] = Object.freeze(['bathtub', 'toilet', 'counter']);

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
    allowedRooms: Object.freeze([BATHROOM_ROOM_ID]),
    // Back against the green wall (east), facing west: rot 90.
    snapToWall: GREEN_WALL_ID,
    snapRot: 90,
  }),
} satisfies Record<ObjectKind, CatalogEntry>);

export function isObjectKind(value: unknown): value is ObjectKind {
  return typeof value === 'string' && (OBJECT_KINDS as readonly string[]).includes(value);
}

export function catalogEntry(kind: ObjectKind): CatalogEntry {
  return CATALOG[kind];
}

/** Clamps a size to the catalog's range for a kind. */
export function clampSize(kind: ObjectKind, w: number, d: number): { w: number; d: number } {
  const e = CATALOG[kind];
  return { w: Math.min(e.maxW, Math.max(e.minW, w)), d: Math.min(e.maxD, Math.max(e.minD, d)) };
}
