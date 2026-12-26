/** G1.5 Kit A unit checks: no runtime Phaser import, only pure helpers. */
import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { computeViewport, NO_INSETS, type ViewportModel } from '../../boot/viewport';
import {
  buildHandle,
  isPrimaryButtonEvent,
  kitLayout,
  nextButtonState,
  STATE_TINT,
  PRESS_SQUASH,
} from './buttons';
import { MOTION, isReducedMotion, resolveMotionTokens } from './motion';
import { SLICE_SKINS, sliceColor } from './nineSlice';
import { PILL_W, PILL_H } from './pill';
import { CARD_W, CARD_H } from './card';
import { TOAST_W, TOAST_H } from './toast';
import { BUBBLE_W, BUBBLE_H } from './bubble';
import { ARC_W, ARC_H, arcOuterRadius, clampProgress } from './progressArc';

const vp = (w: number, h: number, dpr: number): ViewportModel =>
  computeViewport(w, h, dpr, NO_INSETS);

describe('Kit A sizing (pure descriptors)', () => {
  it('matches the specified widget boxes', () => {
    expect([PILL_W, PILL_H]).toEqual([72, 30]);
    expect([CARD_W, CARD_H]).toEqual([96, 120]);
    expect([TOAST_W, TOAST_H]).toEqual([200, 32]);
    expect([BUBBLE_W, BUBBLE_H]).toEqual([36, 36]);
    expect([ARC_W, ARC_H]).toEqual([32, 32]);
  });

  it('declares clean paletteV2 placeholder slices', () => {
    expect(SLICE_SKINS.btn_hero).toMatchObject({ w: 24, h: 24, left: 8 });
    expect(SLICE_SKINS.btn_cream).toMatchObject({ w: 24, h: 24, right: 8 });
    expect(SLICE_SKINS.pill_hud).toMatchObject({ w: 24, h: 16, top: 8 });
    expect(SLICE_SKINS.card_parchment).toMatchObject({ w: 32, h: 32, bottom: 10 });
    expect(SLICE_SKINS.toast_lantern.key).toBe('ui/toast_lantern');
    expect(SLICE_SKINS.bubble_cream.key).toBe('ui/bubble_cream');
    expect(sliceColor('cream')).toBe(0xfff3d6);
  });
});

describe('Kit A button state rules', () => {
  it('toggles down/up and never leaves disabled', () => {
    expect(nextButtonState('default', 'down')).toBe('pressed');
    expect(nextButtonState('pressed', 'up')).toBe('default');
    expect(nextButtonState('disabled', 'down')).toBe('disabled');
    expect(nextButtonState('disabled', 'up')).toBe('disabled');
    expect(isPrimaryButtonEvent({ wasTouch: true, button: 1 })).toBe(true);
    expect(isPrimaryButtonEvent({ button: 1 })).toBe(false);
  });
  it('maps states to distinct tints and a 2 px press squash', () => {
    expect(new Set(Object.values(STATE_TINT)).size).toBe(3);
    expect(PRESS_SQUASH).toBe(2);
  });
});

describe('G1.5 motion tokens', () => {
  it('uses the canonical STYLEBOOK F3/F6 timings', () => {
    expect(MOTION).toEqual({
      pressDownMs: 70,
      pressBackMs: 160,
      slideMs: 260,
      reducedFadeMs: 120,
    });
  });

  it('swaps slides and bounces for a 120 ms linear fade', () => {
    const normal = resolveMotionTokens(false);
    const reduced = resolveMotionTokens(true);
    expect([normal.pressDownMs, normal.pressBackMs, normal.slideMs]).toEqual([70, 160, 260]);
    expect(normal.pressEase).toContain('Back');
    expect(reduced).toMatchObject({
      pressDownMs: 120,
      pressBackMs: 120,
      slideMs: 120,
      fadeMs: 120,
      pressEase: 'Linear',
      reduced: true,
    });
  });

  it('reads OS reduced motion or the flag override', () => {
    const query = (value: boolean) => () => ({ matches: value });
    expect(isReducedMotion(query(true))).toBe(true);
    expect(isReducedMotion(query(false), { reducedMotion: true })).toBe(true);
    expect(isReducedMotion(query(false), { reducedMotion: false })).toBe(false);
  });
});

