import { describe, expect, it } from 'vitest';
import { buildFloorPlan, stackWall } from '../../src/model/floorplan.ts';
import { rectsOverlap } from '../../src/model/geometry.ts';
import { emptyLayout, findObject, objectRect, starterLayout, type Layout, type PlacedObject } from '../../src/model/layout.ts';
import {
  HISTORY_MAX_DEPTH,
  beginDrag,
  canRedo,
  canUndo,
  cancelDrag,
  commitDrag,
  createHistory,
  execute,
  layoutsEqual,
  redo,
  undo,
  updateDrag,
  type EditRequest,
  type EditResult,
  type History,
} from '../../src/model/history.ts';
import { clampMove, clampResize, clampRotate, invalidObjectIds } from '../../src/model/rules.ts';

const plan = buildFloorPlan();
const stack = stackWall(plan).rect;
const starter = starterLayout(plan);

const obj = (layout: Layout, id: string): PlacedObject => {
  const o = findObject(layout, id);
  if (o === undefined) throw new Error(`no ${id}`);
  return o;
};

/** Executes and asserts the request was applied. */
const run = (h: History, req: EditRequest): History => {
  const r = execute(h, req, plan);
  expect(['ok', 'clamped']).toContain(r.status);
  return r.history;
};

const expectUnchanged = (r: EditResult, h: History): void => {
  expect(r.history).toBe(h);
};

const assertSafe = (layout: Layout): void => {
  expect(invalidObjectIds(layout, plan)).toEqual([]);
  for (const o of layout.objects) {
    expect(o.id).not.toBe('stack');
    expect(rectsOverlap(objectRect(o), stack)).toBe(false);
  }
};

describe('createHistory', () => {
  it('starts empty at the given layout with depth 200', () => {
    const h = createHistory(starter);
    expect(h.present).toBe(starter);
    expect(h.maxDepth).toBe(200);
    expect(HISTORY_MAX_DEPTH).toBe(200);
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
    expect(h.drag).toBeNull();
  });

  it('rejects a bad depth', () => {
    expect(() => createHistory(starter, { maxDepth: 0 })).toThrow(RangeError);
    expect(() => createHistory(starter, { maxDepth: 1.5 })).toThrow(RangeError);
  });

  it('undo / redo with empty stacks are no-ops', () => {
    const h = createHistory(starter);
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });
});

describe('every command type undoes and redoes exactly', () => {
  const cases: { name: string; req: EditRequest }[] = [
    { name: 'add', req: { type: 'add', kind: 'toilet', at: { x: 50, y: 250 } } },
    { name: 'move', req: { type: 'move', id: 'starter-toilet', cx: 46, cy: 230 } },
    { name: 'resize', req: { type: 'resize', id: 'starter-counter', w: 90, d: 24 } },
    { name: 'rotate', req: { type: 'rotate', id: 'starter-toilet' } },
    { name: 'delete', req: { type: 'delete', id: 'starter-tub' } },
    { name: 'replace-layout', req: { type: 'replace-layout', layout: emptyLayout(), label: 'Clear' } },
  ];

  for (const { name, req } of cases) {
    it(name, () => {
      const h0 = createHistory(starter);
      const h1 = run(h0, req);
      expect(h1.undoStack).toHaveLength(1);
      expect(h1.undoStack[0]?.command.type).toBe(req.type);
      expect(layoutsEqual(h1.present, starter)).toBe(false);
      assertSafe(h1.present);

      const h2 = undo(h1);
      expect(h2.present).toEqual(starter);
      expect(h2.present).toBe(starter);
      expect(canUndo(h2)).toBe(false);
      expect(canRedo(h2)).toBe(true);

      const h3 = redo(h2);
      expect(h3.present).toEqual(h1.present);
      expect(canRedo(h3)).toBe(false);
      expect(canUndo(h3)).toBe(true);
    });
  }

  it('restores order after deleting a middle object', () => {
    const h = undo(run(createHistory(starter), { type: 'delete', id: 'starter-toilet' }));
    expect(h.present.objects.map((o) => o.id)).toEqual(starter.objects.map((o) => o.id));
  });

  it('a chain of mixed edits unwinds step by step', () => {
    const reqs: EditRequest[] = [
      { type: 'add', kind: 'bathtub' },
      { type: 'move', id: 'starter-toilet', cx: 40, cy: 230 },
      { type: 'rotate', id: 'starter-toilet' },
      { type: 'resize', id: 'starter-counter', w: 60, d: 22 },
      { type: 'delete', id: 'starter-tub' },
    ];
    let h = createHistory(starter);
    const states: Layout[] = [h.present];
    for (const r of reqs) {
      h = run(h, r);
      states.push(h.present);
      assertSafe(h.present);
    }
    for (let i = states.length - 2; i >= 0; i -= 1) {
      h = undo(h);
      expect(h.present).toEqual(states[i]);
    }
    for (let i = 1; i < states.length; i += 1) {
      h = redo(h);
      expect(h.present).toEqual(states[i]);
    }
  });
});

