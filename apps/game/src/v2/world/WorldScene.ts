import Phaser from 'phaser';
import { PALETTE_V2 } from '../../theme/paletteV2';
import type { V2Flags } from '../boot/flag';
import { preloadV2Atlases } from '../boot/atlasFrame';
import { preloadV2Assets } from '../boot/preload';
import { ROOM_SIZES, type RoomId, type ViewportModel } from '../boot/viewport';
import { applyWorldCamera, type FollowTarget } from './camera';
import { createCartStage, type CartStageHandle } from './cartStage';

/** Thin v2 world orchestrator: camera fitting plus the room's stage layer. */
export class WorldScene extends Phaser.Scene {
  private vp!: ViewportModel;
  private room: RoomId = 'cart';
  private backdrop?: Phaser.GameObjects.Rectangle;
  private floor?: Phaser.GameObjects.Rectangle;
  private cart?: CartStageHandle;
  private followTarget?: FollowTarget;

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
    this.draw();
    this.updateCamera();
    // World first; UiScene starts cleanly above it on launch.
    this.scene.launch('ui');
  }

  onViewportChange(vp: ViewportModel): void {
    this.vp = vp;
    if (!this.backdrop && !this.cart) return;
    this.draw();
    this.updateCamera();
  }

  override update(): void {
    this.cart?.updateLayout(this.cameras.main);
  }

  shutdown(): void {
    this.cart?.destroy();
    this.cart = undefined;
  }

  private updateCamera(): void {
    applyWorldCamera(
      this.cameras.main,
      this.vp.stage,
      ROOM_SIZES[this.room],
      this.vp.effDpr,
      this.followTarget,
    );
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
