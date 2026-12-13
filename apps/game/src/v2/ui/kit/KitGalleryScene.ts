/**
 * G1.5 standalone Kit A gallery. Only reachable at ?v2=1&scene=kit; live
 * gameplay still boots exactly WorldScene + UiScene (STYLEBOOK.md §12 E4).
 */
import Phaser from 'phaser';
import { PALETTE_V2 } from '../../../theme/paletteV2';
import type { ViewportModel } from '../../boot/viewport';
import { preloadV2Assets } from '../../boot/preload';
import { syncAuditViewport } from '../audit';
import { preloadSliceTextures } from './nineSlice';
import { createPrimaryButton, createToolButton, kitLayout, type KitLayout } from './buttons';
import { createIconPill } from './pill';
import { createCard } from './card';
import { createToast } from './toast';
import { createBubble } from './bubble';
import { createProgressArc } from './progressArc';

export class KitGalleryScene extends Phaser.Scene {
  private layout?: KitLayout;
  private backdrop?: Phaser.GameObjects.Rectangle;

  constructor() {
    super('kit');
  }

  preload(): void {
    preloadV2Assets(this);
    preloadSliceTextures(this);
  }

  create(): void {
    const hook = window as unknown as { __nyanV2?: { sceneStarts?: number } };
    hook.__nyanV2 = { ...hook.__nyanV2, sceneStarts: (hook.__nyanV2?.sceneStarts ?? 0) + 1 };
    const vp = this.registry.get('v2Viewport') as ViewportModel | undefined;
    if (!vp) return;
    this.backdrop = this.add
      .rectangle(0, 0, vp.uiW, vp.uiH, Number.parseInt(PALETTE_V2.nightDeep.slice(1), 16))
      .setOrigin(0, 0);
    // preloadV2Assets() is called in preload(); the font loads through Phaser's
    // preload pipeline before create(), so no queue-and-start fallback is needed here.
    const l = kitLayout(vp);
    this.layout = l;
    const primary = createPrimaryButton(this, {
      id: 'kit.a.primary',
      x: l.primary.x,
      y: l.primary.y,
    });
    createToolButton(this, { id: 'kit.a.tool', x: l.row.x, y: l.row.y });
    createIconPill(this, {
      id: 'kit.a.pill',
      x: l.row.x + 40,
      y: l.row.y,
      label: '50 hearts',
    });
    createBubble(this, { id: 'kit.a.bubble', x: l.row.x + 120, y: l.row.y, text: '!' });
    createProgressArc(this, { id: 'kit.a.arc', x: l.row.x + 164, y: l.row.y, progress: 0.5 });
    createCard(this, {
      id: 'kit.a.card',
      x: l.card.x,
      y: l.card.y,
      title: 'Kit A',
      body: 'A clean kit',
    });
    createToast(this, {
      id: 'kit.a.toast',
      x: l.toast.x,
      y: l.toast.y,
      body: 'Ready to serve',
    });
    this.onViewportChange(vp);
    (
      window as unknown as {
        __nyanKit?: { layout: () => KitLayout | undefined; motion: () => typeof primary.tokens };
      }
    ).__nyanKit = {
      layout: () => this.layout,
      motion: () => primary.tokens,
    };
  }

  onViewportChange(vp: ViewportModel): void {
    this.cameras.main
      .setViewport(0, 0, vp.devW, vp.devH)
      .setOrigin(0, 0)
      .setScroll(0, 0)
      .setZoom(vp.uiZoom);
    syncAuditViewport(vp);
    this.backdrop?.setSize(vp.uiW, vp.uiH);
  }
}
