/**
 * The selection panel: the selected object's kind, Rotate and Delete actions and its properties (W, D and the
 * center X/Y) as ft-in text inputs. It holds no state; `update` reflects the app state.
 *
 * The property inputs are read-only until a caller supplies `onProp`. Typed text (ft-in or inches) is committed on
 * Enter or blur (`change`); Escape reverts it. An input the user is typing in keeps its text across re-renders until
 * committed; after that it always shows the model value (so a clamped or rejected value is visibly corrected). Each
 * input also carries its value in inches as `data-inches`.
 */

import { CATALOG } from '../model/catalog.ts';
import type { PlacedObject } from '../model/layout.ts';
import { formatFtIn } from '../model/units.ts';

export type PropKey = 'w' | 'd' | 'cx' | 'cy';

export const PROP_KEYS: readonly PropKey[] = ['w', 'd', 'cx', 'cy'];

const PROP_LABELS: Readonly<Record<PropKey, { label: string; title: string }>> = {
  w: { label: 'W', title: 'Width (along the object, before rotation)' },
  d: { label: 'D', title: 'Depth (front to back, before rotation)' },
  cx: { label: 'X', title: 'Center, east of the NW bedroom corner' },
  cy: { label: 'Y', title: 'Center, south of the NW bedroom corner' },
};

export interface PropsCallbacks {
  readonly onRotate: () => void;
  readonly onDelete: () => void;
  /** Commits typed text for a property. When absent the inputs are read-only. */
  readonly onProp?: (key: PropKey, text: string) => void;
}

export interface PropsView {
  readonly editable: boolean;
  readonly selected: PlacedObject | null;
  /** Shown instead of the selection when not editable. Default: the Before read-only message. */
  readonly readOnlyReason?: string;
}

export interface PropsPanel {
  readonly element: HTMLElement;
  update(view: PropsView): void;
}

function actionButton(testId: string, label: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tb-button';
  b.dataset.testid = testId;
  b.textContent = label;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.addEventListener('click', onClick);
  return b;
}

export function createPropsPanel(cb: PropsCallbacks): PropsPanel {
  const section = document.createElement('section');
  section.className = 'panel-section props-panel';
  section.dataset.testid = 'props-panel';
  section.setAttribute('aria-labelledby', 'props-title');

  const title = document.createElement('h2');
  title.className = 'panel-title';
  title.id = 'props-title';
  title.textContent = 'Selection';

  const name = document.createElement('p');
  name.className = 'props-name';
  name.dataset.testid = 'selection-name';
  name.setAttribute('aria-live', 'polite');

  const rotate = actionButton('btn-rotate', 'Rotate 90°', 'Rotate the selection 90° clockwise (R)', cb.onRotate);
  const del = actionButton('btn-delete', 'Delete', 'Delete the selection (Delete)', cb.onDelete);
  const actions = document.createElement('div');
  actions.className = 'props-actions';
  actions.append(rotate, del);

  const grid = document.createElement('div');
  grid.className = 'props-grid';
  const inputs = {} as Record<PropKey, HTMLInputElement>;
  // Inputs holding typed, not yet committed text.
  const dirty = new Set<PropKey>();
  // Id of the object whose values the inputs show.
  let shownId: string | null = null;
  for (const key of PROP_KEYS) {
    const id = `prop-input-${key}`;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = PROP_LABELS[key].label;
    label.title = PROP_LABELS[key].title;
    const input = document.createElement('input');
    input.type = 'text';
    input.id = id;
    input.className = 'props-input';
    input.dataset.testid = `prop-${key}`;
    input.setAttribute('aria-label', PROP_LABELS[key].title);
    input.autocomplete = 'off';
    input.spellcheck = false;
    if (cb.onProp !== undefined) {
      const commit = cb.onProp;
      input.addEventListener('input', () => dirty.add(key));
      input.addEventListener('change', () => {
        // Text typed for an object that is no longer selected was discarded by `update`.
        if (!dirty.has(key)) return;
        dirty.delete(key);
        commit(key, input.value);
      });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !dirty.has(key)) return;
        e.preventDefault();
        dirty.delete(key);
        input.value = input.dataset.inches === undefined ? '' : formatFtIn(Number(input.dataset.inches));
      });
    }
    inputs[key] = input;
    grid.append(label, input);
  }

  section.append(title, name, actions, grid);

  return {
    element: section,
    update({ editable, selected, readOnlyReason }) {
      const active = editable && selected !== null;
      rotate.disabled = !active;
      del.disabled = !active;
      if (selected === null || !editable) {
        name.textContent = editable
          ? 'Nothing selected. Click or Tab to a fixture.'
          : (readOnlyReason ?? 'Read-only in Before.');
        delete section.dataset.selected;
      } else {
        name.textContent = `${CATALOG[selected.kind].label} (${selected.id})`;
        section.dataset.selected = selected.id;
      }
      // Typed text belongs to the object it was typed for; a selection change discards it.
      if ((selected?.id ?? null) !== shownId) dirty.clear();
      shownId = active && selected !== null ? selected.id : null;
      for (const key of PROP_KEYS) {
        const input = inputs[key];
        input.disabled = !active;
        input.readOnly = cb.onProp === undefined;
        if (!active || selected === null) {
          dirty.delete(key);
          input.value = '';
          delete input.dataset.inches;
        } else {
          input.dataset.inches = String(selected[key]);
          if (!dirty.has(key) || document.activeElement !== input) {
            dirty.delete(key);
            input.value = formatFtIn(selected[key]);
          }
        }
      }
    },
  };
}
