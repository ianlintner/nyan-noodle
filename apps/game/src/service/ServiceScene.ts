import Phaser from 'phaser';
import { MIN_ACCEPT_QUALITY, settleBowl, traitQualityBar, type ToppingId } from '@nyan-noodle/sim';
import { isPortrait } from '../config';
import { PALETTE, PANEL_TEXT } from '../theme/palette';
import { session } from '../meta/session';
import { installCoach } from '../meta/coach';
import { audio } from '../audio/manager';
import { installPause } from '../audio/pause';
import { persistAudioSettings } from '../audio/controller';
import { backdrop } from '../meta/ui';
import { SHOP_SCENE_KEY } from '../shop/ShopScene';
import { ATLAS_KEY } from '../shop/CatActor';
import { ATLAS_JSON, ATLAS_PNG } from '../assets';
import { CookGauges, frameElapsedMs } from './gauges';
import { emptyBrothHold, requiredToppings, sampleBroth, toMeasurements } from './measure';
import { serviceRail, drawServiceRail, type ServiceTicket } from './tickets';
import { buildServiceHud } from './hud';
import { hintCopy, introCopy, stageCopy, usesTouchWords } from './hint';
import { KitchenArt } from './toppingSprites';
import { exposeServiceDebugApi, readStageArt, type ServiceDebugView } from './debugApi';
import { serviceLayout, stageBar, type ServiceLayout } from './layout';
import type { CookStage, ServiceTouchControls } from './touch';
import {
  BROTH_HI,
  BROTH_LO,
  BROTH_SAMPLES,
  drawBroth,
  drawNoodles,
  drawToppings,
} from './stageView';
export const SERVICE_SCENE_KEY = 'ServiceScene';

/** The three cooking minigames, run in order for each selected ticket. */
type Stage = CookStage;

const RUSH_THRESHOLD_BEATS = 30;

interface ServiceParams {
  seed: number;
  count: number;
}

/** Interactive service phase: ticket rail, three cooking minigames and a sim-scored serve. */
export class ServiceScene extends Phaser.Scene {
  private params: ServiceParams = { seed: 2026, count: 4 };
  /** Public for the e2e bridge in `service/debugApi.ts`. */
  inSession = false;
  tickets: ServiceTicket[] = [];
  qualities: (number | null)[] = [];
  private todayLines: string[] = [];
  activeIdx = -1;
  completed = new Set<number>();
  stage: Stage = 'broth';
  layout!: ServiceLayout;
  private touch?: ServiceTouchControls;
  private touchHolding = false;
  uiObjects: Phaser.GameObjects.GameObject[] = [];

  private readonly onViewportOrientation = (portrait: boolean): void => {
    if (portrait !== this.layout.portrait) this.relayout();
  };

  brothHold = emptyBrothHold;
  readonly gauges = new CookGauges();
  private touchWords = false;
  toppingSequence: ToppingId[] = [];
  required: readonly ToppingId[] = [];

  streak = 0;
  coins = 0;
  private beats = 0;

  railButtons: Phaser.GameObjects.Container[] = [];
  private railRings: Phaser.GameObjects.Rectangle[] = [];
  private stageG!: Phaser.GameObjects.Graphics;
  stageVessels!: { pot: Phaser.GameObjects.Image; basket: Phaser.GameObjects.Image };
  stageText!: Phaser.GameObjects.Text;
  statusText!: Phaser.GameObjects.Text;
  hintText!: Phaser.GameObjects.Text;
  private kitchenArt!: KitchenArt;
  private keys!: Record<
    'SPACE' | 'W' | 'ONE' | 'TWO' | 'THREE' | 'FOUR' | 'FIVE' | 'SIX',
    Phaser.Input.Keyboard.Key
  >;

  constructor() {
    super(SERVICE_SCENE_KEY);
  }

