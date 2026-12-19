/** NN-A1.4: makeSlice picks the packed atlas frame when it exists, else the
 * G1.5 canvas placeholder. No runtime Phaser import — scene mocks only. */
import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { makeSlice, SLICE_SKINS } from './nineSlice';

type NinesliceArgs = [
  number,
  number,
  string,
  string | undefined,
  number,
  number,
  number,
  number,
  number,
  number,
];

function scene(frames?: string[]) {
  const nineslice = vi.fn(() => ({ setOrigin: vi.fn() }));
  const exists = vi.fn((key: string) => frames !== undefined && key === 'ui-food-0');
  const has = vi.fn((frame: string) => !!frames?.includes(frame));
  const s = {
    add: { nineslice },
    textures: frames === null ? undefined : { exists, get: () => ({ has }) },
  } as unknown as Phaser.Scene;
  return { s, nineslice: nineslice as unknown as { mock: { calls: NinesliceArgs[] } } };
}

describe('NN-A1.4 nine-slice atlas backing', () => {
  it('declares the ten merged skins verbatim', () => {
    expect(Object.values(SLICE_SKINS).map((s) => s.key)).toEqual([
      'ui/btn_hero',
      'ui/btn_cream',
      'ui/pill_hud',
      'ui/card_parchment',
      'ui/toast_lantern',
      'ui/bubble_cream',
      'ui/sheet_oak',
      'ui/tray_wood',
      'ui/modal_frame',
      'ui/tab_bookmark',
    ]);
    expect(SLICE_SKINS.pill_hud).toMatchObject({ w: 24, h: 16, left: 8, top: 8 });
    expect(SLICE_SKINS.card_parchment).toMatchObject({ w: 32, h: 32, right: 10, bottom: 10 });
  });

  it('uses the atlas texture and frame when the frame is packed', () => {
    const { s, nineslice } = scene(['ui/btn_hero']);
    makeSlice(s, SLICE_SKINS.btn_hero, 140, 36);
    expect(nineslice.mock.calls[0]!).toEqual([
      0,
      0,
      'ui-food-0',
      'ui/btn_hero',
      140,
      36,
      8,
      8,
      8,
      8,
    ]);
  });

  it('falls back to the placeholder texture when the frame is absent', () => {
    const { s, nineslice } = scene(['ui/other']);
    makeSlice(s, SLICE_SKINS.btn_hero, 120, 30);
    expect(nineslice.mock.calls[0]!.slice(2, 4)).toEqual(['ui/btn_hero', undefined]);
  });

  it('falls back when the atlas is not loaded or the scene has no textures', () => {
    for (const frames of [undefined, null]) {
      const { s, nineslice } = scene(frames ?? undefined);
      if (frames === null) (s as { textures?: unknown }).textures = undefined;
      makeSlice(s, SLICE_SKINS.pill_hud, 72, 30);
      expect(nineslice.mock.calls[0]!.slice(2, 4)).toEqual(['ui/pill_hud', undefined]);
    }
  });
});