describe('buildHandle motion wiring (no runtime Phaser)', () => {
  const makeScene = (osReduced: boolean, flagReduced = false) => {
    const tweens: Array<Record<string, unknown>> = [];
    const makeBg = () => ({
      x: 0,
      y: 0,
      width: 32,
      height: 32,
      displayWidth: 32,
      displayHeight: 32,
      input: { hitArea: { width: 32, height: 32 } },
      setOrigin() {},
      setTint() {},
      setAlpha() {},
      setDisplaySize(width: number, height: number) {
        this.displayWidth = width;
        this.displayHeight = height;
      },
      setSize() {},
      setInteractive() {},
      on(event: string, cb: (p: typeof pointer) => void) {
        const list = handlers.get(event) ?? [];
        list.push(cb);
        handlers.set(event, list);
      },
      destroy() {},
    });
    const pointer = { wasCanceled: false, button: 0 };
    const handlers = new Map<string, Array<(p: typeof pointer) => void>>();
    const fire = (event: string, p = pointer): void => {
      for (const cb of handlers.get(event) ?? []) cb(p);
    };
    const container = { add() {}, setVisible() {}, setPosition() {}, destroy() {} };
    const bg = makeBg();
    const visual = makeBg();
    const registry = new Map<string, unknown>([
      ['v2Viewport', vp(390, 844, 3)],
      ['v2Flags', { reducedMotion: flagReduced }],
    ]);
    let osReducedNow = osReduced;
    let sliceCount = 0;
    const killed: unknown[] = [];
    const scene = {
      input: {
        on: (event: string, cb: (p: typeof pointer) => void) => bg.on(`scene:${event}`, cb),
        off: vi.fn(),
      },
      registry: { get: (k: string) => registry.get(k) },
      tweens: {
        add: (cfg: Record<string, unknown>) => tweens.push(cfg),
        killTweensOf: (target: unknown) => killed.push(target),
      },
      add: {
        container: () => container,
        nineslice: () => (sliceCount++ === 0 ? bg : visual),
      },
    };
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('reduce') && osReducedNow,
    }));
    return {
      scene: scene as unknown as Phaser.Scene,
      tweens,
      hitTarget: bg,
      visual,
      handlers,
      pointer,
      fire,
      killed,
      setReduced: (v: boolean) => {
        osReducedNow = v;
      },
    };
  };

  it('honours the OS preference through buildHandle, not just the pure helper', () => {
    const { scene, tweens } = makeScene(true);
    const handle = buildHandle({
      scene,
      id: 'test.os-reduced',
      x: 8,
      y: 44,
      w: 32,
      h: 32,
      skin: SLICE_SKINS.btn_cream,
      zone: 'hud',
      group: 'test',
      words: 1,
    });
    expect(handle.tokens).toMatchObject({ reduced: true, fadeMs: 120, pressEase: 'Linear' });
    handle.setState('pressed');
    expect(tweens.at(-1)).toMatchObject({ duration: 120, ease: 'Linear', alpha: 1 });
    expect(tweens.at(-1)).not.toHaveProperty('displayWidth');
  });

  it('resolves reduced motion at press time, not just at creation', () => {
    const s = makeScene(false);
    const handle = buildHandle({
      scene: s.scene,
      id: 'test.live',
      x: 8,
      y: 44,
      w: 32,
      h: 32,
      skin: SLICE_SKINS.btn_cream,
      zone: 'hud',
      group: 'test',
      words: 1,
    });
    expect(handle.tokens.reduced).toBe(false);
    s.setReduced(true);
    expect(handle.tokens).toMatchObject({ reduced: true, fadeMs: 120 });
    s.fire('pointerdown');
    expect(s.tweens.at(-1)).toMatchObject({ duration: 120, ease: 'Linear', alpha: 1 });
    expect(s.tweens.at(-1)).not.toHaveProperty('displayWidth');
    s.fire('pointerup');
    expect(s.tweens.at(-1)).toMatchObject({ duration: 120, ease: 'Linear', alpha: 1 });
  });

  it('keeps the registered hit target out of every size tween (edge release)', () => {
    const s = makeScene(false);
    const handle = buildHandle({
      scene: s.scene,
      id: 'test.edge',
      x: 8,
      y: 44,
      w: 32,
      h: 32,
      skin: SLICE_SKINS.btn_cream,
      zone: 'hud',
      group: 'test',
      words: 1,
    });
    s.fire('pointerdown');
    expect(s.tweens.at(-1)?.targets).not.toBe(handle.hitTarget);
    expect(s.tweens.at(-1)).toMatchObject({ displayWidth: 30, displayHeight: 30 });
    // The tween targets the visual, not the registered hit box.
    expect(s.visual).toBe((s.tweens.at(-1) as { targets: unknown }).targets);
    expect(handle.visualSize()).toEqual({ displayW: 32, displayH: 32 });
  });

  it('ignores a release that never started on this button', () => {
    const s = makeScene(false);
    const onClick = vi.fn();
    buildHandle({
      scene: s.scene,
      id: 'test.release-elsewhere',
      x: 8,
      y: 44,
      w: 32,
      h: 32,
      skin: SLICE_SKINS.btn_cream,
      zone: 'hud',
      group: 'test',
      words: 1,
      onClick,
    });
    s.fire('pointerup');
    expect(onClick).not.toHaveBeenCalled();
    expect(s.tweens).toHaveLength(0);
  });

  it('resets a press when the pointer leaves the hit box, and kills stale tweens', () => {
    const s = makeScene(false);
    const onClick = vi.fn();
    buildHandle({
      scene: s.scene,
      id: 'test.drag-off',
      x: 8,
      y: 44,
      w: 32,
      h: 32,
      skin: SLICE_SKINS.btn_cream,
      zone: 'hud',
      group: 'test',
      words: 1,
      onClick,
    });
    s.fire('pointerdown');
    expect(s.tweens.at(-1)).toMatchObject({ duration: 70, displayWidth: 30 });
    s.fire('pointerout');
    expect(s.tweens.at(-1)).toMatchObject({ duration: 160, displayWidth: 32 });
    expect(s.killed).toContain(s.visual);
    // A later release over the button must not fire a click for the old press.
    s.fire('pointerup');
    expect(onClick).not.toHaveBeenCalled();
  });

  it('cancels interrupted touches and restores size if reduced motion changes mid-press', () => {
    const s = makeScene(false);
    const onClick = vi.fn();
    const button = buildHandle({
      scene: s.scene,
      id: 'test.touch-cancel',
      x: 8,
      y: 44,
      w: 32,
      h: 32,
      skin: SLICE_SKINS.btn_cream,
      zone: 'hud',
      group: 'test',
      words: 1,
      onClick,
    });
    s.fire('pointerdown');
    s.visual.setDisplaySize(30, 30); // Simulate completion of the down tween.
    s.setReduced(true);
    s.pointer.wasCanceled = true;
    s.fire('pointerup'); // Phaser emits this before pointerout for touchcancel.
    expect(onClick).not.toHaveBeenCalled();
    expect(button.visualSize()).toEqual({ displayW: 32, displayH: 32 });
    s.pointer.wasCanceled = false;
    s.fire('pointerup');
    expect(onClick).not.toHaveBeenCalled();
    s.fire('pointerdown');
    s.fire('pointerup', { wasCanceled: false, button: 0 }); // Another finger cannot release it.
    expect(onClick).not.toHaveBeenCalled();
    s.fire('pointerup');
    expect(onClick).toHaveBeenCalledTimes(1);
    s.fire('pointerdown');
    s.fire('scene:pointerupoutside');
    s.fire('pointerup');
    expect(onClick).toHaveBeenCalledTimes(1);
    // Mouse buttons share one Pointer: only the initiating button may release.
    s.fire('pointerdown');
    s.fire('pointerup', { wasCanceled: false, button: 1 });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('uses the flag override and the normal bounce timings when neither is set', () => {
    const flagged = makeScene(false, true);
    expect(
      buildHandle({
        scene: flagged.scene,
        id: 'test.flag-reduced',
        x: 8,
        y: 44,
        w: 32,
        h: 32,
        skin: SLICE_SKINS.btn_cream,
        zone: 'hud',
        group: 'test',
        words: 1,
      }).tokens.reduced,
    ).toBe(true);
    const normal = makeScene(false);
    const handle = buildHandle({
      scene: normal.scene,
      id: 'test.normal',
      x: 8,
      y: 44,
      w: 32,
      h: 32,
      skin: SLICE_SKINS.btn_cream,
      zone: 'hud',
      group: 'test',
      words: 1,
    });
    expect(handle.tokens).toMatchObject({ reduced: false, pressDownMs: 70, pressBackMs: 160 });
    handle.setState('pressed');
    expect(normal.tweens.at(-1)).toMatchObject({ duration: 70, displayWidth: 30 });
    vi.unstubAllGlobals();
  });
});

