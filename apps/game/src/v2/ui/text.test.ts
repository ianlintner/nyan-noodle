import { readFileSync } from 'node:fs';
import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { computeViewport, type Insets } from '../boot/viewport';
import { installAuditHook, setTextVisible, syncAuditViewport } from './audit';
import type { UiSnapshot } from './audit';
import {
  CAP_HEIGHT_UI,
  createPixelText,
  drawnText,
  drawnVisible,
  measurePixelText,
  resolvePixelTextStyle,
  ROLE_SCALE,
  setPixelTextPosition,
  TEXT_ON_DARK,
} from './text';

const ZERO: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
installAuditHook(() => false);
const snapshot = (): UiSnapshot =>
  (window as unknown as { __nyanUi: { snapshot: () => UiSnapshot } }).__nyanUi.snapshot();
const XML = readFileSync('apps/game/src/v2/assets/fonts/nyan-pixel.xml', 'utf8');

describe('baked font asset', () => {
  it('covers exactly ASCII 32..126 in the committed BMFont XML', () => {
    const ids = [...XML.matchAll(/<char id="(\d+)"/g)].map((m) => Number(m[1]));
    expect(ids).toHaveLength(95);
    expect(ids).toEqual(Array.from({ length: 95 }, (_, i) => 32 + i));
    expect(XML).toContain('<page id="0" file="nyan-pixel.png" />');
    expect(readFileSync('apps/game/src/v2/assets/fonts/LICENSE.txt', 'utf8')).toContain(
      'CC0 1.0 Universal',
    );
  });
});

describe('crisp text tokens and roles', () => {
  it('exposes AAA light-on-dark tokens and role cap scales', () => {
    expect(TEXT_ON_DARK).toEqual(['cream', 'glowPale']);
    expect(ROLE_SCALE).toEqual({ body: 1, title: 2, hero: 3 });
    expect(resolvePixelTextStyle('body').capHeightUi).toBe(7);
    expect(resolvePixelTextStyle('title').capHeightUi).toBe(14);
    expect(resolvePixelTextStyle('hero').capHeightUi).toBe(21);
    expect(resolvePixelTextStyle('body', 'cream').tint).toBe(0xfff3d6);
    expect(resolvePixelTextStyle('body', 'glowPale').tint).toBe(0xfff0a8);
    expect(resolvePixelTextStyle('body', 'ink').tint).toBe(0x2b1d2e);
  });

  it.each([
    ['phone', 390, 844, 3, 10.65],
    ['phone', 360, 640, 3, 10.65],
    ['phone', 844, 390, 3, 10.65],
    ['phone', 412, 915, 2.625, 10.65],
    ['tablet', 820, 1180, 2, 13],
    ['desktop', 1366, 768, 1, 14],
    ['desktop', 1920, 1080, 1, 14],
    ['desktop', 2560, 1440, 1, 14],
  ])('U4 cap height on %s (%sx%s@%s)', (label, w, h, dpr, floor) => {
    const vp = computeViewport(w as number, h as number, dpr as number, ZERO);
    expect(vp.size).toBe(label);
    const capCss = (CAP_HEIGHT_UI * vp.uiZoom) / vp.effDpr;
    expect(capCss).toBeGreaterThanOrEqual(floor as number);
  });
});

/** Chainable stub with the BitmapText methods createPixelText uses. */
function labelStub() {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const obj = {
    calls,
    setTint: (...args: unknown[]) => (calls.push({ method: 'setTint', args }), obj),
    setOrigin: (...args: unknown[]) => (calls.push({ method: 'setOrigin', args }), obj),
    setPosition: (...args: unknown[]) => (calls.push({ method: 'setPosition', args }), obj),
    setText: (...args: unknown[]) => {
      calls.push({ method: 'setText', args });
      obj.text = String(args[0]);
      return obj;
    },
    text: 'Cart',
    visible: true,
    setVisible: (v: boolean) => {
      calls.push({ method: 'setVisible', args: [v] });
      obj.visible = v;
      return obj;
    },
    destroy: () => calls.push({ method: 'destroy', args: [] }),
  };
  return obj;
}

