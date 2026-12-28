import Phaser from 'phaser';
import { tipForQuality } from '@nyan-noodle/sim';
import type { ToppingId } from '@nyan-noodle/sim';
import { nativeScreenPoint } from '../shop/screen';
import type { emptyBrothHold } from './measure';
import type { ServiceLayout } from './layout';
import type { ServiceTicket } from './tickets';
import type { CookStage } from './touch';

export interface NativeBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface TextBox extends NativeBox {
  readonly text: string;
}

/**
 * The scene state the e2e debug bridge reads. Keeping the bridge here lets the
 * scene stay under the architecture file cap without changing what it exposes.
 */
export interface ServiceDebugView {
  readonly inSession: boolean;
  readonly stage: CookStage;
  readonly activeIdx: number;
  readonly streak: number;
  readonly coins: number;
  readonly completed: ReadonlySet<number>;
  readonly qualities: readonly (number | null)[];
  readonly tickets: readonly ServiceTicket[];
  readonly required: readonly ToppingId[];
  readonly layout: ServiceLayout;
  readonly toppingSequence: readonly ToppingId[];
  brothHold: typeof emptyBrothHold;
  /** Broth needle and noodle bar positions, writable for the debug drivers. */
  readonly gauges: { heat: number; sweep: number };
  readonly railButtons: readonly Phaser.GameObjects.Container[];
  /** Native-space bounds for the art/layout e2e gate. */
  readonly stageArt: () => {
    readonly stage: TextBox;
    readonly status: TextBox;
    readonly pot: NativeBox;
    readonly basket: NativeBox;
    readonly header: TextBox | null;
    readonly ticketNames: readonly TextBox[];
    readonly hint: TextBox;
    readonly bowlFrame: string;
    readonly toppingLabels: readonly string[];
    readonly popCount: number;
  };
  select(i: number): void;
  addTopping(t: ToppingId): void;
  addToppingByIndex(i: number): void;
  stopNoodles(): void;
  serve(): void;
  openDoors(): void;
  sampleBroth(): void;
}

/** Native-space text/sprite bounds used by the kitchen-stage art e2e gate. */
export interface StageArtView {
  readonly uiObjects: readonly Phaser.GameObjects.GameObject[];
  readonly railButtons: readonly Phaser.GameObjects.Container[];
  readonly stageText: Phaser.GameObjects.Text;
  readonly statusText: Phaser.GameObjects.Text;
  readonly hintText: Phaser.GameObjects.Text;
  readonly kitchenArtView: KitchenArtView;
  readonly stageVessels: { pot: Phaser.GameObjects.Image; basket: Phaser.GameObjects.Image };
}

export interface KitchenArtView {
  readonly bowlFrame: string;
  readonly toppingLabels: readonly string[];
  readonly popCount: number;
}

/** Read-only native bounds for the art e2e gate, kept out of ServiceScene. */
export function readStageArt(s: StageArtView): ReturnType<ServiceDebugView['stageArt']> {
  const box = (o: Phaser.GameObjects.Text | Phaser.GameObjects.Image) => {
    const b = o.getBounds();
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  };
  const textBox = (o: Phaser.GameObjects.Text) => ({ ...box(o), text: o.text });
  const headerText = s.uiObjects.find(
    (o): o is Phaser.GameObjects.Text =>
      o instanceof Phaser.GameObjects.Text && o.text === 'Cooking',
  );
  const ticketNames: ReturnType<typeof textBox>[] = [];
  for (const button of s.railButtons) {
    for (const child of button.list) {
      if (child.name === 'ticketName' && child instanceof Phaser.GameObjects.Text) {
        ticketNames.push(textBox(child));
      }
    }
  }
  return {
    stage: textBox(s.stageText),
    status: textBox(s.statusText),
    pot: box(s.stageVessels.pot),
    basket: box(s.stageVessels.basket),
    header: headerText ? textBox(headerText) : null,
    ticketNames,
    hint: textBox(s.hintText),
    bowlFrame: s.kitchenArtView.bowlFrame,
    toppingLabels: [...s.kitchenArtView.toppingLabels],
    popCount: s.kitchenArtView.popCount,
  };
}

/** Publish the same `window.__nyanService` API the e2e specs already use. */
export function exposeServiceDebugApi(host: Phaser.Scene, s: ServiceDebugView): void {
  const api = {
    inSession: () => s.inSession,
    stage: () => s.stage,
    activeIdx: () => s.activeIdx,
    streak: () => s.streak,
    coins: () => s.coins,
    completed: () => [...s.completed],
    qualities: () => [...s.qualities],
    tickets: () =>
      s.tickets.map((t) => ({
        recipeId: t.order.recipeId,
        extras: [...t.order.extraToppings],
        price: t.order.price,
        doneness: t.doneness,
      })),
    required: () => [...s.required],
    layout: () => s.layout,
    stageArt: () => s.stageArt(),
    toppingSequence: () => [...s.toppingSequence],
    broth: () => ({ ...s.brothHold, heat: s.gauges.heat }),
    noodleSweep: () => s.gauges.sweep,
    select: (i: number) => s.select(i),
    ticketScreen: (i: number) => {
      const b = s.railButtons[i]!;
      return nativeScreenPoint(host, b.x + b.width / 2, b.y + b.height / 2);
    },
    addTopping: (t: ToppingId) => s.addTopping(t),
    addToppingByIndex: (i: number) => s.addToppingByIndex(i),
    stopNoodles: () => s.stopNoodles(),
    serve: () => s.serve(),
    openDoors: () => s.openDoors(),
    /** DEBUG: drive the broth needle directly, one sample per call. */
    setBrothHeat: (h: number) =>
      void ((s.gauges.heat = Phaser.Math.Clamp(h, 0, 1)), s.sampleBroth()),
    /** DEBUG: set the noodle sweep position directly (before/after stop). */
    setNoodleSweep: (sweep: number) => void (s.gauges.sweep = sweep % 1),
    /** DEBUG: the sim's own tip for a quality/price, so e2e never re-derives the rate table. */
    tipForQuality: (quality: number, price: number) => tipForQuality(quality, price),
  };
  (window as unknown as { __nyanService: typeof api }).__nyanService = api;
}
