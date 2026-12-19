/**
 * G1.5 motion tokens. Canonical timings come from STYLEBOOK.md §5 F3/F6;
 * they supersede the draft values in 02-ux-ui.md §7. No Phaser import.
 */
import type { V2Flags } from '../../boot/flag';

export const MOTION = {
  pressDownMs: 70,
  pressBackMs: 160,
  slideMs: 260,
  reducedFadeMs: 120,
} as const;

export type MotionToken = keyof typeof MOTION;

export type MotionTokens = {
  readonly pressDownMs: number;
  readonly pressBackMs: number;
  readonly slideMs: number;
  /** Ease used for the press-back overshoot; fades use Linear in reduced mode. */
  readonly pressEase: string;
  readonly fadeMs: number;
  readonly reduced: boolean;
};

/** Pure token swap. Reduced motion replaces slides/bounces with one fade. */
export function resolveMotionTokens(reduced: boolean): MotionTokens {
  return reduced
    ? {
        pressDownMs: MOTION.reducedFadeMs,
        pressBackMs: MOTION.reducedFadeMs,
        slideMs: MOTION.reducedFadeMs,
        pressEase: 'Linear',
        fadeMs: MOTION.reducedFadeMs,
        reduced: true,
      }
    : {
        pressDownMs: MOTION.pressDownMs,
        pressBackMs: MOTION.pressBackMs,
        slideMs: MOTION.slideMs,
        pressEase: 'Back.easeOut',
        fadeMs: 0,
        reduced: false,
      };
}

/** OS preference OR the v2 flag override (the flag only forces it ON). */
export function isReducedMotion(
  matches: (query: string) => { matches: boolean } | undefined,
  flag?: Pick<V2Flags, 'reducedMotion'>,
): boolean {
  return (
    Boolean(matches('(prefers-reduced-motion: reduce)')?.matches) || Boolean(flag?.reducedMotion)
  );
}

/** Read the live tokens from the browser + flag. Safe in jsdom stubs. */
export function motionTokensForScene(
  scene: { registry?: { get?: (key: string) => unknown } },
  matches?: (query: string) => { matches: boolean } | undefined,
): MotionTokens {
  const query = matches ?? ((q: string) => globalThis.matchMedia?.(q));
  const flag = scene.registry?.get?.('v2Flags') as Pick<V2Flags, 'reducedMotion'> | undefined;
  return resolveMotionTokens(isReducedMotion(query, flag));
}
