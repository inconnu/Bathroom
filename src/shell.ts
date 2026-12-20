/** Application title shown in the header and document title. */
export const APP_TITLE = 'Bathroom Remodel Planner';

export interface AppShell {
  /** Slot for the toolbar, under the header. */
  readonly toolbarSlot: HTMLElement;
  /** Main region: the plan fills it; side panels are added by later features. */
  readonly main: HTMLElement;
}

/** Mounts the static page frame (header, toolbar slot, main region) into `root`. */
export function mountAppShell(root: HTMLElement): AppShell {
  root.replaceChildren();

  const header = document.createElement('header');
  header.className = 'app-header';
  const h1 = document.createElement('h1');
  h1.textContent = APP_TITLE;
  header.append(h1);

  const toolbarSlot = document.createElement('div');
  toolbarSlot.className = 'app-toolbar';

  const main = document.createElement('main');
  main.className = 'app-main';
  main.dataset.testid = 'app-main';

  root.append(header, toolbarSlot, main);
  return { toolbarSlot, main };
}
