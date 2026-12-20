import { expect, test, type Locator, type Page } from '@playwright/test';
import { formatFtIn } from '../../src/model/units.ts';

// After-bathroom bounds and the stack wall, in model inches (architecture.md reference geometry).
const BATH = { x0: 0, x1: 95, y0: 152, y1: 276 };
const STACK = { x0: 0, x1: 48, y0: 180, y1: 184 };
const GREEN_WALL_FACE = 95;
const STARTER = ['starter-tub', 'starter-toilet', 'starter-counter'];

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

const objects = (page: Page): Locator => page.locator('[data-testid^="obj-"]');

interface Geo {
  kind: string;
  cx: number;
  cy: number;
  w: number;
  d: number;
  rot: number;
  x: number;
  y: number;
  selected: boolean;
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
    x: await n('x'),
    y: await n('y'),
    selected: (await l.getAttribute('data-selected')) === 'true',
  };
}

/** The drawn (rotated) footprint in inches. */
function footprint(g: Geo): { x0: number; x1: number; y0: number; y1: number } {
  const swap = g.rot === 90 || g.rot === 270;
  const fw = swap ? g.d : g.w;
  const fh = swap ? g.w : g.d;
  return { x0: g.x, x1: g.x + fw, y0: g.y, y1: g.y + fh };
}

function expectInsideBathroom(g: Geo): void {
  const f = footprint(g);
  expect(f.x0).toBeGreaterThanOrEqual(BATH.x0);
  expect(f.x1).toBeLessThanOrEqual(BATH.x1);
  expect(f.y0).toBeGreaterThanOrEqual(BATH.y0);
  expect(f.y1).toBeLessThanOrEqual(BATH.y1);
  const hitsStack = f.x0 < STACK.x1 && f.x1 > STACK.x0 && f.y0 < STACK.y1 && f.y1 > STACK.y0;
  expect(hitsStack).toBe(false);
}

async function setPhase(page: Page, phase: 'before' | 'after'): Promise<void> {
  await page.getByTestId(`phase-${phase}`).click();
  await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', phase);
}

/** Snapshot of every placed object's geometry hooks, keyed by test id. */
async function snapshot(page: Page): Promise<Record<string, Geo>> {
  const out: Record<string, Geo> = {};
  for (const l of await objects(page).all()) out[(await l.getAttribute('data-testid')) ?? ''] = await geo(l);
  return out;
}

async function emptyPlanPoint(page: Page): Promise<{ x: number; y: number }> {
  const b = await page.getByTestId('room-sw-bedroom').boundingBox();
  if (b === null) throw new Error('SW bedroom not visible');
  return { x: b.x + b.width * 0.3, y: b.y + b.height * 0.6 };
}

