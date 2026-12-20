import { expect, test, type Page } from '@playwright/test';
import { buildFloorPlan } from '../../src/model/floorplan.ts';
import { starterLayout } from '../../src/model/layout.ts';
import { buildSceneModel } from '../../src/three/sceneModel.ts';

// FEAT-015: lazy-loaded Three.js view of the plan (VAL-3D-001, VAL-3D-003).

const plan = buildFloorPlan();
const starterAfter = buildSceneModel(plan, 'after', starterLayout(plan));
const before = buildSceneModel(plan, 'before', starterLayout(plan));

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** Script URLs the page requested. */
function collectScripts(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (r) => {
    if (r.resourceType() === 'script') urls.push(r.url());
  });
  return urls;
}

async function counts(page: Page): Promise<{ total: number; walls: number; objects: number; phase: string | null }> {
  const c = page.getByTestId('three-canvas');
  return {
    total: Number(await c.getAttribute('data-mesh-count')),
    walls: Number(await c.getAttribute('data-wall-mesh-count')),
    objects: Number(await c.getAttribute('data-object-mesh-count')),
    phase: await c.getAttribute('data-phase'),
  };
}

async function open3d(page: Page): Promise<void> {
  await page.getByTestId('mode-3d').click();
  await expect(page.getByTestId('three-canvas')).toBeVisible();
}

