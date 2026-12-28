import Phaser from 'phaser';
import { SHOP_TIERS, defaultItems, type BuildItem } from '@nyan-noodle/sim';
import { PALETTE_V2 } from '../../theme/paletteV2';
import type { V2Flags } from '../boot/flag';
import { preloadV2Atlases } from '../boot/atlasFrame';
import { preloadV2Assets } from '../boot/preload';
import { ROOM_SIZES, roomZoom, type RoomId, type ViewportModel } from '../boot/viewport';
import { applyWorldCamera, type FollowTarget } from './camera';
import { CAT_MIDDLE, CAT_TOP, type Point, type RoomAnchors } from './roomAnchors';
import { createRoomStage, type RoomStageHandle } from './roomStage';
import type { LiveBridge, BridgeNotice } from '../meta/liveBridge';
import { createCatPool, type CatPoolHandle } from './actors/CatPool';
import { createStaffPool, type StaffPoolHandle } from './actors/StaffPool';
import { yDepth } from './depth';
import { WorldLighting, type ShadowHandle, type TimeOfDayPhase } from './lighting';
import { isReducedMotion } from '../ui/kit/motion';
import { triggerTierParticles } from './tierCelebration';
import { crowdPlanCamera } from '../ui/worldTargets';
import { catMiddle } from '../ui/crowdFrame';

type LiveDay = NonNullable<ReturnType<LiveBridge['getState']>['day']>;

const MAX_SEATS = Math.max(...SHOP_TIERS.map((t) => t.seats));

const layoutKeyFor = (tierId: RoomId, items: readonly BuildItem[]): string =>
  `${tierId}:${items.map((i) => `${i.id}@${i.kind},${i.x},${i.y},${i.rot}`).join(';')}`;

/** Thin v2 world orchestrator: camera fitting, stage layer and live sim pump. */
export class WorldScene extends Phaser.Scene {
  private vp!: ViewportModel;
  private room: RoomId = 'cart';
  private backdrop?: Phaser.GameObjects.Rectangle;
  private stage?: RoomStageHandle;
  private followTarget?: FollowTarget;
  /** Zoom for a crowd of four waiting cats on a phone; undefined at the fit zoom. */
  private crowdZoomLevel?: number;
  private bridge?: LiveBridge;
  private cats?: CatPoolHandle;
  private staff?: StaffPoolHandle;
  private lighting?: WorldLighting;
  private layoutKey = '';
  private drawnItems?: readonly BuildItem[];
  private celebrate = false;
  private reducedMotion = false;
  private readonly catShadows = new Map<number, ShadowHandle>();
  private unsubscribeFx?: () => void;
  private slowFrames = 0;
  private fastFrames = 0;

  constructor() {
    super('world');
  }

  /** Single shared anchor source for cats, targets and bubbles. */
  getRoomAnchors(): RoomAnchors {
    return this.stage!;
  }

  /** Sets the world-space point the camera centres on whenever Z exceeds fit. */
  setFollowTarget(target: FollowTarget | undefined): void {
    this.followTarget = target;
    if (this.stage) this.updateCamera();
  }

  /** Queue shared v2 assets before the scene creates its geometry. */
  preload(): void {
    // Always queue the atlases; each loader is guarded internally so this is
    // safe on every launch (including rotation relaunches). The atlas bridge
    // must come strictly after the font/UI preload.
    preloadV2Assets(this);
    preloadV2Atlases(this);
  }

  create(): void {
    const hook = window as unknown as { __nyanV2?: { sceneStarts?: number } };
    hook.__nyanV2 = { ...hook.__nyanV2, sceneStarts: (hook.__nyanV2?.sceneStarts ?? 0) + 1 };
    const flags = this.registry.get('v2Flags') as V2Flags | undefined;
    this.bridge = this.registry.get('v2Bridge') as LiveBridge | undefined;
    this.room = this.bridge?.getState().save.state.tierId ?? flags?.room ?? 'cart';
    this.vp = this.registry.get('v2Viewport') as ViewportModel;
    this.reducedMotion = isReducedMotion((q) => window.matchMedia(q), flags);
    this.draw();
    this.updateCamera();
    this.createLighting('midday');
    this.events.once('shutdown', () => this.shutdown());
    if (this.bridge) {
      this.unsubscribeFx = this.bridge.subscribe((notice) => this.onBridgeNotice(notice));
      this.cats = createCatPool(
        this,
        this.bridge,
        () => this.bridge!.getState().save.state.regulars,
        () => this.getRoomAnchors(),
      );
      this.staff = createStaffPool(this, () => this.getRoomAnchors());
    }
    // World first; UiScene starts cleanly above it on launch.
    this.scene.launch('ui');
  }

