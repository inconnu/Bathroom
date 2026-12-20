import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

// FEAT-012: export / import of plan files, bad-data safety, and the cross-area flows VAL-CROSS-001 / VAL-CROSS-002.

const GEO_ATTRS = ['data-kind', 'data-cx', 'data-cy', 'data-w', 'data-d', 'data-rot'];
const PREFIX = 'bathroom-planner:';
const BATH = { x0: 0, x1: 95, y0: 152, y1: 276 };
const STACK = { x0: 0, x1: 48, y0: 180, y1: 184 };
const T = '2026-12-19T12:00:00.000Z';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** Every placed object's id and geometry attributes, in layout order. */
async function snapshot(page: Page): Promise<string[][]> {
  return page.locator('[data-testid^="obj-"]').evaluateAll(
    (els, attrs) => els.map((el) => [el.getAttribute('data-testid') ?? '', ...attrs.map((a) => el.getAttribute(a) ?? '')]),
    GEO_ATTRS,
  );
}

/** The layout objects as the DOM shows them, in the stored `PlacedObject` shape. */
async function domObjects(page: Page): Promise<Record<string, unknown>[]> {
  return (await snapshot(page)).map(([testId = '', kind, cx, cy, w, d, rot]) => ({
    id: testId.replace(/^obj-/, ''),
    kind,
    cx: Number(cx),
    cy: Number(cy),
    w: Number(w),
    d: Number(d),
    rot: Number(rot),
  }));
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

async function configItems(page: Page): Promise<{ id: string; name: string; active: string }[]> {
  return page.locator('[data-testid^="config-item-"]').evaluateAll((els) =>
    els.map((el) => ({
      id: el.getAttribute('data-id') ?? '',
      name: el.getAttribute('data-name') ?? '',
      active: el.getAttribute('data-active') ?? '',
    })),
  );
}

async function itemByName(page: Page, name: string): Promise<{ id: string; name: string; active: string }> {
  const item = (await configItems(page)).find((c) => c.name === name);
  if (item === undefined) throw new Error(`no saved plan named ${name}`);
  return item;
}

/** Selects an object by clicking its center (without moving). */
async function selectObj(page: Page, id: string): Promise<void> {
  const obj = page.getByTestId(`obj-${id}`);
  const box = await obj.boundingBox();
  if (box === null) throw new Error(`obj-${id} not visible`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(obj).toHaveAttribute('data-selected', 'true');
}

async function setProp(page: Page, key: 'w' | 'd' | 'cx' | 'cy', value: string): Promise<void> {
  const input = page.getByTestId(`prop-${key}`);
  await input.fill(value);
  await input.press('Enter');
}

async function save(page: Page, button: 'btn-save' | 'btn-save-as', name: string): Promise<void> {
  await page.getByTestId('config-name').fill(name);
  await page.getByTestId(button).click();
  await expect(page.locator(`[data-testid^="config-item-"][data-name="${name}"]`)).toHaveCount(1);
}

async function importText(page: Page, name: string, text: string): Promise<void> {
  await page.getByTestId('input-import').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
}

async function expectErrorToast(page: Page, text: string | RegExp): Promise<void> {
  const toast = page.getByTestId('toast');
  await expect(toast).toBeVisible();
  await expect(toast).toHaveAttribute('data-kind', 'error');
  await expect(toast).toContainText(text);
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

interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function footprint(o: Record<string, unknown>): Rect {
  const swap = o.rot === 90 || o.rot === 270;
  const fw = Number(swap ? o.d : o.w);
  const fd = Number(swap ? o.w : o.d);
  const cx = Number(o.cx);
  const cy = Number(o.cy);
  return { x0: cx - fw / 2, x1: cx + fw / 2, y0: cy - fd / 2, y1: cy + fd / 2 };
}

const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** A crafted v1 plan file. */
function planFile(objects: Record<string, unknown>[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schemaVersion: 1,
    id: 'crafted',
    name: 'Crafted',
    createdAt: T,
    updatedAt: T,
    layout: { schemaVersion: 1, objects },
    ...extra,
  });
}

const OVER_STACK_TOILET = { id: 'bad-toilet', kind: 'toilet', cx: 24, cy: 182, w: 18, d: 28, rot: 0 };
const OUTSIDE_TUB = { id: 'bad-tub', kind: 'bathtub', cx: 60, cy: 60, w: 60, d: 30, rot: 0 };
const GOOD_TOILET = { id: 'ok-toilet', kind: 'toilet', cx: 46, cy: 198, w: 18, d: 28, rot: 0 };

/** The stack wall is present once, at its fixed model rect, immutable, and no placed object overlaps it. */
async function expectStackIntact(page: Page): Promise<void> {
  const stack = page.getByTestId('wall-stack');
  await expect(stack).toHaveCount(1);
  await expect(stack).toHaveAttribute('data-immutable', 'true');
  for (const [a, v] of [['x', '0'], ['y', '180'], ['w', '48'], ['h', '4']] as const) {
    await expect(stack).toHaveAttribute(`data-${a}`, v);
  }
  await expect(stack).toHaveCSS('fill', 'rgb(211, 47, 47)');
  for (const o of await domObjects(page)) {
    expect(overlaps(footprint(o), STACK), `${String(o.id)} overlaps the stack wall`).toBe(false);
    const f = footprint(o);
    expect(f.x0 >= BATH.x0 && f.x1 <= BATH.x1 && f.y0 >= BATH.y0 && f.y1 <= BATH.y1, `${String(o.id)} left the bathroom`).toBe(true);
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('obj-starter-tub')).toBeVisible();
});

test.describe('VAL-STORE-004 export and import', () => {
  test('VAL-STORE-004 export downloads <name>.bathroom-plan.json and import in a cleared browser recreates it under a new id', async ({
    page,
    browser,
  }) => {
    const errors = collectErrors(page);
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));

    await selectObj(page, 'starter-tub');
    await page.keyboard.press('Shift+ArrowDown');
    await page.getByTestId('add-toilet').click();
    await save(page, 'btn-save', 'Shared plan');
    const original = await itemByName(page, 'Shared plan');
    const shown = await snapshot(page);

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('btn-export').click()]);
    expect(download.suggestedFilename()).toBe('Shared plan.bathroom-plan.json');
    await expect(page.getByTestId('toast')).toContainText('Exported');
    const path = await download.path();
    const text = await readFile(path, 'utf8');
    const file = JSON.parse(text) as { schemaVersion: number; name: string; layout: { schemaVersion: number; objects: unknown[] } };
    expect(file.schemaVersion).toBe(1);
    expect(file.name).toBe('Shared plan');
    expect(file.layout.schemaVersion).toBe(1);
    expect(file.layout.objects).toEqual(await domObjects(page));
    expect(errors).toEqual([]);
    expect(requests.filter((u) => /^https?:/.test(u) && !u.startsWith('http://localhost:5318/'))).toEqual([]);

    // A cleared browser: a fresh context with empty localStorage.
    const ctx = await browser.newContext();
    const other = await ctx.newPage();
    const otherErrors = collectErrors(other);
    await other.goto('/');
    await expect(other.getByTestId('obj-starter-tub')).toBeVisible();
    expect(await configItems(other)).toEqual([]);
    await other.getByTestId('input-import').setInputFiles(path);
    await expect(other.getByTestId('toast')).toContainText('Imported “Shared plan”');
    await expect(other.getByTestId('toast')).toHaveAttribute('data-kind', 'info');
    const items = await configItems(other);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Shared plan', active: 'true' });
    expect(items[0]?.id).not.toBe(original.id);
    expect(await snapshot(other)).toEqual(shown);
    await expect(other.getByTestId('config-name')).toHaveValue('Shared plan');
    const dump = await storageDump(other);
    const stored = JSON.parse(dump[`${PREFIX}config:${items[0]?.id ?? ''}`] ?? 'null') as { layout: unknown } | null;
    expect(stored?.layout).toEqual(file.layout);
    // Loading it from the list gives the same layout again.
    await other.getByTestId(`config-item-${items[0]?.id ?? ''}`).click();
    expect(await snapshot(other)).toEqual(shown);
    expect(otherErrors).toEqual([]);
    await ctx.close();
  });

  test('VAL-STORE-004 importing the same file twice gives two plans; an unsaved layout exports under the typed name', async ({
    page,
  }) => {
    await page.getByTestId('config-name').fill('Draft idea');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('btn-export').click()]);
    expect(download.suggestedFilename()).toBe('Draft idea.bathroom-plan.json');
    const text = await readFile(await download.path(), 'utf8');
    await importText(page, 'a.bathroom-plan.json', text);
    await expect(page.locator('[data-testid^="config-item-"]')).toHaveCount(1);
    await importText(page, 'a.bathroom-plan.json', text);
    await expect(page.locator('[data-testid^="config-item-"]')).toHaveCount(2);
    const ids = (await configItems(page)).map((c) => c.id);
    expect(new Set(ids).size).toBe(2);
    expect((await configItems(page)).map((c) => c.name)).toEqual(['Draft idea', 'Draft idea']);
  });

  test('VAL-STORE-004 import from Before loads the plan into After and is undoable', async ({ page }) => {
    const starter = await snapshot(page);
    await page.getByTestId('phase-before').click();
    await importText(page, 'one.bathroom-plan.json', planFile([GOOD_TOILET]));
    await expect(page.getByTestId('phase-after')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('obj-ok-toilet')).toBeVisible();
    await expect(page.locator('[data-testid^="obj-"]')).toHaveCount(1);
    await page.getByTestId('btn-undo').click();
    expect(await snapshot(page)).toEqual(starter);
  });
});

