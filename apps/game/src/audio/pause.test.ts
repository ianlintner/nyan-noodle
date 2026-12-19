import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { AudioSettings } from './settings';

const hud = vi.hoisted(() => ({
  createButton: vi.fn(
    (
      _scene: unknown,
      _x: number,
      _y: number,
      _w: number,
      _h: number,
      _label: string,
      onClick: () => void,
    ) => ({
      container: { destroy: vi.fn() },
      click: onClick,
    }),
  ),
  drawPanel: vi.fn(() => ({ graphics: {}, content: {} })),
  pixelText: vi.fn(() => ({ setText: vi.fn() })),
}));

const settingsPanel = vi.hoisted(() => ({
  createSettingsPanel: vi.fn(() => ({ refresh: vi.fn(), destroy: vi.fn() })),
}));

vi.mock('phaser', () => {
  class Scene {
    constructor(public readonly key: string) {}
  }
  return {
    default: {
      Scene,
      Input: { Keyboard: { KeyCodes: { ESC: 27 } } },
    },
  };
});
vi.mock('../theme/hud', () => hud);
vi.mock('./settingsPanel', () => settingsPanel);

import { createPauseOverlay, PauseOverlayScene, PAUSE_SCENE_KEY } from './pause';

type Listener = (...args: unknown[]) => void;

class Emitter {
  private listeners = new Map<string, { fn: Listener; ctx?: unknown }[]>();
  on(event: string, fn: Listener, ctx?: unknown): this {
    const list = this.listeners.get(event) ?? [];
    list.push({ fn, ctx });
    this.listeners.set(event, list);
    return this;
  }
  once(event: string, fn: Listener, ctx?: unknown): this {
    const wrapped: Listener = (...args) => {
      fn.apply(ctx, args);
      this.off(event, wrapped);
    };
    return this.on(event, wrapped);
  }
  off(event: string, fn: Listener, ctx?: unknown): this {
    const list = this.listeners.get(event) ?? [];
    const i = list.findIndex((entry) => entry.fn === fn && entry.ctx === ctx);
    if (i >= 0) list.splice(i, 1);
    return this;
  }
  emit(event: string, ...args: unknown[]): void {
    for (const { fn, ctx } of [...(this.listeners.get(event) ?? [])]) fn.apply(ctx, args);
  }
}

class FakeKeyboard {
  readonly events = new Emitter();
  isDown = false;
  addKey(): {
    isDown: boolean;
    on: (e: string, fn: Listener, ctx?: unknown) => void;
    off: (e: string, fn: Listener, ctx?: unknown) => void;
  } {
    return {
      get isDown() {
        return keyboard.isDown;
      },
      on: (e, fn, ctx) => this.events.on(e, fn, ctx),
      off: (e, fn, ctx) => this.events.off(e, fn, ctx),
    };
  }
  on(e: string, fn: Listener, ctx?: unknown): void {
    this.events.on(e, fn, ctx);
  }
  off(e: string, fn: Listener, ctx?: unknown): void {
    this.events.off(e, fn, ctx);
  }
  down(): void {
    this.isDown = true;
    this.events.emit('down');
    this.events.emit('keydown-ESC');
  }
  up(): void {
    this.isDown = false;
    this.events.emit('keyup-ESC');
  }
}

let keyboard: FakeKeyboard;
let target: Record<string, unknown>;
let overlay: PauseOverlayScene;
let launchData: Record<string, unknown> | null;

function makeTarget(): Record<string, unknown> {
  const key = new Emitter();
  const kb = (keyboard = new FakeKeyboard());
  const scenePlugin = {
    key: 'ShopScene',
    paused: false,
    pause: vi.fn(function (this: { paused: boolean }) {
      this.paused = true;
    }),
    resume: vi.fn(function (this: { paused: boolean }) {
      this.paused = false;
    }),
    isPaused: vi.fn(() => scenePlugin.paused),
    launch: vi.fn((_key: string, data: Record<string, unknown>) => {
      launchData = data;
    }),
    bringToTop: vi.fn(),
    get: vi.fn(() => overlay),
    stop: vi.fn(),
    isActive: vi.fn(() => true),
  };
  return {
    scene: scenePlugin,
    input: { keyboard: kb },
    events: key,
    children: { list: [] },
  };
}

/** Boot the overlay scene the same way `init`/`create` do, with injectable fakes. */
function openOverlay(data: Record<string, unknown>): void {
  overlay.init(data as never);
  Object.assign(overlay, {
    input: { keyboard },
    events: new Emitter(),
    add: { rectangle: () => ({ setOrigin: () => ({ setInteractive: () => ({}) }) }) },
    time: { delayedCall: vi.fn() },
    scene: {
      get: (key: string) => (key === 'ShopScene' ? target.scene : null),
      isPaused: () => (target!.scene as { paused: boolean }).paused,
      resume: (key: string) => {
        if (key === 'ShopScene') (target!.scene as { resume: () => void }).resume();
      },
      stop: vi.fn(),
    },
  });
  overlay.create();
}

const onChange = vi.fn((_s: AudioSettings) => undefined);

