import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { computeViewport, NO_INSETS } from '../boot/viewport';
import { CARD_W } from './kit/card';
import { measurePixelText } from './text';
import { LABELS, MORNING_TITLE_CAP, morningSlots } from './MorningTray';

// 360x740 and 430x932 are the tall phones from the review; the rest exercise
// the whole supported phone range including landscape.
const PHONES: readonly (readonly [number, number, number])[] = [
  [360, 740, 3],
  [390, 844, 3],
  [430, 932, 3],
  [360, 640, 3],
  [320, 480, 3],
  [320, 568, 2],
  [844, 390, 3],
];

describe('morning copy', () => {
  it.each(PHONES)('keeps every card title inside its card at %ix%i', (w, h, dpr) => {
    const vp = computeViewport(w, h, dpr, NO_INSETS);
    for (const slot of morningSlots(vp)) {
      for (const { title, body } of Object.values(LABELS)) {
        const titleW = measurePixelText(title, MORNING_TITLE_CAP).w;
        const bodyW = measurePixelText(body, 7).w;
        expect(titleW, `${title} at ${w}x${h}`).toBeLessThanOrEqual(CARD_W - 16);
        expect(bodyW, `${body} at ${w}x${h}`).toBeLessThanOrEqual(CARD_W - 16);
        expect(slot.x + 8 + titleW, `${title} at ${w}x${h}`).toBeLessThanOrEqual(vp.uiW);
        expect(slot.x + 8 + bodyW, `${body} at ${w}x${h}`).toBeLessThanOrEqual(vp.uiW);
      }
    }
  });
});
