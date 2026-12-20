import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';

// FEAT-014: furniture palette and plan symbols, editing reuse, hatched keep-clear zones, furniture persistence.

const PREFIX = 'bathroom-planner:';
const GEO_ATTRS = ['data-kind', 'data-cx', 'data-cy', 'data-w', 'data-d', 'data-rot'];
const FURNITURE = ['king-bed', 'closet-module', 'couch', 'mirror'];
// Bedrooms, in model inches (architecture.md reference geometry).
const NW = { x0: 0, x1: 137, y0: 0, y1: 148 };
const SW = { x0: 0, x1: 137, y0: 280, y1: 439 };
const ALL_ZONES = [
  'keep-clear-win-nw-north',
  'keep-clear-barn-n-slide',
  'keep-clear-barn-n-approach-n',
  'keep-clear-barn-s-slide',
  'keep-clear-barn-s-approach-s',
];

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

interface Geo {
  kind: string;
  cx: number;
  cy: number;
  w: number;
  d: number;
  rot: number;
}

async function geo(l: Locator): Promise<Geo> {
  const n = async (a: string): Promise<number> => Number(await l.getAttribute(`data-${a}`));
  return {
    kind: (await l.getAttribute('data-kind')) ?? '',
    cx: await n('cx'),
    cy: await n('cy'),
    w: await n('w'),
    d: await n('d'),
    rot: await n('rot'),
  };
}

function footprint(g: Geo): Box {
  const swap = g.rot === 90 || g.rot === 270;
  const fw = swap ? g.d : g.w;
  const fd = swap ? g.w : g.d;
  return { x0: g.cx - fw / 2, x1: g.cx + fw / 2, y0: g.cy - fd / 2, y1: g.cy + fd / 2 };
}

const inside = (f: Box, r: Box): boolean => f.x0 >= r.x0 && f.x1 <= r.x1 && f.y0 >= r.y0 && f.y1 <= r.y1;

function expectInBedroom(g: Geo, room?: Box): void {
  const f = footprint(g);
  if (room !== undefined) expect(inside(f, room), `${JSON.stringify(f)} inside ${JSON.stringify(room)}`).toBe(true);
  else expect(inside(f, NW) || inside(f, SW), `${JSON.stringify(f)} inside a bedroom`).toBe(true);
}

/** Every placed object's id and geometry attributes, in layout order. */
async function snapshot(page: Page): Promise<string[][]> {
  return page.locator('[data-testid^="obj-"]').evaluateAll(
    (els, attrs) => els.map((el) => [el.getAttribute('data-testid') ?? '', ...attrs.map((a) => el.getAttribute(a) ?? '')]),
    GEO_ATTRS,
  );
}

async function storageDump(page: Page): Promise<Record<string, string>> {
  return page.evaluate((prefix) => {
    const out: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k !== null && k.startsWith(prefix)) out[k] = localStorage.getItem(k) ?? '';
    }
    return out;
  }, PREFIX);
}

function storedKinds(text: string | undefined): string[] {
  if (text === undefined) throw new Error('missing stored value');
  const c = JSON.parse(text) as { layout: { objects: { kind: string }[] } };
  return c.layout.objects.map((o) => o.kind);
}

/** Screen (page) position of a model point, from the plan's view hooks. */
async function toScreen(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const svg = page.getByTestId('plan-svg');
  const box = await svg.boundingBox();
  if (box === null) throw new Error('plan not visible');
  const scale = Number(await svg.getAttribute('data-scale'));
  const tx = Number(await svg.getAttribute('data-tx'));
  const ty = Number(await svg.getAttribute('data-ty'));
  return { x: box.x + tx + x * scale, y: box.y + ty + y * scale };
}

/** Presses on an object's model center and drags it by (dx, dy) inches; leaves the button down unless `release`. */
async function dragObj(page: Page, id: string, dx: number, dy: number, release = true): Promise<void> {
  const g = await geo(page.getByTestId(`obj-${id}`));
  const scale = Number(await page.getByTestId('plan-svg').getAttribute('data-scale'));
  const p = await toScreen(page, g.cx, g.cy);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + dx * scale, p.y + dy * scale, { steps: 10 });
  if (release) await page.mouse.up();
}

async function selectObj(page: Page, id: string): Promise<void> {
  const g = await geo(page.getByTestId(`obj-${id}`));
  const p = await toScreen(page, g.cx, g.cy);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId(`obj-${id}`)).toHaveAttribute('data-selected', 'true');
}