/** Real key press: down then up, so a fresh overlay has no held ESC to ignore. */
function keyUpAndDown(): void {
  keyboard.isDown = true;
  keyboard.events.emit('down');
  keyboard.isDown = false;
  keyboard.events.emit('keyup-ESC');
}

beforeEach(() => {
  vi.clearAllMocks();
  launchData = null;
  target = makeTarget();
  overlay = new PauseOverlayScene();
  keyboard = (target.input as { keyboard: FakeKeyboard }).keyboard;
});

describe('classic pause overlay', () => {
  it('pauses the target and launches the dedicated overlay scene above it', () => {
    const pause = createPauseOverlay(target as unknown as Phaser.Scene, onChange);
    pause.toggle();
    expect(pause.active).toBe(true);
    expect((target.scene as { pause: ReturnType<typeof vi.fn> }).pause).toHaveBeenCalledOnce();
    expect((target.scene as { launch: ReturnType<typeof vi.fn> }).launch).toHaveBeenCalledWith(
      PAUSE_SCENE_KEY,
      expect.objectContaining({ targetKey: 'ShopScene', onChange }),
    );
    expect(
      (target.scene as { bringToTop: ReturnType<typeof vi.fn> }).bringToTop,
    ).toHaveBeenCalledWith(PAUSE_SCENE_KEY);
    expect((target.scene as { paused: boolean }).paused).toBe(true);
  });

  it('ESC down on the opening press does not immediately resume; after keyup it does', () => {
    const pause = createPauseOverlay(target as unknown as Phaser.Scene, onChange);
    pause.toggle();
    // The opening ESC is still physically held while Phaser starts the overlay scene.
    keyboard.isDown = true;
    openOverlay(launchData!);
    keyboard.events.emit('keydown-ESC');
    expect((target.scene as { paused: boolean }).paused).toBe(true);
    keyboard.isDown = false;
    keyboard.events.emit('keyup-ESC');
    keyboard.events.emit('keydown-ESC');
    expect((target.scene as { paused: boolean }).paused).toBe(false);
    expect(pause.active).toBe(false);
    expect(
      (overlay.scene as unknown as { stop: ReturnType<typeof vi.fn> }).stop,
    ).toHaveBeenCalledOnce();
  });

  it('key repeat and delayed fallback never leave ESC disarmed', () => {
    const pause = createPauseOverlay(target as unknown as Phaser.Scene, onChange);
    pause.toggle();
    keyboard.isDown = true;
    openOverlay(launchData!);
    keyboard.events.emit('keydown-ESC', { repeat: true });
    expect((target.scene as { paused: boolean }).paused).toBe(true);
    // A delayed fallback covers an opening keyup that arrived before the overlay listener.
    const delayed = (overlay.time as unknown as { delayedCall: ReturnType<typeof vi.fn> })
      .delayedCall.mock.calls[0] as unknown as [number, () => void, unknown[], unknown] | undefined;
    expect(delayed?.[0]).toBe(250);
    delayed?.[1].call(overlay);
    keyboard.events.emit('keydown-ESC', { repeat: false });
    expect((target.scene as { paused: boolean }).paused).toBe(false);
  });

  it('Resume button and overlay.toggle() both resume a paused target', () => {
    const pause = createPauseOverlay(target as unknown as Phaser.Scene, onChange);
    pause.toggle();
    openOverlay(launchData!);
    // HUD mock captures the Resume click callback for the second created button.
    const resumeClick = hud.createButton.mock.calls.find((call) => call[5] === 'Resume')?.[6];
    expect(resumeClick).toBeTypeOf('function');
    resumeClick!();
    expect((target.scene as { paused: boolean }).paused).toBe(false);
    expect(pause.active).toBe(false);

    pause.toggle();
    openOverlay(launchData!);
    pause.toggle();
    expect((target.scene as { paused: boolean }).paused).toBe(false);
    expect(pause.active).toBe(false);
  });

  it('destroy() while paused resumes the target and unhooks the ESC listener', () => {
    const pause = createPauseOverlay(target as unknown as Phaser.Scene, onChange);
    pause.toggle();
    openOverlay(launchData!);
    pause.destroy();
    expect((target.scene as { paused: boolean }).paused).toBe(false);
    expect(
      (overlay.scene as unknown as { stop: ReturnType<typeof vi.fn> }).stop,
    ).toHaveBeenCalled();
    keyboard.down();
    expect((target.scene as { paused: boolean }).paused).toBe(false);
  });

  it('shutdown while paused stops the overlay without resuming the dying target', () => {
    const pause = createPauseOverlay(target as unknown as Phaser.Scene, onChange);
    pause.toggle();
    openOverlay(launchData!);
    (target.events as Emitter).emit('shutdown');
    expect(pause.active).toBe(false);
    expect(
      (overlay.scene as unknown as { stop: ReturnType<typeof vi.fn> }).stop,
    ).toHaveBeenCalled();
    keyUpAndDown();
    expect((target.scene as { launch: ReturnType<typeof vi.fn> }).launch).toHaveBeenCalledOnce();
  });
});