test.describe('3D view', () => {
  test('VAL-3D-003 Three.js is not loaded until 3D is first shown', async ({ page }) => {
    const scripts = collectScripts(page);
    await page.goto('/');
    await expect(page.getByTestId('plan-svg')).toBeVisible();
    await expect(page.getByTestId('mode-2d')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('three-canvas')).toHaveCount(0);
    expect(scripts.some((u) => /\/view-[^/]*\.js$/.test(u))).toBe(false);
    await open3d(page);
    expect(scripts.some((u) => /\/view-[^/]*\.js$/.test(u))).toBe(true);
  });

  test('VAL-3D-001 shows the After plan: walls split around openings plus one block per object', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await open3d(page);
    await expect(page.getByTestId('mode-3d')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('plan-svg')).toBeHidden();
    expect(await counts(page)).toEqual({
      total: starterAfter.meshCount,
      walls: starterAfter.wallMeshCount,
      objects: 3,
      phase: 'after',
    });
    expect(starterAfter.meshCount).toBe(1 + starterAfter.wallMeshCount + 3);
    await expect(page.getByTestId('three-canvas')).toHaveAttribute('data-camera', /^-?\d+,-?\d+,\d+$/);
    expect(errors).toEqual([]);
  });

  test('VAL-3D-001 follows the phase toggle while in 3D', async ({ page }) => {
    await page.goto('/');
    await open3d(page);
    await page.getByTestId('phase-before').click();
    await expect(page.getByTestId('three-canvas')).toHaveAttribute('data-phase', 'before');
    expect(await counts(page)).toEqual({
      total: before.meshCount,
      walls: before.wallMeshCount,
      objects: plan.beforeFixtures.length,
      phase: 'before',
    });
    await page.getByTestId('phase-after').click();
    await expect(page.getByTestId('three-canvas')).toHaveAttribute('data-phase', 'after');
    expect((await counts(page)).total).toBe(starterAfter.meshCount);
  });

  test('VAL-3D-001 furniture appears as blocks; 2D returns with the same layout and selection', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('add-king-bed').click();
    await page.getByTestId('add-couch').click();
    const selected = page.locator('[data-testid^="obj-"][data-selected="true"]');
    await expect(selected).toHaveCount(1);
    const selectedId = await selected.getAttribute('data-testid');
    const objectsBefore = await page.locator('[data-testid^="obj-"]').evaluateAll((els) =>
      els.map((el) => ['data-testid', 'data-cx', 'data-cy', 'data-w', 'data-d', 'data-rot'].map((a) => el.getAttribute(a))),
    );

    await open3d(page);
    const c = await counts(page);
    expect(c.objects).toBe(5);
    expect(c.total).toBe(starterAfter.meshCount + 2);

    await page.getByTestId('mode-2d').click();
    await expect(page.getByTestId('three-canvas')).toHaveCount(0);
    await expect(page.getByTestId('plan-svg')).toBeVisible();
    await expect(page.locator('[data-testid^="obj-"][data-selected="true"]')).toHaveAttribute('data-testid', selectedId ?? '');
    const objectsAfter = await page.locator('[data-testid^="obj-"]').evaluateAll((els) =>
      els.map((el) => ['data-testid', 'data-cx', 'data-cy', 'data-w', 'data-d', 'data-rot'].map((a) => el.getAttribute(a))),
    );
    expect(objectsAfter).toEqual(objectsBefore);
  });

  test('VAL-3D-003 nothing is editable in 3D', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('obj-starter-toilet').click();
    await expect(page.getByTestId('obj-starter-toilet')).toHaveAttribute('data-selected', 'true');
    await open3d(page);
    for (const id of ['add-bathtub', 'add-toilet', 'add-counter', 'add-king-bed', 'add-couch', 'btn-rotate', 'btn-delete', 'btn-undo', 'btn-redo', 'zoom-in', 'grid-toggle']) {
      await expect(page.getByTestId(id), id).toBeDisabled();
    }
    await page.getByTestId('three-canvas').focus();
    for (const key of ['Delete', 'Backspace', 'r', 'ArrowLeft', 'ControlOrMeta+z']) await page.keyboard.press(key);
    expect((await counts(page)).objects).toBe(3);
    await page.getByTestId('mode-2d').click();
    await expect(page.getByTestId('obj-starter-toilet')).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('obj-starter-toilet')).toHaveAttribute('data-cx', String(starterLayout(plan).objects.find((o) => o.id === 'starter-toilet')?.cx));
    await expect(page.locator('[data-testid^="obj-"]')).toHaveCount(3);
    await expect(page.getByTestId('btn-undo')).toBeDisabled();
  });

  test('orbit: dragging the canvas moves the camera, the wheel zooms', async ({ page }) => {
    await page.goto('/');
    await open3d(page);
    const canvas = page.getByTestId('three-canvas');
    const start = await canvas.getAttribute('data-camera');
    const box = await canvas.boundingBox();
    if (box === null) throw new Error('canvas not visible');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 10, { steps: 6 });
    await page.mouse.up();
    await expect(canvas).not.toHaveAttribute('data-camera', start ?? '');
    const rotated = await canvas.getAttribute('data-camera');
    await page.mouse.wheel(0, -400);
    await expect(canvas).not.toHaveAttribute('data-camera', rotated ?? '');
  });

  test('VAL-3D-003 toggling 2D/3D 10 times leaves one canvas and no console errors', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    for (let i = 0; i < 10; i += 1) {
      await open3d(page);
      expect((await counts(page)).total).toBe(starterAfter.meshCount);
      await page.getByTestId('mode-2d').click();
      await expect(page.getByTestId('three-canvas')).toHaveCount(0);
      await expect(page.getByTestId('plan-svg')).toBeVisible();
    }
    await open3d(page);
    await expect(page.locator('canvas')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('shows a clear message instead of failing when WebGL is unavailable', async ({ page }) => {
    const errors = collectErrors(page);
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      // Simulate a browser without WebGL 2.
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        if (type === 'webgl2' || type === 'webgl') return null;
        return (original as (...a: unknown[]) => unknown).call(this, type, ...rest);
      } as typeof original;
    });
    await page.goto('/');
    await page.getByTestId('mode-3d').click();
    await expect(page.getByTestId('three-status')).toBeVisible();
    await expect(page.getByTestId('three-status')).toContainText('3D view is unavailable');
    await expect(page.getByTestId('three-canvas')).toHaveCount(0);
    await page.getByTestId('mode-2d').click();
    await expect(page.getByTestId('plan-svg')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
