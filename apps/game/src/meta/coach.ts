import type Phaser from 'phaser';
import { isPortrait, NATIVE_HEIGHT } from '../config';
import { createButton, drawPanel, pixelText } from '../theme/hud';

/** `token` identifies the owning overlay so a late hide never clears a newer one. */
let activeOverlay: { kind: 'callout' | 'help'; id: CoachScene; token: object } | null = null;
/**
 * Native-space bounds of the visible callout, for the e2e de-overlap gate.
 * `token` ties the rect to the exact overlay instance: a stale scene's `hide()`
 * must never clear (or leak) the bounds of a newer scene's banner.
 */
let activeCallout: { id: CoachScene; rect: CalloutRect; token: object } | null = null;

/** Exposed for e2e: Phaser text lives on the canvas, not in the DOM. */
export interface CoachSnapshot {
  seen: CoachScene[];
  open: 'callout' | 'help' | null;
  id: CoachScene | null;
  text: string | null;
  /** Native-space rect of the open callout; null when help is open or nothing is shown. */
  calloutBounds: (CalloutRect & { id: CoachScene }) | null;
}

/** Game-side settings key; deliberately outside the sim save slot. */
export const COACH_KEY = 'nyan-noodle/coach';

export const COACH_SCENES = ['prep', 'kitchen', 'shop', 'report', 'upgrades', 'build'] as const;
export type CoachScene = (typeof COACH_SCENES)[number];
export type SeenHints = Record<CoachScene, boolean>;

export const EMPTY_HINTS: SeenHints = {
  prep: false,
  kitchen: false,
  shop: false,
  report: false,
  upgrades: false,
  build: false,
};

/** Reject malformed/stale values instead of trusting whatever is in storage. */
export function parseSeenHints(text: string | null): SeenHints {
  const seen = { ...EMPTY_HINTS };
  if (!text) return seen;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return seen;
  }
  if (typeof raw !== 'object' || raw === null) return seen;
  for (const id of COACH_SCENES) {
    seen[id] = (raw as Record<string, unknown>)[id] === true;
  }
  return seen;
}

/** Stable key order so writes never depend on insertion order. */
export function serializeSeenHints(hints: SeenHints): string {
  const ordered = {} as Record<CoachScene, boolean>;
  for (const id of COACH_SCENES) ordered[id] = hints[id] === true;
  return JSON.stringify(ordered);
}

/**
 * Combine every readable backend copy before deciding what the player has seen. Hints are
 * monotonic (once seen, always seen), so an older copy can only withhold flags; OR them all
 * rather than trusting the first backend, whose write may have failed while a fallback worked.
 */
export function mergeSeenHints(values: readonly (string | null)[]): string | null {
  const merged = { ...EMPTY_HINTS };
  let readable = false;
  for (const value of values) {
    if (value === null) continue;
    readable = true;
    const hints = parseSeenHints(value);
    for (const id of COACH_SCENES) if (hints[id]) merged[id] = true;
  }
  return readable ? serializeSeenHints(merged) : null;
}

/**
 * Tracks which first-run callouts have been shown. Reads once at boot; a failed backend
 * never blocks play, and every write is best-effort across the same stores as audio settings.
 */
export class CoachStore {
  private hints: SeenHints = { ...EMPTY_HINTS };
  private loading: Promise<void> | null = null;
  private pending: Promise<void> = Promise.resolve();
  lastError: string | null = null;

  constructor(
    private readonly get: (key: string) => Promise<string | null>,
    private readonly set: (key: string, value: string) => Promise<void>,
    private readonly remove: (key: string) => Promise<void>,
  ) {}

  ready(): Promise<void> {
    this.loading ??= this.get(COACH_KEY)
      .then((text) => {
        this.hints = parseSeenHints(text);
        this.lastError = null;
      })
      .catch((error: unknown) => {
        this.lastError = error instanceof Error ? error.message : String(error);
      });
    return this.loading;
  }

  has(id: CoachScene): boolean {
    return this.hints[id] === true;
  }

  seen(): CoachScene[] {
    return COACH_SCENES.filter((id) => this.hints[id]);
  }

  mark(id: CoachScene): void {
    if (this.hints[id]) return;
    this.hints = { ...this.hints, [id]: true };
    this.pending = this.set(COACH_KEY, serializeSeenHints(this.hints)).catch((error: unknown) => {
      this.lastError = error instanceof Error ? error.message : String(error);
    });
  }

  /** Lets tests and scene shutdown wait for the last best-effort write to settle. */
  flush(): Promise<void> {
    return this.pending;
  }

  async reset(): Promise<void> {
    this.hints = { ...EMPTY_HINTS };
    this.loading = null;
    await this.pending;
    this.pending = Promise.resolve();
    try {
      await this.remove(COACH_KEY);
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
    }
  }
}

interface CoachContent {
  readonly callout: string;
  readonly help: readonly string[];
}

