/**
 * Versioned persistence format for saved configurations, plus validation and migration.
 *
 * `SavedConfig` is the stored / exported shape. Anything read from storage or imported from a file is `unknown` until
 * `validateConfig` accepts it: that runs `migrate` (old versions are upgraded step by step, newer versions are
 * refused), checks every field, checks the layout structurally (`isLayout`, with object kinds and sizes checked
 * against the catalog) and finally checks the hard placement rules (`invalidObjectIds`), so a config that puts an
 * object over the sewer-stack wall or outside its room is rejected with a clear reason. Pure: no DOM, no storage.
 */
import { CATALOG, isObjectKind } from '../model/catalog.ts';
import { buildFloorPlan, roomFor, stackWall, type FloorPlan } from '../model/floorplan.ts';
import { EPSILON, rectsOverlap } from '../model/geometry.ts';
import { invalidObjectIds } from '../model/rules.ts';
import {
  LAYOUT_SCHEMA_VERSION,
  isImmutableId,
  isLayout,
  isPlacedObject,
  objectRect,
  type Layout,
  type PlacedObject,
} from '../model/layout.ts';

/** The current stored-config format version. Bump it and add a step to `MIGRATIONS` when the format changes. */
export const CONFIG_SCHEMA_VERSION = 1 as const;

/** Longest allowed configuration name (characters, after trimming). */
export const CONFIG_NAME_MAX_LENGTH = 100;

/** Config ids become storage-key suffixes and file-safe tokens: letters, digits, `_` and `-` only. */
const CONFIG_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export interface SavedConfig {
  readonly schemaVersion: typeof CONFIG_SCHEMA_VERSION;
  readonly id: string;
  readonly name: string;
  /** ISO-8601 timestamps. */
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly layout: Layout;
}

/** Why a value is not a valid config. `message` is user-facing text suitable for a toast. */
export type ConfigError =
  | { readonly kind: 'parse'; readonly message: string }
  | { readonly kind: 'not-object'; readonly message: string }
  | { readonly kind: 'unsupported-version'; readonly version: unknown; readonly message: string }
  | { readonly kind: 'invalid-field'; readonly field: string; readonly message: string }
  | { readonly kind: 'invalid-layout'; readonly message: string }
  | {
      readonly kind: 'placement';
      readonly objectIds: readonly string[];
      /** One reason per offending object, in layout order. */
      readonly reasons: readonly PlacementReason[];
      readonly message: string;
    };

export type ConfigErrorKind = ConfigError['kind'];

export interface PlacementReason {
  readonly objectId: string;
  readonly reason: 'overlaps-stack-wall' | 'outside-room';
}

export type ConfigResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ConfigError };

/** A migration step upgrades a raw config object from version N to N+1. */
export type MigrationStep = (raw: Record<string, unknown>) => Record<string, unknown>;

/**
 * Migration steps keyed by the version they upgrade *from*. Version 1 is the first format, so there are none yet;
 * a future v2 adds `1: (raw) => ({ ...raw, schemaVersion: 2, ... })`.
 */
export const MIGRATIONS: Readonly<Record<number, MigrationStep>> = Object.freeze({});

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fail<T>(error: ConfigError): ConfigResult<T> {
  return { ok: false, error };
}

/**
 * Upgrades a raw config object to `target` by applying `migrations` one version at a time. The input is not
 * modified. Fails for non-objects, missing or non-integer versions, versions newer than `target` and gaps in the
 * migration chain. Does not validate anything other than the version.
 */
export function migrate(
  value: unknown,
  migrations: Readonly<Record<number, MigrationStep>> = MIGRATIONS,
  target: number = CONFIG_SCHEMA_VERSION,
): ConfigResult<Record<string, unknown>> {
  if (!isRecord(value)) return fail({ kind: 'not-object', message: 'Not a bathroom plan: expected a JSON object.' });
  const version = value.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return fail({
      kind: 'unsupported-version',
      version,
      message: 'Not a bathroom plan: missing or invalid schemaVersion.',
    });
  }
  if (version > target) {
    return fail({
      kind: 'unsupported-version',
      version,
      message: `This plan was saved by a newer version of the app (format ${String(version)}; this app reads up to ${String(target)}).`,
    });
  }
  let raw: Record<string, unknown> = { ...value };
  for (let v = version; v < target; v += 1) {
    const step = migrations[v];
    if (step === undefined) {
      return fail({
        kind: 'unsupported-version',
        version,
        message: `Can't upgrade plan format ${String(v)} to ${String(v + 1)}.`,
      });
    }
    raw = step(raw);
    if (raw.schemaVersion !== v + 1) {
      return fail({
        kind: 'unsupported-version',
        version,
        message: `Upgrading plan format ${String(v)} did not produce format ${String(v + 1)}.`,
      });
    }
  }
  return { ok: true, value: raw };
}

export function isConfigId(value: unknown): value is string {
  return typeof value === 'string' && CONFIG_ID_PATTERN.test(value);
}

/** A config name, trimmed, or null if it is empty or too long. */
export function normalizeConfigName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name.length > 0 && name.length <= CONFIG_NAME_MAX_LENGTH ? name : null;
}

/** True for an ISO-8601-like timestamp string that `Date.parse` understands. */
export function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));
}

function sizeInRange(obj: PlacedObject): boolean {
  const e = CATALOG[obj.kind];
  return (
    obj.w >= e.minW - EPSILON && obj.w <= e.maxW + EPSILON && obj.d >= e.minD - EPSILON && obj.d <= e.maxD + EPSILON
  );
}

