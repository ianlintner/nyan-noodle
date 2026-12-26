import Phaser from 'phaser';
import { NATIVE_HEIGHT, NATIVE_WIDTH } from '../config';
import { createButton, drawPanel, pixelText } from '../theme/hud';
import { createSettingsPanel } from './settingsPanel';
import type { AudioSettings } from './settings';

/**
 * Pause UI lives in its own *active* scene: a paused scene stops processing its own keyboard
 * and pointer input in Phaser 4.2.1, so mounting the Resume/ESC controls on the paused target
 * creates a deterministic softlock. The target scene is still paused — timers, tweens, update
 * loops and cat click handlers all freeze — but the overlay scene above it stays interactive.
 */
export const PAUSE_SCENE_KEY = '***';

export interface PauseOverlay {
  readonly active: boolean;
  toggle(): void;
  destroy(): void;
}

interface PauseLaunchData {
  targetKey: string;
  onChange: (settings: AudioSettings) => void;
  onResume: () => void;
}

/**
 * Active scene hosting the dimmed backdrop, Paused panel, Resume button, audio settings and
 * the ESC listener. One native-frame camera means no dual-camera `registerUi` workaround is needed.
 */
export class PauseOverlayScene extends Phaser.Scene {
  private targetKey = '';
  private onChange: ((settings: AudioSettings) => void) | null = null;
  private onResume: (() => void) | null = null;
  private escKey: Phaser.Input.Keyboard.Key | null = null;
  private canClose = false;
  private closing = false;

  constructor() {
    super(PAUSE_SCENE_KEY);
  }

  init(data: PauseLaunchData): void {
    this.targetKey = data?.targetKey ?? '';
    this.onChange = data?.onChange ?? null;
    this.onResume = data?.onResume ?? null;
    this.canClose = false;
    this.closing = false;
  }

  create(): void {
    // Ignore the opening ESC keydown: it may still be held while this scene starts. The
    // dismissal listener only arms once ESC has been released (or if it is already up).
    const keyboard = this.input.keyboard;
    this.escKey = keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC) ?? null;
    this.canClose = !this.escKey?.isDown;
    keyboard?.on('keyup-ESC', this.armEscape, this);
    keyboard?.on('keydown-ESC', this.onEscape, this);
    // If the opening keyup landed before this scene's listeners existed, `isDown` can be
    // stale. Never leave ESC permanently disarmed: after a short grace period it works.
    this.time.delayedCall(250, this.armEscape, [], this);
    this.events.once('shutdown', () => {
      keyboard?.off('keyup-ESC', this.armEscape, this);
      keyboard?.off('keydown-ESC', this.onEscape, this);
    });

    this.add
      .rectangle(0, 0, NATIVE_WIDTH, NATIVE_HEIGHT, 0x1a1426, 0.82)
      .setOrigin(0, 0)
      .setInteractive();
    drawPanel(this, 96, 48, 288, 164, { title: 'Paused' });
    pixelText(this, NATIVE_WIDTH / 2, 202, 'ESC to resume', {
      token: 'cream',
      originX: 0.5,
    });
    createButton(this, 180, 196, 120, 16, 'Resume', () => this.close());
    createSettingsPanel(this, 124, 72, 232, 116, (settings) => this.onChange?.(settings));
  }

  private armEscape(): void {
    this.canClose = true;
  }

  private onEscape(event?: KeyboardEvent): void {
    // Key auto-repeat must not dismiss the overlay on the opening press.
    if (event?.repeat) return;
    if (this.canClose) this.close();
  }

  /** Resume the target and stop this overlay; safe to call more than once. */
  close(resumeTarget = true): void {
    if (this.closing) return;
    this.closing = true;
    const target = this.targetKey ? this.scene.get(this.targetKey) : null;
    if (resumeTarget && target && this.scene.isPaused(this.targetKey)) {
      this.scene.resume(this.targetKey);
    }
    this.onResume?.();
    this.scene.stop();
  }
}

/**
 * Keep the exported API unchanged so ServiceScene and ShopSound need no signature churn.
 * `register` remains accepted for callers with a separate UI camera; the new scene owns its
 * own camera, so there is nothing to exclude there.
 */
export function createPauseOverlay(
  scene: Phaser.Scene,
  onChange: (settings: AudioSettings) => void,
  register?: (object: Phaser.GameObjects.GameObject) => void,
): PauseOverlay {
  void register;
  let active = false;
  let opening = false;

  const overlay = (): PauseOverlayScene | null => {
    const found = scene.scene.get(PAUSE_SCENE_KEY);
    return found instanceof PauseOverlayScene ? found : null;
  };

  const onKey = (): void => {
    if (!active) toggle();
  };
  const key = scene.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
  key?.on('down', onKey);

  function toggle(): void {
    if (opening) return;
    if (active) {
      close();
      return;
    }
    const shown = overlay();
    if (!shown) return;
    active = true;
    opening = true;
    scene.scene.pause();
    scene.scene.launch(PAUSE_SCENE_KEY, {
      targetKey: scene.scene.key,
      onChange,
      onResume: () => {
        active = false;
      },
    } satisfies PauseLaunchData);
    scene.scene.bringToTop(PAUSE_SCENE_KEY);
    opening = false;
  }

  function close(resumeTarget = true): void {
    if (!active) return;
    active = false;
    const shown = overlay();
    if (shown) {
      shown.close(resumeTarget);
    } else if (resumeTarget && scene.scene.isPaused()) {
      scene.scene.resume();
    }
  }

  const onShutdown = (): void => {
    // The target is already shutting down: stop the overlay without resuming it.
    if (active) close(false);
    key?.off('down', onKey);
    scene.events.off('shutdown', onShutdown);
  };
  scene.events.once('shutdown', onShutdown);

  function destroy(): void {
    if (active) close();
    key?.off('down', onKey);
    scene.events.off('shutdown', onShutdown);
  }

  return {
    get active() {
      return active;
    },
    toggle,
    destroy,
  };
}

/** Install the pause overlay for a single-camera scene and tear it down on shutdown. */
export function installPause(
  scene: Phaser.Scene,
  onChange: (settings: AudioSettings) => void,
): PauseOverlay {
  return createPauseOverlay(scene, onChange);
}
