/**
 * G1.6 two-tab kit gallery. Kit A (G1.5) stays reachable on tab 1; Kit B adds
 * the sheet, tray, modal, tabs and stamp plus tap/hold/drag/swipe callbacks.
 * Every viewport change destroys all active kit/overlay handles and rebuilds
 * them at the new coordinates, so audit rects never go stale.
 */
import Phaser from 'phaser';
import { PALETTE_V2 } from '../../../theme/paletteV2';
import type { Rect, ViewportModel } from '../../boot/viewport';
import { preloadV2Assets } from '../../boot/preload';
import { syncAuditViewport } from '../audit';
import { attachDrag, attachHold, attachSwipe, attachTap } from '../gesture';
import {
  createPrimaryButton,
  createToolButton,
  kitLayout,
  type BaseButtonHandle,
  type KitLayout,
} from './buttons';
import { preloadSliceTextures } from './nineSlice';
import { createIconPill } from './pill';
import { createCard } from './card';
import { createToast } from './toast';
import { createBubble } from './bubble';
import { createProgressArc } from './progressArc';
import { createTabs, type TabsHandle } from './tabs';
import { createTray, type TrayHandle } from './tray';
import { createStamp, type StampHandle } from './stamp';
import { createBottomSheet, type SheetHandle } from './sheet';
import { createModal, type ModalHandle } from './modal';

type Widget = {
  setPosition(x: number, y: number): void;
  setVisible(v: boolean): void;
  destroy(): void;
};
type PillHandle = Widget & { setLabel(t: string): void };
type KitA = {
  primary: BaseButtonHandle;
  tool: BaseButtonHandle;
  pill: PillHandle;
  bubble: Widget;
  arc: Widget;
  card: Widget;
  toast: Widget;
};
type KitB = {
  tabs: TabsHandle;
  tray: TrayHandle;
  stamp: StampHandle;
  openSheet: BaseButtonHandle;
  openModal: BaseButtonHandle;
};
type Detachers = Array<() => void>;