test.describe('Fixture palette, selection, rotate and delete', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'after');
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('After starts with the Starter layout as editable objects', async ({ page }) => {
    await expect(objects(page)).toHaveCount(3);
    for (const id of STARTER) {
      const o = page.getByTestId(`obj-${id}`);
      await expect(o).toHaveAttribute('data-selected', 'false');
      await expect(o).toHaveAttribute('tabindex', '0');
      expectInsideBathroom(await geo(o));
    }
  });

  test('VAL-FIX-001 add each fixture type', async ({ page }) => {
    await page.getByTestId('add-bathtub').click();
    const tub = page.getByTestId('obj-bathtub-1');
    await expect(tub).toHaveAttribute('data-selected', 'true');
    const t = await geo(tub);
    expect(t).toMatchObject({ kind: 'bathtub', w: 60, d: 30 });
    expectInsideBathroom(t);

    await page.getByTestId('add-toilet').click();
    const toilet = page.getByTestId('obj-toilet-1');
    await expect(toilet).toHaveAttribute('data-selected', 'true');
    await expect(tub).toHaveAttribute('data-selected', 'false');
    const to = await geo(toilet);
    expect(to).toMatchObject({ kind: 'toilet', w: 18, d: 28 });
    expectInsideBathroom(to);

    await page.getByTestId('add-counter').click();
    const counter = page.getByTestId('obj-counter-1');
    await expect(counter).toHaveAttribute('data-selected', 'true');
    const c = await geo(counter);
    expect(c.kind).toBe('counter');
    expect(c.d).toBe(22);
    expect(footprint(c).x1).toBe(GREEN_WALL_FACE);
    expectInsideBathroom(c);

    await expect(objects(page)).toHaveCount(6);
    await expect(page.locator('[data-testid^="obj-"][data-selected="true"]')).toHaveCount(1);
  });

  test('click and Tab select; props panel shows W/D/X/Y; empty click and Escape deselect', async ({ page }) => {
    const toilet = page.getByTestId('obj-starter-toilet');
    await toilet.click();
    await expect(toilet).toHaveAttribute('data-selected', 'true');
    await expect(toilet).toBeFocused();
    const g = await geo(toilet);
    for (const [key, v] of [['w', g.w], ['d', g.d], ['cx', g.cx], ['cy', g.cy]] as const) {
      await expect(page.getByTestId(`prop-${key}`)).toHaveValue(formatFtIn(v));
      await expect(page.getByTestId(`prop-${key}`)).toHaveAttribute('data-inches', String(v));
    }
    await expect(page.getByTestId('btn-rotate')).toBeEnabled();
    await expect(page.getByTestId('btn-delete')).toBeEnabled();

    const p = await emptyPlanPoint(page);
    await page.mouse.click(p.x, p.y);
    await expect(toilet).toHaveAttribute('data-selected', 'false');
    await expect(page.getByTestId('btn-rotate')).toBeDisabled();
    await expect(page.getByTestId('btn-delete')).toBeDisabled();
    await expect(page.getByTestId('prop-w')).toHaveValue('');

    // Keyboard: Tab from the last toolbar button reaches the objects in layout order.
    await page.getByTestId('grid-toggle').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('obj-starter-tub')).toBeFocused();
    await expect(page.getByTestId('obj-starter-tub')).toHaveAttribute('data-selected', 'true');
    await page.keyboard.press('Tab');
    await expect(toilet).toBeFocused();
    await expect(toilet).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('obj-starter-tub')).toHaveAttribute('data-selected', 'false');
    await expect(page.getByTestId('prop-cx')).toHaveAttribute('data-inches', String(g.cx));

    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid^="obj-"][data-selected="true"]')).toHaveCount(0);
  });

  test('VAL-FIX-004 rotate cycles 0/90/180/270 and swaps the footprint; delete removes', async ({ page }) => {
    await page.getByTestId('add-toilet').click();
    const toilet = page.getByTestId('obj-toilet-1');
    await expect(toilet).toHaveAttribute('data-rot', '0');
    const start = await toilet.boundingBox();
    if (start === null) throw new Error('toilet not visible');

    // btn-rotate: 0 -> 90 -> 180 -> 270 -> 0.
    for (const rot of [90, 180, 270, 0]) {
      await page.getByTestId('btn-rotate').click();
      await expect(toilet).toHaveAttribute('data-rot', String(rot));
      const g = await geo(toilet);
      expectInsideBathroom(g);
      const b = await toilet.boundingBox();
      if (b === null) throw new Error('toilet not visible');
      const swapped = rot === 90 || rot === 270;
      // The drawn footprint swaps its on-screen width and height at 90 and 270 degrees.
      expect(Math.abs(b.width - (swapped ? start.height : start.width))).toBeLessThan(2);
      expect(Math.abs(b.height - (swapped ? start.width : start.height))).toBeLessThan(2);
      const f = footprint(g);
      expect(f.x1 - f.x0).toBe(swapped ? 28 : 18);
      expect(f.y1 - f.y0).toBe(swapped ? 18 : 28);
    }

    // R key does the same, keeping the selection and focus.
    await page.keyboard.press('r');
    await expect(toilet).toHaveAttribute('data-rot', '90');
    await page.keyboard.press('R');
    await expect(toilet).toHaveAttribute('data-rot', '180');
    await expect(toilet).toHaveAttribute('data-selected', 'true');

    // btn-delete removes the selection.
    await expect(objects(page)).toHaveCount(4);
    await page.getByTestId('btn-delete').click();
    await expect(toilet).toHaveCount(0);
    await expect(objects(page)).toHaveCount(3);
    await expect(page.getByTestId('btn-delete')).toBeDisabled();

    // Delete and Backspace keys remove the selected object.
    await page.getByTestId('obj-starter-toilet').click();
    await page.keyboard.press('Delete');
    await expect(page.getByTestId('obj-starter-toilet')).toHaveCount(0);
    await page.getByTestId('obj-starter-tub').click();
    await page.keyboard.press('Backspace');
    await expect(page.getByTestId('obj-starter-tub')).toHaveCount(0);
    await expect(objects(page)).toHaveCount(1);

    // With nothing selected, the keys do nothing.
    await page.keyboard.press('Delete');
    await page.keyboard.press('r');
    await expect(objects(page)).toHaveCount(1);
    await expect(page.getByTestId('obj-starter-counter')).toHaveAttribute('data-rot', '90');
  });

  test('VAL-FIX-008 Before is read-only', async ({ page }) => {
    // Make an edit in After first, and leave something selected.
    await page.getByTestId('add-toilet').click();
    await page.getByTestId('btn-rotate').click();
    await page.getByTestId('obj-starter-tub').click();
    const afterLayout = await snapshot(page);
    expect(Object.keys(afterLayout)).toHaveLength(4);

    await setPhase(page, 'before');
    for (const kind of ['bathtub', 'toilet', 'counter']) {
      await expect(page.getByTestId(`add-${kind}`)).toBeDisabled();
    }
    await expect(page.getByTestId('btn-rotate')).toBeDisabled();
    await expect(page.getByTestId('btn-delete')).toBeDisabled();
    await expect(page.getByTestId('prop-w')).toBeDisabled();
    await expect(objects(page)).toHaveCount(0);

    // Before fixtures can't be selected or dragged.
    const tub = page.getByTestId('fixture-before-tub');
    const before = await geo(tub);
    await tub.click({ force: true });
    await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
    const b = await tub.boundingBox();
    if (b === null) throw new Error('Before tub not visible');
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 + 40, { steps: 5 });
    await page.mouse.up();
    // A drag in Before only pans the view; the fixture's model geometry is unchanged.
    expect(await geo(tub)).toEqual(before);

    // Keyboard shortcuts change nothing.
    for (const key of ['r', 'R', 'Delete', 'Backspace', 'ArrowLeft', 'Escape']) await page.keyboard.press(key);
    await page.getByTestId('add-bathtub').click({ force: true });
    expect(await geo(tub)).toEqual(before);
    await expect(objects(page)).toHaveCount(0);

    // Back in After, the layout is exactly as it was.
    await setPhase(page, 'after');
    const back = await snapshot(page);
    for (const g of Object.values(back)) g.selected = false;
    for (const g of Object.values(afterLayout)) g.selected = false;
    expect(back).toEqual(afterLayout);
    await expect(page.getByTestId('add-bathtub')).toBeEnabled();
  });
});
