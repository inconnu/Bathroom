import { expect, test, type Locator, type Page } from '@playwright/test';
import { buildFloorPlan, roomFor } from '../../src/model/floorplan.ts';
import { starterLayout } from '../../src/model/layout.ts';
import { EYE_HEIGHT, WALK_RADIUS, walkObstacles, walkStart } from '../../src/three/walk.ts';

// FEAT-016: first-person walk mode (VAL-3D-002). The camera position is read from the canvas's `data-camera`
// attribute (`x,y,height` in plan inches, rounded), so movement and wall blocking can be asserted exactly.

const plan = buildFloorPlan();
const start = walkStart(plan, 'after', walkObstacles(plan, 'after', starterLayout(plan)));
const sw = roomFor('sw-bedroom', 'after', plan)!.rect;
const nw = roomFor('nw-bedroom', 'after', plan)!.rect;

interface Cam {
  x: number;
  y: number;
  h: number;
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

async function camera(canvas: Locator): Promise<Cam> {
  const [x, y, h] = ((await canvas.getAttribute('data-camera')) ?? '').split(',').map(Number);
  return { x: x ?? NaN, y: y ?? NaN, h: h ?? NaN };
}

async function enterWalk(page: Page): Promise<Locator> {
  await page.getByTestId('mode-3d').click();
  const canvas = page.getByTestId('three-canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByTestId('walk-toggle')).toBeEnabled();
  await page.getByTestId('walk-toggle').click();
  await expect(canvas).toHaveAttribute('data-camera-mode', 'walk');
  return canvas;
}

/** Holds `keys` until `done(camera)` is true (or the timeout passes), then releases them. */
async function holdUntil(page: Page, canvas: Locator, keys: string[], done: (c: Cam) => boolean, timeout = 12_000): Promise<void> {
  for (const k of keys) await page.keyboard.down(k);
  try {
    await expect.poll(async () => done(await camera(canvas)), { timeout, intervals: [50] }).toBe(true);
  } finally {
    for (const k of [...keys].reverse()) await page.keyboard.up(k);
  }
}

/** Holds `keys` for `ms` milliseconds. */
async function holdFor(page: Page, keys: string[], ms: number): Promise<void> {
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(ms);
  for (const k of [...keys].reverse()) await page.keyboard.up(k);
}

test.describe('3D walk mode', () => {
  test('walk-toggle is only available in 3D and starts first person at eye height in the SW bedroom', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('walk-toggle')).toBeDisabled();
    const canvas = await enterWalk(page);
    await expect(page.getByTestId('walk-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas).toHaveAttribute('data-camera', `${Math.round(start.x)},${Math.round(start.y)},${EYE_HEIGHT}`);
    await expect(canvas).toHaveAttribute('data-camera-yaw', '0');
    const c = await camera(canvas);
    expect(c.y).toBeGreaterThan(sw.y);
    expect(errors).toEqual([]);
  });

  test('VAL-3D-002 W walks north through both barn doors into the NW bedroom at 64" eye height', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    const canvas = await enterWalk(page);
    await page.screenshot({ path: test.info().outputPath('walk-start.png') });
    // Through the south barn door into the bathroom...
    await holdUntil(page, canvas, ['w'], (c) => c.y < sw.y - 20);
    let c = await camera(canvas);
    expect(c.h).toBe(EYE_HEIGHT);
    expect(c.x).toBe(Math.round(start.x));
    await page.screenshot({ path: test.info().outputPath('walk-in-bathroom.png') });
    // ...and on through the north barn door into the NW bedroom (Shift runs).
    await holdUntil(page, canvas, ['Shift', 'w'], (c2) => c2.y < nw.y + nw.h - 20);
    c = await camera(canvas);
    expect(c.h).toBe(EYE_HEIGHT);
    expect(c.x).toBe(Math.round(start.x));
    await page.screenshot({ path: test.info().outputPath('walk-in-nw-bedroom.png') });
    // Keep walking: the north exterior wall stops the walker one radius short of it.
    await holdFor(page, ['Shift', 'w'], 2500);
    c = await camera(canvas);
    expect(c.y).toBe(WALK_RADIUS);
    expect(errors).toEqual([]);
  });

  test('VAL-3D-002 walls block movement: Before has no barn door, and the exterior walls hold', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('phase-before').click();
    const canvas = await enterWalk(page);
    // North into the SW bedroom's north wall (solid in Before).
    await holdFor(page, ['Shift', 'w'], 2500);
    let c = await camera(canvas);
    expect(c.y).toBe(sw.y + WALK_RADIUS);
    // Strafe west into the exterior wall.
    await holdFor(page, ['Shift', 'a'], 2500);
    c = await camera(canvas);
    expect(c.x).toBe(WALK_RADIUS);
    // Back to After while walking: the barn door opens and the same move now passes.
    await page.getByTestId('phase-after').click();
    await expect(canvas).toHaveAttribute('data-phase', 'after');
    await holdUntil(page, canvas, ['d'], (c2) => c2.x >= Math.round(start.x));
    await holdUntil(page, canvas, ['w'], (c2) => c2.y < sw.y - 20);
  });

  test('VAL-3D-002 dragging looks around; W then follows the view', async ({ page }) => {
    await page.goto('/');
    const canvas = await enterWalk(page);
    const box = await canvas.boundingBox();
    if (box === null) throw new Error('canvas not visible');
    // Drag left to turn left (west).
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 200, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(canvas).not.toHaveAttribute('data-camera-yaw', '0');
    const yaw = Number(await canvas.getAttribute('data-camera-yaw'));
    expect(yaw).toBeGreaterThan(0);
    await expect(canvas).toHaveAttribute('data-camera-mode', 'walk');
    // Walking forward now heads west-ish (x decreases) and ends at the west wall.
    await holdFor(page, ['Shift', 'w'], 3000);
    const c = await camera(canvas);
    expect(c.x).toBeLessThan(Math.round(start.x));
    expect(c.x).toBeGreaterThanOrEqual(WALK_RADIUS);
  });

  test('Escape and walk-toggle return to orbit; leaving 3D resets walk mode', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    const canvas = await enterWalk(page);
    const orbitCam = async (): Promise<number> => (await camera(canvas)).h;
    await page.keyboard.press('Escape');
    await expect(canvas).toHaveAttribute('data-camera-mode', 'orbit');
    await expect(page.getByTestId('walk-toggle')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(orbitCam).toBeGreaterThan(EYE_HEIGHT);

    await page.getByTestId('walk-toggle').click();
    await expect(canvas).toHaveAttribute('data-camera-mode', 'walk');
    await page.getByTestId('walk-toggle').click();
    await expect(canvas).toHaveAttribute('data-camera-mode', 'orbit');
    // W does nothing in orbit.
    const before = await canvas.getAttribute('data-camera');
    await holdFor(page, ['w'], 300);
    await expect(canvas).toHaveAttribute('data-camera', before ?? '');

    await page.getByTestId('walk-toggle').click();
    await page.getByTestId('mode-2d').click();
    await expect(page.getByTestId('walk-toggle')).toBeDisabled();
    await expect(page.getByTestId('walk-toggle')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('mode-3d').click();
    await expect(page.getByTestId('three-canvas')).toHaveAttribute('data-camera-mode', 'orbit');
    expect(errors).toEqual([]);
  });
});
