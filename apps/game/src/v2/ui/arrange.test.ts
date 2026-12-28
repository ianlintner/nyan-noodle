import { describe, expect, it } from 'vitest';
import { arrange, type Box, type Pair, type Spot, type Way } from './arrange';
import { canArrange } from './arrangeOracle';

const REACH = 15;
const STEP = 34;
/** A box over (x, y) that may move by REACH and stays in a stage of 0..200. */
const over = (x: number, y = 100): Box => ({
  at: { x, y },
  min: { x: Math.max(15, x - REACH), y: Math.max(15, y - REACH) },
  max: { x: Math.min(185, x + REACH), y: Math.min(185, y + REACH) },
});
/** Every two boxes in one of these ways. */
const each = (n: number, ways: readonly Way[]): Pair[] =>
  Array.from({ length: n }, (_, box) => box).flatMap((box) =>
    Array.from({ length: box }, (_, other): Pair => ({ box, other, ways })),
  );
const APART: readonly Way[] = [{ x: STEP }, { y: STEP }];

describe('arrange', () => {
  it('leaves boxes with enough room where they are', () => {
    const boxes = [over(20), over(60), over(100, 140)];
    expect(arrange(boxes, each(3, APART))).toEqual(boxes.map((b) => b.at));
  });

  it('makes room for the third box in a full row', () => {
    // One after the other these three do not fit: the third needs the first two to move.
    const row = [over(27), over(48), over(69)];
    expect(arrange(row, each(3, APART))!.map((p) => p.x)).toEqual([15, 49, 83]);
  });

  it('moves in height when that is the shorter way', () => {
    expect(arrange([over(100, 80), over(104, 110)], each(2, APART))).toEqual([
      { x: 100, y: 78 },
      { x: 104, y: 112 },
    ]);
  });

  it('may swap two boxes in one column', () => {
    // 27 apart sideways, and the first one cannot go further left.
    const boxes = [{ ...over(100, 90), min: { x: 100, y: 75 } }, over(100, 112)];
    const found = arrange(boxes, each(2, [{ x: 27, y: STEP - 12 }]))!;
    expect(found[0]!.x - found[1]!.x).toBeGreaterThanOrEqual(27);
  });

  it('says so when there is no room', () => {
    expect(arrange([over(100), over(101)], each(2, APART))).toBeNull();
    const between: Pair[] = [90, 110].map((x) => ({
      box: 0,
      other: { x, y: 100 },
      ways: [{ x: 16 }],
    }));
    expect(arrange([over(100)], between)).toBeNull();
  });

  it('finds an arrangement exactly when there is one', () => {
    let seed = 11;
    const upTo = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * n);
    };
    const tally = { some: 0, none: 0 };
    for (let round = 0; round < 1500; round++) {
      // Up to four boxes and five spots, close enough together to be in each other's way.
      const at = (): Spot => ({ x: 10 + 5 * upTo(18), y: 60 + 11 * upTo(5) });
      const boxes = Array.from({ length: 1 + upTo(4) }, () => at()).map((p) => over(p.x, p.y));
      const spots = Array.from({ length: upTo(6) }, at);
      const bubbles: readonly Way[] = [{ x: STEP }, { x: 27, y: STEP }];
      const pairs = [
        ...each(boxes.length, APART).map((p) => (upTo(3) ? p : { ...p, ways: bubbles })),
        ...boxes.flatMap((_, box) =>
          spots.map((other): Pair => ({ box, other, ways: [{ x: 16 }, { y: 16 }] })),
        ),
      ];
      const found = arrange(boxes, pairs);
      const what = JSON.stringify({ boxes: boxes.map((b) => b.at), spots });
      expect(found !== null, what).toBe(canArrange(boxes, pairs));
      tally[found ? 'some' : 'none']++;
      found?.forEach((p, i) => {
        for (const axis of ['x', 'y'] as const) {
          expect(p[axis], what).toBeGreaterThanOrEqual(boxes[i]!.min[axis]);
          expect(p[axis], what).toBeLessThanOrEqual(boxes[i]!.max[axis]);
        }
      });
      for (const { box, other, ways } of found ? pairs : []) {
        const [a, b] = [found![box]!, typeof other === 'number' ? found![other]! : other];
        const apart = ways.some(
          ({ x = 0, y = 0 }) => Math.abs(a.x - b.x) >= x && Math.abs(a.y - b.y) >= y,
        );
        expect(apart, what).toBe(true);
      }
    }
    // Both answers have to come up often enough to mean something.
    expect(Math.min(tally.some, tally.none)).toBeGreaterThan(200);
  });
});
