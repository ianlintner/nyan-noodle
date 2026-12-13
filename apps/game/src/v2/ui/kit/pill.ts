/** G1.5 interactive HUD pill (72x30). Distinct from the non-interactive HUD statusPill. */
import type Phaser from 'phaser';
import { registerTarget, setTargetVisible, unregisterTarget } from '../hit';
import { setTextVisible } from '../audit';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText } from '../text';

export type IconPillOptions = {
  id?: string;
  x: number;
  y: number;
  label: string;
  iconKey?: string;
  zone?: 'hud' | 'counter' | 'sheet' | 'world';
  group?: string;
};

export const PILL_W = 72;
export const PILL_H = 30;

export function createIconPill(
  scene: Phaser.Scene,
  options: IconPillOptions,
): {
  container: Phaser.GameObjects.Container;
  hitTarget: Phaser.GameObjects.NineSlice;
  setLabel(t: string): void;
  setVisible(v: boolean): void;
  destroy(): void;
} {
  const { id = 'kit.a.pill', x, y, label, zone = 'hud', group = 'kit.a' } = options;
  const container = scene.add.container(x, y);
  const bg = makeSlice(scene, SLICE_SKINS.pill_hud, PILL_W, PILL_H);
  container.add(bg);
  registerTarget(scene, bg, {
    id,
    group,
    zone,
    uiW: PILL_W,
    uiH: PILL_H,
    words: label.split(/\s+/).filter(Boolean).length,
    uiX: x,
    uiY: y,
  });
  let text = createPixelText(scene, {
    id: `${id}.label`,
    x: x + 8,
    y: y + 10,
    text: label,
    role: 'body',
    color: 'ink',
    parentRect: { x, y, w: PILL_W, h: PILL_H },
  });
  return {
    container,
    hitTarget: bg,
    setLabel: (t: string) => {
      destroyPixelText(`${id}.label`, text);
      text = createPixelText(scene, {
        id: `${id}.label`,
        x: x + 8,
        y: y + 10,
        text: t,
        role: 'body',
        color: 'ink',
        parentRect: { x, y, w: PILL_W, h: PILL_H },
      });
    },
    setVisible: (v: boolean) => {
      container.setVisible(v);
      text.setVisible(v);
      setTextVisible(`${id}.label`, v);
      setTargetVisible(id, v);
    },
    destroy: () => {
      unregisterTarget(id);
      destroyPixelText(`${id}.label`, text);
      container.destroy();
    },
  };
}
