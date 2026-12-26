/** G1.5 non-interactive progress arc (32x32). Pure clamp for unit tests. */
import type Phaser from 'phaser';
import { hexToNumber } from '../../../theme/palette';
import { PALETTE_V2 } from '../../../theme/paletteV2';

export type ProgressArcOptions = {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly progress?: number;
  /** Diameter of the ring box in UI px (default ARC_W). */
  readonly size?: number;
  /** Stroke centre radius in UI px (default ARC_W / 2 - 4). */
  readonly radius?: number;
};
export const ARC_W = 32;
export const ARC_H = 32;
/** Ring stroke width in UI px; the 3 px band is drawn centred on `radius`. */
export const ARC_STROKE = 3;

export const clampProgress = (p: number): number =>
  Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;

/** Outer radius of the drawn stroke for a given ring radius. */
export const arcOuterRadius = (radius: number): number => radius + ARC_STROKE / 2;

/**
 * Largest centre-line radius whose 3 px stroke still fits inside a `size` box.
 * Keeps the day ring inside its 32x28 pill: for a 22 px box r = 8.5, so the
 * stroke spans 8..27.5 from the pill top (pill is 4..32) and never touches it.
 */
export const arcFitRadius = (size: number): number => size / 2 - ARC_STROKE / 2 - 1;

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
  const size = options.size ?? ARC_W;
  const radius = options.radius ?? arcFitRadius(size);
  const half = size / 2;
  const container = scene.add.container(x, y);
  const gfx = scene.add.graphics();
  container.add(gfx);
  const redraw = (value: number): void => {
    gfx.clear();
    // Keep the stroke inside the ring box: the band is centred on `radius`,
    // so outer edge = radius + 1.5 and inner edge = radius - 1.5.
    gfx.lineStyle(ARC_STROKE, hexToNumber(PALETTE_V2.woodUmber), 1);
    gfx.strokeCircle(half, half, radius);
    gfx.lineStyle(ARC_STROKE, hexToNumber(PALETTE_V2.brothGold), 1);
    // F4: the ring itself is the meter; no separate bar.
    if (value > 0) {
      gfx.beginPath();
      gfx.arc(half, half, radius, -Math.PI / 2, -Math.PI / 2 + value * Math.PI * 2, false);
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
