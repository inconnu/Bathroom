import { expect, test, type Page } from '@playwright/test';

// FEAT-011: saved configurations panel, autosaved draft and toast messages.

const GEO_ATTRS = ['data-kind', 'data-cx', 'data-cy', 'data-w', 'data-d', 'data-rot'];
const PREFIX = 'bathroom-planner:';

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

async function configItems(page: Page): Promise<{ id: string; name: string }[]> {
  return page.locator('[data-testid^="config-item-"]').evaluateAll((els) =>
    els.map((el) => ({ id: el.getAttribute('data-id') ?? '', name: el.getAttribute('data-name') ?? '' })),
  );
}

/** The i-th config list item (throws if missing). */
async function configItem(page: Page, i: number): Promise<{ id: string; name: string }> {
  const item = (await configItems(page))[i];
  if (item === undefined) throw new Error(`no config item ${String(i)}`);
  return item;
}

/** A stored value that must exist. */
function stored(dump: Record<string, string>, key: string): string {
  const v = dump[key];
  if (v === undefined) throw new Error(`missing ${key}`);
  return v;
}

/** Selects an object by clicking its center, then nudges it with the arrow keys. */
async function nudge(page: Page, id: string, key: string, times: number): Promise<void> {
  const obj = page.getByTestId(`obj-${id}`);
  const box = await obj.boundingBox();
  if (box === null) throw new Error(`obj-${id} not visible`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(obj).toHaveAttribute('data-selected', 'true');
  for (let i = 0; i < times; i += 1) await page.keyboard.press(key);
}

async function saveAs(page: Page, button: 'btn-save' | 'btn-save-as', name: string): Promise<void> {
  await page.getByTestId('config-name').fill(name);
  await page.getByTestId(button).click();
  await expect(page.locator(`[data-testid^="config-item-"][data-name="${name}"]`)).toHaveCount(1);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('obj-starter-tub')).toBeVisible();
});