/** Explains why a structurally bad layout failed `isLayout`, for the error message. */
function describeLayoutProblem(value: unknown): string {
  if (!isRecord(value)) return 'layout is missing or not an object';
  if (value.schemaVersion !== LAYOUT_SCHEMA_VERSION) return 'layout has an unsupported schemaVersion';
  if (!Array.isArray(value.objects)) return 'layout.objects is not a list';
  const objects: unknown[] = value.objects;
  for (const [i, o] of objects.entries()) {
    if (isRecord(o) && typeof o.id === 'string' && isImmutableId(o.id)) return `object ${String(i + 1)} uses the reserved id "stack"`;
    if (isRecord(o) && o.kind !== undefined && !isObjectKind(o.kind)) {
      return `object ${String(i + 1)} has unknown kind ${JSON.stringify(o.kind)}`;
    }
    if (!isPlacedObject(o)) return `object ${String(i + 1)} is malformed`;
  }
  return 'layout has duplicate object ids';
}

function placementReasons(layout: Layout, ids: readonly string[], plan: FloorPlan): PlacementReason[] {
  const stack = stackWall(plan).rect;
  return ids.map((objectId) => {
    const obj = layout.objects.find((o) => o.id === objectId);
    const overlaps = obj !== undefined && rectsOverlap(stack, objectRect(obj));
    return { objectId, reason: overlaps ? 'overlaps-stack-wall' : 'outside-room' };
  });
}

function placementMessage(layout: Layout, reasons: readonly PlacementReason[], plan: FloorPlan): string {
  const parts = reasons.map(({ objectId, reason }) => {
    if (reason === 'overlaps-stack-wall') return `"${objectId}" overlaps the sewer-stack wall`;
    const obj = layout.objects.find((o) => o.id === objectId);
    const rooms = obj === undefined ? [] : CATALOG[obj.kind].allowedRooms;
    const names = rooms.map((id) => (roomFor(id, 'after', plan)?.label ?? id).toLowerCase());
    return `"${objectId}" is outside the ${names.join(' / ') || 'allowed room'}`;
  });
  return `Plan rejected: ${parts.join('; ')}.`;
}

/**
 * Validates (after migrating) an unknown value as a `SavedConfig`. On success the returned config is a fresh,
 * normalized copy (trimmed name, only known fields). On failure the error says what is wrong.
 */
export function validateConfig(value: unknown, plan: FloorPlan = buildFloorPlan()): ConfigResult<SavedConfig> {
  const migrated = migrate(value);
  if (!migrated.ok) return migrated;
  const raw = migrated.value;

  if (!isConfigId(raw.id)) {
    return fail({ kind: 'invalid-field', field: 'id', message: 'Plan has a missing or invalid id.' });
  }
  const name = normalizeConfigName(raw.name);
  if (name === null) {
    return fail({
      kind: 'invalid-field',
      field: 'name',
      message: `Plan name must be 1-${String(CONFIG_NAME_MAX_LENGTH)} characters.`,
    });
  }
  for (const field of ['createdAt', 'updatedAt'] as const) {
    if (!isTimestamp(raw[field])) {
      return fail({ kind: 'invalid-field', field, message: `Plan has a missing or invalid ${field} timestamp.` });
    }
  }
  if (!isLayout(raw.layout)) {
    return fail({ kind: 'invalid-layout', message: `Plan layout is invalid: ${describeLayoutProblem(raw.layout)}.` });
  }
  const layout = raw.layout;
  const badSize = layout.objects.find((o) => !sizeInRange(o));
  if (badSize !== undefined) {
    const e = CATALOG[badSize.kind];
    return fail({
      kind: 'invalid-layout',
      message: `Plan layout is invalid: "${badSize.id}" is ${String(badSize.w)}x${String(badSize.d)}", outside the ${e.label.toLowerCase()} size range.`,
    });
  }
  const bad = invalidObjectIds(layout, plan);
  if (bad.length > 0) {
    const reasons = placementReasons(layout, bad, plan);
    return fail({ kind: 'placement', objectIds: bad, reasons, message: placementMessage(layout, reasons, plan) });
  }

  return {
    ok: true,
    value: {
      schemaVersion: CONFIG_SCHEMA_VERSION,
      id: raw.id,
      name,
      createdAt: raw.createdAt as string,
      updatedAt: raw.updatedAt as string,
      layout: {
        schemaVersion: layout.schemaVersion,
        objects: layout.objects.map(({ id, kind, cx, cy, w, d, rot }) => ({ id, kind, cx, cy, w, d, rot })),
      },
    },
  };
}

/** Parses JSON text (a stored value or an imported file) and validates it. */
export function parseConfigJson(text: string, plan: FloorPlan = buildFloorPlan()): ConfigResult<SavedConfig> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return fail({ kind: 'parse', message: `Not valid JSON: ${detail}` });
  }
  return validateConfig(value, plan);
}

/** Pretty JSON for export files; stable key order (the `SavedConfig` field order). */
export function serializeConfig(config: SavedConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

/** Export file name: `<name>.bathroom-plan.json`, with characters unsafe in file names replaced by `_`. */
export function exportFileName(name: string): string {
  const safe =
    [...name.trim()].map((ch) => (ch.charCodeAt(0) < 0x20 || '\\/:*?"<>|'.includes(ch) ? '_' : ch)).join('') || 'plan';
  return `${safe}.bathroom-plan.json`;
}

/** Builds a config from its parts (no validation; pass the result to `validateConfig` before storing). */
export function makeConfig(
  layout: Layout,
  meta: { readonly id: string; readonly name: string; readonly createdAt: string; readonly updatedAt?: string },
): SavedConfig {
  return {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    id: meta.id,
    name: meta.name.trim(),
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt ?? meta.createdAt,
    layout,
  };
}
