import { expect, test, type Locator, type Page } from '@playwright/test';
import { ESTIMATES } from '../../src/model/floorplan.ts';
import { formatFtIn } from '../../src/model/units.ts';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

async function box(l: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const b = await l.boundingBox();
  if (b === null) throw new Error('element not visible');
  return b;
}

async function setPhase(page: Page, phase: 'before' | 'after'): Promise<void> {
  await page.getByTestId(`phase-${phase}`).click();
  await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', phase);
  await expect(page.getByTestId(`phase-${phase}`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId(`phase-${phase === 'before' ? 'after' : 'before'}`)).toHaveAttribute(
    'aria-pressed',
    'false',
  );
}

const BEFORE_ONLY_WALLS = ['bath-n', 'bath-s', 'closet-n-div', 'closet-s-div'];
const BEFORE_ONLY_ROOMS = ['closet-n', 'closet-s', 'linen-n', 'linen-s'];
const BEFORE_FIXTURES = ['before-tub', 'before-toilet', 'before-vanity'];
const STARTER_FIXTURES = ['starter-tub', 'starter-toilet', 'starter-counter'];

test.describe('Before/After phases and info panel', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('plan-svg')).toBeVisible();
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('default phase is After', async ({ page }) => {
    await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'after');
    await expect(page.getByTestId('phase-after')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('phase-before')).toHaveAttribute('aria-pressed', 'false');
  });

  test('VAL-VIEW-001 Before shows the original layout', async ({ page }) => {
    await setPhase(page, 'before');
    for (const id of BEFORE_ONLY_WALLS) await expect(page.getByTestId(`wall-${id}`)).toBeVisible();
    for (const id of BEFORE_ONLY_ROOMS) await expect(page.getByTestId(`room-${id}`)).toBeVisible();
    await expect(page.getByTestId('opening-door-bath-east')).toBeVisible();
    await expect(page.getByTestId('wall-bath-door-infill')).toHaveCount(0);
    for (const id of BEFORE_FIXTURES) {
      await expect(page.getByTestId(`fixture-${id}`)).toBeVisible();
    }
    await expect(page.getByTestId('fixture-before-tub')).toHaveAttribute('data-kind', 'bathtub');
    await expect(page.getByTestId('fixture-before-toilet')).toHaveAttribute('data-kind', 'toilet');
    await expect(page.getByTestId('fixture-before-vanity')).toHaveAttribute('data-kind', 'counter');
    for (const id of STARTER_FIXTURES) await expect(page.getByTestId(`fixture-${id}`)).toHaveCount(0);
    await expect(page.locator('[data-testid^="obj-"]')).toHaveCount(0);
    await expect(page.getByTestId('opening-barn-n')).toHaveCount(0);
    await expect(page.getByTestId('opening-barn-s')).toHaveCount(0);
    await expect(page.locator('.barn-track')).toHaveCount(0);
    await expect(page.getByTestId('dim-bathroom-depth')).toHaveText(`5'0"`);
    await expect(page.getByTestId('dim-bathroom-width')).toHaveText(`7'11"`);
    await expect(page.getByTestId('room-bathroom')).toHaveAttribute('data-h', '60');
    await expect(page.getByTestId('room-bathroom')).toHaveAttribute('data-w', '95');
  });

  test('VAL-VIEW-002 After shows the remodel', async ({ page }) => {
    await setPhase(page, 'before');
    await setPhase(page, 'after');
    for (const id of BEFORE_ONLY_WALLS) await expect(page.getByTestId(`wall-${id}`)).toHaveCount(0);
    for (const id of BEFORE_ONLY_ROOMS) await expect(page.getByTestId(`room-${id}`)).toHaveCount(0);
    for (const id of BEFORE_FIXTURES) await expect(page.getByTestId(`fixture-${id}`)).toHaveCount(0);
    // The Starter fixtures are editable layout objects in After (drawn once, as obj-<id>).
    for (const id of STARTER_FIXTURES) {
      await expect(page.getByTestId(`obj-${id}`)).toBeVisible();
      await expect(page.getByTestId(`fixture-${id}`)).toHaveCount(0);
    }
    await expect(page.getByTestId('wall-stack')).toBeVisible();

    await expect(page.getByTestId('dim-bathroom-depth')).toHaveText(`10'4"`);
    await expect(page.getByTestId('dim-bathroom-width')).toHaveText(`7'11"`);

    // Barn doors with their tracks on the bedroom side of each bedroom wall.
    const trackN = await box(page.getByTestId('opening-barn-n').locator('.barn-track'));
    const wallN = await box(page.getByTestId('wall-bed-n'));
    expect(trackN.y + trackN.height / 2).toBeLessThan(wallN.y);
    const trackS = await box(page.getByTestId('opening-barn-s').locator('.barn-track'));
    const wallS = await box(page.getByTestId('wall-bed-s'));
    expect(trackS.y + trackS.height / 2).toBeGreaterThan(wallS.y + wallS.height);
    await expect(page.getByTestId('barn-panel-barn-n')).toBeVisible();
    await expect(page.getByTestId('barn-panel-barn-s')).toBeVisible();

    // East door walled in: no door, an infill wall, and the green wall drawn green.
    await expect(page.getByTestId('opening-door-bath-east')).toHaveCount(0);
    await expect(page.getByTestId('wall-bath-door-infill')).toBeVisible();
    const green = 'rgb(46, 125, 50)';
    await expect(page.getByTestId('wall-hall-west')).toHaveCSS('fill', green);
    await expect(page.getByTestId('wall-bath-door-infill')).toHaveCSS('fill', green);
  });

  test('VAL-VIEW-003 stack wall is present and immutable in both phases, red in After', async ({ page }) => {
    for (const phase of ['before', 'after'] as const) {
      await setPhase(page, phase);
      const stack = page.getByTestId('wall-stack');
      await expect(stack).toBeVisible();
      await expect(stack).toHaveAttribute('data-immutable', 'true');
      await expect(stack).toHaveAttribute('data-x', '0');
      await expect(stack).toHaveAttribute('data-y', '180');
      await expect(stack).toHaveAttribute('data-w', '48');
      await expect(stack).toHaveAttribute('data-h', '4');
      if (phase === 'after') await expect(stack).toHaveCSS('fill', 'rgb(211, 47, 47)');
    }
  });

  test('VAL-VIEW-004 info panel lists every estimate with its ft-in value and the ±5% caveat', async ({ page }) => {
    const panel = page.getByTestId('info-panel');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('info-caveat')).toContainText('±5%');
    await expect(panel.locator('[data-testid^="estimate-"]')).toHaveCount(ESTIMATES.length);
    for (const e of ESTIMATES) {
      const row = page.getByTestId(`estimate-${e.name}`);
      await expect(row).toContainText(e.label);
      await expect(row).toContainText(e.name);
      await expect(row.locator('.info-value')).toContainText(formatFtIn(e.inches));
    }
    for (const g of ['walls', 'windows', 'doors', 'barn', 'fixtures']) {
      await expect(page.getByTestId(`info-group-${g}`)).toBeVisible();
    }
    // Stays the same in both phases.
    await setPhase(page, 'before');
    await expect(panel.locator('[data-testid^="estimate-"]')).toHaveCount(ESTIMATES.length);
  });

  test('phase toggle is keyboard operable', async ({ page }) => {
    await page.getByTestId('phase-before').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'before');
    await page.getByTestId('phase-after').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'after');
  });

  test('layout holds at tablet width', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1000 });
    const svg = await box(page.getByTestId('plan-svg'));
    const panel = await box(page.getByTestId('info-panel'));
    expect(svg.width).toBeGreaterThan(400);
    expect(panel.x).toBeGreaterThanOrEqual(svg.x + svg.width - 1);
    expect(panel.x + panel.width).toBeLessThanOrEqual(820 + 1);
  });
});