describe('gallery geometry', () => {
  it.each([
    [360, 640, 3, 'stacked', 292],
    [390, 844, 3, 'stacked', 292],
    [844, 390, 3, 'side', 164],
    [1920, 1080, 1, 'side', 164],
  ])('%sx%s@%s keeps Kit A inside the safe frame', (w, h, dpr, mode, bottom) => {
    const model = vp(w as number, h as number, dpr as number);
    const l = kitLayout(model);
    expect(l.mode).toBe(mode);
    const lowest = Math.max(
      l.primary.y + l.primary.h,
      l.row.y + l.row.h,
      l.card.y + l.card.h,
      l.toast.y + l.toast.h,
    );
    expect(lowest - model.uiSafe.top).toBe(bottom);
    expect(lowest).toBeLessThanOrEqual(model.uiSafe.top + model.uiH);
  });

  it('packs the 4-item row with >= 8 UI px gaps', () => {
    const l = kitLayout(vp(390, 844, 3));
    const parts = [
      { x: l.row.x, w: 32 },
      { x: l.row.x + 40, w: 72 },
      { x: l.row.x + 120, w: 36 },
      { x: l.row.x + 164, w: 32 },
    ];
    for (let i = 1; i < parts.length; i++) {
      expect(parts[i]!.x - parts[i - 1]!.x - parts[i - 1]!.w).toBeGreaterThanOrEqual(8);
    }
  });

  it('clamps progress without mutating on NaN', () => {
    expect(clampProgress(-1)).toBe(0);
    expect(clampProgress(0.4)).toBe(0.4);
    expect(clampProgress(9)).toBe(1);
    expect(clampProgress(Number.NaN)).toBe(0);
  });

  it('keeps the day ring stroke inside its 32x28 HUD pill', () => {
    // Day pill is 32x28 at hud origin (+114, +4); HudOverlay places the 22 px
    // ring box at (+119, +7) (dx 5, dy 3) with an explicit r=9 stroke.
    const pill = { x: 114, y: 4, w: 32, h: 28 };
    const box = { x: 114 + 5, y: 4 + 3, size: 22 };
    const outer = arcOuterRadius(9);
    const cx = box.x + box.size / 2;
    const cy = box.y + box.size / 2;
    expect(cx - outer, 'ring left inside pill').toBeGreaterThan(pill.x);
    expect(cx + outer, 'ring right inside pill').toBeLessThan(pill.x + pill.w);
    expect(cy - outer, 'ring top inside pill').toBeGreaterThan(pill.y);
    expect(cy + outer, 'ring bottom inside pill').toBeLessThan(pill.y + pill.h);
    expect(outer).toBeLessThan(box.size / 2);
  });
});

// Type-only Phaser reference for the factory handle API contract.
type HandleContract = Pick<Phaser.GameObjects.Container, 'setVisible' | 'destroy'>;
void (undefined as HandleContract | undefined);
