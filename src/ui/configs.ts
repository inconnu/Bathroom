/**
 * The configurations panel: the plan name box (`config-name`), Save / Save As / Rename / Delete, and the list of
 * saved plans (`config-list`, one `config-item-<id>` per plan; click one to load it). It holds no app state:
 * `update` reflects the configs index and the active config, and the callbacks report what the user asked for.
 *
 * The name box is the user's: it is only overwritten when the active config changes (load, save, rename, delete),
 * so typing survives re-renders. Delete asks for confirmation in-panel (`confirm-delete` with
 * `btn-confirm-delete` / `btn-cancel-delete`) instead of a native dialog.
 *
 * Export (`btn-export`) downloads the working layout as `<name>.bathroom-plan.json`; Import (`input-import`, a file
 * input behind an "Import…" label styled as a button) hands the chosen file to `onImport`.
 */

import type { ActiveConfig } from '../store/draft.ts';
import type { ConfigSummary } from '../store/localStore.ts';
import { CONFIG_NAME_MAX_LENGTH } from '../store/schema.ts';

export interface ConfigsCallbacks {
  readonly onSave: (typedName: string) => void;
  readonly onSaveAs: (typedName: string) => void;
  readonly onRename: (typedName: string) => void;
  readonly onLoad: (id: string) => void;
  readonly onDelete: (id: string) => void;
  /** Export the working layout (the typed name is used when no plan is active). */
  readonly onExport: (typedName: string) => void;
  /** A file was chosen in `input-import`. */
  readonly onImport: (file: File) => void;
}

export interface ConfigsView {
  readonly configs: readonly ConfigSummary[];
  /** Why the list could not be read (e.g. a corrupt index), or null. */
  readonly listError: string | null;
  readonly active: ActiveConfig | null;
}

export interface ConfigsPanel {
  readonly element: HTMLElement;
  update(view: ConfigsView): void;
  /** Replaces the text in the name box (e.g. a name restored from the draft). */
  setName(text: string): void;
}

/** Test id of a saved plan's list item. */
export function configItemTestId(id: string): string {
  return `config-item-${id}`;
}

