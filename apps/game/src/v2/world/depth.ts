/** Stable depth bands for the Y-sorted v2 world layer. */
export const DEPTH = {
  SKY: -2000,
  ALLEY_FAR: -1900,
  ALLEY_MID: -1800,
  ALLEY_NEAR: -1700,
  FLOOR: -1000,
  WALL: -500,
  WORLD_MAX: 7999,
  BUBBLE: 9000,
} as const;

/** Maps a texel row to a clamped, integer sprite depth. */
export function yDepth(yTexel: number, bias = 0): number {
  return Math.max(0, Math.min(DEPTH.WORLD_MAX, Math.round(yTexel) + bias));
}
