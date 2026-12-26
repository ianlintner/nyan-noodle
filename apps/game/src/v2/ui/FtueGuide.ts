/**
 * G3.5 first-time ghost paw. Five one-way latches follow the real gesture
 * events; no tutorial paragraphs and no interactive target of its own.
 */
import type Phaser from 'phaser';
import type { Rect } from '../boot/viewport';
import { registerCopy, setCopyVisible, setTextVisible, unregisterCopy } from './audit';
import { createPixelText, destroyPixelText, measurePixelText, setPixelTextPosition } from './text';
import { hexToNumber } from '../../theme/palette';
import { PALETTE_V2 } from '../../theme/paletteV2';

type GuideEvent = {
  readonly type: string;
  readonly tick: number;
  readonly value?: string;
};

export type FtueDeps = {
  /** UI-px rect of a live tap target, or null when it is not on screen. */
  getTargetRect(id: string): Rect | null;
  /** UI-px frame width (vp.uiW), read on each placement across resizes. */
  getUiWidth(): number;
  updateSettings(patch: { ftueDone: true }): Promise<void>;
};

export type FtueStep = 0 | 1 | 2 | 3 | 4 | 5;

type Stage = {
  readonly prompt: string;
  readonly targets: readonly string[];
};

/** Warm, short prompts: at most 12 words (STYLEBOOK.md W6 + U7). */
export const FTUE_STAGES: readonly Stage[] = [
  { prompt: 'Hold the pot for broth', targets: ['counter.pot'] },
  { prompt: 'Tap the basket to stop', targets: ['counter.basket'] },
  { prompt: 'Add the shown topping', targets: ['counter.top.0', 'counter.top.1'] },
  { prompt: 'Tap the tip to collect', targets: ['world.cat.0', 'world.cat.1'] },
  { prompt: 'Pet the waiting cat', targets: ['world.cat.0', 'world.cat.1'] },
];

export const FTUE_DONE: FtueStep = 5;

/**
 * Pure one-way latch: a stage never regresses, and order is strict. The pet
 * latch only accepts an explicit accepted user-pet marker from the bridge:
 * `heart` alone is ambiguous (serve rewards and sim/autopilot pets share it).
 */
export function nextFtueStep(
  step: FtueStep,
  events: readonly GuideEvent[],
  userPets: readonly number[] = [],
): FtueStep {
  let next = step;
  for (const event of events) {
    if (next >= FTUE_DONE) break;
    const wanted = [
      event.type === 'step' && event.value === 'ladle',
      event.type === 'step' && event.value === 'noodles',
      event.type === 'step' && event.value === 'topping',
      event.type === 'tip',
      false, // pet stage is advanced once, after scanning all user-pet markers
    ][next];
    if (wanted) next = (next + 1) as FtueStep;
  }
  if (next === 4 && userPets.length > 0) next = FTUE_DONE;
  return next;
}

/** Keep a prompt box inside the viewport-derived frame, never a magic 216. */
export function ftuePromptX(rect: Rect, boxWidth: number, uiWidth: number): number {
  const max = Math.max(4, uiWidth - 4 - boxWidth);
  return Math.round(Math.max(4, Math.min(rect.x + rect.w / 2 - boxWidth / 2, max)));
}

export type FtueGuideHandle = {
  onEvents(events: readonly GuideEvent[], userPets?: readonly number[]): void;
  sync(active: boolean): void;
  destroy(): void;
};

export function createFtueGuide(scene: Phaser.Scene, deps: FtueDeps): FtueGuideHandle {
  let step: FtueStep = 0;
  let destroyed = false;
  let persistStarted = false;
  const paw = scene.add.graphics().setDepth(9000);
  const promptId = 'ftue.prompt';
  // Dark plate under cream prompt text; created before the label so it stays
  // behind it without needing an explicit depth on the bitmap text.
  const plate = scene.add.graphics();
  const prompt = createPixelText(scene, {
    id: promptId,
    x: 0,
    y: 0,
    text: FTUE_STAGES[0]!.prompt,
    role: 'body',
    color: 'cream',
    parentRect: { x: 0, y: 0, w: 1, h: 1 },
  });
  registerCopy('ftue.copy', 'toast', 4, { x: 0, y: 0, w: 1, h: 1 });
  const tween = scene.tweens.add({
    targets: paw,
    alpha: { from: 1, to: 0.35 },
    duration: 480,
    yoyo: true,
    repeat: -1,
  });

  const place = (rect: Rect | null): void => {
    if (!rect) {
      paw.setVisible(false);
      plate.setVisible(false);
      prompt.setVisible(false);
      setTextVisible(promptId, false);
      setCopyVisible('ftue.copy', false);
      return;
    }
    const text = FTUE_STAGES[step]?.prompt ?? '';
    const x = Math.round(rect.x + rect.w / 2 - 2);
    const y = Math.round(rect.y + rect.h / 2 - 3);
    paw.setVisible(true).setPosition(x, y);
    paw.clear();
    paw.fillStyle(hexToNumber(PALETTE_V2.cream), 0.85);
    paw.fillCircle(3, 13, 4);
    paw.fillCircle(9, 10, 4);
    paw.fillCircle(15, 12, 4);
    paw.fillCircle(21, 14, 3);
    const box = measurePixelText(text, 7);
    const px = ftuePromptX(rect, box.w, deps.getUiWidth());
    const py = Math.round(Math.max(4, rect.y - 18));
    const parent: Rect = { x: px, y: py, w: Math.max(1, box.w), h: Math.max(1, box.h) };
    // Re-register the audit text when the stage (and therefore copy) changes.
    setPixelTextPosition(prompt, promptId, px, py, parent, text, 7);
    setTextVisible(promptId, true);
    prompt.setVisible(true).setText(text);
    plate.clear();
    plate.fillStyle(hexToNumber(PALETTE_V2.nightDeep), 0.82);
    plate.fillRect(px - 3, py - 2, box.w + 6, box.h + 4);
    plate.setVisible(true);
    registerCopy('ftue.copy', 'toast', text.split(/\s+/).length, parent);
    setCopyVisible('ftue.copy', true);
  };

  return {
    onEvents(events, userPets = []) {
      if (destroyed) return;
      const advanced = nextFtueStep(step, events, userPets);
      if (advanced === step) return;
      step = advanced;
      if (step === FTUE_DONE) {
        paw.setVisible(false);
        plate.setVisible(false);
        prompt.setVisible(false);
        setTextVisible(promptId, false);
        setCopyVisible('ftue.copy', false);
        if (!persistStarted) {
          persistStarted = true;
          void deps
            .updateSettings({ ftueDone: true })
            .catch(() => undefined)
            .finally(() => {
              if (!destroyed) this.destroy();
            });
        }
        return;
      }
      this.sync(true);
    },
    sync(active) {
      if (!active) {
        paw.setVisible(false);
        plate.setVisible(false);
        prompt.setVisible(false);
        setTextVisible(promptId, false);
        setCopyVisible('ftue.copy', false);
        return;
      }
      if (destroyed || step >= FTUE_DONE) return;
      const targets = FTUE_STAGES[step]!.targets;
      const rect = targets.map((id) => deps.getTargetRect(id)).find((r) => r !== null) ?? null;
      place(rect);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      tween.stop();
      paw.destroy();
      plate.destroy();
      destroyPixelText(promptId, prompt);
      unregisterCopy('ftue.copy');
    },
  };
}