test.describe('VAL-STORE-005 bad data is handled safely', () => {
  /** Saves one plan so there is existing data to protect, and returns the before-state. */
  async function seed(page: Page): Promise<{ dump: Record<string, string>; shown: string[][] }> {
    await selectObj(page, 'starter-tub');
    await page.keyboard.press('Shift+ArrowDown');
    await save(page, 'btn-save', 'Keep me');
    await page.waitForTimeout(700); // let the draft autosave settle
    return { dump: await storageDump(page), shown: await snapshot(page) };
  }

  const BAD_FILES: { title: string; text: string; message: RegExp }[] = [
    { title: 'malformed JSON', text: '{"schemaVersion": 1, "layout": ', message: /Import failed: Not valid JSON/ },
    { title: 'not a plan (array)', text: '[1, 2, 3]', message: /Import failed: Not a bathroom plan/ },
    { title: 'missing schemaVersion', text: JSON.stringify({ id: 'x', name: 'x', layout: {} }), message: /schemaVersion/ },
    { title: 'newer schemaVersion', text: planFile([GOOD_TOILET], { schemaVersion: 99 }), message: /newer version/ },
    {
      title: 'unknown object kind',
      text: planFile([{ ...GOOD_TOILET, kind: 'hot-tub' }]),
      message: /unknown kind/,
    },
    { title: 'missing name', text: planFile([GOOD_TOILET], { name: '' }), message: /name/ },
    { title: 'reserved stack id', text: planFile([{ ...GOOD_TOILET, id: 'stack' }]), message: /reserved id/ },
    { title: 'object over the stack wall', text: planFile([OVER_STACK_TOILET]), message: /sewer-stack wall/ },
    { title: 'object outside the bathroom', text: planFile([OUTSIDE_TUB]), message: /outside the bathroom/ },
  ];

  for (const bad of BAD_FILES) {
    test(`VAL-STORE-005 rejects an import with ${bad.title}`, async ({ page }) => {
      const errors = collectErrors(page);
      const before = await seed(page);
      await importText(page, 'bad.bathroom-plan.json', bad.text);
      await expectErrorToast(page, bad.message);
      await page.waitForTimeout(700);
      expect(await storageDump(page)).toEqual(before.dump);
      expect(await snapshot(page)).toEqual(before.shown);
      expect((await configItems(page)).map((c) => c.name)).toEqual(['Keep me']);
      expect(errors).toEqual([]);
    });
  }

  test('VAL-STORE-005 rejects a non-JSON file of any kind and an oversized file', async ({ page }) => {
    const before = await seed(page);
    await page.getByTestId('input-import').setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
    });
    await expectErrorToast(page, 'Import failed');
    await page.getByTestId('input-import').setInputFiles({
      name: 'huge.json',
      mimeType: 'application/json',
      buffer: Buffer.alloc(1_100_000, 0x20),
    });
    await expectErrorToast(page, 'too large');
    expect(await storageDump(page)).toEqual(before.dump);
    expect(await snapshot(page)).toEqual(before.shown);
  });

  test('VAL-STORE-005 a corrupted saved-plans index is reported, kept, and blocks writes; the app still loads', async ({ page }) => {
    const errors = collectErrors(page);
    const before = await seed(page);
    const item = await itemByName(page, 'Keep me');
    await page.evaluate((k) => localStorage.setItem(k, '[{"id": oops'), `${PREFIX}configs`);
    const corrupt = await storageDump(page);
    await page.reload();
    await expect(page.getByTestId('plan-svg')).toBeVisible();
    await expectErrorToast(page, 'saved-plans list is corrupt');
    // The draft still restores the working layout.
    expect(await snapshot(page)).toEqual(before.shown);
    // Writes that touch the index are refused, nothing changes.
    await importText(page, 'ok.bathroom-plan.json', planFile([GOOD_TOILET]));
    await expectErrorToast(page, 'corrupt');
    await page.getByTestId('config-name').fill('Another');
    await page.getByTestId('btn-save').click();
    await expectErrorToast(page, 'corrupt');
    expect(await snapshot(page)).toEqual(before.shown);
    const after = await storageDump(page);
    expect(after[`${PREFIX}configs`]).toBe('[{"id": oops');
    expect(after[`${PREFIX}config:${item.id}`]).toBe(corrupt[`${PREFIX}config:${item.id}`]);
    expect(Object.keys(after).filter((k) => k.startsWith(`${PREFIX}config:`))).toEqual([`${PREFIX}config:${item.id}`]);
    expect(errors).toEqual([]);
  });

  test('VAL-STORE-005 a corrupted or invalid saved plan is reported on load and left untouched', async ({ page }) => {
    const errors = collectErrors(page);
    const before = await seed(page);
    const item = await itemByName(page, 'Keep me');
    const key = `${PREFIX}config:${item.id}`;
    for (const bad of ['not json at all', planFile([OVER_STACK_TOILET], { id: item.id, name: 'Keep me' })]) {
      await page.evaluate(([k, v]) => localStorage.setItem(k ?? '', v ?? ''), [key, bad]);
      await page.reload();
      await expect(page.getByTestId('plan-svg')).toBeVisible();
      expect(await snapshot(page)).toEqual(before.shown);
      await page.getByTestId(`config-item-${item.id}`).click();
      await expectErrorToast(page, /corrupt|invalid/);
      expect(await snapshot(page)).toEqual(before.shown);
      await expectStackIntact(page);
      expect((await storageDump(page))[key]).toBe(bad);
    }
    expect(errors).toEqual([]);
  });

  test('VAL-STORE-005 a draft that overlaps the stack wall is reported and the Starter layout is used', async ({ page }) => {
    const starter = await snapshot(page);
    const bad = planFile([OVER_STACK_TOILET], { id: 'unsaved', name: 'Unsaved plan' });
    await page.evaluate(([k, v]) => localStorage.setItem(k ?? '', v ?? ''), [`${PREFIX}draft`, bad]);
    await page.reload();
    await expectErrorToast(page, /sewer-stack wall/);
    expect(await snapshot(page)).toEqual(starter);
    await expectStackIntact(page);
    await page.waitForTimeout(700);
    expect((await storageDump(page))[`${PREFIX}draft`]).toBe(bad);
  });
});

