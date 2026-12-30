import Phaser from 'phaser';
import {
  NEIGHBOUR_PANTRY_BOWLS,
  PRICE_STEP,
  RECIPES,
  RECIPE_UNLOCKS,
  STOCK_BOWL_COST,
  adjustPrice,
  buyStock,
  describeProgressionError,
  effectiveMenu,
  getTier,
  neighbourPantry,
  openingPending,
  pantryOffer,
  playerCapacity,
  salePrice,
  staffCapacity,
  stockCap,
  toggleMenu,
} from '@nyan-noodle/sim';
import type { ActionResult, RecipeId, SimState } from '@nyan-noodle/sim';
import {
  NATIVE_HEIGHT,
  NATIVE_WIDTH,
  PREP_PORTRAIT_HEIGHT,
  PREP_PORTRAIT_WIDTH,
  isPortrait,
} from '../config';
import { PANEL_TEXT } from '../theme/palette';
import { createButton, drawPanel, pixelText } from '../theme/hud';
import { rowIcon } from './rowArt';
import { audio } from '../audio/manager';
import { SERVICE_SCENE_KEY } from '../service/ServiceScene';
import { drawGoalsPanel, exposeGoalsApi } from './goalsPanel';
import { session } from './session';
import { installCoach } from './coach';
import { SCENE_KEYS, backdrop, loadAtlas, messageLine, starsNumber } from './ui';
import { ATLAS_KEY } from '../shop/CatActor';

export const PREP_SCENE_KEY = SCENE_KEYS.prep;

const RECIPE_IDS: readonly RecipeId[] = ['shoyu', 'miso', 'tonkotsu'];

function setPrepPortrait(portrait: boolean): void {
  (window as unknown as { __nyanSetPrepPortrait?: (p: boolean) => void }).__nyanSetPrepPortrait?.(
    portrait,
  );
}

/** Prep phase: choose the menu, set prices, buy stock, then open the shop. */
export class PrepScene extends Phaser.Scene {
  private dynamic: Phaser.GameObjects.GameObject[] = [];
  private msg!: ReturnType<typeof messageLine>;
  private portrait = false;
  /** The state last painted on screen, so a save that settles late can tell whether the
   * player is still looking at something newer. */
  private shown: unknown = null;

  constructor() {
    super(PREP_SCENE_KEY);
  }

  preload(): void {
    loadAtlas(this);
  }

  create(): void {
    if (openingPending(session.state)) {
      this.scene.start(SCENE_KEYS.milestone);
      return;
    }
    this.portrait = isPortrait();
    // Switch the canvas to the tall frame before drawing so the first paint
    // already uses portrait geometry; shutdown restores the landscape frame.
    setPrepPortrait(this.portrait);
    audio.setMusicMode('prep');
    const frame = this.portrait
      ? { width: PREP_PORTRAIT_WIDTH, height: PREP_PORTRAIT_HEIGHT }
      : { width: NATIVE_WIDTH, height: NATIVE_HEIGHT };
    backdrop(this, frame.width, frame.height);
    this.msg = messageLine(this, this.portrait ? 405 : 34, frame.width);
    // Paint over the one-time coach callout, which shares the y=34 band.
    this.msg.text.setDepth(960);
    this.render();
    // A save that failed before a rotation must stay visible after it.
    if (session.saveFailed) {
      this.msg.say('Could not save - use Export on the title screen', false);
    }
    installCoach(this, 'prep', session.coach);
    this.exposeDebugApi();
    exposeGoalsApi();
    this.registry.set('prepReady', true);
    this.registry.set('prepSaved', !session.savePending && !session.saveFailed);
    this.events.once('shutdown', () => {
      this.registry.set('prepReady', false);
      setPrepPortrait(false);
    });
    // Rotation while in Prep: redraw in the other frame (the boot refit
    // already resized the canvas; restart repaints in the new geometry).
    this.game.events.on('viewport-orientation', this.onOrientation, this);
    this.events.once('shutdown', () =>
      this.game.events.off('viewport-orientation', this.onOrientation, this),
    );
  }

  private onOrientation(portrait: boolean): void {
    if (portrait !== this.portrait && this.sys.isActive()) {
      this.portrait = portrait;
      setPrepPortrait(portrait);
      this.scene.restart();
    }
  }

