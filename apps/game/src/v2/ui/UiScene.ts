import Phaser from 'phaser';
import { PALETTE_V2 } from '../../theme/paletteV2';
import type { ViewportModel } from '../boot/viewport';

/**
 * G1.2 overlay camera: starts above WorldScene, covers the whole canvas with
 * no scroll and the UI zoom. The counter placeholder lives here because the
 * world camera is clipped to vp.stage. G1.3 adds layout(vp) here.
 */
export class UiScene extends Phaser.Scene {
  private counter?: Phaser.GameObjects.Rectangle;

  constructor() {
    super('ui');
  }

  create(): void {
    const vp = this.registry.get('v2Viewport') as ViewportModel | undefined;
    if (!vp) return;
    this.onViewportChange(vp);
  }

  onViewportChange(vp: ViewportModel): void {
    this.cameras.main
      .setViewport(0, 0, vp.devW, vp.devH)
      .setOrigin(0, 0)
      .setScroll(0, 0)
      .setZoom(vp.uiZoom);
    this.counter?.destroy();
    this.counter = this.add
      .rectangle(
        vp.counter.x / vp.uiZoom,
        vp.counter.y / vp.uiZoom,
        vp.counter.w / vp.uiZoom,
        vp.counter.h / vp.uiZoom,
        Number.parseInt(PALETTE_V2.woodUmber.slice(1), 16),
      )
      .setOrigin(0);
  }
}