/** Short local date-time for a list entry, e.g. `Dec 19, 3:04 PM`. */
function formatUpdated(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function button(testId: string, label: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tb-button';
  b.dataset.testid = testId;
  b.textContent = label;
  b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

export function createConfigsPanel(cb: ConfigsCallbacks): ConfigsPanel {
  const section = document.createElement('section');
  section.className = 'side-panel configs-panel';
  section.dataset.testid = 'configs-panel';
  section.setAttribute('aria-labelledby', 'configs-title');

  const title = document.createElement('h2');
  title.className = 'panel-title';
  title.id = 'configs-title';
  title.textContent = 'Saved plans';

  const label = document.createElement('label');
  label.className = 'configs-label';
  label.htmlFor = 'config-name';
  label.textContent = 'Plan name';
  const name = document.createElement('input');
  name.type = 'text';
  name.id = 'config-name';
  name.className = 'props-input configs-name';
  name.dataset.testid = 'config-name';
  name.maxLength = CONFIG_NAME_MAX_LENGTH;
  name.placeholder = 'e.g. Tub by window';
  name.autocomplete = 'off';
  name.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      cb.onSave(name.value);
    }
  });

  let active: ActiveConfig | null = null;

  const save = button('btn-save', 'Save', 'Save the After layout under this name', () => cb.onSave(name.value));
  const saveAs = button('btn-save-as', 'Save As', 'Save the After layout as a new plan', () => cb.onSaveAs(name.value));
  const rename = button('btn-rename', 'Rename', 'Rename the current plan to this name', () => cb.onRename(name.value));
  const del = button('btn-delete-config', 'Delete', 'Delete the current plan', () => {
    if (active !== null) showConfirm(active);
  });
  const actions = document.createElement('div');
  actions.className = 'props-actions configs-actions';
  actions.append(save, saveAs, rename, del);

  // Sharing between browsers: export a JSON file, import one.
  const exportBtn = button('btn-export', 'Export', 'Download the After layout as a .bathroom-plan.json file', () =>
    cb.onExport(name.value),
  );
  const importLabel = document.createElement('label');
  importLabel.className = 'tb-button configs-import';
  importLabel.title = 'Import a plan from a .bathroom-plan.json file';
  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.className = 'visually-hidden';
  importInput.dataset.testid = 'input-import';
  importInput.accept = '.json,application/json';
  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    // Clear the input so choosing the same file again fires another change.
    importInput.value = '';
    if (file !== undefined) cb.onImport(file);
  });
  importLabel.append(importInput, document.createTextNode('Import…'));
  const share = document.createElement('div');
  share.className = 'props-actions configs-share';
  share.append(exportBtn, importLabel);

  // In-panel delete confirmation.
  const confirm = document.createElement('div');
  confirm.className = 'configs-confirm';
  confirm.dataset.testid = 'confirm-delete';
  confirm.setAttribute('role', 'alertdialog');
  confirm.setAttribute('aria-labelledby', 'confirm-delete-text');
  confirm.hidden = true;
  const confirmText = document.createElement('p');
  confirmText.id = 'confirm-delete-text';
  confirmText.className = 'configs-confirm-text';
  let confirmId: string | null = null;
  const hideConfirm = (): void => {
    confirm.hidden = true;
    confirmId = null;
  };
  const yes = button('btn-confirm-delete', 'Delete', 'Delete the plan permanently', () => {
    const id = confirmId;
    hideConfirm();
    if (id !== null) cb.onDelete(id);
  });
  yes.classList.add('tb-button--danger');
  const no = button('btn-cancel-delete', 'Cancel', 'Keep the plan', () => {
    hideConfirm();
    del.focus();
  });
  const confirmActions = document.createElement('div');
  confirmActions.className = 'props-actions';
  confirmActions.append(yes, no);
  confirm.append(confirmText, confirmActions);
  confirm.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') no.click();
  });
  const showConfirm = (c: ActiveConfig): void => {
    confirmId = c.id;
    confirmText.textContent = `Delete “${c.name}”? This cannot be undone.`;
    confirm.hidden = false;
    no.focus();
  };

  const status = document.createElement('p');
  status.className = 'panel-hint configs-status';
  status.dataset.testid = 'configs-status';

  const list = document.createElement('ul');
  list.className = 'configs-list';
  list.dataset.testid = 'config-list';
  list.setAttribute('aria-label', 'Saved plans');

  section.append(title, label, name, actions, confirm, share, status, list);

  let shownActive = '';
  let shownList = '';

  return {
    element: section,
    setName(text) {
      name.value = text;
    },
    update(view) {
      active = view.active;
      const activeKey = active === null ? '' : `${active.id}\n${active.name}`;
      if (activeKey !== shownActive) {
        shownActive = activeKey;
        name.value = active?.name ?? '';
        if (confirmId !== null && confirmId !== active?.id) hideConfirm();
      }
      rename.disabled = active === null;
      del.disabled = active === null;

      const listKey = JSON.stringify([view.configs, view.listError, active?.id ?? null]);
      if (listKey === shownList) return;
      shownList = listKey;
      list.dataset.count = String(view.configs.length);
      status.classList.toggle('configs-status--error', view.listError !== null);
      status.textContent =
        view.listError ??
        (view.configs.length === 0
          ? 'No saved plans yet. Name the layout and click Save.'
          : active === null
            ? 'Click a plan to load it. The current layout is unsaved.'
            : 'Click a plan to load it.');
      list.replaceChildren(
        ...view.configs.map((c) => {
          const li = document.createElement('li');
          li.className = 'config-item';
          li.dataset.testid = configItemTestId(c.id);
          li.dataset.id = c.id;
          li.dataset.name = c.name;
          const isActive = c.id === active?.id;
          li.dataset.active = String(isActive);
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'config-button';
          b.title = `Load “${c.name}”`;
          if (isActive) b.setAttribute('aria-current', 'true');
          const n = document.createElement('span');
          n.className = 'config-button-name';
          n.textContent = c.name;
          const t = document.createElement('span');
          t.className = 'config-button-time';
          t.textContent = formatUpdated(c.updatedAt);
          b.append(n, t);
          b.addEventListener('click', () => cb.onLoad(c.id));
          li.append(b);
          return li;
        }),
      );
    },
  };
}
