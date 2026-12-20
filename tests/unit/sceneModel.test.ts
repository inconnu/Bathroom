import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/model/catalog.ts';
import {
  buildFloorPlan,
  CEILING_HEIGHT,
  isHorizontal,
  OPENING_DOOR_HEAD,
  OPENING_WINDOW_HEAD,
  OPENING_WINDOW_SILL,
  openingsFor,
  STACK_WALL_ID,
  wallsFor,
  type Phase,
  type Wall,
} from '../../src/model/floorplan.ts';
import { rectsOverlap, type Rect } from '../../src/model/geometry.ts';
import { addObject, createObject, emptyLayout, objectRect, starterLayout } from '../../src/model/layout.ts';
import {
  boxTransform,
  buildSceneModel,
  orbitHome,
  SCENE_COLORS,
  wallBoxes,
  type SceneBox,
  type SceneModel,
} from '../../src/three/sceneModel.ts';

const plan = buildFloorPlan();
const PHASES: Phase[] = ['before', 'after'];

const along = (w: Wall, r: Rect): [number, number] => (isHorizontal(w) ? [r.x, r.x + r.w] : [r.y, r.y + r.h]);
const wallPieces = (m: SceneModel, wallId: string): SceneBox[] => m.boxes.filter((b) => b.wallId === wallId);

describe('buildSceneModel', () => {
  for (const phase of PHASES) {
    describe(phase, () => {
      const m = buildSceneModel(plan, phase, starterLayout(plan));
      const walls = wallsFor(phase, plan);
      const openings = openingsFor(phase, plan);

      it('counts one mesh per box: floor + wall pieces + objects', () => {
        expect(m.meshCount).toBe(m.boxes.length);
        expect(m.meshCount).toBe(1 + m.wallMeshCount + m.objectMeshCount);
        expect(m.boxes.filter((b) => b.role === 'floor')).toHaveLength(1);
        expect(new Set(m.boxes.map((b) => b.id)).size).toBe(m.boxes.length);
      });

      it('has the expected wall-piece count: (openings + 1) full-height pieces, a lintel per opening, a sill per window', () => {
        // No opening touches a wall end or another opening, so each wall splits into (n + 1) solid pieces.
        let expected = 0;
        for (const w of walls) {
          const on = openings.filter((o) => o.wallId === w.id);
          expected += on.length + 1 + on.length + on.filter((o) => o.kind === 'window').length;
        }
        expect(m.wallMeshCount).toBe(expected);
      });

      it('builds every wall of the phase, 10 ft tall, covering its full length', () => {
        expect(new Set(m.boxes.filter((b) => b.wallId).map((b) => b.wallId))).toEqual(new Set(walls.map((w) => w.id)));
        for (const w of walls) {
          const pieces = wallPieces(m, w.id);
          const full = pieces.filter((b) => b.role === 'wall');
          for (const b of full) expect([b.z0, b.z1]).toEqual([0, CEILING_HEIGHT]);
          for (const b of pieces) expect(b.z1).toBeLessThanOrEqual(CEILING_HEIGHT);
          // Solid pieces plus the openings tile the wall's long axis exactly.
          const [w0, w1] = along(w, w.rect);
          const solidLen = full.reduce((s, b) => s + (along(w, b.rect)[1] - along(w, b.rect)[0]), 0);
          const openLen = openings.filter((o) => o.wallId === w.id).reduce((s, o) => s + o.width, 0);
          expect(solidLen + openLen).toBeCloseTo(w1 - w0, 9);
        }
      });

      it('cuts every opening out of the full-height wall: doors to 80", windows from 30" to 80"', () => {
        for (const o of openings) {
          const w = walls.find((x) => x.id === o.wallId);
          if (w === undefined) throw new Error(o.id);
          const gap: [number, number] = [o.along, o.along + o.width];
          // No full-height piece crosses the opening.
          for (const b of wallPieces(m, w.id).filter((x) => x.role === 'wall')) {
            const [s0, s1] = along(w, b.rect);
            expect(s1 <= gap[0] + 1e-9 || s0 >= gap[1] - 1e-9, `${b.id} vs ${o.id}`).toBe(true);
          }
          const lintel = m.boxes.find((b) => b.id === `lintel:${w.id}:${o.id}`);
          const head = o.kind === 'window' ? OPENING_WINDOW_HEAD : OPENING_DOOR_HEAD;
          expect(lintel && [lintel.z0, lintel.z1]).toEqual([head, CEILING_HEIGHT]);
          const sill = m.boxes.find((b) => b.id === `sill:${w.id}:${o.id}`);
          if (o.kind === 'window') expect(sill && [sill.z0, sill.z1]).toEqual([0, OPENING_WINDOW_SILL]);
          else expect(sill).toBeUndefined();
        }
      });

      it('draws the stack wall in red as one solid 10 ft piece', () => {
        const stack = wallPieces(m, STACK_WALL_ID);
        expect(stack).toHaveLength(1);
        expect(stack[0]?.color).toBe(SCENE_COLORS.stack);
        expect([stack[0]?.z0, stack[0]?.z1]).toEqual([0, CEILING_HEIGHT]);
        for (const b of m.boxes.filter((x) => x.wallId !== STACK_WALL_ID)) expect(b.color).not.toBe(SCENE_COLORS.stack);
      });
    });
  }

  it('After: the barn-door openings are passable (no sill, door-height lintel) and the green wall is green', () => {
    const m = buildSceneModel(plan, 'after', starterLayout(plan));
    for (const id of ['barn-n', 'barn-s']) {
      const lintels = m.boxes.filter((b) => b.openingId === id);
      expect(lintels.map((b) => [b.role, b.z0])).toEqual([['lintel', OPENING_DOOR_HEAD]]);
    }
    expect(wallPieces(m, 'hall-west').every((b) => b.color === SCENE_COLORS.green)).toBe(true);
    expect(wallPieces(m, 'bath-door-infill').every((b) => b.color === SCENE_COLORS.green)).toBe(true);
  });

  it('Before: the old east bath door is cut into the hallway wall, and closet walls are present', () => {
    const m = buildSceneModel(plan, 'before', starterLayout(plan));
    expect(m.boxes.some((b) => b.id === 'lintel:hall-west:door-bath-east')).toBe(true);
    expect(wallPieces(m, 'bath-n').length).toBeGreaterThan(0);
    expect(wallPieces(m, 'bath-door-infill')).toHaveLength(0);
  });

  it('After: every placed object is a block of its footprint and catalog height', () => {
    let layout = starterLayout(plan);
    for (const kind of ['king-bed', 'closet-module', 'couch', 'mirror'] as const) {
      layout = addObject(layout, createObject(layout, kind, 60, kind === 'king-bed' ? 360 : 60, 0));
    }
    const m = buildSceneModel(plan, 'after', layout);
    const objects = m.boxes.filter((b) => b.role === 'object');
    expect(m.objectMeshCount).toBe(layout.objects.length);
    expect(objects.map((b) => b.objectId)).toEqual(layout.objects.map((o) => o.id));
    for (const o of layout.objects) {
      const b = objects.find((x) => x.objectId === o.id);
      expect(b?.rect).toEqual(objectRect(o));
      expect([b?.z0, b?.z1]).toEqual([0, CATALOG[o.kind].height]);
      expect(b?.kind).toBe(o.kind);
    }
  });

  it('After: an empty layout has no object meshes; Before ignores the layout and shows the measured fixtures', () => {
    expect(buildSceneModel(plan, 'after', emptyLayout()).objectMeshCount).toBe(0);
    const before = buildSceneModel(plan, 'before', emptyLayout());
    expect(before.boxes.filter((b) => b.role === 'object').map((b) => b.objectId)).toEqual(
      plan.beforeFixtures.map((f) => f.id),
    );
  });

  it('is deterministic', () => {
    const l = starterLayout(plan);
    expect(buildSceneModel(plan, 'after', l)).toEqual(buildSceneModel(plan, 'after', l));
  });

  it('no object block intersects the stack wall', () => {
    const m = buildSceneModel(plan, 'after', starterLayout(plan));
    const stack = plan.walls.find((w) => w.id === STACK_WALL_ID);
    if (stack === undefined) throw new Error('stack');
    for (const b of m.boxes.filter((x) => x.role === 'object')) expect(rectsOverlap(b.rect, stack.rect)).toBe(false);
  });
});