const CONTENT: Record<CoachScene, CoachContent> = {
  prep: {
    callout: 'Tap recipes, buy stock, then Open the shop!',
    help: [
      'POINTER: menu On/Off, +/- price, Buy stock',
      'KEYS: no shortcuts in Prep - tap the buttons',
      'Stock is the number of bowls you can serve today.',
    ],
  },
  kitchen: {
    callout: 'Tap a ticket to start cooking',
    help: [
      'TOUCH: ticket, HOLD the heat, STOP the noodles,',
      'tap 1-6 pads in order, then SERVE.',
      'Keep the needle green; stop on the green bar.',
    ],
  },
  shop: {
    callout: 'Watch the day run - xN button sets the speed',
    help: [
      'TOUCH: drag to pan, pinch to zoom, tap the xN speed button',
      'KEYS: arrows/WASD pan, +/- zoom',
      'xN cycles speed x1-x8; Skip day ends service at once.',
    ],
  },
  report: {
    callout: 'Read takings, then start the next day',
    help: [
      'POINTER: Upgrades or Start day',
      'KEYS: no shortcuts on the report',
      'Complaints cost reputation; tips pay extra coins.',
    ],
  },
  upgrades: {
    callout: 'Spend coins and stars to grow the shop',
    help: [
      'POINTER: tap a row button to buy or train',
      'KEYS: no shortcuts in the upgrade shop',
      'Mastery lifts quality; staff add cooking capacity.',
    ],
  },
  build: {
    callout: 'Pick a tool, tap a tile, R to rotate',
    help: [
      'TOUCH: tap a tool, tap a grid cell; panel buttons move/sell/rotate',
      'KEYS: R rotate, arrows/WASD pan, +/- zoom',
      'Tap Done (or Open shop) to leave build mode.',
    ],
  },
};

/** The "?" sits in empty header space (or beside the kitchen rail). */
const BUTTON: Record<CoachScene, { x: number; y: number; w: number; h: number; calloutX: number }> =
  {
    prep: { x: 236, y: 6, w: 12, h: 12, calloutX: 100 },
    kitchen: { x: 8, y: NATIVE_HEIGHT - 42, w: 14, h: 14, calloutX: 4 },
    shop: { x: 236, y: 6, w: 12, h: 12, calloutX: 100 },
    report: { x: 4, y: 4, w: 12, h: 12, calloutX: 60 },
    upgrades: { x: 236, y: 6, w: 12, h: 12, calloutX: 100 },
    build: { x: 236, y: 6, w: 12, h: 12, calloutX: 100 },
  };

/**
 * Per-scene safe callout rectangles in native 480x270 space. The old banner at
 * y=22 sat on top of Prep/Shop/Report headers and the Kitchen order strip.
 * These sit in each scene's unused band, clear of headers, rail, HUD and buttons.
 * The "?" hit rectangles in BUTTON are deliberately unchanged.
 */
export interface CalloutRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const CALLOUT: Record<CoachScene, CalloutRect> = {
  prep: { x: 150, y: 226, w: 320, h: 16 },
  // Narrow so it fits between the cooking panel and the Open doors button.
  kitchen: { x: 166, y: 222, w: 184, h: 20 },
  shop: { x: 20, y: 78, w: 320, h: 22 },
  report: { x: 100, y: 208, w: 320, h: 22 },
  upgrades: { x: 100, y: 208, w: 320, h: 22 },
  build: { x: 20, y: 208, w: 320, h: 22 },
};

/** Portrait kitchen has a taller touch pad and a lower Open doors button. */
const PORTRAIT_KITCHEN_CALLOUT: CalloutRect = { x: 166, y: 232, w: 170, h: 20 };

/** Portrait Prep uses the 320x568 frame: help near the top, callout above the footer. */
const PORTRAIT_PREP_BUTTON = { x: 286, y: 4, w: 26, h: 26, calloutX: 8 };
const PORTRAIT_PREP_CALLOUT: CalloutRect = { x: 8, y: 512, w: 304, h: 16 };

/**
 * One call per scene. Adds a "?" help button and, on a fresh settings slot, a one-line
 * callout. Overlays are non-interactive so the existing controls keep receiving taps;
 * any tap away from "?" or any key dismisses them.
 */
export interface CoachOptions {
  /** Hide each overlay object from every camera except the HUD one (multi-camera scenes). */
  registerUi?: (object: Phaser.GameObjects.GameObject) => void;
}

export interface CoachHandle {
  /** Switch which scene's help the "?" opens (the shop flips between shop and build). */
  setContext(id: CoachScene): void;
  /** Show that scene's one-time callout, if it has not been seen on this save. */
  callout(id: CoachScene): void;
}

/** Padded hit rectangle of a scene's "?" so build input can ignore taps on it. */
export function overCoachButton(id: CoachScene, x: number, y: number, pad = 5): boolean {
  // createButton() expands touch hit areas by up to 5px via theme/hitArea.ts; the guard must
  // cover the whole expanded rectangle or a "?" tap can also edit furniture in Build mode.
  const b = BUTTON[id];
  return x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
}

