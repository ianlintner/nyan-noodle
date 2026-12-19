import Phaser from 'phaser';
import { PALETTE_V2 } from '../../theme/paletteV2';
import type { V2Flags } from '../boot/flag';
import { preloadV2Assets } from '../boot/preload';
import { ROOM_SIZES, type RoomId, type ViewportModel } from '../boot/viewport';
import { applyWorldCamera, type FollowTarget } from './camera';

/** Minimal G1.1 room: a night backdrop plus a floor/counter placeholder for the chosen room. */
export class WorldScene extends Phaser.Scene {
  private vp!: ViewportModel;
  private room: RoomId = 'cart';
  private backdrop?: Phaser.GameObjects.Rectangle;
  private floor?: Phaser.GameObjects.Rectangle;
  private followTarget?: FollowTarget;

  constructor() {
    super('world');
  }

  /** Sets the world-space point the camera centres on whenever Z exceeds fit. */
  setFollowTarget(target: FollowTarget | undefined): void {
    this.followTarget = target;
    if (this.backdrop) this.updateCamera();
  }

  /** Queue shared v2 assets before the scene creates its geometry. */
  preload(): void {
    // Always queue the atlas; the font and atlas are each guarded internally
    // so this is safe to call on every launch (including rotation relaunches).
    preloadV2Assets(this);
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
    if (!this.backdrop) return;
    this.draw();
    this.updateCamera();
  }

  private updateCamera(): void {
    applyWorldCamera(
      this.cameras.main,
      this.vp.stage,
      ROOM_SIZES[this.room],
      this.vp.effDpr,
      this.followTarget,
    );
  }

  private draw(): void {
    const room = ROOM_SIZES[this.room];
    const col = (hex: string): number => Number.parseInt(hex.slice(1), 16);
    this.backdrop?.destroy();
    this.floor?.destroy();
    // The camera is clipped to vp.stage and works in room texel space: geometry
    // must be expressed in texels, not device pixels.
    this.backdrop = this.add
      .rectangle(0, 0, room.w, room.h, col(PALETTE_V2.nightDeep))
      .setOrigin(0);
    this.floor = this.add
      .rectangle(0, 0, room.w, room.h, col(PALETTE_V2.shadowSlate))
      .setOrigin(0)
      .setStrokeStyle(2, col(PALETTE_V2.woodUmber));
  }
}
