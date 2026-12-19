/**
 * G1.6 counter tray: 200x64 backdrop with two 32x32 tool slots at local
 * (64, 16) and (104, 16) — an 8 UI px gap. Slots have no onClick: the gallery
 * binds attachHold and attachDrag to their hit targets.
 */
import type Phaser from 'phaser';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createToolButton, type BaseButtonHandle } from './buttons';

export const TRAY_W = 200;
export const TRAY_H = 64;

export type TrayHandle = {
  container: Phaser.GameObjects.Container;
  slots: readonly [BaseButtonHandle, BaseButtonHandle];
  setVisible(v: boolean): void;
  destroy(): void;
};

/** Pure 8 UI px slot spacing. */
export const TRAY_SLOT_X = [64, 104] as const;

export function createTray(scene: Phaser.Scene, options: { x: number; y: number }): TrayHandle {
  const { x, y } = options;
  const container = scene.add.container(x, y);
  container.add(makeSlice(scene, SLICE_SKINS.tray_wood, TRAY_W, TRAY_H));
  const slots = [0, 1].map((i) =>
    createToolButton(scene, {
      id: `kit.b.tray.${i}`,
      x: x + TRAY_SLOT_X[i]!,
      y: y + 16,
      zone: 'counter',
      group: 'kit.tray',
    }),
  ) as unknown as readonly [BaseButtonHandle, BaseButtonHandle];
  return {
    container,
    slots,
    setVisible: (v: boolean) => {
      container.setVisible(v);
      for (const slot of slots) slot.setVisible(v);
    },
    destroy: () => {
      for (const slot of slots) slot.destroy();
      container.destroy();
    },
  };
}