  private apply(result: ActionResult): void {
    if (!result.ok) return this.msg.say(describeProgressionError(result.reason), false);
    session.update(result.state);
    this.msg.say('');
    this.persist();
    this.render();
  }

  private persist(): void {
    this.registry.set('prepSaved', false);
    void session.save().then((outcome) => {
      if (session.saveAttempts !== outcome.attempt) return;
      this.registry.set('prepSaved', outcome.ok);
      if (!outcome.ok && this.sys.isActive() && session.state === this.shown) {
        this.msg.say('Could not save - use Export on the title screen', false);
      }
    });
  }

  private render(): void {
    for (const o of this.dynamic) o.destroy();
    const before = new Set(this.children.list);
    this.draw();
    this.shown = session.state;
    this.dynamic = this.children.list.filter((o) => !before.has(o) && !o.getData('nyanCoach'));
  }

  /** Prep button whose label is actually drawn at scale 2 where the face fits it. */
  private btn(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    onClick: () => void,
  ): void {
    // Courier advances 0.6em: at scale 2 a label needs 9.6px/char. Pick
    // scale 2 only when the ink (plus 4px padding each side) fits the face,
    // so a label can never overflow its button in either orientation.
    const scale: 1 | 2 = label.length * 9.6 + 8 <= w ? 2 : 1;
    createButton(this, x, y, w, h, label, onClick, { textScale: scale });
  }

  private draw(): void {
    const s = session.state;
    const menu = effectiveMenu(s);
    pixelText(this, 8, this.portrait ? 2 : 6, `Day ${s.clock.day} - Prep`, {
      token: 'lanternYellow',
      scale: this.portrait ? 2 : 1,
    });
    if (this.portrait) {
      // Two rows: Day (scale 2) at y=2 ends above y=21 for any day count,
      // coins at y=21 ends above the callout at y=32. A single row cannot
      // hold a two-digit Day (~133px) plus a five-digit coin count before
      // the Full screen button at x=182.
      pixelText(this, 8, 21, `${s.economy.fishCoins} coins`, { token: 'cream' });
    } else {
      // Coins/stars only: the tier name duplicates the Goals panel title and
      // at late tiers its right-aligned text ran onto the Full screen button.
      pixelText(
        this,
        120,
        8,
        `${s.economy.fishCoins} coins   ${starsNumber(s.economy.reputation)}/5`,
        {
          token: 'cream',
        },
      );
    }
    if (this.portrait) {
      this.drawPortrait(s, menu);
    } else {
      this.drawLandscape(s, menu);
    }
  }

  private drawLandscape(s: SimState, menu: readonly RecipeId[]): void {
    // Panels 48..172 (below the y=34 message/callout band); Goals 176..228;
    // footer 236..270. The header band (y=2..32) holds Day/help/coins/Full
    // screen only; the message line owns y=34, clear of the header and panels.
    const menuPanel = drawPanel(this, 6, 48, 288, 124, { title: 'Menu & prices' });
    let y = menuPanel.content.y + 4;
    for (const id of RECIPE_IDS) {
      this.recipeRow(id, menuPanel.content.x + 4, y, menu.includes(id), false);
      y += 32;
    }
    const stockPanel = drawPanel(this, 302, 48, 172, 124, { title: 'Stock & kitchen' });
    const cx = stockPanel.content.x;
    let sy = stockPanel.content.y + 4;
    const cap = stockCap(s.tierId);
    rowIcon(this, cx, sy, 'food/bowl_empty', undefined, 0.5);
    pixelText(this, cx + 20, sy + 1, `Stock: ${s.stock}/${cap} bowls`);
    sy += 11;
    rowIcon(this, cx, sy, 'icon/coin', undefined, 0.5);
    pixelText(this, cx + 20, sy + 1, `Ingredients ${STOCK_BOWL_COST}c per bowl`, {
      token: 'slate',
    });
    sy += 10;
    this.btn(cx, sy, 72, 30, 'Buy 5', () => this.apply(buyStock(session.state, 5)));
    this.btn(cx + 76, sy, 72, 30, 'Buy 10', () => this.apply(buyStock(session.state, 10)));
    sy += 30;
    this.btn(cx, sy, 72, 30, 'Fill', () => this.apply(buyStock(session.state, cap)));
    if (pantryOffer(s)) {
      // Face (cx+76, sy), 72x30; pantry.spec.ts clicks its real centre.
      // Short label: the full "Take 5 free bowls" cannot fit a scale-2 face.
      this.btn(cx + 76, sy, 72, 30, `${NEIGHBOUR_PANTRY_BOWLS} free`, () =>
        this.apply(neighbourPantry(session.state)),
      );
    } else {
      pixelText(this, cx + 80, sy + 1, `Seats: ${getTier(s.tierId).seats} max`, {
        token: 'slate',
      });
    }
    sy += 30;
    rowIcon(this, cx, sy, 'icon/flame', undefined, 0.5);
    pixelText(this, cx + 20, sy + 1, `You cook ${playerCapacity(s)} bowls/day`);
    sy += 11;
    rowIcon(this, cx, sy, 'icon/heart', undefined, 0.5);
    pixelText(
      this,
      cx + 20,
      sy + 1,
      s.staff.roster.length > 0
        ? `${s.staff.roster.length} staff cook ${staffCapacity(s)} more`
        : 'No staff hired yet',
      { token: 'slate' },
    );
    drawGoalsPanel(this, 6, 176, NATIVE_WIDTH - 12, 52, s, 8, 11);
    this.footer(6, 236, 120, 80, 180);
  }