  onViewportChange(vp: ViewportModel): void {
    this.vp = vp;
    this.lighting?.onViewportChange(vp);
    if (!this.stage) return;
    this.draw();
    this.updateCamera();
  }

  /** NN-A1.5: time-of-day overlay + lantern/stove glows. Midday hides the overlay. */
  private createLighting(phase: TimeOfDayPhase): void {
    const lighting = new WorldLighting(this, ROOM_SIZES[this.room], {
      quality: this.vp.quality,
      reducedMotion: this.reducedMotion,
    });
    this.lighting = lighting;
    lighting.setTimeOfDay(phase);
    lighting.setLights(this.stage?.lights() ?? []);
    (window as unknown as { __nyanLighting?: unknown }).__nyanLighting = {
      ready: () => lighting.ready,
      phase: () => lighting.currentPhase,
      setTimeOfDay: (p: TimeOfDayPhase) => lighting.setTimeOfDay(p),
      glows: () => lighting.glowCount,
      shadows: () => lighting.shadowCount,
      rt: () => lighting.mode,
      rendererType: () => this.game.renderer.type,
      pixel: (x: number, y: number): Promise<{ r: number; g: number; b: number } | null> =>
        new Promise((resolve) => {
          const renderer = this.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
          if (typeof renderer.snapshotPixel !== 'function') {
            resolve(null);
            return;
          }
          const camera = this.cameras.main;
          const sx = Math.round((x - camera.scrollX) * camera.zoom + camera.x);
          const sy = Math.round((y - camera.scrollY) * camera.zoom + camera.y);
          renderer.snapshotPixel(sx, sy, (snap: Phaser.Display.Color | HTMLImageElement) => {
            if (snap instanceof Phaser.Display.Color)
              resolve({ r: snap.red, g: snap.green, b: snap.blue });
            else resolve(null);
          });
        }),
    };
  }

  private onBridgeNotice(notice: BridgeNotice): void {
    if (notice.kind === 'events') this.playEffects(notice.events);
    if (notice.kind === 'save' || notice.kind === 'shop' || notice.kind === 'phase')
      this.syncLayout();
    if (notice.kind === 'shop') this.celebrate = notice.tierUpgraded;
  }

  /** Coins and hearts rise from the cat they belong to, steam from the stoves. */
  private playEffects(events: Extract<BridgeNotice, { kind: 'events' }>['events']): void {
    const lighting = this.lighting;
    if (!lighting) return;
    for (const ev of events) {
      if (ev.type === 'flow') {
        const stoves = this.stage!.lights().filter((l) => l.kind === 'stove');
        for (const s of stoves) lighting.emitSteam(s.x, s.y, Math.ceil(4 / stoves.length));
      } else if (ev.type === 'served' || ev.type === 'heart' || ev.type === 'tip') {
        const at = ev.catId === undefined ? null : this.cats?.feetOf(ev.catId);
        if (!at) continue;
        if (ev.type === 'served') lighting.burstCoins(at.x, at.y - CAT_MIDDLE, 6);
        else lighting.burstHearts(at.x, at.y - CAT_TOP, 2);
      }
    }
  }

  /**
   * Redraw the room when the shop or its furniture changed. A new shop has a new
   * size, so it also gets new lighting at the same time of day; moving furniture
   * keeps the lighting, its shadows and its running effects and only moves lamps.
   */
  private syncLayout(): void {
    const state = this.bridge?.getState().save.state;
    if (!state || (state.tierId === this.room && state.items === this.drawnItems)) return;
    const key = layoutKeyFor(state.tierId, state.items);
    if (key === this.layoutKey) return;
    if (state.tierId === this.room) this.draw();
    else {
      const phase = this.lighting?.currentPhase ?? 'midday';
      this.dropLighting();
      this.room = state.tierId;
      this.followTarget = undefined;
      this.draw();
      this.createLighting(phase);
    }
    this.updateCamera();
  }

