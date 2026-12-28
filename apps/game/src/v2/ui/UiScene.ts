/**
 * G1.2 overlay camera + G1.3 layout-driven UI. In G3.2 the primary button
 * starts a service day, and UiScene owns the world->UI cat targets/bubbles.
 */
import Phaser from 'phaser';
import { PALETTE_V2 } from '../../theme/paletteV2';
import { hexToNumber } from '../../theme/palette';
import type { Rect, ViewportModel } from '../boot/viewport';
import { layout, type SlotId } from './layout/table';
export { worldToStageUi } from './worldTargets';
import { CAT_TARGET, planWorldTargets, type WorldCamera, type WorldZone } from './worldTargets';
import type { RoomAnchors } from '../world/roomAnchors';
import { registerTarget, setTargetBounds, setTargetVisible } from './hit';
import { preloadV2Assets } from '../boot/preload';
import { TOAST_H, TOAST_W, createToast } from './kit/toast';
import { getTier, live, type ShopTierId } from '@nyan-noodle/sim';
import type { LiveBridge } from '../meta/liveBridge';
import { V2_UI_ATLAS_KEY } from '../boot/preload';

type Command = Parameters<LiveBridge['enqueue']>[0];
import { createOrderBubble, orderText, type OrderBubbleHandle } from './OrderBubble';
import { createHudOverlay, type HudOverlayHandle } from './HudOverlay';
import { createCounterDock, type CounterDockHandle } from './CounterDock';
import { counterOptsFor, type CounterLayoutOpts } from './counterLayout';
import { createTitleOverlay, type TitleOverlayHandle } from './TitleOverlay';
import { createMorningTray, morningSlots, type MorningTrayHandle } from './MorningTray';
import { createCoasterModal, type CoasterModalHandle } from './CoasterModal';
import { createSettingsModal, type SettingsModalHandle } from './SettingsModal';
import { createCatalogSheet, type CatalogSheetHandle } from './CatalogSheet';
import { applyShopAction, type ShopAction } from '../meta/shopActions';
import { createFtueGuide, type FtueGuideHandle } from './FtueGuide';
import { createLiveAudio, musicModeForPhase, type LiveAudioHandle } from '../audio/liveAudio';

export class UiScene extends Phaser.Scene {
  private rects = new Map<SlotId, Phaser.GameObjects.Rectangle>();
  private bridge?: LiveBridge;
  private vp?: ViewportModel;
  private catZones: Phaser.GameObjects.Zone[] = [];
  private staffZones: Phaser.GameObjects.Zone[] = [];
  private bubbles: OrderBubbleHandle[] = [];
  private hud?: HudOverlayHandle;
  private counter?: CounterDockHandle;
  private title?: TitleOverlayHandle;
  private morning?: MorningTrayHandle;
  private coaster?: CoasterModalHandle;
  private settings?: SettingsModalHandle;
  private catalog?: CatalogSheetHandle;
  private catalogOpen = false;
  private ftue?: FtueGuideHandle;
  private liveAudio?: LiveAudioHandle;
  private unsubscribe?: () => void;
  private lastPhase = '';
  /** A bigger shop to welcome the player to, once no sheet covers the screen. */
  private newShop?: ShopTierId;
  private tierToast?: ReturnType<typeof createToast>;
  private toastUntil = 0;

  constructor() {
    super('ui');
  }

  /** The font is guarded internally; the atlas always queues on every launch. */
  preload(): void {
    preloadV2Assets(this);
  }

