/**
 * Pure helpers for the autosaved working draft, the Save / Save As decisions of the configurations panel and the
 * export file.
 *
 * The draft (`bathroom-planner:draft`) is `SavedConfig`-shaped. Its `id` and `name` are those of the active named
 * config, so a reload restores the active config name; when no named config is active the draft uses the reserved
 * id `UNSAVED_DRAFT_ID` (never produced by `randomConfigId`, which returns UUIDs). No DOM access here.
 */
import type { FloorPlan } from '../model/floorplan.ts';
import type { Layout } from '../model/layout.ts';
import type { ConfigSummary } from './localStore.ts';
import {
  CONFIG_NAME_MAX_LENGTH,
  exportFileName,
  makeConfig,
  normalizeConfigName,
  serializeConfig,
  validateConfig,
  type SavedConfig,
} from './schema.ts';

/** Draft id meaning "no named config is active". */
export const UNSAVED_DRAFT_ID = 'unsaved';
/** Draft name used when no named config is active (names must be non-empty). */
export const UNSAVED_DRAFT_NAME = 'Unsaved plan';

/** The named config the working layout belongs to. */
export interface ActiveConfig {
  readonly id: string;
  readonly name: string;
}

/** The draft to autosave for the working layout and active config, stamped with `now`. */
export function draftConfig(layout: Layout, active: ActiveConfig | null, now: string): SavedConfig {
  return makeConfig(layout, {
    id: active?.id ?? UNSAVED_DRAFT_ID,
    name: active?.name ?? UNSAVED_DRAFT_NAME,
    createdAt: now,
  });
}

/**
 * The active config a restored draft names, or null for an unsaved draft. When the configs index is known and no
 * longer lists the draft's id (deleted elsewhere), the draft is treated as unsaved; `name` still carries the old name
 * so the UI can offer it in the name box. With an unreadable index (`null`) the draft is trusted.
 */
export function activeFromDraft(
  draft: SavedConfig,
  index: readonly ConfigSummary[] | null,
): { readonly active: ActiveConfig | null; readonly name: string } {
  if (draft.id === UNSAVED_DRAFT_ID) return { active: null, name: '' };
  const entry = index?.find((e) => e.id === draft.id);
  if (index !== null && entry === undefined) return { active: null, name: draft.name };
  return { active: { id: draft.id, name: entry?.name ?? draft.name }, name: entry?.name ?? draft.name };
}

export type SavePlan =
  | { readonly kind: 'update'; readonly id: string; readonly name: string }
  | { readonly kind: 'create'; readonly name: string }
  | { readonly kind: 'error'; readonly message: string };

const NAME_REQUIRED = `Enter a plan name (1-${String(CONFIG_NAME_MAX_LENGTH)} characters).`;

/**
 * Save: saves under the typed name. It updates the active config when the name matches it; any other name creates
 * a new config with that name (renaming is the Rename button's job).
 */
export function planSave(typedName: string, active: ActiveConfig | null): SavePlan {
  const name = normalizeConfigName(typedName);
  if (name === null) return { kind: 'error', message: NAME_REQUIRED };
  if (active !== null && active.name === name) return { kind: 'update', id: active.id, name };
  return { kind: 'create', name };
}

/** `<name> (copy)`, trimmed to fit the name length limit. */
export function copyName(name: string): string {
  const suffix = ' (copy)';
  return `${name.slice(0, CONFIG_NAME_MAX_LENGTH - suffix.length).trimEnd()}${suffix}`;
}

/**
 * Save As: always creates a new config, leaving the active one unchanged. The typed name is used unless it is
 * empty or still the active config's name, in which case the copy is named `<active name> (copy)`.
 */
export function planSaveAs(typedName: string, active: ActiveConfig | null): SavePlan {
  const name = normalizeConfigName(typedName);
  if (active !== null && (name === null || name === active.name)) return { kind: 'create', name: copyName(active.name) };
  if (name === null) return { kind: 'error', message: NAME_REQUIRED };
  return { kind: 'create', name };
}

/** An export file: its download name and JSON text. */
export interface ExportFile {
  readonly fileName: string;
  readonly text: string;
  readonly config: SavedConfig;
}

/**
 * The export file for the working layout: a `SavedConfig` named after the active plan (or, with none active, the
 * typed name, else `UNSAVED_DRAFT_NAME`), written with `serializeConfig` to `<name>.bathroom-plan.json`. Fails (with
 * a user-facing message) only if the layout does not pass `validateConfig`, so a bad file is never written.
 */
export function exportFile(
  layout: Layout,
  active: ActiveConfig | null,
  typedName: string,
  now: string,
  plan?: FloorPlan,
): { readonly ok: true; readonly value: ExportFile } | { readonly ok: false; readonly message: string } {
  const name = active?.name ?? normalizeConfigName(typedName) ?? UNSAVED_DRAFT_NAME;
  const checked = validateConfig(makeConfig(layout, { id: active?.id ?? UNSAVED_DRAFT_ID, name, createdAt: now }), plan);
  if (!checked.ok) return { ok: false, message: `Export failed: ${checked.error.message}` };
  return {
    ok: true,
    value: { fileName: exportFileName(checked.value.name), text: serializeConfig(checked.value), config: checked.value },
  };
}
