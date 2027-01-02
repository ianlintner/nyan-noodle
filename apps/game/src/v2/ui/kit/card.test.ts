/** A card re-dealt for a new day must show the new special, not the old one. */
import type Phaser from 'phaser';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));

import { installAuditHook } from '../audit';
import { createCard, cardTagY, cardTextMaxWidth, cardTextOffsets } from './card';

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
    bitmapText: vi.fn(() => obj()),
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
    // The drawn label itself is squeezed horizontally (57/59), not just the
    // audit box: if fitLine stopped scaling, this fails.
    const labels = vi.mocked(scene.add.bitmapText).mock.results;
    expect(labels.at(-2)!.value.setScale).toHaveBeenCalledWith(57 / 59, 1);
    // The body label is squeezed the same way (59px natural width, 57px cap),
    // not just the title: if fitLine stopped scaling, this fails too.
    expect(labels.at(-1)!.value.setScale).toHaveBeenCalledWith(57 / 59, 1);
    card.destroy();
  });
  it('packs short cards so title, body and tag all clear the bottom rule', () => {
    expect(cardTextOffsets(50)).toEqual({ title: 6, body: 17 });
    expect(cardTextOffsets(120)).toEqual({ title: 8, body: 38 });
    // Tag line (11px) ends by h-11: 2px inside the h-9 rule, for every
    // allowed height down to the 48px minimum, with no overlap above it.
    for (const h of [48, 49, 50, 86, 120]) {
      expect(cardTagY(h) + 11).toBeLessThanOrEqual(h - 11);
      const { title, body } = cardTextOffsets(h);
      expect(body).toBeGreaterThanOrEqual(title + 11);
      expect(cardTagY(h)).toBeGreaterThanOrEqual(body + 11);
    }
    expect(cardTextOffsets(48)).toEqual({ title: 4, body: 15 });
    // 96px cards use cap 9 (14px title line): short cards must back the
    // title up by the full title height, not the 11px body height.
    expect(cardTextOffsets(48, 9)).toEqual({ title: 1, body: 15 });
    expect(cardTextOffsets(50, 9)).toEqual({ title: 3, body: 17 });
    for (let h = 48; h <= 120; h++) {
      for (const cap of [7, 9]) {
        const titleH = Math.max(11, Math.round((11 * cap) / 7));
        const { title, body } = cardTextOffsets(h, cap);
        expect(title, `h=${h} cap=${cap}`).toBeGreaterThanOrEqual(0);
        expect(body, `h=${h} cap=${cap}`).toBeGreaterThanOrEqual(title + titleH);
        expect(cardTagY(h), `h=${h} cap=${cap}`).toBeGreaterThanOrEqual(body + 11);
        expect(cardTagY(h) + 11, `h=${h} cap=${cap}`).toBeLessThanOrEqual(h - 11);
        // A two-line wrapped body must not overlap the tag (or the title):
        // it backs the body up by another 11px instead.
        const two = cardTextOffsets(h, cap, 2);
        expect(two.body + 22, `h=${h} cap=${cap} 2-line body`).toBeLessThanOrEqual(cardTagY(h));
        expect(two.title + titleH, `h=${h} cap=${cap} 2-line title`).toBeLessThanOrEqual(two.body);
        // Title stays on-card only where title + 2 body lines + tag fit
        // above the rule (h >= titleH + 33); below that no unshrunk layout fits.
        if (cardTagY(h) >= titleH + 22)
          expect(two.title, `h=${h} cap=${cap} 2-line`).toBeGreaterThanOrEqual(0);
      }
    }
    // The reported near-square regression: 73x66 card, body wraps to two
    // lines (33..55) and must stay clear of the tag instead of colliding.
    expect(cardTextOffsets(66, 7, 2)).toEqual({ title: 11, body: 22 });
    expect(cardTagY(48)).toBe(26);
    expect(cardTagY(48) + 11).toBe(48 - 11);
    expect(cardTagY(50)).toBe(28);
    expect(cardTagY(50) + 11).toBe(50 - 11);
    expect(cardTagY(86)).toBe(64);
    expect(cardTagY(120)).toBe(70);
    const card = createCard(scene, {
      id: 'morning.card.1',
      x: 0,
      y: 0,
      w: 74,
      h: 50,
      title: 'Cozy broth',
      body: 'Warm bowls',
      titleCapHeight: 7,
    });
    const snapshot = (
      globalThis as unknown as {
        __nyanUi: {
          snapshot: () => { texts: Array<{ id: string; cssRect: { y: number; h: number } }> };
        };
      }
    ).__nyanUi.snapshot();
    expect(snapshot.texts.find((t) => t.id === 'morning.card.1.title')!.cssRect.y).toBe(6);
    expect(snapshot.texts.find((t) => t.id === 'morning.card.1.body')!.cssRect.y).toBe(17);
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