  private dropLighting(): void {
    // The shadow sprites belong to the lighting, so their handles go with it.
    this.catShadows.clear();
    this.lighting?.destroy();
    this.lighting = undefined;
  }

  /** One soft shadow per cat: on the floor below its stool, or at its paws indoors
   * while it is still walking there. */
  private syncShadows(day: LiveDay | null): void {
    const lighting = this.lighting;
    if (!lighting) return;
    for (let seat = 0; seat < MAX_SEATS; seat++) {
      const anchor = this.cats?.worldAnchor(seat) ?? null;
      const shadow = this.catShadows.get(seat);
      if (!anchor) {
        if (shadow) lighting.removeShadow(shadow);
        this.catShadows.delete(seat);
        continue;
      }
      const walking = day?.cats.some((c) => c.seat === seat && c.state === 'walkingIn');
      const feetY = anchor.y + (walking && this.room !== 'cart' ? 2 : 22);
      if (shadow) lighting.updateShadow(shadow, anchor.x, feetY, yDepth(feetY));
      else this.catShadows.set(seat, lighting.attachShadow(anchor.x, feetY, yDepth(feetY)));
    }
  }

  override update(_t: number, deltaMs: number): void {
    this.stage?.updateLayout(this.cameras.main);
    const bridge = this.bridge;
    if (!bridge) return;
    if (bridge.getState().phase === 'service' && !bridge.paused && !document.hidden)
      bridge.advance(deltaMs);
    // Cats first: the camera, shadows and UiScene all read where they stand now.
    const { day, phase } = bridge.getState();
    this.cats?.sync(day);
    // A closed day's tick is frozen: tell the pool so a station timer that
    // was armed at last call cannot pin the cook pose for the rest of the day.
    const closed = day?.phase === 'closed';
    this.staff?.sync(day?.stations ?? [], day?.tick ?? 0, phase === 'service', closed);
    this.registry.set(
      'v2ReadyStaff',
      phase === 'service' && day
        ? day.stations.flatMap((s) => (day.tick >= s.pepCooldownUntilTick ? [s.staffId] : []))
        : [],
    );
    this.follow(phase === 'service' ? day : null, deltaMs);
    this.syncShadows(day);
    this.updateBudget(deltaMs);
    // Wait until the settings sheet is closed, or nobody would see it.
    if (this.celebrate && !bridge.paused && this.lighting) {
      this.celebrate = false;
      triggerTierParticles(this.lighting, ROOM_SIZES[this.room], this.reducedMotion);
    }
  }