type Layered = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth;

export function installCoach(
  scene: Phaser.Scene,
  initial: CoachScene,
  store: CoachStore,
  options: CoachOptions = {},
): CoachHandle {
  let id = initial;
  let overlay: Phaser.GameObjects.GameObject[] = [];
  let open: 'callout' | 'help' | null = null;
  let token: object | null = null;

  const hide = (): void => {
    for (const object of overlay) object.destroy();
    overlay = [];
    open = null;
    if (token && activeOverlay?.token === token) activeOverlay = null;
    if (token && activeCallout?.token === token) activeCallout = null;
    token = null;
  };

  /** Run a draw routine and adopt every object it adds (panel titles included). */
  const adopt = (
    kind: 'callout' | 'help',
    shown: CoachScene,
    draw: (token: object) => void,
  ): void => {
    hide();
    const before = new Set(scene.children.list);
    const next = { kind, shown };
    draw(next);
    overlay = scene.children.list.filter((o) => !before.has(o));
    for (const object of overlay) {
      (object as Layered).setDepth(object.type === 'Graphics' ? 950 : 951);
      options.registerUi?.(object);
    }
    open = kind;
    token = next;
    activeOverlay = { kind, id: shown, token: next };
  };

  const showCallout = (shown: CoachScene): void =>
    adopt('callout', shown, (owner) => {
      const rect =
        shown === 'kitchen' && isPortrait()
          ? PORTRAIT_KITCHEN_CALLOUT
          : shown === 'prep' && isPortrait()
            ? PORTRAIT_PREP_CALLOUT
            : CALLOUT[shown];
      activeCallout = { id: shown, rect, token: owner };
      drawPanel(scene, rect.x, rect.y, rect.w, rect.h);
      pixelText(scene, rect.x + 6, rect.y + Math.max(3, (rect.h - 8) / 2), CONTENT[shown].callout, {
        token: 'ink',
      });
    });

  const showHelp = (): void =>
    adopt('help', id, () => {
      drawPanel(scene, 40, 46, isPortrait() && id === 'prep' ? 240 : 400, 64, {
        title: `Help - ${id}`,
      });
      CONTENT[id].help.forEach((line, i) =>
        pixelText(scene, 46, 66 + i * 12, line, { token: i === 2 ? 'slate' : 'ink' }),
      );
    });

  const toggleHelp = (): void => (open === 'help' ? hide() : showHelp());

  const spec = initial === 'prep' && isPortrait() ? PORTRAIT_PREP_BUTTON : BUTTON[initial];
  const button = createButton(scene, spec.x, spec.y, spec.w, spec.h, '?', toggleHelp);
  button.container.setDepth(900);
  button.container.setData('nyanCoach', initial);

  const onPointer = (pointer: Phaser.Input.Pointer): void => {
    if (!open) return;
    const hit = scene.input.hitTestPointer(pointer) as Phaser.GameObjects.GameObject[];
    if (!hit.includes(button.container)) hide();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key.toLowerCase() === 'h' || event.key === '?') return toggleHelp();
    if (open) hide();
  };
  scene.input.on('pointerdown', onPointer);
  scene.input.keyboard?.on('keydown', onKey);
  scene.events.once('shutdown', () => {
    scene.input.off('pointerdown', onPointer);
    scene.input.keyboard?.off('keydown', onKey);
    hide();
  });

  const callout = (shown: CoachScene): void =>
    void store.ready().then(() => {
      if (store.has(shown) || !scene.sys.isActive()) return;
      store.mark(shown);
      showCallout(shown);
    });
  callout(initial);

  return {
    setContext(next) {
      if (next === id) return;
      hide();
      id = next;
    },
    callout,
  };
}

/** Debug hooks for the coach spec; read-only except for the deliberate reset. */
export function exposeCoachApi(store: CoachStore): void {
  const api = {
    seen: () => store.seen(),
    reset: () => store.reset(),
    flush: () => store.flush(),
    snapshot: (): CoachSnapshot => ({
      seen: store.seen(),
      open: activeOverlay?.kind ?? null,
      id: activeOverlay?.id ?? null,
      text: activeOverlay
        ? activeOverlay.kind === 'callout'
          ? CONTENT[activeOverlay.id].callout
          : CONTENT[activeOverlay.id].help.join(' | ')
        : null,
      // A rect is only meaningful while its own callout overlay is still open; a
      // later scene's help or a stale shutdown must not advertise an old banner.
      calloutBounds:
        activeOverlay?.kind === 'callout' &&
        activeCallout &&
        activeOverlay.token === activeCallout.token
          ? { id: activeCallout.id, ...activeCallout.rect }
          : null,
    }),
  };
  (window as unknown as { __nyanCoach: typeof api }).__nyanCoach = api;
}
