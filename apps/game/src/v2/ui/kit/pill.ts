/** G1.5 interactive HUD pill (72x30). Distinct from the non-interactive HUD statusPill. */
import type Phaser from 'phaser';
import { registerTarget, setTargetBounds, setTargetVisible, unregisterTarget } from '../hit';
import { setTextVisible } from '../audit';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText, setPixelTextPosition } from '../text';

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
  setPosition(x: number, y: number): void;
  destroy(): void;
} {
  const { id = 'kit.a.pill', x, y, label, zone = 'hud', group = 'kit.a' } = options;
  const wordCount = (value: string): number => value.split(/\s+/).filter(Boolean).length;
  const container = scene.add.container(x, y);
  const bg = makeSlice(scene, SLICE_SKINS.pill_hud, PILL_W, PILL_H);
  container.add(bg);
  registerTarget(scene, bg, {
    id,
    group,
    zone,
    uiW: PILL_W,
    uiH: PILL_H,
    words: wordCount(label),
    uiX: x,
    uiY: y,
  });
  const labelId = `${id}.label`;
  let px = x;
  let py = y;
  const makeLabel = (value: string) =>
    createPixelText(scene, {
      id: labelId,
      x: px + 8,
      y: py + 10,
      text: value,
      role: 'body',
      color: 'ink',
      parentRect: { x: px, y: py, w: PILL_W, h: PILL_H },
    });
  let text = makeLabel(label);
  let visible = true;
  return {
    container,
    hitTarget: bg,
    setLabel: (t: string) => {
      destroyPixelText(labelId, text);
      text = makeLabel(t);
      // registerTarget resets the audit entry to visible; keep both the new
      // label and the registry in sync with the handle's visibility.
      registerTarget(scene, bg, {
        id,
        group,
        zone,
        uiW: PILL_W,
        uiH: PILL_H,
        words: wordCount(t),
        uiX: px,
        uiY: py,
      });
      text.setVisible(visible);
      setTextVisible(labelId, visible);
      setTargetVisible(id, visible);
    },
    setVisible: (v: boolean) => {
      visible = v;
      container.setVisible(v);
      text.setVisible(v);
      setTextVisible(labelId, v);
      setTargetVisible(id, v);
    },
    setPosition: (nx: number, ny: number) => {
      px = nx;
      py = ny;
      container.setPosition(nx, ny);
      setTargetBounds(id, { x: nx, y: ny, w: PILL_W, h: PILL_H });
      setPixelTextPosition(
        text,
        labelId,
        nx + 8,
        ny + 10,
        { x: nx, y: ny, w: PILL_W, h: PILL_H },
        text.text,
        7,
      );
    },
    destroy: () => {
      unregisterTarget(id);
      destroyPixelText(`${id}.label`, text);
      container.destroy();
    },
  };
}
