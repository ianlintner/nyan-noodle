/** A card re-dealt for a new day must show the new special, not the old one. */
import type Phaser from 'phaser';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));

import { installAuditHook } from '../audit';
import { createCard } from './card';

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