describe('commands are re-validated through the rules', () => {
  const h0 = createHistory(starter);

  it('move applies clampMove (into the stack wall is clamped clear)', () => {
    const toilet = obj(starter, 'starter-toilet');
    const r = execute(h0, { type: 'move', id: toilet.id, cx: 24, cy: 182 }, plan);
    const expected = clampMove({ ...toilet, cx: 24, cy: 182 }, plan, starter);
    expect(r.status).toBe('clamped');
    expect(r.obj).toEqual(expected.obj);
    assertSafe(r.history.present);
  });

  it('move outside the bathroom is clamped inside', () => {
    const r = execute(h0, { type: 'move', id: 'starter-toilet', cx: 500, cy: 198 }, plan);
    expect(r.status).toBe('clamped');
    assertSafe(r.history.present);
  });

  it('resize applies clampResize', () => {
    const counter = obj(starter, 'starter-counter');
    const r = execute(h0, { type: 'resize', id: counter.id, w: 500, d: 22 }, plan);
    expect(r.obj).toEqual(clampResize({ ...counter, w: 500, d: 22 }, plan, starter).obj);
    expect(r.status).toBe('clamped');
    assertSafe(r.history.present);
  });

  it('rotate applies clampRotate', () => {
    const tub = obj(starter, 'starter-tub');
    const r = execute(h0, { type: 'rotate', id: tub.id }, plan);
    expect(r.obj).toEqual(clampRotate(tub, plan, starter).obj);
    expect(r.obj?.rot).toBe(180);
    assertSafe(r.history.present);
  });

  it('rotates through 0, 90, 180, 270 and back, every step undoable', () => {
    let h = run(h0, { type: 'add', kind: 'toilet', at: { x: 50, y: 250 } });
    const id = h.undoStack[0]?.command.type === 'add' ? h.undoStack[0].command.obj.id : '';
    const rots: number[] = [obj(h.present, id).rot];
    for (let i = 0; i < 4; i += 1) {
      h = run(h, { type: 'rotate', id });
      rots.push(obj(h.present, id).rot);
      assertSafe(h.present);
    }
    expect(rots).toEqual([0, 90, 180, 270, 0]);
    for (let i = 3; i >= 0; i -= 1) {
      h = undo(h);
      expect(obj(h.present, id).rot).toBe(rots[i]);
    }
  });

  it('add uses placeNew and fresh ids', () => {
    const h1 = run(h0, { type: 'add', kind: 'toilet' });
    const h2 = run(h1, { type: 'add', kind: 'toilet' });
    const ids = h2.present.objects.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('toilet-1');
    expect(ids).toContain('toilet-2');
    assertSafe(h2.present);
  });

  it('replace-layout clamps invalid objects back inside', () => {
    const bad: Layout = { ...starter, objects: [{ ...obj(starter, 'starter-toilet'), cy: 182 }] };
    const r = execute(h0, { type: 'replace-layout', layout: bad }, plan);
    expect(r.status).toBe('clamped');
    assertSafe(r.history.present);
    expect(r.history.undoStack[0]?.command).toEqual({ type: 'replace-layout', label: 'Replace layout' });
  });

  it('replace-layout rejects an object that cannot fit, and structurally invalid layouts', () => {
    const huge: PlacedObject = { id: 'counter-1', kind: 'counter', cx: 50, cy: 200, w: 124, d: 30, rot: 0 };
    const r1 = execute(h0, { type: 'replace-layout', layout: { ...starter, objects: [huge] } }, plan);
    expect(r1.status).toBe('rejected');
    expectUnchanged(r1, h0);
    const withStack = { ...starter, objects: [{ ...obj(starter, 'starter-toilet'), id: 'stack' }] };
    expectUnchanged(execute(h0, { type: 'replace-layout', layout: withStack }, plan), h0);
    const nan = { ...starter, objects: [{ ...obj(starter, 'starter-toilet'), cx: NaN }] };
    expect(execute(h0, { type: 'replace-layout', layout: nan }, plan).status).toBe('rejected');
  });

  it('replace-layout with an identical layout is a no-op', () => {
    const r = execute(h0, { type: 'replace-layout', layout: starterLayout(plan) }, plan);
    expect(r.status).toBe('noop');
    expectUnchanged(r, h0);
  });
});

