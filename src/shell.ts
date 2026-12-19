/** Application title shown in the header and document title. */
export const APP_TITLE = 'Bathroom Remodel Planner';

/**
 * Mounts the minimal app shell into `root`. Later features replace the
 * placeholder main region with the toolbar, plan SVG and panels.
 */
export function mountAppShell(root: HTMLElement): void {
  root.replaceChildren();

  const header = document.createElement('header');
  header.className = 'app-header';
  const h1 = document.createElement('h1');
  h1.textContent = APP_TITLE;
  header.append(h1);

  const main = document.createElement('main');
  main.className = 'app-main';
  main.dataset.testid = 'app-main';

  root.append(header, main);
}
