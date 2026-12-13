import Phaser from 'phaser';
import type { ViewportModel } from '../boot/viewport';

/**
 * G1.2 overlay camera: starts above WorldScene, covers the whole canvas with
 * no scroll and the UI zoom. G1.3 adds layout(vp) here.
 */
export class UiScene extends Phaser.Scene {
  constructor() {
    super('ui');
  }

  create(): void {
    const vp = this.registry.get('v2Viewport') as ViewportModel | undefined;
    if (!vp) return;
    this.onViewportChange(vp);
  }

  onViewportChange(vp: ViewportModel): void {
    this.cameras.main.setOrigin(0, 0).setScroll(0, 0).setZoom(vp.uiZoom);
  }
}