describe('rejected and no-op requests record nothing', () => {
  const base = undo(run(createHistory(starter), { type: 'move', id: 'starter-toilet', cx: 46, cy: 230 }));

  const rejectedReqs: EditRequest[] = [
    { type: 'move', id: 'stack', cx: 10, cy: 10 },
    { type: 'resize', id: 'stack', w: 10, d: 10 },
    { type: 'rotate', id: 'stack' },
    { type: 'delete', id: 'stack' },
    { type: 'move', id: 'nope', cx: 10, cy: 10 },
    { type: 'delete', id: 'nope' },
    { type: 'rotate', id: 'nope' },
    { type: 'resize', id: 'nope', w: 10, d: 10 },
    { type: 'move', id: 'starter-toilet', cx: NaN, cy: 200 },
    { type: 'resize', id: 'starter-toilet', w: Infinity, d: 20 },
  ];
  for (const req of rejectedReqs) {
    it(`${req.type} ${'id' in req ? req.id : ''} is rejected without a history entry`, () => {
      const r = execute(base, req, plan);
      expect(r.status).toBe('rejected');
      expect(r.reason).toBeTypeOf('string');
      expectUnchanged(r, base);
      expect(canRedo(r.history)).toBe(true);
    });
  }

  it('a move to the current position is a no-op and keeps redo', () => {
    const t = obj(starter, 'starter-toilet');
    const r = execute(base, { type: 'move', id: t.id, cx: t.cx, cy: t.cy }, plan);
    expect(r.status).toBe('noop');
    expectUnchanged(r, base);
  });
});

describe('redo stack', () => {
  it('a new command after undo clears redo', () => {
    let h = run(createHistory(starter), { type: 'move', id: 'starter-toilet', cx: 46, cy: 230 });
    h = run(h, { type: 'rotate', id: 'starter-toilet' });
    h = undo(h);
    expect(canRedo(h)).toBe(true);
    h = run(h, { type: 'delete', id: 'starter-tub' });
    expect(canRedo(h)).toBe(false);
    expect(h.undoStack.map((e) => e.command.type)).toEqual(['move', 'delete']);
    expect(redo(h)).toBe(h);
  });
});

describe('depth limit', () => {
  it('keeps at most 200 entries, dropping the oldest', () => {
    let h = createHistory(starter);
    for (let i = 0; i < 205; i += 1) {
      h = run(h, { type: 'move', id: 'starter-toilet', cx: 40 + (i % 2), cy: 230 });
    }
    expect(h.undoStack).toHaveLength(200);
    const final = h.present;
    for (let i = 0; i < 200; i += 1) h = undo(h);
    expect(canUndo(h)).toBe(false);
    // The oldest 5 were dropped, so we land on the state after move #5, not the starter layout.
    expect(layoutsEqual(h.present, starter)).toBe(false);
    expect(obj(h.present, 'starter-toilet').cx).toBe(40 + (4 % 2));
    for (let i = 0; i < 200; i += 1) h = redo(h);
    expect(h.present).toEqual(final);
  });

  it('honours a custom depth', () => {
    let h = createHistory(starter, { maxDepth: 2 });
    h = run(h, { type: 'rotate', id: 'starter-toilet' });
    h = run(h, { type: 'rotate', id: 'starter-toilet' });
    h = run(h, { type: 'rotate', id: 'starter-toilet' });
    expect(h.undoStack).toHaveLength(2);
  });
});