  /** When the room is bigger than the stage, glide to the cat being served. */
  private follow(day: LiveDay | null, deltaMs: number): void {
    const { stage } = this.vp;
    const { w, h } = ROOM_SIZES[this.room];
    const base = roomZoom(this.vp, this.room);
    const waiting = day?.cats.filter((c) => c.state === 'waiting') ?? [];
    const focus = day?.counter.focusCatId ?? null;
    const feet = focus === null ? null : this.cats?.feetOf(focus);
    // The camera centres the middle of a cat, not its feet (see `cameraScroll`).
    const middle = (p: Point): FollowTarget => catMiddle(p);
    const offset = (deltaMs: number): number =>
      this.reducedMotion ? 1 : 1 - 0.86 ** (deltaMs / (1000 / 60));
    if (!day) {
      this.crowdZoomLevel = undefined;
      if (this.followTarget) this.setFollowTarget(undefined);
      else this.updateCamera();
      return;
    }
    // Four waiting cats on a phone need a wider view, or not all of them fit a row of
    // 44 px tap boxes: `crowdPlanCamera` picks the zoom and framing that hold every one
    // of them (or pans to the cat being served where the row cannot fit at once).
    const crowd = this.vp.size === 'phone' && waiting.length >= 4 && !!this.cats;
    let zoom = base;
    let goal: FollowTarget | undefined;
    if (crowd) {
      const planned = crowdPlanCamera({
        state: this.bridge!.getState(),
        vp: this.vp,
        anchors: this.getRoomAnchors(),
        room: { w, h },
        base,
        focusedCatId: day.counter.focusCatId ?? undefined,
        waiting: waiting
          .map((c) => this.cats?.feetOf(c.id))
          .filter((p): p is Point => !!p)
          .map(middle),
        focus: feet ? middle(feet) : null,
        seats: waiting.map((c) => c.seat!).filter((s) => s >= 0),
      });
      zoom = planned.zoom;
      goal = planned.follow;
    }
    // A room that fits the stage shows the whole room at once: the camera only leaves
    // the fit framing for a wider zoom, or glides to the cat being served when the room
    // is bigger than the stage.
    if (!goal) {
      const roomFits = w * base <= stage.w && h * base <= stage.h;
      if (feet) goal = middle(feet);
      else if (!roomFits) goal = this.getRoomAnchors().stoveCentre();
    }
    if (!goal) {
      // Clear the zoom override before republishing the camera: updateCamera reads
      // crowdZoomLevel, so clearing it afterwards would leave the old zoom on screen
      // for another frame (and forever if nothing else changes).
      const hadZoom = this.crowdZoomLevel !== undefined;
      this.crowdZoomLevel = undefined;
      if (this.followTarget) this.setFollowTarget(undefined);
      else if (hadZoom) this.updateCamera();
      return;
    }
    const override = zoom > base ? zoom : undefined;
    if (this.crowdZoomLevel !== override) {
      this.crowdZoomLevel = override;
      this.updateCamera();
    }
    const from = this.followTarget;
    const t = this.reducedMotion || !from ? 1 : offset(deltaMs);
    this.setFollowTarget({
      x: from ? from.x + (goal.x - from.x) * t : goal.x,
      y: from ? from.y + (goal.y - from.y) * t : goal.y,
    });
  }

  /** STYLEBOOK F6/E6: low quality or sustained slow frames cut sim tick budget. */
  private updateBudget(deltaMs: number): void {
    const bridge = this.bridge;
    if (!bridge) return;
    if (this.vp.quality === 'low' || deltaMs > 33) {
      this.slowFrames++;
      this.fastFrames = 0;
    } else {
      this.fastFrames++;
      this.slowFrames = 0;
    }
    if (this.slowFrames >= 120) bridge.setTickBudget(2);
    else if (this.fastFrames >= 180) bridge.setTickBudget(5);
  }

  shutdown(): void {
    this.unsubscribeFx?.();
    this.unsubscribeFx = undefined;
    this.dropLighting();
    this.stage?.destroy();
    this.stage = undefined;
    this.cats?.destroy();
    this.cats = undefined;
    this.staff?.destroy();
    this.staff = undefined;
  }

  private updateCamera(): void {
    const camera = applyWorldCamera(
      this.cameras.main,
      this.vp.stage,
      ROOM_SIZES[this.room],
      this.vp.effDpr,
      this.followTarget,
      // Only the Cart has an alley backdrop that follows the camera and fills
      // the space above a bottom-anchored room. Upgraded rooms draw to a fixed
      // room bound, so anchoring them would leave a bare night-sky void.
      this.room === 'cart' && this.vp.family === 'side' && this.vp.size === 'desktop',
      this.crowdZoomLevel,
    );
    this.registry.set('v2WorldCamera', camera);
    this.stage?.updateLayout(this.cameras.main);
  }

  private draw(): void {
    const { w, h } = ROOM_SIZES[this.room];
    this.backdrop?.destroy();
    this.stage?.destroy();
    this.backdrop = this.add
      .rectangle(0, 0, w, h, Number.parseInt(PALETTE_V2.nightDeep.slice(1), 16))
      .setOrigin(0)
      .setDepth(-3000);
    const items = this.bridge?.getState().save.state.items ?? defaultItems(this.room);
    this.drawnItems = items;
    this.layoutKey = layoutKeyFor(this.room, items);
    this.stage = createRoomStage(this, this.room, items);
    this.registry.set('v2RoomAnchors', this.stage);
    this.lighting?.setLights(this.stage.lights());
  }
}
