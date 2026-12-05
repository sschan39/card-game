import { describe, expect, it } from 'vitest';
import { fitBoardLane } from '@client/features/match/board/layout/density';

describe('battlefield density', () => {
  it('gives sparse boards larger faces and uses the available width before splitting', () => {
    const sparse = fitBoardLane({ count: 3, width: 960, height: 102 });
    const broad = fitBoardLane({ count: 15, width: 960, height: 102 });
    const compact = fitBoardLane({ count: 15, width: 740, height: 82 });
    expect(sparse.rows).toBe(1);
    expect(sparse.cardWidth).toBeGreaterThan(broad.cardWidth);
    expect(broad).toMatchObject({ rows: 1, columns: 15 });
    expect(compact).toMatchObject({ rows: 2, columns: 8 });
  });

  it('keeps the lane geometry when an identical land stack splits on tap', () => {
    const lane = { width: 410, height: 75, reserve: 7 };
    expect(fitBoardLane({ count: 6, ...lane })).toEqual(fitBoardLane({ count: 7, ...lane }));
  });

  it('keeps every stack and its attachment inside the lane', () => {
    for (const width of [280, 740, 960, 1300]) {
      for (const height of [57, 82, 120]) {
        for (const count of [1, 3, 8, 15, 60]) {
          const attachment = 15;
          const plan = fitBoardLane({ count, width, height, attachment });
          expect(plan.cardWidth).toBeGreaterThan(0);
          expect(plan.columns * plan.rows).toBeGreaterThanOrEqual(count);
          expect(plan.columns * plan.cardWidth + (plan.columns - 1) * plan.gap).toBeLessThanOrEqual(width);
          expect(plan.rows * (plan.cardWidth / 1.4 + attachment) + (plan.rows - 1) * 6).toBeLessThanOrEqual(height);
        }
      }
    }
  });
});