describe('drag coalescing', () => {
  const h0 = createHistory(starter);

  it('a whole drag is one undo step', () => {
    let h = beginDrag(h0, 'starter-toilet', 'move');
    expect(h.drag?.id).toBe('starter-toilet');
    for (let y = 199; y <= 230; y += 1) {
      h = updateDrag(h, { cx: 46, cy: y }, plan).history;
      expect(obj(h.present, 'starter-toilet').cy).toBe(y);
      expect(h.undoStack).toHaveLength(0);
    }
    h = commitDrag(h);
    expect(h.drag).toBeNull();
    expect(h.undoStack).toHaveLength(1);
    expect(h.undoStack[0]?.command).toEqual({
      type: 'move',
      id: 'starter-toilet',
      from: obj(starter, 'starter-toilet'),
      to: { ...obj(starter, 'starter-toilet'), cy: 230 },
    });
    h = undo(h);
    expect(h.present).toBe(starter);
    h = redo(h);
    expect(obj(h.present, 'starter-toilet').cy).toBe(230);
  });

  it('drag updates are clamped against the pre-drag layout', () => {
    let h = beginDrag(h0, 'starter-toilet', 'move');
    const u = updateDrag(h, { cx: 24, cy: 182 }, plan);
    expect(u.status).toBe('clamped');
    h = u.history;
    assertSafe(h.present);
    h = commitDrag(h);
    assertSafe(h.present);
  });

  it('a rejected update keeps the last valid drag state', () => {
    let h = beginDrag(h0, 'starter-toilet', 'move');
    h = updateDrag(h, { cx: 46, cy: 220 }, plan).history;
    const u = updateDrag(h, { cx: NaN, cy: 220 }, plan);
    expect(u.status).toBe('rejected');
    expect(u.history).toBe(h);
    expect(obj(commitDrag(u.history).present, 'starter-toilet').cy).toBe(220);
  });

  it('resize drags use clampResize and record one resize command', () => {
    const counter = obj(starter, 'starter-counter');
    let h = beginDrag(h0, counter.id, 'resize');
    // Handle drag on the north end: the counter is rot 90, so its length (w) runs north-south.
    h = updateDrag(h, { cx: counter.cx, cy: counter.cy + 5, w: counter.w - 10, d: counter.d }, plan).history;
    h = updateDrag(h, { cx: counter.cx, cy: counter.cy + 10, w: counter.w - 20, d: counter.d }, plan).history;
    h = commitDrag(h);
    expect(h.undoStack).toHaveLength(1);
    expect(h.undoStack[0]?.command.type).toBe('resize');
    expect(obj(h.present, counter.id).w).toBe(counter.w - 20);
    expect(undo(h).present).toBe(starter);
  });

  it('a drag that ends where it started records nothing', () => {
    let h = beginDrag(h0, 'starter-toilet', 'move');
    h = updateDrag(h, { cx: 46, cy: 220 }, plan).history;
    h = updateDrag(h, { cx: 46, cy: 198 }, plan).history;
    h = commitDrag(h);
    expect(h.undoStack).toHaveLength(0);
    expect(h.present).toBe(starter);
  });

  it('cancelDrag restores the pre-drag layout and keeps redo', () => {
    const withRedo = undo(run(h0, { type: 'rotate', id: 'starter-tub' }));
    let h = beginDrag(withRedo, 'starter-toilet', 'move');
    h = updateDrag(h, { cx: 46, cy: 230 }, plan).history;
    h = cancelDrag(h);
    expect(h.present).toBe(starter);
    expect(h.drag).toBeNull();
    expect(canRedo(h)).toBe(true);
  });

  it('committing a drag clears the redo stack', () => {
    const withRedo = undo(run(h0, { type: 'rotate', id: 'starter-tub' }));
    let h = beginDrag(withRedo, 'starter-toilet', 'move');
    h = commitDrag(updateDrag(h, { cx: 46, cy: 230 }, plan).history);
    expect(canRedo(h)).toBe(false);
  });

  it('undo during a drag cancels it; redo and execute commit it first', () => {
    const dragging = updateDrag(beginDrag(h0, 'starter-toilet', 'move'), { cx: 46, cy: 230 }, plan).history;
    const u = undo(dragging);
    expect(u.present).toBe(starter);
    expect(u.drag).toBeNull();
    expect(u.undoStack).toHaveLength(0);

    const r = redo(dragging);
    expect(r.drag).toBeNull();
    expect(r.undoStack).toHaveLength(1);

    const e = execute(dragging, { type: 'rotate', id: 'starter-tub' }, plan).history;
    expect(e.undoStack.map((x) => x.command.type)).toEqual(['move', 'rotate']);
  });

  it('beginDrag commits a pending drag and ignores the stack wall and unknown ids', () => {
    const dragging = updateDrag(beginDrag(h0, 'starter-toilet', 'move'), { cx: 46, cy: 230 }, plan).history;
    const next = beginDrag(dragging, 'starter-tub', 'move');
    expect(next.undoStack).toHaveLength(1);
    expect(next.drag?.id).toBe('starter-tub');
    expect(beginDrag(h0, 'stack', 'move').drag).toBeNull();
    expect(beginDrag(h0, 'nope', 'resize').drag).toBeNull();
  });

  it('update / commit / cancel without a drag are no-ops', () => {
    expect(updateDrag(h0, { cx: 1, cy: 1 }, plan)).toEqual({ history: h0, status: 'noop' });
    expect(commitDrag(h0)).toBe(h0);
    expect(cancelDrag(h0)).toBe(h0);
  });
});