test('VAL-CROSS-001 design, save, compare and restore', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  const shot = async (step: string): Promise<void> => {
    await page.screenshot({ path: testInfo.outputPath(`cross-001-${step}.png`) });
  };

  // 1. In After, delete the starter counter and add a new counter flush to the green wall, 96" long.
  await expect(page.getByTestId('phase-after')).toHaveAttribute('aria-pressed', 'true');
  await selectObj(page, 'starter-counter');
  await page.getByTestId('btn-delete').click();
  await expect(page.getByTestId('obj-starter-counter')).toHaveCount(0);
  await page.getByTestId('add-counter').click();
  const counter = page.locator('[data-testid^="obj-"][data-kind="counter"]');
  await expect(counter).toHaveCount(1);
  await expect(counter).toHaveAttribute('data-selected', 'true');
  await setProp(page, 'w', '96');
  await expect(counter).toHaveAttribute('data-w', '96');
  const c = (await domObjects(page)).find((o) => o.kind === 'counter') ?? {};
  const cf = footprint(c);
  expect(cf.x1).toBe(BATH.x1); // flush to the green wall's west face (x 95)
  expect(cf.y1 - cf.y0).toBe(96); // 96" long, N-S along the wall
  await shot('1-counter');

  // 2. Move the toilet 6" south and save the layout as "Option A".
  const toilet = page.getByTestId('obj-starter-toilet');
  const cy0 = Number(await toilet.getAttribute('data-cy'));
  await selectObj(page, 'starter-toilet');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(toilet).toHaveAttribute('data-cy', String(cy0 + 6));
  await save(page, 'btn-save', 'Option A');
  const optionA = await snapshot(page);
  const a = await itemByName(page, 'Option A');
  const storedA = (await storageDump(page))[`${PREFIX}config:${a.id}`];
  expect(JSON.parse(storedA ?? 'null')).toMatchObject({ name: 'Option A', layout: { objects: await domObjects(page) } });
  await shot('2-option-a');

  // 3. Toggle to Before, then back. "Option A" is unchanged.
  await page.getByTestId('phase-before').click();
  await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'before');
  await expect(page.locator('[data-testid^="obj-"]')).toHaveCount(0);
  await shot('3-before');
  await page.getByTestId('phase-after').click();
  expect(await snapshot(page)).toEqual(optionA);
  expect((await storageDump(page))[`${PREFIX}config:${a.id}`]).toBe(storedA);
  await expect(page.getByTestId(`config-item-${a.id}`)).toHaveAttribute('data-active', 'true');
  await shot('3-after');

  // 4. Save As "Option B" and rotate the tub.
  await save(page, 'btn-save-as', 'Option B');
  const b = await itemByName(page, 'Option B');
  expect(b.id).not.toBe(a.id);
  await expect(page.getByTestId(`config-item-${b.id}`)).toHaveAttribute('data-active', 'true');
  const tub = page.getByTestId('obj-starter-tub');
  const rot0 = await tub.getAttribute('data-rot');
  await selectObj(page, 'starter-tub');
  await page.getByTestId('btn-rotate').click();
  await expect(tub).not.toHaveAttribute('data-rot', rot0 ?? '');
  await shot('4-option-b-rotated');

  // 5. Load "Option A": the tub is unrotated.
  await page.getByTestId(`config-item-${a.id}`).click();
  await expect(page.getByTestId('toast')).toContainText('Loaded “Option A”');
  await expect(tub).toHaveAttribute('data-rot', rot0 ?? '');
  expect(await snapshot(page)).toEqual(optionA);
  await expect(page.getByTestId('config-name')).toHaveValue('Option A');
  await shot('5-load-a');

  // 6. Reload the page: the "Option A" draft is restored.
  await page.waitForTimeout(700);
  const dump = await storageDump(page);
  expect(JSON.parse(dump[`${PREFIX}draft`] ?? 'null')).toMatchObject({ id: a.id, name: 'Option A' });
  await testInfo.attach('localStorage.json', { body: JSON.stringify(dump, null, 2), contentType: 'application/json' });
  await page.reload();
  await expect(page.getByTestId('obj-starter-tub')).toBeVisible();
  expect(await snapshot(page)).toEqual(optionA);
  await expect(page.getByTestId('config-name')).toHaveValue('Option A');
  await expect(page.getByTestId(`config-item-${a.id}`)).toHaveAttribute('data-active', 'true');
  expect((await storageDump(page))[`${PREFIX}config:${a.id}`]).toBe(storedA);
  await shot('6-reloaded');
  expect(errors).toEqual([]);
});