  create(): void {
    const vp = this.registry.get('v2Viewport') as ViewportModel | undefined;
    if (!vp) return;
    this.vp = vp;
    this.bridge = this.registry.get('v2Bridge') as LiveBridge | undefined;
    // Phaser emits 'shutdown' on scene teardown; the explicit method must be
    // wired or its unsubscribe/destroy paths never run.
    this.events.once('shutdown', () => this.shutdown());
    const r = layout(vp);
    this.makeRect('hudTop', r.hudTop, PALETTE_V2.woodUmber, false);
    this.makeRect('counterDock', r.counterDock, PALETTE_V2.woodDark, false);
    this.hud = createHudOverlay(this, () => {
      this.catalog?.setOpen(false);
      this.catalogOpen = false;
      this.settings?.toggle();
    });
    if (!this.bridge) return;
    const bridge = this.bridge;
    this.counter = createCounterDock(this, bridge, { ...r.counterDock });
    const hook = (
      window as unknown as { __nyanV2?: { counterVisibility?: (id: string) => boolean } }
    ).__nyanV2;
    if (hook) {
      const dock = this.counter;
      hook.counterVisibility = (id: string) => dock.isShown(id);
    }
    this.liveAudio = createLiveAudio();
    void this.liveAudio.init().then(() => {
      this.liveAudio?.setMusicMode(musicModeForPhase(bridge.getState().phase));
    });
    this.title = createTitleOverlay(this, V2_UI_ATLAS_KEY, () => bridge.openMorning());
    this.morning = createMorningTray(this, bridge, () => this.setCatalogOpen(true));
    if (!bridge.getState().save.ftueDone) this.ftue = this.makeFtue(bridge);
    this.coaster = createCoasterModal(
      this,
      bridge,
      () => this.settings?.toggle(),
      () => this.setCatalogOpen(true),
    );
    this.settings = createSettingsModal(this, bridge, this.liveAudio);
    if (vp)
      this.catalog = createCatalogSheet(this, vp, layout(vp).hudTop, {
        bridge,
        onAction: (a: ShopAction) => {
          const result = applyShopAction(bridge, a);
          this.catalog?.setStatus(result.ok ? (result.message ?? 'Bought') : result.reason);
          this.catalog?.refresh();
        },
        onClose: () => this.setCatalogOpen(false),
        onToast: (m: string) => this.catalog?.setStatus(m),
      });
    const uiHook = (window as unknown as { __nyanScene?: { openCatalog?: () => void } })
      .__nyanScene;
    if (uiHook) uiHook.openCatalog = () => this.setCatalogOpen(true);
    this.unsubscribe = bridge.subscribe((notice) => {
      if (notice.kind === 'phase') {
        this.liveAudio?.setMusicMode(musicModeForPhase(notice.phase));
      } else if (notice.kind === 'events') {
        for (const event of notice.events) this.liveAudio?.play(event);
        this.ftue?.onEvents(notice.events, notice.userPets);
      } else if (notice.kind === 'save') {
        this.title?.setContinue(!!notice.savedAt);
      } else if (notice.kind === 'settings') {
        if (bridge.getState().save.ftueDone) this.ftue?.destroy();
      } else if (notice.kind === 'shop') {
        this.newShop = notice.tierUpgraded ? notice.tierId : undefined;
      }
    });
    this.title.setContinue(this.hasContinue(bridge));
    // Title is visible from the very first rendered frame (frozen shell pixel
    // proof samples the dock-centre button immediately after sceneStarts=1).
    this.title.setVisible(true);
    // Audio stays locked until the first genuine user gesture (autoplay rules).
    this.input.once('pointerdown', () => {
      void this.liveAudio?.unlock();
    });
    this.createWorldTargets(2);
    this.onViewportChange(vp);
  }

  private makeFtue(bridge: LiveBridge): FtueGuideHandle {
    return createFtueGuide(this, {
      getTargetRect: (id) => {
        const vp = this.vp;
        const t = (
          window as unknown as {
            __nyanUi?: { snapshot: () => { targets: Array<{ id: string; cssRect: Rect }> } };
          }
        ).__nyanUi
          ?.snapshot()
          .targets.find((candidate) => candidate.id === id);
        if (!vp || !t) return null;
        const k = vp.effDpr / vp.uiZoom;
        return { x: t.cssRect.x * k, y: t.cssRect.y * k, w: t.cssRect.w * k, h: t.cssRect.h * k };
      },
      updateSettings: async (patch) => {
        await bridge.updateSettings(patch);
      },
      getUiWidth: () => this.vp?.uiW ?? 216,
    });
  }

  private hasContinue(bridge: LiveBridge): boolean {
    // Day 1 has never been played: unless a settled day exists, Play is correct.
    const { save, lastReport } = bridge.getState();
    return save.state.clock.day > 1 && (save.ftueDone || lastReport !== null);
  }

  shutdown(): void {
    this.unsubscribe?.();
    this.tierToast?.destroy();
    this.ftue?.destroy();
    this.title?.destroy();
    this.morning?.destroy();
    this.coaster?.destroy();
    this.settings?.destroy();
    this.catalog?.destroy();
    this.hud?.destroy();
    this.counter?.destroy();
  }

  private setCatalogOpen(v: boolean): void {
    this.catalogOpen = v;
    this.catalog?.setOpen(v);
    if (v) this.settings?.setVisible(false);
    this.syncUi();
  }

  /** Below the morning cards, which fill the top of the screen on a phone. */
  private toastAt(vp: ViewportModel): { x: number; y: number } {
    const { hudTop } = layout(vp);
    const below = Math.max(hudTop.y + hudTop.h, ...morningSlots(vp).map((s) => s.y + s.h)) + 8;
    const lowest = vp.uiH - vp.uiSafe.bottom - TOAST_H - 8;
    return {
      x: Math.round(hudTop.x + (hudTop.w - TOAST_W) / 2),
      y: Math.max(0, Math.min(below, lowest)),
    };
  }

