import type Phaser from 'phaser';
import type { ToppingId } from '@nyan-noodle/sim';
import { ATLAS_KEY } from '../shop/CatActor';
import { PALETTE } from '../theme/palette';
import { FONT_FAMILY } from '../theme/hud';
import type { Rect } from './layout';
import { stageBar, stageVessels, toppingRowY } from './layout';
import type { CookStage } from './touch';
import { bowlFrame, TOPPING_ART } from './toppingArt';

export { bowlFrame, TOPPING_ART } from './toppingArt';

/** True when the OS or the v2 flag asks for reduced motion. */
export function prefersReducedMotion(scene: Phaser.Scene): boolean {
  const flags = scene.registry.get('v2Flags') as { reducedMotion?: boolean } | undefined;
  return (
    flags?.reducedMotion === true ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  );
}

interface Sprite {
  image: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

/**
 * All kitchen assembly art other than the gauge and the two fixed vessels.
 * Kept here so ServiceScene stays under the architecture line cap: the scene
 * only owns state and calls `sync` / `servePop` / `destroy`.
 */
export class KitchenArt {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private bowl: Phaser.GameObjects.Image;
  private slots: Sprite[] = [];
  private pads: Sprite[] = [];
  private pops: Phaser.GameObjects.GameObject[] = [];
  private frame = 'food/bowl_shoyu';
  private labels: string[] = [];

  /** Read-only art state for the e2e bridge. */
  view(): { bowlFrame: string; toppingLabels: string[]; popCount: number } {
    return { bowlFrame: this.frame, toppingLabels: [...this.labels], popCount: this.pops.length };
  }

  constructor(private readonly scene: Phaser.Scene) {
    this.bowl = scene.add.image(0, 0, ATLAS_KEY, 'food/bowl_shoyu').setScale(2).setVisible(false);
    this.objects.push(this.bowl);
  }

  /**
   * Rebuild the bowl and topping slots for the current stage/order. The pot and
   * basket stay in place inside `cooking`; the bowl and placed toppings layer
   * cleanly below the gauge and beside the vessels.
   */
  sync(
    cooking: Rect,
    stage: CookStage,
    recipeId: string,
    required: readonly ToppingId[],
    applied: readonly ToppingId[],
    pad: Rect,
    active: boolean,
  ): void {
    this.slots.forEach((s) => {
      s.image.destroy();
      s.label.destroy();
    });
    this.slots = [];
    this.pads.forEach((s) => {
      s.image.destroy();
      s.label.destroy();
    });
    this.pads = [];
    const showing = stage === 'toppings' || stage === 'serve';
    this.frame = bowlFrame(recipeId);
    this.labels = showing ? required.map((id) => TOPPING_ART[id]!.label) : [];
    this.bowl.setVisible(showing).setFrame(this.frame);
    if (!showing) return;

    const vessels = stageVessels(cooking, stageBar(cooking));
    const bowlX = vessels.pot.x + 16;
    const bowlY = vessels.pot.y + 20;
    this.bowl.setPosition(bowlX + 16, bowlY + 24);

    required.forEach((id, i) => {
      const art = TOPPING_ART[id]!;
      const x = cooking.x + 8 + i * 20;
      const y = toppingRowY(bowlY, cooking);
      const image = this.scene.add
        .image(x, y, ATLAS_KEY, art.frame)
        .setScale(1)
        .setAlpha(i < applied.length ? 1 : 0.55);
      const label = this.scene.add
        // Names go under the icons in two alternating lines. Rows are 10 native px apart so
        // the 8px glyphs never touch, even when neighbouring toppings are both named.
        // The payout text takes this place once the bowl is served.
        .text(x - 6, y + (i % 2 === 0 ? 8 : 18), art.label, {
          fontFamily: FONT_FAMILY,
          fontSize: '8px',
          color: i < applied.length ? PALETTE.ink : PALETTE.slate,
        })
        .setVisible(active);
      this.slots.push({ image, label });
      this.objects.push(image, label);
    });

    const topW = pad.w / 6;
    required.forEach((id, i) => {
      const art = TOPPING_ART[id]!;
      const cx = pad.x + i * topW + topW / 2;
      const image = this.scene.add
        // Art above the name, with the number now pushed to the pad's bottom edge: no glyph
        // sits on top of another sprite or label in either the landscape or portrait layout.
        .image(cx, pad.y + 12, ATLAS_KEY, art.frame)
        .setScale(1)
        .setVisible(active && stage === 'toppings');
      const label = this.scene.add
        .text(cx, pad.y + 21, art.label, {
          fontFamily: FONT_FAMILY,
          fontStyle: 'bold',
          fontSize: '8px',
          color: PALETTE.ink,
        })
        .setOrigin(0.5, 0)
        .setVisible(active && stage === 'toppings');
      this.pads.push({ image, label });
      this.objects.push(image, label);
    });
  }

  /** Brief coin + star feedback near the bowl zone; static under reduced motion. */
  servePop(cooking: Rect, won: boolean): void {
    this.pops.forEach((o) => o.destroy());
    this.pops = [];
    const vessels = stageVessels(cooking, stageBar(cooking));
    const x = vessels.basket.x + 16;
    const y = vessels.basket.y + 24;
    const frames = won ? ['icon/coin', 'icon/star'] : ['icon/coin'];
    frames.forEach((frame, i) => {
      const image = this.scene.add
        .image(x + i * 12, y - i * 14, ATLAS_KEY, frame)
        .setScale(2)
        .setAlpha(won ? 1 : 0.5);
      this.pops.push(image);
      this.objects.push(image);
    });
    if (prefersReducedMotion(this.scene)) {
      // Static hold, then a plain fade: no bounce or travel.
      this.scene.tweens.add({
        targets: this.pops,
        alpha: 0,
        duration: 900,
        delay: 500,
        onComplete: () => {
          this.pops.forEach((o) => o.destroy());
          this.pops = [];
        },
      });
      return;
    }
    this.scene.tweens.add({
      targets: this.pops,
      y: '-=16',
      scale: 2.6,
      duration: 320,
      ease: 'Back.easeOut',
      yoyo: false,
    });
    this.scene.tweens.add({
      targets: this.pops,
      alpha: 0,
      duration: 620,
      delay: 420,
      onComplete: () => {
        this.pops.forEach((o) => o.destroy());
        this.pops = [];
      },
    });
  }

  destroy(): void {
    this.objects.forEach((o) => o.destroy());
    this.objects.length = 0;
    this.slots = [];
    this.pads = [];
    this.pops = [];
  }
}
