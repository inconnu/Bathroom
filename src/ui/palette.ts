/**
 * The fixture palette: one "add" button per bathroom fixture kind. It holds no state; `update` enables the buttons
 * only when the layout is editable (the After phase) and the callback reports which kind to add.
 */

import { CATALOG, FIXTURE_KINDS, type ObjectKind } from '../model/catalog.ts';
import { formatFtIn } from '../model/units.ts';

export interface Palette {
  readonly element: HTMLElement;
  update(view: { readonly editable: boolean }): void;
}

/** Test id of the add button for a kind (`add-bathtub`, `add-toilet`, `add-counter`). */
export function addButtonTestId(kind: ObjectKind): string {
  return `add-${kind}`;
}

export function createPalette(onAdd: (kind: ObjectKind) => void): Palette {
  const section = document.createElement('section');
  section.className = 'panel-section palette';
  section.dataset.testid = 'palette';
  section.setAttribute('aria-labelledby', 'palette-title');

  const title = document.createElement('h2');
  title.className = 'panel-title';
  title.id = 'palette-title';
  title.textContent = 'Add fixture';

  const hint = document.createElement('p');
  hint.className = 'panel-hint';
  hint.dataset.testid = 'palette-hint';

  const buttons = document.createElement('div');
  buttons.className = 'palette-buttons';
  const all = FIXTURE_KINDS.map((kind) => {
    const e = CATALOG[kind];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tb-button palette-button';
    b.dataset.testid = addButtonTestId(kind);
    b.dataset.kind = kind;
    b.textContent = e.label;
    b.title = `Add a ${e.label.toLowerCase()} (${formatFtIn(e.defaultW)} × ${formatFtIn(e.defaultD)})`;
    b.addEventListener('click', () => onAdd(kind));
    return b;
  });
  buttons.append(...all);
  section.append(title, buttons, hint);

  return {
    element: section,
    update({ editable }) {
      for (const b of all) b.disabled = !editable;
      hint.textContent = editable
        ? 'Adds the fixture inside the bathroom and selects it.'
        : 'The Before layout is read-only. Switch to After to edit.';
    },
  };
}
