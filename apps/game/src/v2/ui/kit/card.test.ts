/** A card re-dealt for a new day must show the new special, not the old one. */
import type Phaser from 'phaser';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));

import { installAuditHook } from '../audit';
import { createCard } from './card';

beforeAll(() => installAuditHook(() => true));

const obj = () => {
  const o: Record<string, unknown> = {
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
    nineslice: () => obj(),
    bitmapText: () => obj(),
  },
} as unknown as Phaser.Scene;

describe('card copy', () => {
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
