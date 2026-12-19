import { describe, expect, it } from 'vitest';
import { ESTIMATES } from '../../src/model/floorplan.ts';
import { ESTIMATE_CATEGORIES, estimateCategory, groupEstimates, OTHER_CATEGORY } from '../../src/ui/info.ts';

describe('info panel grouping', () => {
  it('puts every ESTIMATES entry in a named category (none fall through to Other)', () => {
    for (const e of ESTIMATES) expect(estimateCategory(e.name), e.name).not.toBe(OTHER_CATEGORY);
  });

  it('groups all entries exactly once, in category order, keeping entry order', () => {
    const groups = groupEstimates(ESTIMATES);
    const flat = groups.flatMap((g) => g.entries.map((e) => e.name));
    expect(flat).toHaveLength(ESTIMATES.length);
    expect(new Set(flat).size).toBe(ESTIMATES.length);
    expect(groups.map((g) => g.category.id)).toEqual(ESTIMATE_CATEGORIES.map((c) => c.id));
    for (const g of groups) {
      const idx = g.entries.map((e) => ESTIMATES.indexOf(e));
      expect(idx).toEqual([...idx].sort((a, b) => a - b));
    }
  });

  it('categorizes representative constants', () => {
    expect(estimateCategory('STACK_WALL_LEN').id).toBe('walls');
    expect(estimateCategory('WIN_NW_NORTH_X').id).toBe('windows');
    expect(estimateCategory('BATH_DOOR_Y').id).toBe('doors');
    expect(estimateCategory('STAIR_Y').id).toBe('doors');
    expect(estimateCategory('BARN_TRACK_X0').id).toBe('barn');
    expect(estimateCategory('STARTER_COUNTER_Y1').id).toBe('fixtures');
    expect(estimateCategory('SOMETHING_NEW').id).toBe('other');
  });

  it('keeps unknown names in an Other group rather than dropping them', () => {
    const groups = groupEstimates([{ name: 'ZZZ', label: 'Mystery', inches: 3 }]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.category).toBe(OTHER_CATEGORY);
  });
});
