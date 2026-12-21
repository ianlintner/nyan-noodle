/** G3.5 review hardening: pure FTUE latch, word-count and placement proofs. */
import { describe, expect, it } from 'vitest';
import { computeViewport, type Rect } from '../boot/viewport';
import { FTUE_DONE, FTUE_STAGES, ftuePromptX, nextFtueStep, type FtueStep } from './FtueGuide';

// Keep the compile-time step union honest if new stages are added.
const ALL_STEPS: readonly FtueStep[] = [0, 1, 2, 3, 4, 5];

const event = (type: string, value?: string, tick = 1) => ({ type, value, tick });

const FULL: readonly ReturnType<typeof event>[] = [
  event('step', 'ladle'),
  event('step', 'noodles'),
  event('step', 'topping'),
  event('tip'),
];

describe('nextFtueStep', () => {
  it('advances exactly one stage per matching gesture and never regresses', () => {
    expect(ALL_STEPS.length).toBe(FTUE_DONE + 1);
    expect(nextFtueStep(0, [event('step', 'noodles')])).toBe(0);
    expect(nextFtueStep(0, FULL)).toBe(4);
    expect(nextFtueStep(4, [], [3])).toBe(FTUE_DONE);
    expect(nextFtueStep(FTUE_DONE, FULL, [3])).toBe(FTUE_DONE);
    expect(nextFtueStep(2, [event('served'), event('yawn')])).toBe(2);
  });

  it('does not accept a served-reward heart as a user pet', () => {
    // counter.ts:186-187 pushes served + heart in the same tick.
    expect(nextFtueStep(4, [event('served', undefined, 80), event('heart', undefined, 80)])).toBe(
      4,
    );
    expect(nextFtueStep(4, [event('heart', undefined, 80)])).toBe(4);
  });

  it('does not accept a sim/autopilot bare heart as a user pet', () => {
    // flow.ts applyPet emits the same bare heart; only an accepted user pet
    // marker (enqueueUser -> result.executed) may complete the final latch.
    const bareHeart = [event('heart', undefined, 12), event('flow', undefined, 12)];
    expect(nextFtueStep(4, bareHeart)).toBe(4);
    expect(nextFtueStep(4, bareHeart, [12])).toBe(FTUE_DONE);
  });

  it('can consume the tip and an accepted user pet in the same notice', () => {
    expect(nextFtueStep(3, [event('tip'), event('heart')], [7])).toBe(FTUE_DONE);
  });

  it('keeps every prompt within the 12-word copy budget', () => {
    for (const stage of FTUE_STAGES)
      expect(stage.prompt.trim().split(/\s+/).length).toBeLessThanOrEqual(12);
  });
});

const VIEWPORTS: readonly { label: string; w: number; h: number; dpr: number }[] = [
  { label: 'phone-portrait', w: 390, h: 844, dpr: 3 },
  { label: 'phone-android', w: 360, h: 640, dpr: 3 },
  { label: 'phone-landscape', w: 844, h: 390, dpr: 3 },
  { label: 'tablet-portrait', w: 820, h: 1180, dpr: 2 },
  { label: 'desktop-1366', w: 1366, h: 768, dpr: 1 },
  { label: 'desktop-1920', w: 1920, h: 1080, dpr: 1 },
  { label: 'desktop-2560', w: 2560, h: 1440, dpr: 1 },
];

describe('ftuePromptX', () => {
  it('keeps the prompt inside the viewport-derived frame on every reference viewport', () => {
    for (const v of VIEWPORTS) {
      const vp = computeViewport(v.w, v.h, v.dpr, { left: 0, right: 0, top: 0, bottom: 0 }, {});
      const boxW = 120;
      const targets: Rect[] = [
        { x: 0, y: 100, w: 30, h: 30 },
        { x: vp.uiW - 30, y: 100, w: 30, h: 30 },
        { x: vp.uiW / 2, y: 100, w: 30, h: 30 },
      ];
      for (const rect of targets) {
        const x = ftuePromptX(rect, boxW, vp.uiW);
        expect(x, v.label).toBeGreaterThanOrEqual(4);
        expect(x + boxW, v.label).toBeLessThanOrEqual(vp.uiW);
      }
      const centred = ftuePromptX({ x: vp.uiW / 2, y: 0, w: 30, h: 30 }, boxW, vp.uiW);
      expect(Math.abs(centred + boxW / 2 - (vp.uiW / 2 + 15))).toBeLessThanOrEqual(1);
    }
  });
});
