/**
 * The info side panel: lists every estimated constant from `floorplan.ts` (`ESTIMATES`), grouped by category, with
 * its value in ft-in, and states the source PDFs' ±5% caveat. It is static: estimates do not change at runtime.
 */

import type { EstimateEntry } from '../model/floorplan.ts';
import { formatFtIn } from '../model/units.ts';

export interface EstimateCategory {
  readonly id: string;
  readonly title: string;
  /** Constant-name prefixes (or exact names) that belong to this category. */
  readonly prefixes: readonly string[];
}

/** Display categories, in panel order. The first category whose prefix matches a constant's name wins. */
export const ESTIMATE_CATEGORIES: readonly EstimateCategory[] = Object.freeze([
  {
    id: 'walls',
    title: 'Walls and closets',
    prefixes: ['PARTITION_T', 'EXTERIOR_T', 'CLOSET_DEPTH', 'STACK_WALL_'],
  },
  { id: 'windows', title: 'Windows', prefixes: ['WIN_'] },
  { id: 'doors', title: 'Doors and stair', prefixes: ['BEDROOM_DOOR_', 'CLOSET_DOOR_', 'LINEN_', 'BATH_DOOR_', 'STAIR_'] },
  { id: 'barn', title: 'Barn doors', prefixes: ['BARN_'] },
  { id: 'fixtures', title: 'Fixtures', prefixes: ['TUB_', 'TOILET_', 'VANITY_', 'STARTER_COUNTER_', 'COUNTER_'] },
  { id: 'heights', title: 'Opening heights (3D)', prefixes: ['OPENING_'] },
]);

export const OTHER_CATEGORY: EstimateCategory = Object.freeze({ id: 'other', title: 'Other', prefixes: [] });

export const MEASUREMENT_CAVEAT =
  'Source measurements (Pillar To Post PDFs) are quoted at ±5%. The values below are estimated from the drawings ' +
  'and markup, not measured: verify them in the field.';

export function estimateCategory(name: string): EstimateCategory {
  return ESTIMATE_CATEGORIES.find((c) => c.prefixes.some((p) => name.startsWith(p))) ?? OTHER_CATEGORY;
}

export interface EstimateGroup {
  readonly category: EstimateCategory;
  readonly entries: readonly EstimateEntry[];
}

/** Groups estimates by category in panel order, keeping each entry's original order. Empty groups are dropped. */
export function groupEstimates(estimates: readonly EstimateEntry[]): EstimateGroup[] {
  const order = [...ESTIMATE_CATEGORIES, OTHER_CATEGORY];
  return order
    .map((category) => ({ category, entries: estimates.filter((e) => estimateCategory(e.name) === category) }))
    .filter((g) => g.entries.length > 0);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className !== undefined) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Builds the `info-panel` side panel (an `<aside>` for the app's `main`). */
export function createInfoPanel(estimates: readonly EstimateEntry[]): HTMLElement {
  const aside = el('aside', 'side-panel info-panel');
  aside.dataset.testid = 'info-panel';
  aside.setAttribute('aria-labelledby', 'info-panel-title');

  const title = el('h2', 'panel-title', 'Estimated measurements');
  title.id = 'info-panel-title';

  const caveat = el('p', 'info-caveat', MEASUREMENT_CAVEAT);
  caveat.dataset.testid = 'info-caveat';

  aside.append(title, caveat);

  for (const group of groupEstimates(estimates)) {
    const section = el('section', 'info-group');
    section.dataset.testid = `info-group-${group.category.id}`;
    const heading = el('h3', 'info-group-title', group.category.title);
    const list = el('dl', 'info-list');
    for (const e of group.entries) {
      const row = el('div', 'info-row');
      row.dataset.testid = `estimate-${e.name}`;
      row.dataset.name = e.name;
      row.dataset.inches = String(e.inches);
      const dt = el('dt', 'info-label', e.label);
      dt.append(el('code', 'info-name', e.name));
      const dd = el('dd', 'info-value', formatFtIn(e.inches));
      const tag = el('span', 'info-est', 'est.');
      tag.title = 'Estimated — verify in field';
      dd.append(' ', tag);
      row.append(dt, dd);
      list.append(row);
    }
    section.append(heading, list);
    aside.append(section);
  }
  return aside;
}
