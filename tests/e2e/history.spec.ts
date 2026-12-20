import { expect, test, type Locator, type Page } from '@playwright/test';

// FEAT-009: undo/redo UI and the live issues panel.

const GEO_ATTRS = ['data-kind', 'data-cx', 'data-cy', 'data-w', 'data-d', 'data-rot', 'data-x', 'data-y'];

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

async function num(l: Locator, attr: string): Promise<number> {
  return Number(await l.getAttribute(`data-${attr}`));
}

async function toScreen(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const svg = page.getByTestId('plan-svg');
  const box = await svg.boundingBox();
  if (box === null) throw new Error('plan not visible');
  const scale = Number(await svg.getAttribute('data-scale'));
  const tx = Number(await svg.getAttribute('data-tx'));
  const ty = Number(await svg.getAttribute('data-ty'));
  return { x: box.x + tx + x * scale, y: box.y + ty + y * scale };
}

async function dragBy(page: Page, l: Locator, dx: number, dy: number): Promise<void> {
  const s = Number(await page.getByTestId('plan-svg').getAttribute('data-scale'));
  const p = await toScreen(page, await num(l, 'cx'), await num(l, 'cy'));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + dx * s, p.y + dy * s, { steps: 10 });
  await page.mouse.up();
}

async function dragHandle(page: Page, name: string, dx: number, dy: number): Promise<void> {
  const s = Number(await page.getByTestId('plan-svg').getAttribute('data-scale'));
  const b = await page.getByTestId(`handle-${name}`).boundingBox();
  if (b === null) throw new Error('handle not visible');
  const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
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

/** Moves keyboard focus off any input, so history shortcuts reach the app rather than the input's text undo. */
async function focusPlan(page: Page): Promise<void> {
  await page.getByTestId('plan-svg').focus();
}

test.describe('Undo/redo and issues', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('plan-svg')).toHaveAttribute('data-phase', 'after');
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('VAL-HIST-001 undo/redo every edit type with buttons', async ({ page }) => {
    const undo = page.getByTestId('btn-undo');
    const redo = page.getByTestId('btn-redo');
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();

    // Each step records the state after it; states[0] is the Starter layout.
    const states: string[][][] = [await snapshot(page)];

    // add
    await page.getByTestId('add-toilet').click();
    const toilet = page.getByTestId('obj-toilet-1');
    await expect(toilet).toHaveAttribute('data-selected', 'true');
    states.push(await snapshot(page));
    await expect(undo).toBeEnabled();

    // move: a whole drag is one step
    const cx0 = await num(toilet, 'cx');
    await dragBy(page, toilet, -8, 6);
    await expect.poll(() => num(toilet, 'cx')).not.toBe(cx0);
    states.push(await snapshot(page));

    // resize (handle drag; shrinking is always valid)
    const w0 = await num(toilet, 'w');
    await dragHandle(page, 'e', -4, 0);
    await expect.poll(() => num(toilet, 'w')).toBe(w0 - 4);
    states.push(await snapshot(page));

    // rotate
    await page.getByTestId('btn-rotate').click();
    await expect(toilet).toHaveAttribute('data-rot', '90');
    states.push(await snapshot(page));

    // delete
    await page.getByTestId('btn-delete').click();
    await expect(toilet).toHaveCount(0);
    states.push(await snapshot(page));
    await expect(redo).toBeDisabled();

    // Undo each step: every prior state is restored exactly.
    for (let i = states.length - 2; i >= 0; i--) {
      await undo.click();
      expect(await snapshot(page), `after undo to state ${i}`).toEqual(states[i]);
    }
    await expect(undo).toBeDisabled();
    await expect(redo).toBeEnabled();

    // Redo reapplies them all.
    for (let i = 1; i < states.length; i++) {
      await redo.click();
      expect(await snapshot(page), `after redo to state ${i}`).toEqual(states[i]);
    }
    await expect(redo).toBeDisabled();

    // A new edit after an undo clears the redo stack.
    await undo.click();
    await undo.click();
    await expect(redo).toBeEnabled();
    await page.getByTestId('add-counter').click();
    await expect(redo).toBeDisabled();
  });

  test('VAL-HIST-001 keyboard shortcuts: Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z, Ctrl+Y', async ({ page }) => {
    const start = await snapshot(page);
    await page.getByTestId('add-bathtub').click();
    const tub = page.getByTestId('obj-bathtub-1');
    await expect(tub).toHaveAttribute('data-selected', 'true');
    const added = await snapshot(page);

    // Numeric resize, then undo it from the keyboard (focus away from the input first).
    await setProp(page, 'w', '50');
    await expect(tub).toHaveAttribute('data-w', '50');
    const resized = await snapshot(page);
    await focusPlan(page);

    await page.keyboard.press('ControlOrMeta+z');
    expect(await snapshot(page)).toEqual(added);
    // The selection survives an undo when its object still exists...
    await expect(tub).toHaveAttribute('data-selected', 'true');
    await page.keyboard.press('ControlOrMeta+z');
    expect(await snapshot(page)).toEqual(start);
    // ...and is cleared when the undo removes it.
    await expect(page.getByTestId('btn-delete')).toBeDisabled();

    await page.keyboard.press('ControlOrMeta+Shift+z');
    expect(await snapshot(page)).toEqual(added);
    await page.keyboard.press('Control+y');
    expect(await snapshot(page)).toEqual(resized);

    // Both modifier spellings work.
    await page.keyboard.press('Control+z');
    expect(await snapshot(page)).toEqual(added);
    await page.keyboard.press('Meta+Shift+z');
    expect(await snapshot(page)).toEqual(resized);

    // Typing in an input keeps the input's own undo: the layout is untouched.
    await tub.focus();
    await expect(tub).toHaveAttribute('data-selected', 'true');
    const input = page.getByTestId('prop-w');
    await input.click();
    await input.press('End');
    await input.type('1');
    await input.press('ControlOrMeta+z');
    expect(await snapshot(page)).toEqual(resized);
  });

  test('undo/redo are disabled and inert in Before', async ({ page }) => {
    await page.getByTestId('add-toilet').click();
    await expect(page.getByTestId('btn-undo')).toBeEnabled();
    await page.getByTestId('phase-before').click();
    await expect(page.getByTestId('btn-undo')).toBeDisabled();
    await expect(page.getByTestId('btn-redo')).toBeDisabled();
    await focusPlan(page);
    await page.keyboard.press('ControlOrMeta+z');
    await page.getByTestId('phase-after').click();
    await expect(page.getByTestId('obj-toilet-1')).toHaveCount(1);
  });

  test('VAL-FIX-007 overlap is flagged live, not blocked, and clears when fixed', async ({ page }) => {
    const panel = page.getByTestId('issues-panel');
    await expect(panel.locator('[data-testid^="issue-"]')).toHaveCount(0);
    await expect(page.locator('[data-issue="true"]')).toHaveCount(0);

    await page.getByTestId('add-toilet').click();
    const toilet = page.getByTestId('obj-toilet-1');
    const starter = page.getByTestId('obj-starter-toilet');
    const home = { cx: await num(toilet, 'cx'), cy: await num(toilet, 'cy') };

    // Move the new toilet onto the Starter toilet: allowed, and both are flagged.
    await setProp(page, 'cx', String(await num(starter, 'cx')));
    await setProp(page, 'cy', String(await num(starter, 'cy')));
    await expect(toilet).toHaveAttribute('data-cx', String(await num(starter, 'cx')));
    await expect(toilet).toHaveAttribute('data-issue', 'true');
    await expect(starter).toHaveAttribute('data-issue', 'true');
    await expect(panel.getByTestId('issue-overlap-toilet-1')).toBeVisible();
    await expect(panel.getByTestId('issue-overlap-starter-toilet')).toBeVisible();
    await page.screenshot({ path: 'test-results/feat-009-overlap.png' });

    // Clicking an issue selects its object.
    await panel.getByTestId('issue-overlap-starter-toilet').getByRole('button').click();
    await expect(starter).toHaveAttribute('data-selected', 'true');

    // Moving it back to where it was added clears the overlap (other issues may remain at that spot).
    await toilet.focus();
    await setProp(page, 'cx', String(home.cx));
    await setProp(page, 'cy', String(home.cy));
    await expect(panel.getByTestId('issue-overlap-toilet-1')).toHaveCount(0);
    await expect(panel.getByTestId('issue-overlap-starter-toilet')).toHaveCount(0);

    // Undo brings the overlap back; redo clears it again.
    await focusPlan(page);
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(panel.getByTestId('issue-overlap-toilet-1')).toBeVisible();
    await page.getByTestId('btn-redo').click();
    await page.getByTestId('btn-redo').click();
    await expect(panel.getByTestId('issue-overlap-toilet-1')).toHaveCount(0);

    // Removing the extra toilet fixes the layout completely: no issues, no flagged objects.
    await toilet.focus();
    await page.getByTestId('btn-delete').click();
    await expect(panel.locator('[data-testid^="issue-"]')).toHaveCount(0);
    await expect(page.locator('[data-issue="true"]')).toHaveCount(0);
    await expect(panel.getByTestId('issues-status')).toHaveText('No issues.');
  });

  test('VAL-FIX-007 toilet side and front clearance issues', async ({ page }) => {
    const panel = page.getByTestId('issues-panel');
    const toilet = page.getByTestId('obj-starter-toilet');
    await toilet.focus();
    await expect(toilet).toHaveAttribute('data-selected', 'true');
    const home = { cx: await num(toilet, 'cx'), cy: await num(toilet, 'cy') };

    // 10" from center to the tub (needs 15").
    await setProp(page, 'cx', '40');
    await expect(toilet).toHaveAttribute('data-cx', '40');
    await expect(panel.getByTestId('issue-toilet-side-clearance-starter-toilet')).toBeVisible();
    await expect(toilet).toHaveAttribute('data-issue', 'true');
    await setProp(page, 'cx', String(home.cx));
    await expect(panel.getByTestId('issue-toilet-side-clearance-starter-toilet')).toHaveCount(0);
    await expect(toilet).not.toHaveAttribute('data-issue', 'true');

    // Front edge 10" from the south bathroom wall (needs 21"): toilet 28" deep, front faces south.
    const d = await num(toilet, 'd');
    await setProp(page, 'cy', String(276 - 10 - d / 2));
    await expect(panel.getByTestId('issue-toilet-front-clearance-starter-toilet')).toBeVisible();
    await expect(toilet).toHaveAttribute('data-issue', 'true');
    await page.screenshot({ path: 'test-results/feat-009-clearance.png' });
    await setProp(page, 'cy', String(home.cy));
    await expect(panel.getByTestId('issue-toilet-front-clearance-starter-toilet')).toHaveCount(0);
    await expect(page.locator('[data-issue="true"]')).toHaveCount(0);
  });
});
