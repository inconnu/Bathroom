import { expect, test, type Locator, type Page } from '@playwright/test';

// After-bathroom bounds and the stack wall, in model inches (architecture.md reference geometry).
const BATH = { x0: 0, x1: 95, y0: 152, y1: 276 };
const STACK = { x0: 0, x1: 48, y0: 180, y1: 184 };
const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

interface Geo {
  cx: number;
  cy: number;
  w: number;
  d: number;
  rot: number;
  x: number;
  y: number;
}

async function geo(l: Locator): Promise<Geo> {
  const n = async (a: string): Promise<number> => Number(await l.getAttribute(`data-${a}`));
  return {
    cx: await n('cx'),
    cy: await n('cy'),
    w: await n('w'),
    d: await n('d'),
    rot: await n('rot'),
    x: await n('x'),
    y: await n('y'),
  };
}

function footprint(g: Geo): { x0: number; x1: number; y0: number; y1: number } {
  const swap = g.rot === 90 || g.rot === 270;
  return { x0: g.x, x1: g.x + (swap ? g.d : g.w), y0: g.y, y1: g.y + (swap ? g.w : g.d) };
}

function expectValid(g: Geo): void {
  const f = footprint(g);
  expect(f.x0).toBeGreaterThanOrEqual(BATH.x0);
  expect(f.x1).toBeLessThanOrEqual(BATH.x1);
  expect(f.y0).toBeGreaterThanOrEqual(BATH.y0);
  expect(f.y1).toBeLessThanOrEqual(BATH.y1);
  const hitsStack = f.x0 < STACK.x1 && f.x1 > STACK.x0 && f.y0 < STACK.y1 && f.y1 > STACK.y0;
  expect(hitsStack, `footprint ${JSON.stringify(f)} overlaps the stack wall`).toBe(false);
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

async function scale(page: Page): Promise<number> {
  return Number(await page.getByTestId('plan-svg').getAttribute('data-scale'));
}

/** Drags from the model point `from` by `(dx, dy)` inches, in steps. Returns before releasing if `release` is false. */
async function dragBy(page: Page, from: { x: number; y: number }, dx: number, dy: number, release = true): Promise<void> {
  const s = await scale(page);
  const p = await toScreen(page, from.x, from.y);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + dx * s, p.y + dy * s, { steps: 8 });
  if (release) await page.mouse.up();
}

async function center(l: Locator): Promise<{ x: number; y: number }> {
  const b = await l.boundingBox();
  if (b === null) throw new Error('not visible');
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Drags a handle by `(dx, dy)` inches. */
async function dragHandle(page: Page, name: string, dx: number, dy: number): Promise<void> {
  const s = await scale(page);
  const p = await center(page.getByTestId(`handle-${name}`));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + dx * s, p.y + dy * s, { steps: 8 });
  await page.mouse.up();
}

async function setProp(page: Page, key: string, text: string): Promise<void> {
  const input = page.getByTestId(`prop-${key}`);
  await input.fill(text);
  await input.press('Enter');
}

/** Adds a toilet (rot 0, 18 x 28) and returns its locator; it is selected. */
async function addToilet(page: Page): Promise<Locator> {
  await page.getByTestId('add-toilet').click();
  const t = page.getByTestId('obj-toilet-1');
  await expect(t).toHaveAttribute('data-selected', 'true');
  return t;
}