  /** Non-interactive UI-space banner, auto-dismissed after 2.5 seconds. */
  private showTierToast(vp: ViewportModel, tierId: ShopTierId): void {
    this.tierToast?.destroy();
    this.tierToast = createToast(this, {
      id: 'tier.celebration',
      ...this.toastAt(vp),
      body: `Welcome to ${getTier(tierId).name}!`,
    });
    this.toastUntil = this.time.now + 2500;
  }

  /** Create one target + bubble per seat on demand; the sim owns the count. */
  private createWorldTargets(count: number): void {
    while (this.catZones.length < count) {
      const seat = this.catZones.length;
      const zone = this.add.zone(0, 0, CAT_TARGET, CAT_TARGET).setOrigin(0, 0);
      zone.setInteractive({ useHandCursor: true });
      const id = `world.cat.${seat}`;
      registerTarget(this, zone, {
        id,
        group: 'world',
        zone: 'world',
        uiW: CAT_TARGET,
        uiH: CAT_TARGET,
        words: 1,
      });
      zone.on('pointerdown', () => this.onCatTap(seat));
      this.catZones.push(zone);
      this.bubbles.push(createOrderBubble(this, `order.bubble.${seat}`));
      setTargetVisible(id, false);
    }
  }

  /** NN-G4.3: up to two ready-to-pep staff zones, addressed by persistent staff id. */
  private createStaffTargets(count: number): void {
    while (this.staffZones.length < count) {
      const id = `world.staff.${this.staffZones.length}`;
      const zone = this.add.zone(0, 0, CAT_TARGET, CAT_TARGET).setOrigin(0, 0);
      registerTarget(this, zone, {
        id,
        group: 'world',
        zone: 'world',
        uiW: CAT_TARGET,
        uiH: CAT_TARGET,
        words: 1,
      });
      zone.on('pointerdown', () => {
        const staffId = (zone.getData('staffId') as number | undefined) ?? -1;
        const day = this.bridge?.getState().day;
        const station = day?.stations.find((s) => s.staffId === staffId);
        if (!day || !station || day.tick < station.pepCooldownUntilTick) return;
        this.bridge?.enqueueUser({ t: 'pep', staff: staffId });
      });
      setTargetVisible(id, false);
      this.staffZones.push(zone);
    }
  }

