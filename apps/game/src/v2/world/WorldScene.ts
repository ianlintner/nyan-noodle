import Phaser from 'phaser';
import { PALETTE_V2 } from '../../theme/paletteV2';
import type { V2Flags } from '../boot/flag';
import { roomZoom, type RoomId, type ViewportModel } from '../boot/viewport';

/** Minimal G1.1 room: a night backdrop plus a floor/counter placeholder for the chosen room. */
export class WorldScene extends Phaser.Scene {
  private vp!: ViewportModel;
  private room: RoomId = 'cart';
  private backdrop?: Phaser.GameObjects.Rectangle;
  private floor?: Phaser.GameObjects.Rectangle;
  private counter?: Phaser.GameObjects.Rectangle;

  constructor() {
    super('world');
  }

  create(): void {
    const hook = window as unknown as { __nyanV2?: { sceneStarts?: number } };
    hook.__nyanV2 = { ...hook.__nyanV2, sceneStarts: (hook.__nyanV2?.sceneStarts ?? 0) + 1 };
    const flags = this.registry.get('v2Flags') as V2Flags | undefined;
    this.room = flags?.room ?? 'cart';
    this.vp = this.registry.get('v2Viewport') as ViewportModel;
    this.draw();
    this.cameras.main.setZoom(roomZoom(this.vp, this.room));
    this.cameras.main.centerOn(
      this.vp.stage.x + this.vp.stage.w / 2,
      this.vp.stage.y + this.vp.stage.h / 2,
    );
  }

  onViewportChange(vp: ViewportModel): void {
    this.vp = vp;
    if (!this.backdrop) return;
    this.draw();
    this.cameras.main.setZoom(roomZoom(vp, this.room));
    this.cameras.main.centerOn(vp.stage.x + vp.stage.w / 2, vp.stage.y + vp.stage.h / 2);
  }

  private draw(): void {
    const vp = this.vp;
    const col = (hex: string): number => Number.parseInt(hex.slice(1), 16);
    this.backdrop?.destroy();
    this.floor?.destroy();
    this.counter?.destroy();
    this.backdrop = this.add
      .rectangle(0, 0, vp.devW, vp.devH, col(PALETTE_V2.nightDeep))
      .setOrigin(0);
    this.floor = this.add
      .rectangle(vp.stage.x, vp.stage.y, vp.stage.w, vp.stage.h, col(PALETTE_V2.shadowSlate))
      .setOrigin(0);
    this.counter = this.add
      .rectangle(vp.counter.x, vp.counter.y, vp.counter.w, vp.counter.h, col(PALETTE_V2.woodUmber))
      .setOrigin(0);
  }
}
