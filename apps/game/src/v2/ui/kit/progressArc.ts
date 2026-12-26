/** G1.5 non-interactive progress arc (32x32). Pure clamp for unit tests. */
import type Phaser from 'phaser';
import { hexToNumber } from '../../../theme/palette';
import { PALETTE_V2 } from '../../../theme/paletteV2';

export type ProgressArcOptions = { id: string; x: number; y: number; progress?: number };
export const ARC_W = 32;
export const ARC_H = 32;

export const clampProgress = (p: number): number =>
  Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;

export function createProgressArc(
  scene: Phaser.Scene,
  options: ProgressArcOptions,
): {
  container: Phaser.GameObjects.Container;
  setProgress(p: number): void;
  setVisible(v: boolean): void;
  setPosition(x: number, y: number): void;
  destroy(): void;
} {
  const { x, y, progress = 0 } = options;
  const container = scene.add.container(x, y);
  const gfx = scene.add.graphics();
  container.add(gfx);
  const redraw = (value: number): void => {
    gfx.clear();
    // Keep the 3px stroke inside the 32x32 pill: centre 16,16, radius 12
    // leaves a 2.5px inset on every side.
    gfx.lineStyle(3, hexToNumber(PALETTE_V2.woodUmber), 1);
    gfx.strokeCircle(16, 16, 12);
    gfx.lineStyle(3, hexToNumber(PALETTE_V2.brothGold), 1);
    // F4: the ring itself is the meter; no separate bar.
    if (value > 0) {
      gfx.beginPath();
      gfx.arc(16, 16, 12, -Math.PI / 2, -Math.PI / 2 + value * Math.PI * 2, false);
      gfx.strokePath();
    }
  };
  const setProgress = (p: number): void => redraw(clampProgress(p));
  setProgress(progress);
  return {
    container,
    setProgress,
    setVisible: (v: boolean) => container.setVisible(v),
    setPosition: (nx: number, ny: number) => container.setPosition(nx, ny),
    destroy: () => container.destroy(),
  };
}