describe('createPixelText', () => {
  it('integer-snaps positions and registers the audit box', () => {
    const vp = computeViewport(390, 844, 3, ZERO);
    syncAuditViewport(vp);
    const label = labelStub();
    const scene = {
      add: {
        bitmapText: (x: number, y: number) => (
          label.calls.push({ method: 'at', args: [x, y] }),
          label
        ),
      },
    } as unknown as Phaser.Scene;
    const parentRect = { x: 8, y: 4, w: 96, h: 28 };
    createPixelText(scene, {
      id: 'hud.status',
      x: 16.4,
      y: 14.6,
      text: 'Cart',
      role: 'body',
      color: 'ink',
      parentRect,
    });
    expect(label.calls[0]).toEqual({ method: 'at', args: [16, 15] });
    expect(label.calls.map((c) => c.method)).toContain('setTint');
    const text = snapshot().texts.find((t) => t.id === 'hud.status');
    expect(text).toMatchObject({ text: 'Cart', capHeightUi: 7 });
    expect(text!.capHeightCss).toBeCloseTo((7 * vp.uiZoom) / vp.effDpr, 6);
    expect(text!.parentRect.x).toBeCloseTo(8 * 1.6667, 3);
    expect(text!.parentRect.y).toBeCloseTo(4 * 1.6667, 3);
    setPixelTextPosition(
      label as unknown as Phaser.GameObjects.BitmapText,
      'hud.status',
      20.6,
      18.2,
      parentRect,
      'Cart',
      7,
    );
    expect(label.calls.map((c) => c.method)).toContain('setPosition');
    expect(snapshot().texts.find((t) => t.id === 'hud.status')?.cssRect.x).toBeCloseTo(
      (21 * 5) / 3,
      6,
    );
    setTextVisible('hud.status', false);
    expect(snapshot().texts.some((t) => t.id === 'hud.status')).toBe(false);
    (label as unknown as { visible: boolean }).visible = false;
    setPixelTextPosition(
      label as unknown as Phaser.GameObjects.BitmapText,
      'hud.status',
      20,
      18,
      parentRect,
      'Cart',
      7,
    );
    expect(snapshot().texts.some((t) => t.id === 'hud.status')).toBe(false);
    expect(drawnVisible('hud.status')).toBe(false);
    expect(drawnVisible('never.registered'), 'unknown ids are not visible').toBe(false);
  });

  it('redraws the drawn label text, not just the audit registry', () => {
    const vp = computeViewport(1366, 768, 1, ZERO);
    syncAuditViewport(vp);
    const label = labelStub();
    const scene = {
      add: { bitmapText: () => label },
    } as unknown as Phaser.Scene;
    const rect = { x: 4, y: 4, w: 40, h: 28 };
    createPixelText(scene, {
      id: 'hud.coins',
      x: 8,
      y: 8,
      text: '0',
      role: 'body',
      parentRect: rect,
    });
    label.calls.length = 0;
    setPixelTextPosition(
      label as unknown as Phaser.GameObjects.BitmapText,
      'hud.coins',
      8,
      8,
      rect,
      '17',
      7,
    );
    expect(label.calls).toContainEqual({ method: 'setText', args: ['17'] });
    expect(label.text).toBe('17');
    expect(drawnText('hud.coins')).toBe('17');
    expect(snapshot().texts.find((t) => t.id === 'hud.coins')?.text).toBe('17');
  });

  it('scales audit boxes with the role', () => {
    expect(measurePixelText('Cart', 7).w).toBe(23);
    expect(measurePixelText('Cart', 14).w).toBe(46);
    expect(measurePixelText('Cart', 21).w).toBe(69);
    expect(measurePixelText('Cart', 14).h).toBe(22);
  });
});