  private drawPortrait(s: SimState, menu: readonly RecipeId[]): void {
    // Callout owns 32..48; menu 50..244 (56px rows, buttons at +12);
    // stock 250..404; message band 406..415; goals 416..470;
    // footer: 474..518, 522..566.
    const menuPanel = drawPanel(this, 8, 50, 304, 194, { title: 'Menu & prices' });
    let y = menuPanel.content.y + 6;
    for (const id of RECIPE_IDS) {
      this.recipeRow(id, menuPanel.content.x + 4, y, menu.includes(id), true);
      y += 56;
    }
    const stockPanel = drawPanel(this, 8, 250, 304, 154, { title: 'Stock & kitchen' });
    const cx = stockPanel.content.x;
    let sy = stockPanel.content.y + 4;
    const cap = stockCap(s.tierId);
    rowIcon(this, cx, sy, 'food/bowl_empty', undefined, 0.5);
    pixelText(this, cx + 22, sy + 1, `Stock: ${s.stock}/${cap} bowls`, { scale: 2 });
    sy += 18;
    rowIcon(this, cx, sy, 'icon/coin', undefined, 0.5);
    pixelText(this, cx + 22, sy + 1, `Ingredients ${STOCK_BOWL_COST}c per bowl`, {
      token: 'slate',
      scale: 2,
    });
    sy += 24;
    const buy = (n: number, label: string, x: number): void => {
      this.btn(x, sy, 92, 44, label, () => this.apply(buyStock(session.state, n)));
    };
    buy(5, 'Buy 5', cx);
    buy(10, 'Buy 10', cx + 98);
    buy(cap, 'Fill', cx + 196);
    sy += 44;
    if (pantryOffer(s)) {
      this.btn(cx, sy, 288, 44, `Take ${NEIGHBOUR_PANTRY_BOWLS} free bowls`, () =>
        this.apply(neighbourPantry(session.state)),
      );
    } else {
      pixelText(this, cx + 4, sy + 4, `You cook ${playerCapacity(s)} bowls/day`, { scale: 2 });
      pixelText(
        this,
        cx + 4,
        sy + 24,
        s.staff.roster.length > 0
          ? `${s.staff.roster.length} staff cook ${staffCapacity(s)} more`
          : `Seats: ${getTier(s.tierId).seats} max`,
        { token: 'slate', scale: 2 },
      );
    }
    drawGoalsPanel(this, 8, 416, 304, 54, s, 8);
    this.btn(8, 474, 150, 44, 'Upgrades', () => this.scene.start(SCENE_KEYS.upgrades));
    this.btn(162, 474, 150, 44, 'Title', () => {
      void session.save();
      this.scene.start(SCENE_KEYS.title);
    });
    this.btn(8, 522, 304, 44, 'Open the shop!', () => this.openShop());
  }

  private footer(x: number, y: number, upgradesW: number, titleW: number, openW: number): void {
    this.btn(x, y, upgradesW, 34, 'Upgrades', () => this.scene.start(SCENE_KEYS.upgrades));
    this.btn(x + upgradesW + 6, y, titleW, 34, 'Title', () => {
      void session.save();
      this.scene.start(SCENE_KEYS.title);
    });
    this.btn(NATIVE_WIDTH - openW - 6, y, openW, 34, 'Open the shop!', () => this.openShop());
  }