  init(data: { session?: boolean }): void {
    this.inSession = data?.session === true && session.active;
    this.tickets = [];
    this.qualities = [];
    this.activeIdx = -1;
    this.completed = new Set();
    this.stage = 'broth';
    this.streak = 0;
    this.coins = 0;
    this.railButtons = [];
  }

  preload(): void {
    // The ticket rail draws cat portraits and dish icons from the shared atlas; when
    // booting straight into `?scene=service` this scene is first and must load it itself.
    this.load.atlas(ATLAS_KEY, ATLAS_PNG, ATLAS_JSON);
  }

  create(): void {
    audio.setMusicMode('service');
    const q = new URLSearchParams(window.location.search);
    this.params = {
      seed: Number(q.get('seed') ?? 2026) || 2026,
      count: Math.min(8, Math.max(1, Number(q.get('count') ?? 4) || 4)),
    };
    this.cameras.main.setBackgroundColor(PALETTE.nightBlue);
    backdrop(this);
    this.keys = this.input.keyboard!.addKeys(
      'SPACE,W,ONE,TWO,THREE,FOUR,FIVE,SIX',
    ) as unknown as ServiceScene['keys'];
    this.buildTickets();
    this.buildUi();
    installCoach(this, 'kitchen', session.coach);
    installPause(this, persistAudioSettings);
    exposeServiceDebugApi(this, this);
    this.registry.set('serviceReady', true);
    this.game.events.on('viewport-orientation', this.onViewportOrientation);
    this.events.once('shutdown', () => {
      this.registry.set('serviceReady', false);
      this.game.events.off('viewport-orientation', this.onViewportOrientation);
    });
  }

  // --- setup ---------------------------------------------------------------

  private buildTickets(): void {
    const rail = serviceRail(this.inSession, this.params.seed, this.params.count);
    this.tickets = rail.tickets;
    this.todayLines = rail.todayLines;
    this.qualities = this.tickets.map(() => null);
  }

  private buildUi(): void {
    this.layout = serviceLayout(isPortrait());
    this.touchWords = usesTouchWords(this.layout.portrait);
    const hud = buildServiceHud({
      scene: this,
      layout: this.layout,
      inSession: this.inSession,
      todayLines: this.todayLines,
      intro: introCopy(this.inSession, this.touchWords, () => session.state.clock.day),
      required: this.required,
      onHold: (on) => (this.touchHolding = on),
      onStop: () => this.pressStop(),
      onTopping: (i) => this.addToppingByIndex(i),
      onServe: () => this.serve(),
      onOpenDoors: () => this.openDoors(),
    });
    this.stageG = hud.stageG;
    this.stageVessels = hud.vessels;
    this.stageText = hud.stageText;
    this.statusText = hud.statusText;
    this.hintText = hud.hintText;
    this.touch = hud.touch;
    this.uiObjects = hud.objects;
    this.kitchenArt = new KitchenArt(this);
    this.drawRail();
    this.drawStage();
  }

  /** Rebuild HUD for the new orientation while keeping tickets and cooking progress. */
  private relayout(): void {
    const status = this.statusText.text;
    const statusColor = this.statusText.style.color;
    // Rebuild every stage prompt in the new wording; keep only a served result.
    const result =
      this.activeIdx >= 0 && this.completed.has(this.activeIdx) ? this.stageText.text : null;
    this.touch?.destroy();
    this.kitchenArt.destroy();
    this.uiObjects.forEach((o) => o.destroy());
    this.buildUi();
    this.hintText.setText(hintCopy(this.touchWords, this.required.length || 3));
    this.stageText.setText(
      result ?? introCopy(this.inSession, this.touchWords, () => session.state.clock.day),
    );
    if (!result && this.activeIdx >= 0) this.say(this.stage);
    this.statusText.setText(status).setColor(statusColor);
    this.drawStage();
  }

