/**
 * Finds room for a few tap boxes, each as close to its own cat as it can be. Pure.
 *
 * Two things are apart when one of them is far enough before the other, sideways or in
 * height. `arrange` moves all boxes together. While a pair is still too close it tries
 * every order that the limits of the two allow, which are only one or two. So when it
 * returns null, no arrangement exists.
 *
 * All numbers are whole device pixels: there is no rounding to reason about.
 */
export type Spot = { readonly x: number; readonly y: number };
type Axis = keyof Spot;

export type Box = {
  /** Where the middle of the box would like to be: the middle of its cat. */
  readonly at: Spot;
  /** Where the middle of the box may be. */
  readonly min: Spot;
  readonly max: Spot;
};
/** One way to be apart: at least this far on every axis that is given. */
export type Way = { readonly [A in Axis]?: number };
export type Pair = {
  readonly box: number;
  /** Another box, or a spot that does not move. */
  readonly other: number | Spot;
  readonly ways: readonly Way[];
};
/** `after` is at least `by` behind `before` on `axis`. */
type Rule = {
  readonly axis: Axis;
  readonly before: number | Spot;
  readonly after: number | Spot;
  readonly by: number;
};

const AXES: readonly Axis[] = ['x', 'y'];

/** Where every box goes on one axis so that all rules hold; null if they cannot. */
function line(boxes: readonly Box[], rules: readonly Rule[], axis: Axis): number[] | null {
  const min = boxes.map((b) => b.min[axis]);
  const max = boxes.map((b) => b.max[axis]);
  const all = [...boxes.keys()];
  // behind[i][j]: how far box j has to stay behind box i, over any chain of rules.
  const behind = all.map((i) => all.map((j) => (i === j ? 0 : -Infinity)));
  for (const { axis: on, before, after, by } of rules) {
    if (on !== axis) continue;
    if (typeof after !== 'number') {
      const i = before as number;
      max[i] = Math.min(max[i]!, after[axis] - by);
    } else if (typeof before !== 'number') min[after] = Math.max(min[after]!, before[axis] + by);
    else behind[before]![after] = Math.max(behind[before]![after]!, by);
  }
  for (const k of all)
    for (const i of all)
      for (const j of all)
        behind[i]![j] = Math.max(behind[i]![j]!, behind[i]![k]! + behind[k]![j]!);
  if (all.some((i) => behind[i]![i]! > 0)) return null; // the rules go round in a circle

  /** How far the boxes before `i` push it, and how far the ones after it hold it back. */
  const pushed = (i: number, from: readonly number[]): number =>
    Math.max(...all.map((j) => from[j]! + behind[j]![i]!));
  const held = (i: number, from: readonly number[]): number =>
    Math.min(...all.map((j) => from[j]! - behind[i]![j]!));
  const wish = boxes.map((b) => b.at[axis]);
  const result: number[] = [];
  for (const i of all) {
    const [low, high] = [pushed(i, min), held(i, max)];
    if (low > high) return null;
    // Halfway between the two, nobody moves further than the row needs. All three numbers
    // keep the distances between the boxes, so the middle one of them does too.
    const middle = Math.round((pushed(i, wish) + held(i, wish)) / 2);
    result.push(Math.max(low, Math.min(high, middle)));
  }
  return result;
}

/** Every set of rules that would get a pair apart and that its limits allow. */
function choices({ box, other, ways }: Pair, boxes: readonly Box[]): readonly Rule[][] {
  const limits = (side: number | Spot): Pick<Box, 'min' | 'max'> =>
    typeof side === 'number' ? boxes[side]! : { min: side, max: side };
  const orders = (axis: Axis, by: number): Rule[] =>
    [
      { axis, before: box, after: other, by },
      { axis, before: other, after: box, by },
    ].filter((r) => limits(r.after).max[axis] - limits(r.before).min[axis] >= by);
  return ways.flatMap((way) =>
    AXES.reduce<Rule[][]>(
      (sets, axis) => {
        const by = way[axis];
        if (by === undefined) return sets;
        return sets.flatMap((set) => orders(axis, by).map((rule) => [...set, rule]));
      },
      [[]],
    ),
  );
}

const isApart = (a: Spot, b: Spot, way: Way): boolean =>
  AXES.every((axis) => Math.abs(a[axis] - b[axis]) >= (way[axis] ?? 0));

/** The middle of every box, or null if there is no way to keep all pairs apart. */
export function arrange(
  boxes: readonly Box[],
  pairs: readonly Pair[],
  rules: readonly Rule[] = [],
): readonly Spot[] | null {
  const xs = line(boxes, rules, 'x');
  const ys = xs && line(boxes, rules, 'y');
  if (!ys) return null;
  const spots = xs.map((x, i): Spot => ({ x, y: ys[i]! }));
  const close = pairs.find(({ box, other, ways }) => {
    const b = typeof other === 'number' ? spots[other]! : other;
    return !ways.some((way) => isApart(spots[box]!, b, way));
  });
  if (!close) return spots;

  const moved = (to: readonly Spot[]): number =>
    to.reduce((sum, p, i) => {
      const { at } = boxes[i]!;
      return sum + Math.abs(p.x - at.x) + Math.abs(p.y - at.y);
    }, 0);
  let best: readonly Spot[] | null = null;
  for (const more of choices(close, boxes)) {
    const found = arrange(boxes, pairs, [...rules, ...more]);
    if (found && (!best || moved(found) < moved(best))) best = found;
  }
  return best;
}