test('VAL-CROSS-002 the stack wall survives every path', async ({ page }) => {
  const errors = collectErrors(page);
  await expectStackIntact(page);

  // Adding fixtures.
  for (const kind of ['bathtub', 'toilet', 'counter']) {
    await page.getByTestId(`add-${kind}`).click();
    await expectStackIntact(page);
  }
  const editsAfterAdds = await snapshot(page);

  // An attempted overlap via drag: drag the Starter toilet north into the wall.
  const toilet = page.getByTestId('obj-starter-toilet');
  const t = (await domObjects(page)).find((o) => o.id === 'starter-toilet') ?? {};
  const from = await toScreen(page, Number(t.cx), Number(t.cy));
  const to = await toScreen(page, Number(t.cx), STACK.y0);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await expectStackIntact(page);

  // An attempted overlap via numeric input: put the toilet's center on the wall.
  await selectObj(page, 'starter-toilet');
  await setProp(page, 'cy', String(STACK.y0 + 2));
  await setProp(page, 'cx', '24');
  await expectStackIntact(page);
  await setProp(page, 'd', '40');
  await expectStackIntact(page);
  expect(await toilet.count()).toBe(1);

  // Undo and redo, all the way back and forth.
  const latest = await snapshot(page);
  for (let i = 0; i < 20 && (await page.getByTestId('btn-undo').isEnabled()); i += 1) {
    await page.getByTestId('btn-undo').click();
    await expectStackIntact(page);
  }
  for (let i = 0; i < 20 && (await page.getByTestId('btn-redo').isEnabled()); i += 1) {
    await page.getByTestId('btn-redo').click();
    await expectStackIntact(page);
  }
  expect(await snapshot(page)).toEqual(latest);
  expect(latest).not.toEqual(editsAfterAdds);

  // Importing a crafted file that overlaps it is rejected and changes nothing.
  await page.waitForTimeout(700);
  const dump = await storageDump(page);
  await importText(page, 'crafted.bathroom-plan.json', planFile([GOOD_TOILET, OVER_STACK_TOILET]));
  await expectErrorToast(page, /sewer-stack wall/);
  expect(await snapshot(page)).toEqual(latest);
  await expectStackIntact(page);
  expect(await storageDump(page)).toEqual(dump);

  // Reload.
  await page.reload();
  await expect(page.getByTestId('obj-starter-tub')).toBeVisible();
  expect(await snapshot(page)).toEqual(latest);
  await expectStackIntact(page);
  await page.getByTestId('phase-before').click();
  await expect(page.getByTestId('wall-stack')).toHaveAttribute('data-immutable', 'true');
  await expect(page.getByTestId('wall-stack')).toHaveAttribute('data-w', '48');
  expect(errors).toEqual([]);
});