test('VAL-STORE-001 save a named config and load it back exactly', async ({ page }) => {
  const errors = collectErrors(page);
  await nudge(page, 'starter-toilet', 'ArrowRight', 3);
  const saved = await snapshot(page);

  await saveAs(page, 'btn-save', 'Plan A');
  await expect(page.getByTestId('toast')).toContainText('Saved “Plan A”');
  const item = await configItem(page, 0);
  expect(item.name).toBe('Plan A');
  await expect(page.getByTestId(`config-item-${item.id}`)).toHaveAttribute('data-active', 'true');

  const dump = await storageDump(page);
  const savedConfig = JSON.parse(stored(dump, `${PREFIX}config:${item.id}`)) as { name: string; schemaVersion: number; layout: unknown };
  expect(savedConfig.name).toBe('Plan A');
  expect(savedConfig.schemaVersion).toBe(1);
  expect(JSON.parse(stored(dump, `${PREFIX}configs`))).toEqual([expect.objectContaining({ id: item.id, name: 'Plan A' })]);

  // Edit the layout further, then load the saved config: the saved layout comes back exactly.
  await nudge(page, 'starter-toilet', 'ArrowDown', 4);
  await page.getByTestId('add-bathtub').click();
  expect(await snapshot(page)).not.toEqual(saved);
  await page.getByTestId(`config-item-${item.id}`).click();
  expect(await snapshot(page)).toEqual(saved);
  await expect(page.getByTestId('toast')).toContainText('Loaded “Plan A”');
  await expect(page.getByTestId('config-name')).toHaveValue('Plan A');

  // Loading is undoable.
  await page.getByTestId('btn-undo').click();
  expect(await snapshot(page)).not.toEqual(saved);
  await page.getByTestId('btn-redo').click();
  expect(await snapshot(page)).toEqual(saved);

  // Save with the active name updates the same config (no new item).
  await nudge(page, 'starter-toilet', 'ArrowRight', 1);
  await page.getByTestId('btn-save').click();
  await expect(page.getByTestId('toast')).toContainText('Saved “Plan A”');
  expect(await configItems(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('VAL-STORE-001 loading from Before switches to After and leaves Before untouched', async ({ page }) => {
  await nudge(page, 'starter-toilet', 'ArrowRight', 2);
  await saveAs(page, 'btn-save', 'Plan A');
  const saved = await snapshot(page);
  await nudge(page, 'starter-toilet', 'ArrowRight', 5);

  await page.getByTestId('phase-before').click();
  await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'before');
  await expect(page.locator('[data-testid^="obj-"]')).toHaveCount(0);
  const item = await configItem(page, 0);
  await page.getByTestId(`config-item-${item.id}`).click();
  await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'after');
  expect(await snapshot(page)).toEqual(saved);
});

test('VAL-STORE-002 Save As, rename and delete with confirmation', async ({ page }) => {
  const errors = collectErrors(page);
  await saveAs(page, 'btn-save', 'Plan A');
  const a = await configItem(page, 0);
  const aBefore = stored(await storageDump(page), `${PREFIX}config:${a.id}`);

  // Save As creates a second config; the first is unchanged.
  await nudge(page, 'starter-toilet', 'ArrowRight', 3);
  await saveAs(page, 'btn-save-as', 'Plan B');
  const items = await configItems(page);
  expect(items.map((i) => i.name)).toEqual(['Plan A', 'Plan B']);
  const b = await configItem(page, 1);
  expect(b.id).not.toBe(a.id);
  const dump = await storageDump(page);
  expect(dump[`${PREFIX}config:${a.id}`]).toBe(aBefore);
  expect(dump[`${PREFIX}config:${b.id}`]).toBeDefined();
  await expect(page.getByTestId(`config-item-${b.id}`)).toHaveAttribute('data-active', 'true');

  // Save As without changing the name makes a "(copy)".
  await page.getByTestId('btn-save-as').click();
  await expect(page.locator('[data-testid^="config-item-"][data-name="Plan B (copy)"]')).toHaveCount(1);
  const copy = await configItem(page, 2);

  // Rename the active config (the copy).
  await page.getByTestId('config-name').fill('Plan C');
  await page.getByTestId('btn-rename').click();
  await expect(page.getByTestId(`config-item-${copy.id}`)).toHaveAttribute('data-name', 'Plan C');
  await expect(page.getByTestId('toast')).toContainText('Renamed');
  const renamed = await storageDump(page);
  expect((JSON.parse(stored(renamed, `${PREFIX}config:${copy.id}`)) as { name: string }).name).toBe('Plan C');
  expect(JSON.parse(stored(renamed, `${PREFIX}configs`))).toContainEqual(expect.objectContaining({ id: copy.id, name: 'Plan C' }));

  // Delete asks first; Cancel keeps it.
  await page.getByTestId(`config-item-${b.id}`).click();
  await expect(page.getByTestId('config-name')).toHaveValue('Plan B');
  await page.getByTestId('btn-delete-config').click();
  await expect(page.getByTestId('confirm-delete')).toBeVisible();
  await expect(page.getByTestId('confirm-delete')).toContainText('Plan B');
  await page.getByTestId('btn-cancel-delete').click();
  await expect(page.getByTestId('confirm-delete')).toBeHidden();
  await expect(page.getByTestId(`config-item-${b.id}`)).toHaveCount(1);

  // Confirming removes the item and its storage key.
  await page.getByTestId('btn-delete-config').click();
  await page.getByTestId('btn-confirm-delete').click();
  await expect(page.getByTestId(`config-item-${b.id}`)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Deleted “Plan B”');
  const after = await storageDump(page);
  expect(after[`${PREFIX}config:${b.id}`]).toBeUndefined();
  expect((JSON.parse(stored(after, `${PREFIX}configs`)) as { id: string }[]).map((e) => e.id)).toEqual([a.id, copy.id]);
  await expect(page.getByTestId('btn-delete-config')).toBeDisabled();
  await expect(page.getByTestId('btn-rename')).toBeDisabled();
  await expect(page.getByTestId('config-name')).toHaveValue('');
  expect(errors).toEqual([]);
});

test('VAL-STORE-002 empty names are refused with a toast', async ({ page }) => {
  await page.getByTestId('config-name').fill('   ');
  await page.getByTestId('btn-save').click();
  await expect(page.getByTestId('toast')).toContainText('Enter a plan name');
  await expect(page.getByTestId('toast')).toHaveAttribute('data-kind', 'error');
  expect(await configItems(page)).toHaveLength(0);
});

test('VAL-STORE-003 autosaved draft and active config name survive reload', async ({ page }) => {
  const errors = collectErrors(page);
  await saveAs(page, 'btn-save', 'Plan A');
  await nudge(page, 'starter-toilet', 'ArrowRight', 3);
  await page.getByTestId('add-counter').click();
  const before = await snapshot(page);
  await page.waitForTimeout(1000);
  const draft = JSON.parse(stored(await storageDump(page), `${PREFIX}draft`)) as { name: string; layout: { objects: unknown[] } };
  expect(draft.name).toBe('Plan A');
  expect(draft.layout.objects).toHaveLength(before.length);

  await page.reload();
  await expect(page.getByTestId('obj-starter-tub')).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
  await expect(page.getByTestId('config-name')).toHaveValue('Plan A');
  const item = await configItem(page, 0);
  await expect(page.getByTestId(`config-item-${item.id}`)).toHaveAttribute('data-active', 'true');
  expect(errors).toEqual([]);
});

test('VAL-STORE-003 unsaved draft survives reload without an active name', async ({ page }) => {
  await nudge(page, 'starter-tub', 'ArrowDown', 2);
  const before = await snapshot(page);
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(page.getByTestId('obj-starter-tub')).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
  await expect(page.getByTestId('config-name')).toHaveValue('');
  await expect(page.getByTestId('btn-rename')).toBeDisabled();
});

test('VAL-STORE-003 a reload inside the debounce window still keeps the last edit', async ({ page }) => {
  await nudge(page, 'starter-tub', 'ArrowDown', 1);
  const before = await snapshot(page);
  await page.reload();
  await expect(page.getByTestId('obj-starter-tub')).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
});

test('VAL-STORE-003 a corrupt draft is kept, reported, and replaced only after an edit', async ({ page }) => {
  const starter = await snapshot(page);
  await page.evaluate((k) => localStorage.setItem(k, '{not json'), `${PREFIX}draft`);
  await page.reload();
  await expect(page.getByTestId('toast')).toContainText('corrupt');
  await expect(page.getByTestId('toast')).toHaveAttribute('data-kind', 'error');
  expect(await snapshot(page)).toEqual(starter);
  expect((await storageDump(page))[`${PREFIX}draft`]).toBe('{not json');

  await nudge(page, 'starter-tub', 'ArrowDown', 1);
  await page.waitForTimeout(1000);
  const dump = await storageDump(page);
  expect(dump[`${PREFIX}draft:corrupt`]).toBe('{not json');
  expect(() => JSON.parse(stored(dump, `${PREFIX}draft`)) as unknown).not.toThrow();
});

test('VAL-QUAL-002 full session has no console errors and no outside requests', async ({ page }) => {
  const errors = collectErrors(page);
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));

  await page.goto('/');
  await page.getByTestId('phase-before').click();
  await page.getByTestId('phase-after').click();
  await nudge(page, 'starter-counter', 'ArrowUp', 2);
  // Each add selects the new object; the last one (a counter) is then resized and rotated.
  for (const kind of ['bathtub', 'toilet', 'counter']) await page.getByTestId(`add-${kind}`).click();
  await page.getByTestId('prop-w').fill('100');
  await page.getByTestId('prop-w').press('Enter');
  await page.getByTestId('btn-rotate').click();
  await saveAs(page, 'btn-save', 'Session plan');
  const saved = await snapshot(page);
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.getByTestId('obj-starter-tub')).toBeVisible();
  expect(await snapshot(page)).toEqual(saved);
  await page.getByTestId('add-toilet').click();
  expect(await snapshot(page)).not.toEqual(saved);
  const item = await configItem(page, 0);
  await page.getByTestId(`config-item-${item.id}`).click();
  expect(await snapshot(page)).toEqual(saved);

  expect(errors).toEqual([]);
  const outside = requests.filter((u) => !u.startsWith('http://localhost:5318/'));
  expect(outside).toEqual([]);
});
