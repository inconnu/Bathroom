import { expect, test, type Locator, type Page } from '@playwright/test';

interface View {
  scale: number;
  tx: number;
  ty: number;
  zoom: number;
}

async function readView(svg: Locator): Promise<View> {
  const [scale, tx, ty, zoom] = await Promise.all(
    ['data-scale', 'data-tx', 'data-ty', 'data-zoom'].map(async (a) => Number(await svg.getAttribute(a))),
  );
  return { scale: scale ?? NaN, tx: tx ?? NaN, ty: ty ?? NaN, zoom: zoom ?? NaN };
}

/** Screen (page) position of a model point, from the svg's view hooks. */
async function modelToPage(svg: Locator, x: number, y: number): Promise<{ x: number; y: number }> {
  const v = await readView(svg);
  const box = await svg.boundingBox();
  if (box === null) throw new Error('plan-svg not visible');
  return { x: box.x + v.tx + x * v.scale, y: box.y + v.ty + y * v.scale };
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

test.describe('plan renderer', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('plan-svg')).toBeVisible();
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('VAL-PLAN-001 plan renders labeled rooms with measured dimensions', async ({ page }) => {
    const svg = page.getByTestId('plan-svg');
    await expect(svg).toHaveAttribute('data-phase', 'after');
    for (const id of ['nw-bedroom', 'sw-bedroom', 'hallway', 'bathroom']) {
      await expect(page.getByTestId(`room-${id}`)).toBeVisible();
    }
    await expect(page.getByTestId('room-nw-bedroom')).toContainText('Bedroom, Upper NW');
    await expect(page.getByTestId('room-sw-bedroom')).toContainText('Bedroom, Upper SW');
    await expect(page.getByTestId('room-hallway')).toContainText('Hallway');
    await expect(page.getByTestId('room-bathroom')).toContainText('Bathroom');

    const dims: Record<string, string> = {
      'dim-nw-bedroom-depth': `12'4"`,
      'dim-nw-bedroom-width': `11'5"`,
      'dim-sw-bedroom-depth': `13'3"`,
      'dim-sw-bedroom-width': `11'5"`,
      'dim-hallway-depth': `10'4"`,
      'dim-hallway-width': `3'2"`,
    };
    for (const [id, text] of Object.entries(dims)) {
      await expect(page.getByTestId(id)).toHaveText(text);
      await expect(page.getByTestId(id)).toBeVisible();
    }
  });

  test('VAL-PLAN-003 windows, bedroom doors and stair are drawn', async ({ page }) => {
    const ids = [
      'win-nw-north',
      'win-nw-west',
      'win-bath-west',
      'win-sw-west',
      'win-sw-south',
      'door-nw',
      'door-sw',
      'stair',
    ];
    for (const id of ids) {
      await expect(page.getByTestId(`opening-${id}`)).toBeVisible();
    }
    await expect(page.getByTestId('opening-win-nw-north')).toHaveAttribute('data-kind', 'window');
    await expect(page.getByTestId('opening-door-nw')).toHaveAttribute('data-kind', 'door');
    await expect(page.getByTestId('opening-stair')).toHaveAttribute('data-kind', 'stair');
    await expect(page.getByTestId('opening-stair')).toHaveAttribute('data-wall', 'ext-e');
    // Doors carry a swing arc.
    await expect(page.getByTestId('opening-door-nw').locator('.door-swing')).toHaveCount(1);
    // After: 5 windows + 2 bedroom doors + stair + 2 barn doors.
    await expect(page.locator('[data-testid^="opening-"]')).toHaveCount(10);
  });

  test('VAL-PLAN-004 zoom buttons change the scale and fit frames the floor', async ({ page }) => {
    const svg = page.getByTestId('plan-svg');
    const fitted = await readView(svg);
    expect(fitted.zoom).toBeGreaterThanOrEqual(25);
    expect(fitted.zoom).toBeLessThanOrEqual(800);

    await page.getByTestId('zoom-in').click();
    await expect.poll(async () => (await readView(svg)).scale).toBeGreaterThan(fitted.scale);
    const zoomedIn = await readView(svg);
    await expect(page.getByTestId('zoom-level')).toHaveText(`${zoomedIn.zoom}%`);

    await page.getByTestId('zoom-out').click();
    await page.getByTestId('zoom-out').click();
    await expect.poll(async () => (await readView(svg)).scale).toBeLessThan(fitted.scale);

    // Zoom clamps at 800%.
    for (let i = 0; i < 20; i++) await page.getByTestId('zoom-in').click();
    await expect(svg).toHaveAttribute('data-zoom', '800');

    await page.getByTestId('zoom-fit').click();
    await expect.poll(async () => (await readView(svg)).scale).toBeCloseTo(fitted.scale, 5);

    // The whole floor (exterior walls) lies inside the visible svg.
    const box = await svg.boundingBox();
    if (box === null) throw new Error('no svg box');
    for (const id of ['wall-ext-n', 'wall-ext-s', 'wall-ext-w', 'wall-ext-e', 'opening-stair']) {
      const b = await page.getByTestId(id).boundingBox();
      if (b === null) throw new Error(`no box for ${id}`);
      expect(b.x).toBeGreaterThanOrEqual(box.x - 0.5);
      expect(b.y).toBeGreaterThanOrEqual(box.y - 0.5);
      expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
      expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height + 0.5);
    }
  });

  test('VAL-PLAN-004 dragging on empty space pans the plan', async ({ page }) => {
    const svg = page.getByTestId('plan-svg');
    const before = await readView(svg);
    const box = await svg.boundingBox();
    if (box === null) throw new Error('no svg box');
    // Start near the svg's top-left corner, outside the building.
    const start = { x: box.x + 8, y: box.y + 8 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 40, start.y + 25, { steps: 5 });
    await page.mouse.move(start.x + 80, start.y + 50, { steps: 5 });
    await page.mouse.up();
    const after = await readView(svg);
    expect(after.scale).toBeCloseTo(before.scale, 9);
    expect(after.tx - before.tx).toBeCloseTo(80, 0);
    expect(after.ty - before.ty).toBeCloseTo(50, 0);
  });

  test('VAL-PLAN-004 wheel zooms about the pointer', async ({ page }) => {
    const svg = page.getByTestId('plan-svg');
    const before = await readView(svg);
    const p = await modelToPage(svg, 50, 50);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, -200);
    await expect.poll(async () => (await readView(svg)).scale).toBeGreaterThan(before.scale);
    const q = await modelToPage(svg, 50, 50);
    expect(q.x).toBeCloseTo(p.x, 0);
    expect(q.y).toBeCloseTo(p.y, 0);
  });

  test('VAL-PLAN-004 grid toggle shows and hides the grid', async ({ page }) => {
    const toggle = page.getByTestId('grid-toggle');
    const grid = page.getByTestId('plan-grid');
    const initiallyOn = (await toggle.getAttribute('aria-pressed')) === 'true';
    await expect(grid).toHaveCount(initiallyOn ? 1 : 0);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', String(!initiallyOn));
    await expect(grid).toHaveCount(initiallyOn ? 0 : 1);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', String(initiallyOn));
    await expect(grid).toHaveCount(initiallyOn ? 1 : 0);
  });

  test('VAL-PLAN-004 cursor readout shows ft-in at the NW bedroom interior corner', async ({ page }) => {
    const svg = page.getByTestId('plan-svg');
    const readout = page.getByTestId('cursor-readout');
    const origin = await modelToPage(svg, 0, 0);
    await page.mouse.move(origin.x, origin.y);
    await expect(readout).toHaveAttribute('data-x', /.+/);
    const x = Number(await readout.getAttribute('data-x'));
    const y = Number(await readout.getAttribute('data-y'));
    expect(Math.abs(x)).toBeLessThanOrEqual(1);
    expect(Math.abs(y)).toBeLessThanOrEqual(1);
    await expect(readout).toHaveText(/^-?0'0( \d\/4| 1\/2)?", -?0'0( \d\/4| 1\/2)?"$/);

    // A known point: the NW bedroom's SE interior corner (137, 148) reads 11'5", 12'4".
    const corner = await modelToPage(svg, 137, 148);
    await page.mouse.move(corner.x, corner.y);
    await expect.poll(async () => Number(await readout.getAttribute('data-x'))).toBeGreaterThan(136);
    expect(Math.abs(Number(await readout.getAttribute('data-x')) - 137)).toBeLessThanOrEqual(1);
    expect(Math.abs(Number(await readout.getAttribute('data-y')) - 148)).toBeLessThanOrEqual(1);
  });
});