describe('layoutsEqual', () => {
  it('compares structurally and by order', () => {
    expect(layoutsEqual(starter, starterLayout(plan))).toBe(true);
    expect(layoutsEqual(starter, { ...starter, objects: [...starter.objects].reverse() })).toBe(false);
    expect(layoutsEqual(starter, emptyLayout())).toBe(false);
    const moved = { ...starter, objects: starter.objects.map((o) => ({ ...o, cx: o.cx + 1 })) };
    expect(layoutsEqual(starter, moved)).toBe(false);
  });
});

describe('stack-wall invariant under random edits, undo and redo', () => {
  it('no reachable layout intersects the stack wall', () => {
    let seed = 42;
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const ids = (h: History): string[] => h.present.objects.map((o) => o.id);
    let h = createHistory(starter);
    for (let i = 0; i < 300; i += 1) {
      const pick = rand();
      const list = ids(h);
      const id = list[Math.floor(rand() * list.length)] ?? 'stack';
      const x = rand() * 140 - 20;
      const y = 140 + rand() * 150;
      if (pick < 0.1) h = undo(h);
      else if (pick < 0.15) h = redo(h);
      else if (pick < 0.25) h = execute(h, { type: 'add', kind: (['bathtub', 'toilet', 'counter'] as const)[i % 3] ?? 'toilet', at: { x, y } }, plan).history;
      else if (pick < 0.5) h = execute(h, { type: 'move', id, cx: x, cy: y }, plan).history;
      else if (pick < 0.65) h = execute(h, { type: 'resize', id, w: 10 + rand() * 120, d: 10 + rand() * 40 }, plan).history;
      else if (pick < 0.75) h = execute(h, { type: 'rotate', id }, plan).history;
      else if (pick < 0.8) h = execute(h, { type: 'delete', id }, plan).history;
      else {
        h = beginDrag(h, id, rand() < 0.5 ? 'move' : 'resize');
        for (let k = 0; k < 5; k += 1) h = updateDrag(h, { cx: x + k * 3, cy: y - k * 3, w: 20 + k, d: 20 + k }, plan).history;
        h = rand() < 0.8 ? commitDrag(h) : cancelDrag(h);
      }
      assertSafe(h.present);
    }
  });
});
