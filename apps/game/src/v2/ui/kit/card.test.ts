/** A card re-dealt for a new day must show the new special, not the old one. */
import type Phaser from 'phaser';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));

import { installAuditHook } from '../audit';
import { createCard, cardTextMaxWidth } from './card';

beforeAll(() => installAuditHook(() => true));

const obj = () => {
  const o: Record<string, unknown> = {
    setSize: vi.fn(() => o),
    setDisplaySize: vi.fn(() => o),
    setOrigin: vi.fn(() => o),
    setPosition: vi.fn(() => o),
    setText: vi.fn(() => o),
    setVisible: vi.fn(() => o),
    setTint: vi.fn(() => o),
    setScale: vi.fn(() => o),
    destroy: vi.fn(),
    add: vi.fn(),
  };
  return o;
};
const scene = {
  add: {
    container: () => obj(),
    nineslice: vi.fn(() => obj()),
    bitmapText: () => obj(),
  },
} as unknown as Phaser.Scene;

describe('card copy', () => {
  it('resizes the nine-slice centre without scaling the borders', () => {
    const card = createCard(scene, {
      id: 'resize',
      x: 0,
      y: 0,
      title: 'Chashu',
      body: 'Extra pork',
    });
    const bg = vi.mocked(scene.add.nineslice).mock.results.at(-1)!.value;
    card.setBounds({ x: 4, y: 8, w: 72, h: 88 });
    expect(bg.setSize).toHaveBeenCalledWith(72, 88);
    expect(bg.setDisplaySize).not.toHaveBeenCalled();
    card.destroy();
  });
  it('keeps Cozy broth ink 2px clear of the teal rule without shrinking cap height', () => {
    // 74px is the 320px-phone card width: pad 6, rule at w-9, so the
    // fitted width ends at w-11 (cardTextMaxWidth).
    expect(cardTextMaxWidth(74)).toBe(57);
    expect(74 - 6 - cardTextMaxWidth(74)).toBe(11);
    const card = createCard(scene, {
      id: 'morning.card.0',
      x: 0,
      y: 0,
      w: 74,
      h: 88,
      title: 'Cozy broth',
      body: 'Warm bowls',
      titleCapHeight: 7,
    });
    const snapshot = (
      globalThis as unknown as {
        __nyanUi: {
          snapshot: () => {
            texts: Array<{ id: string; capHeightUi: number; cssRect: { w: number } }>;
          };
        };
      }
    ).__nyanUi.snapshot();
    const title = snapshot.texts.find((t) => t.id === 'morning.card.0.title')!;
    expect(title.cssRect.w).toBe(57);
    expect(title.capHeightUi).toBe(7);
    card.destroy();
  });
  it('replaces title and body when the morning choices are re-dealt', () => {
    const card = createCard(scene, {
      id: 'morning.card.0',
      x: 10,
      y: 20,
      title: 'Chashu',
      body: 'Extra pork',
    });
    card.setCopy('Cozy broth', 'Warm bowls');
    const snapshot = (
      globalThis as unknown as {
        __nyanUi: { snapshot: () => { texts: { id: string; text: string }[] } };
      }
    ).__nyanUi.snapshot();
    expect(snapshot.texts.find((t) => t.id === 'morning.card.0.title')?.text).toBe('Cozy broth');
    expect(snapshot.texts.find((t) => t.id === 'morning.card.0.body')?.text).toBe('Warm bowls');
    card.destroy();
  });
});
