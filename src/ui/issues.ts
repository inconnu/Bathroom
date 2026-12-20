/**
 * The issues panel: lists the soft issues (`validate(layout, plan)` from model/rules.ts) of the After layout, one
 * `issue-<kind>-<objectId>` item per issue. Soft issues are flagged, never blocked. The panel holds no state; `update`
 * reflects the issues the app computed for the current render, so they appear and clear live as the layout changes.
 * Clicking an item selects the offending object.
 */

import { CATALOG } from '../model/catalog.ts';
import { WINDOW_KEEP_CLEAR_DEPTH } from '../model/floorplan.ts';
import type { PlacedObject } from '../model/layout.ts';
import type { Issue } from '../model/rules.ts';
import { formatFtIn } from '../model/units.ts';

/** Test id of an issue's list item, e.g. `issue-overlap-toilet-1`. */
export function issueTestId(issue: Issue): string {
  return `issue-${issue.kind}-${issue.objectId}`;
}

/** Human-readable description of an issue; `nameOf` gives an object's display name from its id. */
export function describeIssue(issue: Issue, nameOf: (id: string) => string = (id) => id): string {
  const name = nameOf(issue.objectId);
  switch (issue.kind) {
    case 'overlap':
      return `${name} overlaps ${issue.withIds.map(nameOf).join(', ')}`;
    case 'toilet-side-clearance':
      return `${name}: ${formatFtIn(issue.distance)} from center to the side (needs ${formatFtIn(issue.required)})`;
    case 'toilet-front-clearance':
      return `${name}: ${formatFtIn(issue.distance)} clear in front (needs ${formatFtIn(issue.required)})`;
    case 'blocks-window':
      return `${name} blocks the north window (keep ${formatFtIn(WINDOW_KEEP_CLEAR_DEPTH)} clear in front)`;
    case 'blocks-barn-door':
      return `${name} blocks a barn door (slide path or doorway)`;
  }
}

/** Display name of a placed object, e.g. `Toilet (toilet-1)`. */
export function objectName(obj: PlacedObject | undefined, id: string): string {
  return obj === undefined ? id : `${CATALOG[obj.kind].label} (${id})`;
}

export interface IssuesView {
  readonly editable: boolean;
  readonly issues: readonly Issue[];
  readonly objects: readonly PlacedObject[];
}

export interface IssuesPanel {
  readonly element: HTMLElement;
  update(view: IssuesView): void;
}

export function createIssuesPanel(onSelect: (objectId: string) => void): IssuesPanel {
  const section = document.createElement('section');
  section.className = 'panel-section issues-panel';
  section.dataset.testid = 'issues-panel';
  section.setAttribute('aria-labelledby', 'issues-title');

  const title = document.createElement('h2');
  title.className = 'panel-title';
  title.id = 'issues-title';
  title.textContent = 'Issues';

  const status = document.createElement('p');
  status.className = 'panel-hint issues-status';
  status.dataset.testid = 'issues-status';
  status.setAttribute('aria-live', 'polite');

  const list = document.createElement('ul');
  list.className = 'issues-list';

  section.append(title, status, list);

  // Re-render only when the content changes, so a click on an item isn't lost to a replaced element.
  let shown = '';

  return {
    element: section,
    update({ editable, issues, objects }) {
      const byId = new Map(objects.map((o) => [o.id, o] as const));
      const nameOf = (id: string): string => objectName(byId.get(id), id);
      const items = editable ? issues.map((i) => ({ issue: i, text: describeIssue(i, nameOf) })) : [];
      const key = JSON.stringify([editable, items.map((i) => [issueTestId(i.issue), i.text])]);
      if (key === shown) return;
      shown = key;

      section.dataset.count = String(items.length);
      status.textContent = !editable
        ? 'Issues are checked in the After layout.'
        : items.length === 0
          ? 'No issues.'
          : `${items.length} issue${items.length === 1 ? '' : 's'} (allowed, but worth a look).`;
      list.replaceChildren(
        ...items.map(({ issue, text }) => {
          const li = document.createElement('li');
          li.className = `issue issue--${issue.kind}`;
          li.dataset.testid = issueTestId(issue);
          li.dataset.kind = issue.kind;
          li.dataset.objectId = issue.objectId;
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'issue-button';
          b.textContent = text;
          b.title = 'Select this object';
          b.addEventListener('click', () => onSelect(issue.objectId));
          li.append(b);
          return li;
        }),
      );
    },
  };
}
