/**
 * Test helper: is there any arrangement at all? It shares no idea with `arrange`.
 *
 * Push all boxes of an arrangement left and up as far as they go. Each one then leans
 * against its own limit, against a spot, or against a box that leans in turn. So on each
 * axis it can only be at one of those edges plus a few distances. This tries them all.
 */
import type { Box, Pair, Spot } from './arrange';

export function canArrange(boxes: readonly Box[], pairs: readonly Pair[]): boolean {
  const values = (axis: keyof Spot): readonly number[] => {
    const edges = boxes.map((b) => b.min[axis]);
    const steps = new Set<number>();
    for (const { other, ways } of pairs)
      for (const { [axis]: by } of ways)
        if (by !== undefined) {
          if (typeof other === 'number') steps.add(by);
          else edges.push(other[axis] + by);
        }
    const found = new Set(edges);
    for (let chain = 1; chain < boxes.length; chain++)
      for (const v of [...found]) for (const by of steps) found.add(v + by);
    return [...found];
  };
  const apart = (a: Spot, b: Spot, ways: Pair['ways']): boolean =>
    ways.some(({ x = 0, y = 0 }) => Math.abs(a.x - b.x) >= x && Math.abs(a.y - b.y) >= y);

  const [xs, ys] = [values('x'), values('y')];
  const places = boxes.map((box, i) => {
    const inside = (axis: keyof Spot) => (v: number) => v >= box.min[axis] && v <= box.max[axis];
    const spots = pairs.filter((p) => p.box === i && typeof p.other !== 'number');
    return xs
      .filter(inside('x'))
      .flatMap((x) => ys.filter(inside('y')).map((y): Spot => ({ x, y })))
      .filter((at) => spots.every(({ other, ways }) => apart(at, other as Spot, ways)));
  });
  const put: Spot[] = [];
  const fill = (i: number): boolean =>
    i === boxes.length ||
    places[i]!.some((at) => {
      put[i] = at;
      const fits = pairs.every(({ box, other, ways }) => {
        if (typeof other !== 'number' || Math.max(box, other) !== i) return true;
        return apart(put[box]!, put[other]!, ways);
      });
      return fits && fill(i + 1);
    });
  return fill(0);
}
