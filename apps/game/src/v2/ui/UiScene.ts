import Phaser from 'phaser';
import { PALETTE_V2 } from '../../theme/paletteV2';
import { hexToNumber } from '../../theme/palette';
import type { Rect, ViewportModel } from '../boot/viewport';
import { layout, type SlotId } from './layout/table';
import { registerTarget, setTargetBounds } from './hit';
import { preloadV2Assets, V2_FONT_KEY } from '../boot/preload';
import { CAP_HEIGHT_UI, createPixelText, setPixelTextPosition } from './text';

/**
 * G1.2 overlay camera + G1.3 layout-driven UI. Five plain rectangle
 * placeholders stand in for the kit widgets that land in G1.4/G1.5.
 */
export class UiScene extends Phaser.Scene {
  private rects = new Map<SlotId, Phaser.GameObjects.Rectangle>();
  private statusText?: Phaser.GameObjects.BitmapText;

  constructor() {
    super('ui');
  }

  /** The font may already be cached if this scene is relaunched on rotation. */
  preload(): void {
    if (!this.cache.bitmapFont.exists(V2_FONT_KEY)) preloadV2Assets(this);
  }

  create(): void {
    const vp = this.registry.get('v2Viewport') as ViewportModel | undefined;
    if (!vp) return;
    const r = layout(vp);
    this.makeRect('hudTop', r.hudTop, PALETTE_V2.woodUmber, false);
    this.makeRect('counterDock', r.counterDock, PALETTE_V2.woodDark, false);
    this.makeRect('statusPill', r.statusPill, PALETTE_V2.cream, false);
    this.statusText = createPixelText(this, {
      id: 'hud.status',
      x: r.statusPill.x + 8,
      y: r.statusPill.y + 10,
      text: 'Cart',
      role: 'body',
      color: 'ink',
      parentRect: r.statusPill,
    });
    const gear = this.makeRect('gearBtn', r.gearBtn, PALETTE_V2.cream, true);
    const primary = this.makeRect('primaryBtn', r.primaryBtn, PALETTE_V2.brothGold, true);
    registerTarget(this, gear, {
      id: 'hud.gear',
      group: 'hud',
      zone: 'hud',
      uiW: 32,
      uiH: 32,
      words: 1,
    });
    gear.on('pointerdown', () => {});
    registerTarget(this, primary, {
      id: 'counter.primary',
      group: 'counter',
      zone: 'counter',
      uiW: 140,
      uiH: 36,
      words: 1,
    });
    primary.on('pointerdown', () => {});
    this.onViewportChange(vp);
  }

  private makeRect(
    id: SlotId,
    r: Rect,
    fill: string,
    interactive: boolean,
  ): Phaser.GameObjects.Rectangle {
    const rect = this.add.rectangle(r.x, r.y, r.w, r.h, hexToNumber(fill)).setOrigin(0, 0);
    if (interactive) rect.setInteractive({ useHandCursor: true });
    this.rects.set(id, rect);
    return rect;
  }

  onViewportChange(vp: ViewportModel): void {
    this.cameras.main
      .setViewport(0, 0, vp.devW, vp.devH)
      .setOrigin(0, 0)
      .setScroll(0, 0)
      .setZoom(vp.uiZoom);
    const r = layout(vp);
    for (const id of Object.keys(r) as SlotId[]) {
      this.rects.get(id)?.setPosition(r[id].x, r[id].y).setSize(r[id].w, r[id].h);
    }
    setTargetBounds('hud.gear', r.gearBtn);
    setTargetBounds('counter.primary', r.primaryBtn);
    if (this.statusText) {
      setPixelTextPosition(
        this.statusText,
        'hud.status',
        r.statusPill.x + 8,
        r.statusPill.y + 10,
        r.statusPill,
        'Cart',
        CAP_HEIGHT_UI,
      );
    }
  }
}