  private drawStage(): void {
    this.stageVessels.pot.setVisible(this.activeIdx >= 0 && this.stage !== 'noodles');
    this.stageVessels.basket.setVisible(this.activeIdx >= 0 && this.stage === 'noodles');
    if (this.activeIdx < 0) return;
    const bar = stageBar(this.layout.cooking);
    if (this.stage === 'broth')
      drawBroth(this.stageG, this.gauges.heat, this.brothHold.samples, bar);
    else if (this.stage === 'noodles')
      drawNoodles(this.stageG, this.tickets[this.activeIdx]!.doneness, this.gauges.sweep, bar);
    else drawToppings(this.stageG, this.required.length, this.toppingSequence.length, bar);
    const ticket = this.tickets[this.activeIdx];
    this.kitchenArt.sync(
      this.layout.cooking,
      this.stage,
      ticket?.order.recipeId ?? 'shoyu',
      this.required,
      this.toppingSequence,
      this.layout.touch,
      !this.completed.has(this.activeIdx),
    );
  }

  private drawRail(): void {
    this.railButtons.forEach((b) => b.destroy());
    this.railRings.forEach((r) => r.destroy());
    const { buttons, rings } = drawServiceRail(
      this,
      this.tickets,
      this.activeIdx,
      this.completed,
      this.layout.railRows,
      (i) => this.select(i),
    );
    this.railButtons = buttons;
    this.railRings = rings;
  }

  // --- ticket selection & stage machine ------------------------------------

  select(i: number): void {
    if (i < 0 || i >= this.tickets.length || this.completed.has(i)) return;
    this.activeIdx = i;
    this.stage = 'broth';
    this.brothHold = emptyBrothHold;
    this.gauges.reset();
    this.toppingSequence = [];
    const ticket = this.tickets[i]!;
    this.required = requiredToppings(ticket.order.recipeId, ticket.order.extraToppings);
    this.hintText.setText(hintCopy(this.touchWords, this.required.length));
    this.beats = 0;
    this.say('broth');
    this.statusText.setText('');
    this.drawRail();
  }

  /** Leave the kitchen: the shop plays today's service with the hand-cooked bowls. */
  openDoors(): void {
    if (!this.inSession) return;
    this.scene.start(SHOP_SCENE_KEY, {
      session: true,
      mode: 'service',
      chefQualities: [...this.qualities],
    });
  }

  // --- per-frame update ----------------------------------------------------

  override update(_time: number, deltaMs: number): void {
    // Phaser gives Scene.update a smoothed delta; rawDelta is the elapsed frame
    // time, so the broth and noodle timings do not depend on refresh rate.
    const elapsedMs = frameElapsedMs(this.game.loop.rawDelta, deltaMs);
    this.touch?.update(
      this.stage,
      this.required.length,
      this.activeIdx >= 0 && !this.completed.has(this.activeIdx),
    );
    if (this.activeIdx < 0) return;
    this.beats += elapsedMs / 250;
    const k = this.keys;
    [k.ONE, k.TWO, k.THREE, k.FOUR, k.FIVE, k.SIX].forEach((key, i) => {
      if (Phaser.Input.Keyboard.JustDown(key)) this.addToppingByIndex(i);
    });
    if (Phaser.Input.Keyboard.JustDown(k.SPACE)) {
      if (this.stage === 'noodles') this.pressStop();
      else if (this.stage === 'serve') this.serve();
    }
    if (this.stage === 'broth') this.updateBroth(elapsedMs);
    else if (this.stage === 'noodles') {
      this.gauges.sweepFor(elapsedMs);
      this.drawStage();
    }
  }

  private updateBroth(deltaMs: number): void {
    const heating = this.keys.SPACE.isDown || this.keys.W.isDown || this.touchHolding;
    this.gauges.heatFor(deltaMs, heating, this.beats, () => {
      this.sampleBroth();
      return this.stage === 'broth';
    });
    this.drawStage();
  }

