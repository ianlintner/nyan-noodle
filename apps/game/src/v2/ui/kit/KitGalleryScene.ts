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
import {
  createPrimaryButton,
  createToolButton,
  kitLayout,
  type BaseButtonHandle,
  type KitLayout,
} from './buttons';
import { createIconPill } from './pill';
import { createCard } from './card';
import { createToast } from './toast';
import { createBubble } from './bubble';
import { createProgressArc } from './progressArc';

type Movable = { setPosition(x: number, y: number): void };
type PillHandle = Movable & {
  setVisible(v: boolean): void;
  setLabel(t: string): void;
};

export class KitGalleryScene extends Phaser.Scene {
  private clicks = 0;
  private layout?: KitLayout;
  private backdrop?: Phaser.GameObjects.Rectangle;
  private widgets?: {
    primary: BaseButtonHandle;
    tool: Movable;
    pill: PillHandle;
    bubble: Movable;
    arc: Movable;
    card: Movable;
    toast: Movable;
  };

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
    // preloadV2Assets() runs in preload(); Phaser starts the queue before create().
    this.widgets = {
      primary: createPrimaryButton(this, {
        id: 'kit.a.primary',
        x: 0,
        y: 0,
        onClick: () => {
          this.clicks += 1;
        },
      }),
      tool: createToolButton(this, { id: 'kit.a.tool', x: 0, y: 0 }),
      pill: createIconPill(this, { id: 'kit.a.pill', x: 0, y: 0, label: '50 hearts' }),
      bubble: createBubble(this, { id: 'kit.a.bubble', x: 0, y: 0, text: '!' }),
      arc: createProgressArc(this, { id: 'kit.a.arc', x: 0, y: 0, progress: 0.5 }),
      card: createCard(this, {
        id: 'kit.a.card',
        x: 0,
        y: 0,
        title: 'Kit A',
        body: 'A clean kit',
      }),
      toast: createToast(this, {
        id: 'kit.a.toast',
        x: 0,
        y: 0,
        body: 'Ready to serve',
      }),
    };
    this.onViewportChange(vp);
    (
      window as unknown as {
        __nyanKit?: {
          layout: () => KitLayout | undefined;
          motion: () => unknown;
          hitSize: () => { w: number; h: number; displayW: number; displayH: number };
          clicks: () => number;
          pill: () => PillHandle;
          visualSize: () => { displayW: number; displayH: number };
        };
      }
    ).__nyanKit = {
      layout: () => this.layout,
      // Live resolution: a preference change after boot must be visible to e2e.
      motion: () => this.widgets?.primary.tokens,
      hitSize: () => {
        const t = this.widgets?.primary.hitTarget;
        return t
          ? { w: t.width, h: t.height, displayW: t.displayWidth, displayH: t.displayHeight }
          : { w: 0, h: 0, displayW: 0, displayH: 0 };
      },
      clicks: () => this.clicks,
      pill: () => this.widgets!.pill,
      visualSize: () => this.widgets?.primary.visualSize() ?? { displayW: 0, displayH: 0 },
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
    const l = kitLayout(vp);
    this.layout = l;
    const w = this.widgets;
    if (!w) return;
    w.primary.setPosition(l.primary.x, l.primary.y);
    w.tool.setPosition(l.row.x, l.row.y);
    w.pill.setPosition(l.row.x + 40, l.row.y);
    w.bubble.setPosition(l.row.x + 120, l.row.y);
    w.arc.setPosition(l.row.x + 164, l.row.y);
    w.card.setPosition(l.card.x, l.card.y);
    w.toast.setPosition(l.toast.x, l.toast.y);
  }
}