  private openShop(): void {
    const s = session.state;
    if (s.stock <= 0) {
      return this.msg.say(
        pantryOffer(s)
          ? "Broke and out of stock - take the neighbour's pantry"
          : 'Buy some stock first - bowls need ingredients',
        false,
      );
    }
    void session.save();
    this.scene.start(SERVICE_SCENE_KEY, { session: true });
  }

  private recipeRow(id: RecipeId, x: number, y: number, on: boolean, portrait: boolean): void {
    const s = session.state;
    const recipe = RECIPES[id];
    const owned = s.unlockedRecipes.includes(id);
    this.add
      .image(x, y, ATLAS_KEY, `food/bowl_${id}`)
      .setOrigin(0, 0)
      .setAlpha(owned ? 1 : 0.35);
    if (!owned) {
      const gate = RECIPE_UNLOCKS[id];
      pixelText(this, x + 22, y + (portrait ? 4 : 1), recipe.name, {
        token: 'slate',
        scale: portrait ? 2 : 1,
      });
      pixelText(
        this,
        x + 22,
        y + (portrait ? 24 : 12),
        `Locked: ${gate.stars} stars + ${gate.cost}c`,
        {
          token: 'chiliRed',
          scale: portrait ? 2 : 1,
        },
      );
      return;
    }
    if (portrait) {
      pixelText(this, x + 30, y + 2, recipe.name, { scale: recipe.name.length <= 8 ? 2 : 1 });
      pixelText(this, x + 286, y + 2, `${salePrice(s, id)}c`, {
        token: PANEL_TEXT.gold,
        scale: 2,
        originX: 1,
      });
      // Buttons sit on the single text line's row: 56px pitch, 44px faces.
      this.btn(x + 30, y + 12, 64, 44, on ? 'On' : 'Off', () =>
        this.apply(toggleMenu(session.state, id)),
      );
      this.btn(x + 100, y + 12, 48, 44, '-', () => this.apply(adjustPrice(session.state, id, -1)));
      this.btn(x + 154, y + 12, 48, 44, '+', () => this.apply(adjustPrice(session.state, id, 1)));
      return;
    }
    this.btn(x + 22, y, 44, 32, on ? 'On' : 'Off', () => this.apply(toggleMenu(session.state, id)));
    pixelText(this, x + 74, y + 2, recipe.name, { scale: recipe.name.length <= 8 ? 2 : 1 });
    const pct = Math.round(s.priceAdjust[id] * PRICE_STEP * 100);
    pixelText(this, x + 74, y + 16, `Mastery ${s.mastery[id]} ${pct >= 0 ? '+' : ''}${pct}%`, {
      token: 'slate',
    });
    pixelText(this, x + 212, y + 2, `${salePrice(s, id)}c`, {
      token: PANEL_TEXT.gold,
      scale: 2,
      originX: 1,
    });
    this.btn(x + 216, y, 24, 32, '-', () => this.apply(adjustPrice(session.state, id, -1)));
    this.btn(x + 244, y, 24, 32, '+', () => this.apply(adjustPrice(session.state, id, 1)));
  }

  private exposeDebugApi(): void {
    const api = {
      state: () => JSON.parse(JSON.stringify(session.state)) as unknown,
      message: () => this.msg.text.text,
      buy: (n: number) => this.apply(buyStock(session.state, n)),
      toggle: (id: RecipeId) => this.apply(toggleMenu(session.state, id)),
      price: (id: RecipeId, d: number) => this.apply(adjustPrice(session.state, id, d)),
      pantry: () => this.apply(neighbourPantry(session.state)),
      offer: () => pantryOffer(session.state),
      forceBroke: () => {
        const s = session.state;
        session.update({ ...s, stock: 0, economy: { ...s.economy, fishCoins: 0 } });
        this.render();
      },
      refresh: () => this.render(),
      openShop: () => this.scene.start(SERVICE_SCENE_KEY, { session: true }),
      upgrades: () => this.scene.start(SCENE_KEYS.upgrades),
    };
    (window as unknown as { __nyanPrep: typeof api }).__nyanPrep = api;
  }
}