async function setProp(page: Page, key: 'w' | 'd' | 'cx' | 'cy', value: string): Promise<void> {
  const input = page.getByTestId(`prop-${key}`);
  await input.fill(value);
  await input.press('Enter');
}

async function addAllFurniture(page: Page): Promise<void> {
  for (const kind of FURNITURE) {
    await page.getByTestId(`add-${kind}`).click();
    await expect(page.getByTestId(`obj-${kind}-1`)).toBeVisible();
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'after');
});

test('VAL-FURN-001 furniture palette is grouped and disabled in Before', async ({ page }) => {
  const group = page.getByTestId('palette-furniture');
  await expect(group).toBeVisible();
  for (const kind of FURNITURE) {
    await expect(group.getByTestId(`add-${kind}`)).toBeEnabled();
  }
  await page.getByTestId('phase-before').click();
  for (const kind of FURNITURE) await expect(page.getByTestId(`add-${kind}`)).toBeDisabled();
  await page.getByTestId('phase-after').click();
  for (const kind of FURNITURE) await expect(page.getByTestId(`add-${kind}`)).toBeEnabled();
});

test('VAL-FURN-001 add a king bed in the SW bedroom, then move, rotate, resize and delete it', async ({ page }) => {
  const errors = collectErrors(page);
  await page.getByTestId('add-king-bed').click();
  const bed = page.getByTestId('obj-king-bed-1');
  await expect(bed).toHaveAttribute('data-kind', 'king-bed');
  await expect(bed).toHaveAttribute('data-selected', 'true');
  const g0 = await geo(bed);
  expect([g0.w, g0.d]).toEqual([76, 80]);
  expectInBedroom(g0, SW);
  // A bed symbol: frame plus headboard, two pillows and the sheet line (beyond the hit area and outline).
  expect(await bed.locator('rect, path').count()).toBeGreaterThanOrEqual(7);

  // Move by drag.
  await dragObj(page, 'king-bed-1', -20, 10);
  const g1 = await geo(bed);
  expect(g1.cx).toBeLessThan(g0.cx);
  expectInBedroom(g1, SW);

  // Dragging far past the south wall keeps it inside the bedroom.
  await dragObj(page, 'king-bed-1', 0, 200);
  expectInBedroom(await geo(bed), SW);

  // Rotate.
  await page.getByTestId('btn-rotate').click();
  const g2 = await geo(bed);
  expect(g2.rot).toBe(90);
  expectInBedroom(g2);

  // Resize with the numeric inputs (within the catalog range).
  await setProp(page, 'w', '80');
  await expect(bed).toHaveAttribute('data-w', '80');
  expectInBedroom(await geo(bed));

  // Keyboard nudge works on furniture too.
  await selectObj(page, 'king-bed-1');
  const before = await geo(bed);
  await page.keyboard.press('ArrowLeft');
  await expect(bed).toHaveAttribute('data-cx', String(before.cx - 1));

  // Delete, then undo brings it back.
  await page.getByTestId('btn-delete').click();
  await expect(bed).toHaveCount(0);
  await page.getByTestId('btn-undo').click();
  await expect(bed).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('VAL-FURN-001 a resize handle drag resizes the bed and keeps it in the bedroom', async ({ page }) => {
  await page.getByTestId('add-king-bed').click();
  const bed = page.getByTestId('obj-king-bed-1');
  const g0 = await geo(bed);
  const handle = page.getByTestId('handle-e');
  const box = await handle.boundingBox();
  if (box === null) throw new Error('handle not visible');
  const scale = Number(await page.getByTestId('plan-svg').getAttribute('data-scale'));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 6 * scale, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const g1 = await geo(bed);
  expect(g1.w).toBeGreaterThan(g0.w);
  expectInBedroom(g1, SW);
});

test('VAL-FURN-002 closet module, couch and mirror go in the NW bedroom at catalog sizes', async ({ page }) => {
  const errors = collectErrors(page);
  await page.getByTestId('add-closet-module').click();
  await page.getByTestId('add-couch').click();
  await page.getByTestId('add-mirror').click();

  const closet = await geo(page.getByTestId('obj-closet-module-1'));
  expect(closet.kind).toBe('closet-module');
  expect([closet.w, closet.d]).toEqual([36, 24]);
  expectInBedroom(closet, NW);
  // Snapped flush to the east wall, back against it.
  expect(closet.rot).toBe(90);
  expect(footprint(closet).x1).toBe(NW.x1);

  const couch = await geo(page.getByTestId('obj-couch-1'));
  expect([couch.w, couch.d]).toEqual([72, 34]);
  expectInBedroom(couch, NW);

  const mirror = await geo(page.getByTestId('obj-mirror-1'));
  expect([mirror.w, mirror.d]).toEqual([30, 2]);
  expectInBedroom(mirror, NW);

  // Each has a plan symbol beyond a plain rectangle (hit area + body + outline = 3 shapes).
  for (const id of ['closet-module-1', 'couch-1', 'mirror-1']) {
    expect(await page.getByTestId(`obj-${id}`).locator('rect, path').count(), id).toBeGreaterThan(3);
  }
  // A second closet module also snaps flush to the wall, without overlapping the first.
  await page.getByTestId('add-closet-module').click();
  const closet2 = await geo(page.getByTestId('obj-closet-module-2'));
  expect(footprint(closet2).x1).toBe(NW.x1);
  const f1 = footprint(closet);
  const f2 = footprint(closet2);
  expect(f2.y0 >= f1.y1 || f2.y1 <= f1.y0).toBe(true);

  await page.screenshot({ path: test.info().outputPath('furniture.png') });
  expect(errors).toEqual([]);
});

test('VAL-FURN-003 keep-clear zones are drawn hatched while dragging', async ({ page }) => {
  const errors = collectErrors(page);
  await expect(page.getByTestId('plan-keep-clear')).toHaveCount(0);
  await page.getByTestId('add-couch').click();
  await expect(page.getByTestId('plan-keep-clear')).toHaveCount(0);

  // Mid-drag (button still down): every zone is drawn, hatched.
  await dragObj(page, 'couch-1', 0, 10, false);
  const layer = page.getByTestId('plan-keep-clear');
  await expect(layer).toHaveAttribute('data-mode', 'drag');
  for (const id of ALL_ZONES) {
    const z = page.getByTestId(id);
    await expect(z, id).toHaveCount(1);
    await expect(z).toHaveAttribute('fill', 'url(#keep-clear-hatch)');
  }
  // Bathroom-side barn approach zones are not used (orchestrator decision).
  await expect(page.getByTestId('keep-clear-barn-n-approach-s')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('keep-clear-drag.png') });
  await page.mouse.up();
  // After the drag, with nothing blocked, the zones disappear.
  await expect(page.getByTestId('plan-keep-clear')).toHaveCount(0);

  // Escape cancels a drag and hides the zones too.
  await dragObj(page, 'couch-1', 0, 10, false);
  await expect(layer).toHaveAttribute('data-mode', 'drag');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.getByTestId('plan-keep-clear')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('VAL-FURN-003 an object in front of the north window flags blocks-window but is still placed', async ({ page }) => {
  await page.getByTestId('add-couch').click();
  const couch = page.getByTestId('obj-couch-1');
  const g0 = await geo(couch);
  // Drag north until it is stopped by the north wall, right in front of the window.
  await dragObj(page, 'couch-1', 0, -(g0.cy - 10), false);
  await expect(page.getByTestId('keep-clear-win-nw-north')).toHaveAttribute('data-intruded', 'true');
  await page.mouse.up();
  const g1 = await geo(couch);
  expect(footprint(g1).y0).toBeLessThan(36);
  expectInBedroom(g1, NW);
  await expect(page.getByTestId('issue-blocks-window-couch-1')).toBeVisible();
  await expect(couch).toHaveAttribute('data-issue', 'true');
  // A blocked zone stays drawn after the drag.
  await expect(page.getByTestId('plan-keep-clear')).toHaveAttribute('data-mode', 'issues');
  await expect(page.getByTestId('keep-clear-win-nw-north')).toHaveAttribute('data-intruded', 'true');
  await expect(page.getByTestId('keep-clear-barn-n-slide')).toHaveCount(0);

  // Moving it away clears the issue and the zone.
  await setProp(page, 'cy', '74');
  await expect(page.getByTestId('issue-blocks-window-couch-1')).toHaveCount(0);
  await expect(page.getByTestId('plan-keep-clear')).toHaveCount(0);
});

test('VAL-FURN-003 an object in a barn-door slide path flags blocks-barn-door', async ({ page }) => {
  await page.getByTestId('add-mirror').click();
  // The NW barn door panel slides along the bedroom face of the y148 wall; put the mirror against that wall.
  await setProp(page, 'cx', '40');
  await setProp(page, 'cy', '146');
  await expect(page.getByTestId('issue-blocks-barn-door-mirror-1')).toBeVisible();
  await expect(page.getByTestId('obj-mirror-1')).toHaveAttribute('data-cy', '146');
  await expect(page.getByTestId('keep-clear-barn-n-slide')).toHaveAttribute('data-intruded', 'true');

  // The bed in front of the SW barn door opening flags it too.
  await page.getByTestId('add-king-bed').click();
  await setProp(page, 'cx', '68');
  await setProp(page, 'cy', '320');
  await expect(page.getByTestId('issue-blocks-barn-door-king-bed-1')).toBeVisible();
  await expect(page.getByTestId('keep-clear-barn-s-approach-s')).toHaveAttribute('data-intruded', 'true');
});

test('VAL-FURN-004 furniture survives save and load', async ({ page }) => {
  const errors = collectErrors(page);
  await addAllFurniture(page);
  await setProp(page, 'cx', '20'); // the mirror (last added, selected)
  const saved = await snapshot(page);
  await page.getByTestId('config-name').fill('Furnished');
  await page.getByTestId('btn-save').click();
  const item = page.locator('[data-testid^="config-item-"][data-name="Furnished"]');
  await expect(item).toHaveCount(1);
  const id = (await item.getAttribute('data-id')) ?? '';
  expect(storedKinds((await storageDump(page))[`${PREFIX}config:${id}`])).toEqual(
    expect.arrayContaining(FURNITURE),
  );

  // Change the furniture, then load: it comes back exactly.
  await selectObj(page, 'couch-1');
  await page.getByTestId('btn-delete').click();
  await selectObj(page, 'king-bed-1');
  await page.getByTestId('btn-rotate').click();
  expect(await snapshot(page)).not.toEqual(saved);
  await item.click();
  expect(await snapshot(page)).toEqual(saved);
  expect(errors).toEqual([]);
});

test('VAL-FURN-004 furniture survives an autosave reload', async ({ page }) => {
  await addAllFurniture(page);
  await dragObj(page, 'king-bed-1', 10, 5);
  const saved = await snapshot(page);
  await expect
    .poll(async () => {
      const draft = (await storageDump(page))[`${PREFIX}draft`];
      return draft === undefined ? 0 : storedKinds(draft).filter((k) => FURNITURE.includes(k)).length;
    })
    .toBe(4);
  await page.reload();
  await expect(page.getByTestId('obj-king-bed-1')).toBeVisible();
  expect(await snapshot(page)).toEqual(saved);
});

test('VAL-FURN-004 furniture survives export and import into a cleared browser', async ({ page, browser }) => {
  await addAllFurniture(page);
  await setProp(page, 'cy', '100'); // the mirror
  const saved = await snapshot(page);
  await page.getByTestId('config-name').fill('Bedrooms');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('btn-export').click()]);
  expect(download.suggestedFilename()).toBe('Bedrooms.bathroom-plan.json');
  const path = await download.path();
  expect(storedKinds(await readFile(path, 'utf8'))).toEqual(expect.arrayContaining(FURNITURE));

  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto('/');
  await expect(other.getByTestId('obj-king-bed-1')).toHaveCount(0);
  await other.getByTestId('input-import').setInputFiles(path);
  await expect(other.locator('[data-testid^="config-item-"][data-name="Bedrooms"]')).toHaveCount(1);
  expect(await snapshot(other)).toEqual(saved);
  await ctx.close();
});

test('VAL-FURN-004 furniture edits undo and redo', async ({ page }) => {
  const start = await snapshot(page);
  await page.getByTestId('add-couch').click();
  const added = await snapshot(page);
  await dragObj(page, 'couch-1', 15, 0);
  const moved = await snapshot(page);
  expect(moved).not.toEqual(added);
  await page.getByTestId('btn-rotate').click();
  const rotated = await snapshot(page);
  await page.getByTestId('btn-delete').click();
  await expect(page.getByTestId('obj-couch-1')).toHaveCount(0);

  await page.getByTestId('btn-undo').click();
  expect(await snapshot(page)).toEqual(rotated);
  await page.getByTestId('btn-undo').click();
  expect(await snapshot(page)).toEqual(moved);
  await page.getByTestId('btn-undo').click();
  expect(await snapshot(page)).toEqual(added);
  await page.getByTestId('btn-undo').click();
  expect(await snapshot(page)).toEqual(start);
  for (const expected of [added, moved, rotated]) {
    await page.getByTestId('btn-redo').click();
    expect(await snapshot(page)).toEqual(expected);
  }
});
