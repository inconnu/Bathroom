/**
 * The palette: one "add" button per placeable kind, in two groups — the bathroom fixtures (M2) and the bedroom
 * furniture (M4). It holds no state; `update` enables the buttons only when the layout is editable (the After phase)
 * and the callback reports which kind to add.
 */

import { CATALOG, FIXTURE_KINDS, FURNITURE_KINDS, type ObjectKind } from '../model/catalog.ts';
import { formatFtIn } from '../model/units.ts';

export interface Palette {
  readonly element: HTMLElement;
  /** `readOnlyReason` replaces the Before read-only hint when not editable. */
  update(view: { readonly editable: boolean; readonly readOnlyReason?: string }): void;
}

/** Test id of the add button for a kind (`add-bathtub`, …, `add-king-bed`, `add-closet-module`, …). */
export function addButtonTestId(kind: ObjectKind): string {
  return `add-${kind}`;
}

interface Group {
  readonly id: string;
  readonly title: string;
  readonly kinds: readonly ObjectKind[];
}

const GROUPS: readonly Group[] = [
  { id: 'fixtures', title: 'Add fixture', kinds: FIXTURE_KINDS },
  { id: 'furniture', title: 'Furniture', kinds: FURNITURE_KINDS },
];

export function createPalette(onAdd: (kind: ObjectKind) => void): Palette {
  const section = document.createElement('section');
  section.className = 'panel-section palette';
  section.dataset.testid = 'palette';
  section.setAttribute('aria-labelledby', 'palette-title-fixtures');

  const all: HTMLButtonElement[] = [];
  for (const g of GROUPS) {
    const group = document.createElement('div');
    group.className = `palette-group palette-group--${g.id}`;
    group.dataset.testid = `palette-${g.id}`;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', `palette-title-${g.id}`);

    const title = document.createElement('h2');
    title.className = 'panel-title';
    title.id = `palette-title-${g.id}`;
    title.textContent = g.title;

    const buttons = document.createElement('div');
    buttons.className = 'palette-buttons';
    for (const kind of g.kinds) {
      const e = CATALOG[kind];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tb-button palette-button';
      b.dataset.testid = addButtonTestId(kind);
      b.dataset.kind = kind;
      b.textContent = e.label;
      b.title = `Add a ${e.label.toLowerCase()} (${formatFtIn(e.defaultW)} × ${formatFtIn(e.defaultD)})`;
      b.addEventListener('click', () => onAdd(kind));
      buttons.append(b);
      all.push(b);
    }
    group.append(title, buttons);
    section.append(group);
  }

  const hint = document.createElement('p');
  hint.className = 'panel-hint';
  hint.dataset.testid = 'palette-hint';
  section.append(hint);

  return {
    element: section,
    update({ editable, readOnlyReason }) {
      for (const b of all) b.disabled = !editable;
      hint.textContent = editable
        ? 'Fixtures go in the bathroom; furniture goes in a bedroom (the bed in the SW bedroom, the rest in the NW). ' +
          'The new object is selected.'
        : (readOnlyReason ?? 'The Before layout is read-only. Switch to After to edit.');
    },
  };
}