describe('wallBoxes', () => {
  const wall: Wall = { id: 't', rect: { x: 0, y: 0, w: 100, h: 4 }, kind: 'partition', phases: ['after'], immutable: false };

  it('keeps a wall without openings as one box', () => {
    const b = wallBoxes(wall, [], 'after', 120);
    expect(b.map((x) => [x.role, x.rect])).toEqual([['wall', wall.rect]]);
  });

  it('clips openings to the wall and drops empty pieces at the ends', () => {
    const b = wallBoxes(
      wall,
      [
        { id: 'd', wallId: 't', along: -10, width: 30, kind: 'door', phases: ['after'] },
        { id: 'w', wallId: 't', along: 80, width: 20, kind: 'window', phases: ['after'] },
        { id: 'other', wallId: 'x', along: 40, width: 10, kind: 'door', phases: ['after'] },
      ],
      'after',
      120,
    );
    expect(b.map((x) => [x.id, x.rect.x, x.rect.w, x.z0, x.z1])).toEqual([
      ['lintel:t:d', 0, 20, OPENING_DOOR_HEAD, 120],
      ['wall:t:0', 20, 60, 0, 120],
      ['lintel:t:w', 80, 20, OPENING_WINDOW_HEAD, 120],
      ['sill:t:w', 80, 20, 0, OPENING_WINDOW_SILL],
    ]);
  });

  it('splits N-S walls along y', () => {
    const v: Wall = { ...wall, rect: { x: 0, y: 0, w: 6, h: 100 } };
    const b = wallBoxes(v, [{ id: 'd', wallId: 't', along: 40, width: 20, kind: 'door', phases: ['after'] }], 'after', 120);
    expect(b.filter((x) => x.role === 'wall').map((x) => x.rect)).toEqual([
      { x: 0, y: 0, w: 6, h: 40 },
      { x: 0, y: 60, w: 6, h: 40 },
    ]);
  });
});

describe('scene transforms', () => {
  it('maps plan x/y/height to scene X/Z/Y (Y up)', () => {
    const t = boxTransform({ id: 'b', role: 'object', rect: { x: 10, y: 20, w: 4, h: 6 }, z0: 0, z1: 30, color: 0 });
    expect(t).toEqual({ center: [12, 15, 23], size: [4, 30, 6] });
  });

  it('frames the floor from above, south-east of its centre', () => {
    const h = orbitHome(plan.bounds, CEILING_HEIGHT);
    const cx = plan.bounds.x + plan.bounds.w / 2;
    const cy = plan.bounds.y + plan.bounds.h / 2;
    expect(h.target[0]).toBeCloseTo(cx);
    expect(h.target[2]).toBeCloseTo(cy);
    expect(h.position[1]).toBeGreaterThan(CEILING_HEIGHT);
    expect(h.position[0]).toBeGreaterThan(cx);
    expect(h.position[2]).toBeGreaterThan(cy);
  });
});
