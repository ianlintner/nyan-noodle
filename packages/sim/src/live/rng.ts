/** Pure integer mulberry32 step; no float division, matching classic rng.ts core. */
export function nextU32(seed: number): [number, number] {
  const state = (seed + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [(t ^ (t >>> 14)) >>> 0, state];
}

/** Deterministic per-day seeds for the four independent live streams. */
export function seedStreams(seed: number, day: number): readonly [number, number, number, number] {
  return [0, 1, 2, 3].map(
    (idx) =>
      (Math.imul(seed, 0x9e3779b1) + Math.imul(day, 0x85ebca6b) + Math.imul(idx, 0xc2b2ae35)) >>> 0,
  ) as unknown as readonly [number, number, number, number];
}

/** Symmetric +/- pct jitter around `base`, as an exact integer number of ticks. */
export function jitterOffset(u32: number, base: number, pct: number): number {
  const magnitude = Math.floor((base * pct) / 100);
  return magnitude === 0 ? 0 : (u32 % (2 * magnitude + 1)) - magnitude;
}