  sampleBroth(): void {
    this.brothHold = sampleBroth(this.brothHold, this.gauges.heat, BROTH_LO, BROTH_HI);
    if (this.brothHold.samples >= BROTH_SAMPLES) this.advanceBroth();
    else this.drawStage();
  }

  // --- input handlers (mouse + keyboard + e2e share these) -----------------

  addToppingByIndex(index: number): void {
    if (index < 0 || index >= this.required.length) return;
    this.addTopping(this.required[index]!);
  }

  addTopping(id: ToppingId): void {
    if (this.stage !== 'toppings') return;
    this.toppingSequence = [...this.toppingSequence, id];
    audio.play('topping');
    this.drawStage();
    if (this.toppingSequence.length >= this.required.length) {
      this.stage = 'serve';
      this.drawStage();
      this.say('serve');
    }
  }

  /** Player input only: a heat pulse that outlives the broth must not stop raw noodles. */
  private pressStop(): void {
    if (this.gauges.canStop) this.stopNoodles();
  }

  private say(stage: Stage): void {
    this.stageText.setText(stageCopy(stage, this.touchWords, this.required.length));
  }

  stopNoodles(): void {
    if (this.stage !== 'noodles') return;
    this.gauges.stopped = true;
    this.stage = 'toppings';
    audio.play('boil');
    this.toppingSequence = [];
    this.drawStage();
    this.say('toppings');
  }

  private advanceBroth(): void {
    this.stage = 'noodles';
    audio.play('sizzle');
    this.gauges.startNoodles();
    this.say('noodles');
    this.drawStage();
  }

  serve(): void {
    const ticket = this.tickets[this.activeIdx];
    if (!ticket || this.completed.has(this.activeIdx)) return;
    if (this.stage !== 'serve' && this.toppingSequence.length < this.required.length) return;
    const cooked = toMeasurements(
      this.brothHold,
      { stoppedAt: this.gauges.stopped ? this.gauges.sweep : 0 },
      { applied: this.toppingSequence },
      ticket.doneness,
    );
    const payout = settleBowl(
      ticket.order.recipeId,
      ticket.order.extraToppings,
      ticket.order.price,
      cooked,
      this.streak,
      Math.floor(this.beats),
      RUSH_THRESHOLD_BEATS,
      MIN_ACCEPT_QUALITY + (ticket.isRegular ? traitQualityBar(ticket.trait) : 0),
    );
    this.qualities[this.activeIdx] = payout.quality;
    if (payout.failed) {
      audio.play('serveFail');
      this.streak = 0;
      this.statusText
        .setText(`Quality ${payout.quality} — FAILED. Combo reset.`)
        .setColor(PALETTE.chiliRed);
    } else {
      this.streak += 1;
      const gain = ticket.order.price + payout.bonusCoins;
      this.coins += gain;
      audio.play(payout.quality >= 90 ? 'servePerfect' : 'serveOk');
      if (payout.bonusCoins > 0) audio.play('coins');
      this.statusText
        .setText(
          `+${gain} (price ${ticket.order.price}, tip ${payout.bonusCoins})\ncombo x${payout.comboMultiplier.toFixed(2)}  total ${this.coins}`,
        )
        .setColor(PALETTE[PANEL_TEXT.gold]);
    }
    this.completed.add(this.activeIdx);
    this.kitchenArt.servePop(this.layout.cooking, !payout.failed);
    this.stage = 'serve';
    this.drawStage();
    const next = this.inSession ? 'Next ticket,\nor Open doors!' : 'Pick another ticket.';
    this.stageText.setText(`Quality ${payout.quality}/100. ${payout.weakest.label}. ${next}`);
    this.drawRail();
  }

  /** Native-space text/sprite bounds used by the kitchen-stage art e2e gate. */
  get kitchenArtView(): { bowlFrame: string; toppingLabels: string[]; popCount: number } {
    return this.kitchenArt.view();
  }

  stageArt(): ReturnType<ServiceDebugView['stageArt']> {
    return readStageArt(this);
  }
}