  private onCatTap(seat: number): void {
    const bridge = this.bridge;
    const day = bridge?.getState().day;
    if (!bridge || !day) return;
    const id = day.seats[seat];
    if (id === null || id === undefined) return;
    const cat = day.cats.find((c) => c.id === id);
    if (!cat) return;
    let cmd: Command | null = null;
    if (cat.pendingTip > 0) cmd = { t: 'collect', cat: id };
    else if (cat.state === 'waiting' && !cat.served && day.counter.focusCatId !== id)
      cmd = { t: 'focus', cat: id };
    else if (cat.state === 'waiting' && cat.petCooldownTicks === 0) cmd = { t: 'pet', cat: id };
    if (cmd) bridge.enqueueUser(cmd);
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

  override update(): void {
    if (this.tierToast && this.time.now > this.toastUntil) {
      this.tierToast?.destroy();
      this.tierToast = undefined;
    }
    this.syncUi();
    if (this.newShop && this.vp && !this.settings?.open) {
      this.showTierToast(this.vp, this.newShop);
      this.newShop = undefined;
    }
    this.syncWorldTargets();
  }

  /** G3.4: one place for all phase overlays, hud and counter sync. */
  private syncUi(): void {
    const vp = this.vp;
    const bridge = this.bridge;
    if (!vp || !bridge) return;
    const state = bridge.getState();
    const phase = state.phase;
    const service = phase === 'service' && !!state.day && !bridge.paused;
    const day = state.day;
    this.hud?.sync(vp, bridge);
    if (this.catalogOpen && (phase === 'title' || phase === 'service')) this.setCatalogOpen(false);
    if (phase !== this.lastPhase) {
      this.lastPhase = phase;
      this.title?.setVisible(phase === 'title');
      this.morning?.setVisible(phase === 'morning' && !this.catalogOpen);
      this.coaster?.setVisible(phase === 'closing' && !this.catalogOpen);
      if (phase !== 'service') this.settings?.setVisible(false);
      if (phase === 'morning' || phase === 'closing') {
        this.morning?.sync(vp, state.save.state.seed, state.save.state.clock.day);
        this.coaster?.sync(vp, state.lastReport, day?.tally.perfects ?? 0);
      }
    }
    const opts: CounterLayoutOpts = counterOptsFor(
      { manualServe: state.save.manualServe, day, tick: day?.tick ?? 0 },
      live.isGoldRimOrder,
    );
    this.counter?.sync(opts, day);
    this.counter?.setVisible(service);
    this.ftue?.sync(service);
  }

  onViewportChange(vp: ViewportModel): void {
    this.vp = vp;
    this.cameras.main
      .setViewport(0, 0, vp.devW, vp.devH)
      .setOrigin(0, 0)
      .setScroll(0, 0)
      .setZoom(vp.uiZoom);
    const r = layout(vp);
    for (const id of Object.keys(r) as SlotId[]) {
      this.rects.get(id)?.setPosition(r[id].x, r[id].y).setSize(r[id].w, r[id].h);
    }
    this.title?.sync(vp);
    const save = this.bridge?.getState().save.state;
    this.morning?.sync(vp, save?.seed ?? 0, save?.clock.day ?? 1);
    const toast = this.toastAt(vp);
    this.tierToast?.setPosition(toast.x, toast.y);
    this.coaster?.sync(vp, this.bridge?.getState().lastReport ?? null, 0);
    this.settings?.sync(vp);
    this.catalog?.refresh();
    this.counter?.onViewportChange({ ...r.counterDock });
    this.hud?.sync(vp, this.bridge!);
    this.syncUi();
    this.syncWorldTargets();
  }

  /** Every frame in service: reposition zones/bubbles and update audit bounds. */
  private syncWorldTargets(): void {
    const vp = this.vp;
    const bridge = this.bridge;
    if (!vp || !bridge) return;
    const cam = this.registry.get('v2WorldCamera') as WorldCamera | undefined;
    const state = bridge.getState();
    const day = state.day;
    const service = state.phase === 'service' && !!day && !bridge.paused;
    const count = Math.max(this.catZones.length, day?.seats.length ?? 0);
    this.createWorldTargets(count);
    const anchors =
      (this.registry.get('v2RoomAnchors') as RoomAnchors | undefined) ??
      (
        this.scene.get('world') as Phaser.Scene & { getRoomAnchors?: () => RoomAnchors }
      ).getRoomAnchors?.();
    const plan: readonly WorldZone[] =
      service && cam && anchors
        ? planWorldTargets({
            state,
            cam,
            vp,
            anchors,
            focusedCatId: day?.counter.focusCatId ?? undefined,
            readyStaffIds:
              (this.registry.get('v2ReadyStaff') as readonly number[] | undefined) ?? [],
          }).zones
        : [];
    // The plan is complete: a seat that is not in it has no hit box and no bubble.
    const staffPlan = plan.filter((z) => z.staffId !== undefined);
    const zoneAt = new Map(plan.filter((z) => z.staffId === undefined).map((z) => [z.seat, z]));
    for (let seat = 0; seat < count; seat++) {
      const id = `world.cat.${seat}`;
      const target = zoneAt.get(seat);
      const cat = target && day?.cats.find((c) => c.id === target.catId);
      const zone = this.catZones[seat]!;
      zone.setActive(!!cat).setVisible(!!cat);
      setTargetVisible(id, !!cat);
      if (!target || !cat) {
        this.bubbles[seat]!.sync(null, 'SHO');
        continue;
      }
      // A phone target may be larger than the 30 UI px it is made at (44 CSS px floor).
      if (zone.width !== target.rect.w || zone.height !== target.rect.h)
        zone.setSize(target.rect.w, target.rect.h);
      zone.setPosition(target.rect.x, target.rect.y);
      setTargetBounds(id, target.rect);
      const gold = (day?.stations.length ?? 0) > 0 && live.isGoldRimOrder(cat, true);
      this.bubbles[seat]!.sync(target, orderText(cat, live.YAWN_WAIT_TICKS), gold);
    }
    // Zones are bound by *station index* (not compacted plan order) so a cooldown or a
    // clipped neighbour never changes which hire a tap addresses.
    const staffCount = Math.min(5, day?.stations.length ?? 0);
    this.createStaffTargets(staffCount);
    this.staffZones.forEach((zone, idx) => {
      const target = staffPlan.find((z) => z.staffIndex === idx);
      const on = !!target && service;
      zone
        .setActive(on)
        .setVisible(on)
        .setData('staffId', target?.staffId ?? -1);
      setTargetVisible(`world.staff.${idx}`, on);
      if (!target) return;
      zone.setPosition(target.rect.x, target.rect.y);
      setTargetBounds(`world.staff.${idx}`, target.rect);
    });
  }
}