export class KitGalleryScene extends Phaser.Scene {
  private clicks = 0;
  private tab: 'Kit A' | 'Kit B' = 'Kit A';
  private sheetOpen = false;
  private modalOpen = false;
  private holdCount = 0;
  private dragCount = 0;
  private swipeCount = 0;
  private layout?: KitLayout;
  private backdrop?: Phaser.GameObjects.Rectangle;
  private kitA?: KitA;
  private kitB?: KitB;
  private sheet?: SheetHandle;
  private modal?: ModalHandle;
  private detachers: Detachers = [];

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
    this.installHooks();
    this.onViewportChange(vp);
  }

  private installHooks(): void {
    (
      window as unknown as {
        __nyanKit?: Record<string, unknown>;
      }
    ).__nyanKit = {
      layout: () => this.layout,
      motion: () => this.kitA?.primary.tokens,
      hitSize: () => {
        const t = this.kitA?.primary.hitTarget;
        return t
          ? { w: t.width, h: t.height, displayW: t.displayWidth, displayH: t.displayHeight }
          : { w: 0, h: 0, displayW: 0, displayH: 0 };
      },
      clicks: () => this.clicks,
      pill: () => this.kitA?.pill,
      visualSize: () => this.kitA?.primary.visualSize() ?? { displayW: 0, displayH: 0 },
      textures: () => {
        type Slice = { texture?: { key: string }; frame?: { name: string } } | undefined;
        type Box = { list?: readonly unknown[]; container?: Box };
        const slice = (o: unknown) => {
          const s = o as Slice | undefined;
          return s && s.texture && s.frame ? { key: s.texture.key, frame: s.frame.name } : null;
        };
        const child = (c: Box | undefined) => slice(c?.list?.[0]);
        const has = (frame: string) => this.textures.get('ui-food-0')?.has(frame) ?? false;
        return {
          loadedAtlas: this.textures.exists('ui-food-0'),
          primary: slice(this.kitA?.primary.hitTarget),
          tool: slice(this.kitA?.tool.hitTarget),
          pill: slice((this.kitA?.pill as unknown as { hitTarget?: unknown }).hitTarget),
          card: child((this.kitA?.card as unknown as Box)?.container),
          toast: child((this.kitA?.toast as unknown as Box)?.container),
          bubble: child((this.kitA?.bubble as unknown as Box)?.container),
          sheet: slice(this.sheet?.bg),
          modal: child(this.modal?.container),
          tray: child(this.kitB?.tray.container),
          tabs: slice(this.kitB?.tabs.tabs[0]?.hitTarget),
          stamp: child((this.kitB?.stamp as unknown as Box)?.container),
          iconFrames: [
            'icon/coin',
            'icon/star',
            'icon/heart',
            'icon/clock',
            'icon/flame',
            'icon/flow_ember',
            'icon/gear',
            'icon/fullscreen',
            'icon/sound_on',
            'icon/sound_off',
            'icon/check',
            'icon/cross',
            'icon/plus',
            'icon/book_album',
            'icon/blueprint',
            'icon/register',
            'icon/door_noren',
            'icon/sun',
          ].filter(has),
          stampFrames: ['ui/stamp_purrfect', 'ui/stamp_sold_out', 'ui/stamp_goal_met'].filter(has),
          crest: has('ui/crest_title'),
        };
      },
      // G1.6 live state for the gesture/lint e2e.
      tab: () => this.tab,
      sheetOpen: () => this.sheetOpen,
      modalOpen: () => this.modalOpen,
      holdCount: () => this.holdCount,
      dragCount: () => this.dragCount,
      swipeCount: () => this.swipeCount,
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
    this.teardown();
    this.build(vp);
  }

  /** Destroy every active handle and gesture listener before a rebuild. */
  private teardown(): void {
    for (const detach of this.detachers) detach();
    this.detachers = [];
    this.sheet?.destroy();
    this.modal?.destroy();
    this.kitB?.tabs.destroy();
    this.kitB?.tray.destroy();
    this.kitB?.stamp.destroy();
    this.kitB?.openSheet.destroy();
    this.kitB?.openModal.destroy();
    this.kitA?.primary.destroy();
    this.kitA?.tool.destroy();
    this.kitA?.pill.destroy();
    this.kitA?.bubble.destroy();
    this.kitA?.arc.destroy();
    this.kitA?.card.destroy();
    this.kitA?.toast.destroy();
    this.sheet = undefined;
    this.modal = undefined;
    this.kitA = undefined;
    this.kitB = undefined;
  }

  private build(vp: ViewportModel): void {
    const l = kitLayout(vp);
    this.layout = l;
    const shift = l.mode === 'stacked' ? 40 : 0;
    const place = (r: Rect): Rect => ({ ...r, y: r.y + shift });
    const primaryPos =
      l.mode === 'side' ? { ...l.primary, x: l.primary.x + 144 } : place(l.primary);
    const rowPos = place(l.row);
    const cardPos = l.mode === 'side' ? { ...l.card, x: l.card.x + 84 } : place(l.card);
    const toastPos = place(l.toast);
    const a: KitA = {
      primary: createPrimaryButton(this, {
        id: 'kit.a.primary',
        x: primaryPos.x,
        y: primaryPos.y,
        onClick: () => {
          this.clicks += 1;
        },
      }),
      tool: createToolButton(this, { id: 'kit.a.tool', x: rowPos.x, y: rowPos.y }),
      pill: createIconPill(this, {
        id: 'kit.a.pill',
        x: rowPos.x + 40,
        y: rowPos.y,
        label: '50 hearts',
      }),
      bubble: createBubble(this, {
        id: 'kit.a.bubble',
        x: rowPos.x + 120,
        y: rowPos.y,
        text: '!',
      }),
      arc: createProgressArc(this, {
        id: 'kit.a.arc',
        x: rowPos.x + 164,
        y: rowPos.y,
        progress: 0.5,
      }),
      card: createCard(this, {
        id: 'kit.a.card',
        x: cardPos.x,
        y: cardPos.y,
        title: 'Kit A',
        body: 'A clean kit',
      }),
      toast: createToast(this, {
        id: 'kit.a.toast',
        x: toastPos.x,
        y: toastPos.y,
        body: 'Ready to serve',
      }),
    };
    this.kitA = a;
    const baseX = l.baseX;
    const contentY = l.contentY;
    const b: KitB = {
      tabs: createTabs(this, {
        x: baseX,
        y: contentY,
        labels: ['Kit A', 'Kit B'],
        activeIndex: this.tab === 'Kit A' ? 0 : 1,
      }),
      tray: createTray(this, {
        x: baseX,
        y: contentY + (l.mode === 'stacked' ? 40 : 44),
      }),
      stamp: createStamp(this, {
        id: 'kit.b.stamp',
        x: l.mode === 'stacked' ? baseX : baseX + 208,
        y: contentY + (l.mode === 'stacked' ? 112 : 44),
        label: 'Fresh',
      }),
      openSheet: createPrimaryButton(this, {
        id: 'kit.b.openSheet',
        x: l.mode === 'stacked' ? baseX : baseX + 144,
        y: contentY + (l.mode === 'stacked' ? 150 : 0),
        label: 'Sheet',
        uiW: 96,
        uiH: 32,
        zone: 'hud',
        group: 'kit.b',
        onClick: () => {
          this.sheetOpen = true;
          this.syncVisibility();
        },
      }),
      openModal: createPrimaryButton(this, {
        id: 'kit.b.openModal',
        x: l.mode === 'stacked' ? baseX + 104 : baseX + 248,
        y: contentY + (l.mode === 'stacked' ? 150 : 0),
        label: 'Modal',
        uiW: 96,
        uiH: 32,
        zone: 'hud',
        group: 'kit.b',
        onClick: () => {
          this.modalOpen = true;
          this.syncVisibility();
        },
      }),
    };
    this.kitB = b;
    this.bindGestures(b);
    this.sheet = createBottomSheet(this, vp, {
      body: 'A warm sheet for quick notes',
      onClose: () => {
        this.sheetOpen = false;
        this.syncVisibility();
      },
    });
    this.modal = createModal(this, vp, {
      body: 'All done, enjoy your meal',
      onDone: () => {
        this.modalOpen = false;
        this.syncVisibility();
      },
    });
    this.detachers.push(
      attachSwipe(this.sheet.bg, (dir) => {
        if (dir !== 'down') return;
        this.swipeCount += 1;
        this.sheetOpen = false;
        this.syncVisibility();
      }),
    );
    this.syncVisibility();
  }

  private bindGestures(b: KitB): void {
    b.tabs.tabs.forEach((tab, i) => {
      this.detachers.push(
        attachTap(tab.hitTarget, () => {
          if (this.tab === (i === 0 ? 'Kit A' : 'Kit B')) return;
          this.tab = i === 0 ? 'Kit A' : 'Kit B';
          b.tabs.setActive(i);
          this.syncVisibility();
        }),
      );
    });
    this.detachers.push(
      attachHold(b.tray.slots[0].hitTarget, () => {
        this.holdCount += 1;
      }),
      attachDrag(b.tray.slots[1].hitTarget, {
        onMove: () => {
          this.dragCount += 1;
        },
      }),
    );
  }

  /** Hide inactive tab items; an open overlay hides every page/tab target. */
  private syncVisibility(): void {
    const a = this.kitA;
    const b = this.kitB;
    if (!a || !b || !this.sheet || !this.modal) return;
    const overlay = this.sheetOpen || this.modalOpen;
    const showA = !overlay && this.tab === 'Kit A';
    const showB = !overlay && this.tab === 'Kit B';
    a.primary.setVisible(showA);
    a.tool.setVisible(showA);
    a.pill.setVisible(showA);
    a.bubble.setVisible(showA);
    a.arc.setVisible(showA);
    a.card.setVisible(showA);
    a.toast.setVisible(showA);
    b.tabs.setVisible(!overlay);
    b.tray.setVisible(showB);
    b.stamp.setVisible(showB);
    b.openSheet.setVisible(showB);
    b.openModal.setVisible(showB);
    this.sheet.setOpen(this.sheetOpen);
    this.modal.setOpen(this.modalOpen);
  }
}
