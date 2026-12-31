import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { computeViewport, NO_INSETS } from '../boot/viewport';
import { cardBodyText, cardPadX } from './kit/card';
import { measurePixelText } from './text';
import { LABELS, morningSlots, morningTitleCap } from './MorningTray';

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
  for (const largeUi of [false, true]) {
    it.each(PHONES)(
      `keeps every card frame and title inside its card at %ix%i${largeUi ? ' (large UI)' : ''}`,
      (w: number, h: number, dpr: number) => {
        const vp = computeViewport(w, h, dpr, NO_INSETS, { largeUi });
        for (const slot of morningSlots(vp)) {
          expect(slot.x, `left at ${w}x${h}`).toBeGreaterThanOrEqual(0);
          expect(slot.x + slot.w, `right at ${w}x${h}`).toBeLessThanOrEqual(vp.uiW);
          const pad = cardPadX(slot.w);
          const cap = morningTitleCap(slot.w);
          for (const { title, body } of Object.values(LABELS)) {
            const titleW = measurePixelText(title, cap).w;
            const wrappedBody = cardBodyText(body, slot.w);
            const bodyBox = measurePixelText(wrappedBody, 7);
            expect(wrappedBody.replace(/\n/g, ' ')).toBe(body);
            expect(titleW, `${title} at ${w}x${h}`).toBeLessThanOrEqual(slot.w - pad * 2);
            expect(bodyBox.w, `${body} at ${w}x${h}`).toBeLessThanOrEqual(slot.w - pad * 2);
            expect(38 + bodyBox.h, `${body} vertical at ${w}x${h}`).toBeLessThan(70);
            expect(slot.x + pad + titleW, `${title} at ${w}x${h}`).toBeLessThanOrEqual(vp.uiW);
            expect(slot.x + pad + bodyBox.w, `${body} at ${w}x${h}`).toBeLessThanOrEqual(vp.uiW);
          }
        }
      },
    );
  }
});
