import Phaser from 'phaser';
import { PALETTE_V2 } from '../../theme/paletteV2';
import type { V2Flags } from '../boot/flag';
import { preloadV2Atlases } from '../boot/atlasFrame';
import { preloadV2Assets } from '../boot/preload';
import { ROOM_SIZES, type RoomId, type ViewportModel } from '../boot/viewport';
import { applyWorldCamera, type FollowTarget } from './camera';
import { createCartStage, type CartStageHandle } from './cartStage';
import type { LiveBridge } from '../meta/liveBridge';
import { createCatPool, type CatPoolHandle } from './actors/CatPool';
import { yDepth } from './depth';
import { WorldLighting, type ShadowHandle, type TimeOfDayPhase } from './lighting';
import { isReducedMotion } from '../ui/kit/motion';

/** Thin v2 world orchestrator: camera fitting, stage layer and live sim pump. */
export class WorldScene extends Phaser.Scene {
  private vp!: ViewportModel;
  private room: RoomId = 'cart';
  private backdrop?: Phaser.GameObjects.Rectangle;
  private floor?: Phaser.GameObjects.Rectangle;
  private cart?: CartStageHandle;
  private followTarget?: FollowTarget;
  private bridge?: LiveBridge;
  private cats?: CatPoolHandle;
  private lighting?: WorldLighting;
  private readonly catShadows: ShadowHandle[] = [];
  private unsubscribeFx?: () => void;
  private slowFrames = 0;
  private fastFrames = 0;

  constructor() {
    super('world');
  }

  /** Sets the world-space point the camera centres on whenever Z exceeds fit. */
  setFollowTarget(target: FollowTarget | undefined): void {
    this.followTarget = target;
    if (this.backdrop || this.cart) this.updateCamera();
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
    this.room = flags?.room ?? 'cart';
    this.vp = this.registry.get('v2Viewport') as ViewportModel;
    this.bridge = this.registry.get('v2Bridge') as LiveBridge | undefined;
    this.draw();
    this.updateCamera();
    this.createLighting(flags);
    if (this.bridge)
      this.cats = createCatPool(
        this,
        this.bridge,
        () => this.bridge!.getState().save.state.regulars,
      );
    // World first; UiScene starts cleanly above it on launch.
    this.scene.launch('ui');
  }

  onViewportChange(vp: ViewportModel): void {
    this.vp = vp;
    this.lighting?.onViewportChange(vp);
    if (!this.backdrop && !this.cart) return;
    this.draw();
    this.updateCamera();
  }

  /** NN-A1.5: time-of-day overlay + lantern/stove glows. Starts at midday (overlay hidden). */
  private createLighting(flags: V2Flags | undefined): void {
    const lighting = new WorldLighting(this, ROOM_SIZES[this.room], {
      quality: this.vp.quality,
      reducedMotion: isReducedMotion((q) => window.matchMedia(q), flags),
    });
    this.lighting = lighting;
    lighting.setTimeOfDay('midday');
    if (this.room === 'cart')
      lighting.setLights([
        { x: 56, y: 48, kind: 'lantern' },
        { x: 112, y: 48, kind: 'stove' },
        { x: 168, y: 48, kind: 'lantern' },
      ]);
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
    if (this.bridge) {
      this.unsubscribeFx = this.bridge.subscribe((notice) => {
        if (notice.kind !== 'events' || !this.lighting) return;
        for (const ev of notice.events) {
          if (ev.type === 'served') lighting.burstCoins(112, 96, 6);
          else if (ev.type === 'heart' || ev.type === 'tip') lighting.burstHearts(112, 80, 2);
          else if (ev.type === 'flow') lighting.emitSteam(112, 48, 4);
        }
      });
    }
    this.events.once('shutdown', () => this.lighting?.destroy());
  }

  /** Cat shadow decals follow the two front seats; bursts follow bridge notices. */
  private syncShadows(): void {
    const lighting = this.lighting;
    if (!lighting || this.room !== 'cart') return;
    for (let seat = 0; seat < this.catShadows.length; seat++) {
      const anchor = this.cats?.worldAnchor(seat);
      if (!anchor) {
        lighting.removeShadow(this.catShadows[seat]!);
        this.catShadows.splice(seat, 1);
        seat--;
        continue;
      }
      const feetY = anchor.y + 22;
      lighting.updateShadow(this.catShadows[seat]!, anchor.x, feetY, yDepth(feetY));
    }
    for (let seat = this.catShadows.length; seat < 2; seat++) {
      const anchor = this.cats?.worldAnchor(seat);
      if (!anchor) break;
      const feetY = anchor.y + 22;
      this.catShadows.push(lighting.attachShadow(anchor.x, feetY, yDepth(feetY)));
    }
  }

  override update(_t: number, deltaMs: number): void {
    this.cart?.updateLayout(this.cameras.main);
    const bridge = this.bridge;
    if (!bridge) return;
    if (bridge.getState().phase === 'service' && !bridge.paused && !document.hidden)
      bridge.advance(deltaMs);
    this.updateBudget(deltaMs);
    this.cats?.sync(bridge.getState().day);
    this.syncShadows();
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
    this.catShadows.length = 0;
    this.lighting?.destroy();
    this.lighting = undefined;
    this.cart?.destroy();
    this.cart = undefined;
    this.cats?.destroy();
    this.cats = undefined;
  }

  private updateCamera(): void {
    const camera = applyWorldCamera(
      this.cameras.main,
      this.vp.stage,
      ROOM_SIZES[this.room],
      this.vp.effDpr,
      this.followTarget,
    );
    this.registry.set('v2WorldCamera', camera);
    this.cart?.updateLayout(this.cameras.main);
  }

  private draw(): void {
    const room = ROOM_SIZES[this.room];
    const col = (hex: string): number => Number.parseInt(hex.slice(1), 16);
    this.backdrop?.destroy();
    this.floor?.destroy();
    this.cart?.destroy();
    this.cart = undefined;
    // The camera is clipped to vp.stage and works in room texel space: geometry
    // must be expressed in texels, not device pixels.
    this.backdrop = this.add
      .rectangle(0, 0, room.w, room.h, col(PALETTE_V2.nightDeep))
      .setOrigin(0)
      .setDepth(-3000);
    if (this.room === 'cart') {
      this.cart = createCartStage(this);
      this.floor = undefined;
      return;
    }
    this.floor = this.add
      .rectangle(0, 0, room.w, room.h, col(PALETTE_V2.shadowSlate))
      .setOrigin(0)
      .setDepth(-2000)
      .setStrokeStyle(2, col(PALETTE_V2.woodUmber));
  }
}