test.describe('Move and resize editing', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'after');
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('VAL-FIX-002 move by drag and keyboard with snapping', async ({ page }) => {
    const toilet = await addToilet(page);
    const g0 = await geo(toilet);

    // Drag by about (-10.4", +7.3"): whole-inch result, moved by roughly that amount.
    await dragBy(page, { x: g0.cx, y: g0.cy }, -10.4, 7.3);
    const g1 = await geo(toilet);
    expect(Number.isInteger(g1.cx) && Number.isInteger(g1.cy)).toBe(true);
    expect(Math.abs(g1.cx - (g0.cx - 10))).toBeLessThanOrEqual(1);
    expect(Math.abs(g1.cy - (g0.cy + 7))).toBeLessThanOrEqual(1);
    await expect(toilet).toHaveAttribute('data-selected', 'true');
    await expect(toilet).toBeFocused();
    expectValid(g1);

    // Arrow keys: 1"; Shift+arrow: 6".
    await page.keyboard.press('ArrowLeft');
    await expect(toilet).toHaveAttribute('data-cx', String(g1.cx - 1));
    await page.keyboard.press('ArrowUp');
    await expect(toilet).toHaveAttribute('data-cy', String(g1.cy - 1));
    await page.keyboard.press('Shift+ArrowRight');
    await expect(toilet).toHaveAttribute('data-cx', String(g1.cx + 5));
    await page.keyboard.press('Shift+ArrowDown');
    await expect(toilet).toHaveAttribute('data-cy', String(g1.cy + 5));
    await expect(toilet).toBeFocused();

    // Dropping with the west edge 2" from the west wall snaps it flush (x = 0).
    const g2 = await geo(toilet);
    await dragBy(page, { x: g2.cx, y: g2.cy }, -(g2.x - 2), 0);
    const g3 = await geo(toilet);
    expect(g3.x).toBe(0);
    expect(g3.cy).toBe(g2.cy);

    // ...and the east edge 2" from the green wall snaps flush to it (x1 = 95).
    const f3 = footprint(g3);
    await dragBy(page, { x: g3.cx, y: g3.cy }, BATH.x1 - 2 - f3.x1, 0);
    expect(footprint(await geo(toilet)).x1).toBe(BATH.x1);
    await page.screenshot({ path: 'test-results/feat-008-move.png' });
  });

  test('Escape during a drag cancels it', async ({ page }) => {
    const toilet = await addToilet(page);
    const g0 = await geo(toilet);
    await dragBy(page, { x: g0.cx, y: g0.cy }, -15, 10, false);
    await expect.poll(async () => (await geo(toilet)).cx).not.toBe(g0.cx);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await geo(toilet)).toEqual(g0);
    await expect(toilet).toHaveAttribute('data-selected', 'true');

    // A plain click (no travel) moves nothing.
    const p = await toScreen(page, g0.cx, g0.cy);
    await page.mouse.click(p.x, p.y);
    expect(await geo(toilet)).toEqual(g0);
  });

  test('VAL-FIX-003 resize via handles and numeric inputs', async ({ page }) => {
    const toilet = await addToilet(page);
    for (const h of HANDLES) await expect(page.getByTestId(`handle-${h}`)).toHaveCount(1);

    // handle-e changes data-w (rot 0: w runs east-west); the west edge stays put.
    const g0 = await geo(toilet);
    await dragHandle(page, 'e', 4, 0);
    const g1 = await geo(toilet);
    expect(g1.w).toBe(g0.w + 4);
    expect(g1.x).toBe(g0.x);
    expect(g1.d).toBe(g0.d);

    // handle-s changes data-d; a corner changes both (here shrinking back from the north-west).
    await dragHandle(page, 's', 0, 4);
    expect((await geo(toilet)).d).toBe(g0.d + 4);
    await dragHandle(page, 'nw', 4, 4);
    expect(await geo(toilet)).toMatchObject({ w: g0.w, d: g0.d });

    // Clamped to the catalog range: a toilet can't go below 14" wide or 24" deep.
    await dragHandle(page, 'w', 30, 0);
    expect((await geo(toilet)).w).toBe(14);

    // Numeric inputs accept ft-in or inches.
    await page.getByTestId('btn-delete').click();
    await page.getByTestId('add-bathtub').click();
    const tub = page.getByTestId('obj-bathtub-1');
    await expect(tub).toHaveAttribute('data-selected', 'true');
    await setProp(page, 'w', `5'6"`);
    await expect(tub).toHaveAttribute('data-w', '66');
    await expect(page.getByTestId('prop-w')).toHaveValue(`5'6"`);
    await setProp(page, 'd', '32');
    await expect(tub).toHaveAttribute('data-d', '32');

    // A tub can't shrink below 48" or grow past 72"; the input shows the clamped value.
    await setProp(page, 'w', '40');
    await expect(tub).toHaveAttribute('data-w', '48');
    await expect(page.getByTestId('prop-w')).toHaveValue(`4'0"`);
    await setProp(page, 'w', `9'`);
    await expect(tub).toHaveAttribute('data-w', '72');

    // Unparseable text is reverted.
    await setProp(page, 'w', 'banana');
    await expect(page.getByTestId('prop-w')).toHaveValue(`6'0"`);
    await expect(tub).toHaveAttribute('data-w', '72');

    // X / Y inputs move the object.
    const t = await geo(tub);
    await setProp(page, 'cy', String(t.cy - 3));
    await expect(tub).toHaveAttribute('data-cy', String(t.cy - 3));
    await setProp(page, 'cx', `${Math.floor((t.cx + 2) / 12)}' ${(t.cx + 2) % 12}"`);
    await expect(tub).toHaveAttribute('data-cx', String(t.cx + 2));
    expectValid(await geo(tub));
  });

  test('VAL-FIX-005 fixtures stay inside the bathroom', async ({ page }) => {
    const toilet = await addToilet(page);
    // Toward the hallway, the NW bedroom, the SW bedroom and past the west exterior wall.
    for (const [dx, dy] of [[150, 0], [0, -200], [0, 250], [-150, 0]] as const) {
      const g = await geo(toilet);
      await dragBy(page, { x: g.cx, y: g.cy }, dx, dy);
      const after = await geo(toilet);
      expectValid(after);
      await expect(page.getByTestId('obj-toilet-1')).toHaveCount(1);
    }
    // The east drag stopped at the green wall, the south drag at the south bedroom wall.
    const g = await geo(toilet);
    await dragBy(page, { x: g.cx, y: g.cy }, 150, 0);
    expect(footprint(await geo(toilet)).x1).toBe(BATH.x1);

    // Holding an arrow key against the wall never leaves the room.
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('Shift+ArrowRight');
    expect(footprint(await geo(toilet)).x1).toBe(BATH.x1);
    for (let i = 0; i < 30; i += 1) await page.keyboard.press('Shift+ArrowDown');
    expect(footprint(await geo(toilet)).y1).toBe(BATH.y1);
    expectValid(await geo(toilet));

    // Resizing past the boundary is clamped.
    await page.getByTestId('add-bathtub').click();
    const tub = page.getByTestId('obj-bathtub-1');
    await expect(tub).toHaveAttribute('data-selected', 'true');
    await dragHandle(page, 'e', 120, 0);
    let t = await geo(tub);
    expectValid(t);
    expect(t.w).toBeLessThanOrEqual(72);
    await dragHandle(page, 's', 0, 150);
    t = await geo(tub);
    expectValid(t);
    expect(footprint(t).y1).toBe(BATH.y1);

    // Typed positions outside the room are clamped too.
    await setProp(page, 'cx', `20'`);
    t = await geo(tub);
    expectValid(t);
    expect(footprint(t).x1).toBe(BATH.x1);
    await setProp(page, 'cy', '0');
    expectValid(await geo(tub));
  });

  test('VAL-FIX-006 the stack wall is immutable and impassable', async ({ page }) => {
    const stack = page.getByTestId('wall-stack');
    await expect(stack).toHaveAttribute('data-immutable', 'true');
    const stackBox = await stack.boundingBox();

    // It can't be selected: clicking it selects nothing and shows no handles; Delete does nothing.
    const p = await toScreen(page, (STACK.x0 + STACK.x1) / 2, (STACK.y0 + STACK.y1) / 2);
    await page.mouse.click(p.x, p.y);
    await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
    await expect(page.locator('[data-testid^="handle-"]')).toHaveCount(0);
    for (const key of ['Delete', 'Backspace', 'r', 'ArrowDown']) await page.keyboard.press(key);
    await expect(stack).toHaveCount(1);
    expect(await stack.boundingBox()).toEqual(stackBox);
    // Dragging it pans at most: the wall's model rect is unchanged.
    await dragBy(page, { x: 24, y: 182 }, 30, 30);
    await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
    await page.getByTestId('zoom-fit').click();
    expect(await stack.boundingBox()).toEqual(stackBox);

    // The Starter toilet sits against the stack wall's south face: dragging, nudging and resizing north can't
    // overlap it.
    const toilet = page.getByTestId('obj-starter-toilet');
    await toilet.click();
    const g0 = await geo(toilet);
    expect(footprint(g0).y0).toBe(STACK.y1);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Shift+ArrowUp');
    expectValid(await geo(toilet));
    expect(footprint(await geo(toilet)).y0).toBeGreaterThanOrEqual(STACK.y1);
    await dragHandle(page, 'n', 0, -20);
    expectValid(await geo(toilet));
    expect(await geo(toilet)).toMatchObject({ d: g0.d });
    await setProp(page, 'd', '32');
    expectValid(await geo(toilet));
    await expect(toilet).toHaveAttribute('data-d', '32');
    await setProp(page, 'cy', String(STACK.y0));
    expectValid(await geo(toilet));

    // A tub dragged straight into the wall stops clear of it.
    await page.getByTestId('add-bathtub').click();
    const tub = page.getByTestId('obj-bathtub-1');
    await expect(tub).toHaveAttribute('data-selected', 'true');
    const t = await geo(tub);
    await dragBy(page, { x: t.cx, y: t.cy }, 10 - t.cx, 182 - t.cy);
    expectValid(await geo(tub));
    await page.screenshot({ path: 'test-results/feat-008-stack.png' });
  });
});
