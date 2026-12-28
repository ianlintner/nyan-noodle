/** The pointer must be present on the very first bubble, not only after a
 *  text change: an order that stays 'SHO' for a whole visit is the common case. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Rect } from '../boot/viewport';
import { BUBBLE_H, BUBBLE_W } from './kit/bubble';

const { createBubble, bubbleAt } = vi.hoisted(() => ({
  createBubble: vi.fn(),
  bubbleAt: vi.fn(),
}));

vi.mock('./kit/bubble', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  createBubble,
  bubbleAt,
}));

import { createOrderBubble } from './OrderBubble';

const STAGE: Rect = { x: 0, y: 0, w: 234, h: 140 };

function fakeScene() {
  return {
    registry: {
      get: (key: string) =>
        key === 'v2Viewport'
          ? { stage: { x: 0, y: 0, w: 1170, h: 700 }, uiZoom: 5, ...STAGE }
          : undefined,
    },
  } as never;
}

describe('createOrderBubble pointer', () => {
  beforeEach(() => {
    createBubble.mockReset();
    bubbleAt.mockReset();
    createBubble.mockImplementation(() => ({
      setVisible: vi.fn(),
      setPosition: vi.fn(),
      setTailAnchor: vi.fn(),
      destroy: vi.fn(),
    }));
    bubbleAt.mockReturnValue({ x: 20, y: 20 });
  });

  it('creates the first bubble with a pointer even when the code never changes', () => {
    const bubble = createOrderBubble(fakeScene(), 'order.bubble.0');
    bubble.sync({ x: 30, y: 60 }, 'SHO', true);
    expect(createBubble).toHaveBeenCalledTimes(1);
    expect(createBubble.mock.calls[0]![1]).toMatchObject({
      id: 'order.bubble.0',
      text: 'SHO',
      tail: true,
    });
    // The mocked placement uses the production bubble dimensions, so the
    // handle's reported rect matches what the real kit draws.
    expect(bubble.rect()).toEqual({ x: 20, y: 20, w: BUBBLE_W, h: BUBBLE_H });
  });

  it('keeps the pointer after an order-code rebuild', () => {
    const bubble = createOrderBubble(fakeScene(), 'order.bubble.0');
    bubble.sync({ x: 30, y: 60 }, 'SHO', true);
    bubble.sync({ x: 30, y: 60 }, '...', true);
    expect(createBubble).toHaveBeenCalledTimes(2);
    for (const [, options] of createBubble.mock.calls)
      expect(options).toMatchObject({ text: expect.any(String), tail: true });
  });
});
