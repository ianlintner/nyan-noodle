/**
 * G1.4 crisp bitmap text. All coordinates are integer UI px; the overlay
 * camera applies uiZoom, so glyph pixels stay square at every viewport.
 * No runtime Phaser import: tests pass in with plain scene stubs.
 */
import type Phaser from 'phaser';
import { PALETTE_V2, type TEXT_ON_CREAM } from '../../theme/paletteV2';
import { registerText, setTextVisible, unregisterText } from './audit';
import type { Rect } from '../boot/viewport';
import { V2_FONT_KEY } from '../boot/preload';

/** Sheet metrics from scripts/font-v2/glyphs.mjs (6 px advance, 11 px line). */
const X_ADVANCE = 6;
const LINE_HEIGHT = 11;

/** Light tokens that clear WCAG AAA on nightDeep / woodUmber / crimsonDeep. */
export const TEXT_ON_DARK = ['cream', 'glowPale'] as const;
export type PixelTextColor = (typeof TEXT_ON_CREAM)[number] | (typeof TEXT_ON_DARK)[number];
export type PixelTextRole = 'body' | 'title' | 'hero';
export const ROLE_SCALE: Record<PixelTextRole, number> = { body: 1, title: 2, hero: 3 };
export const CAP_HEIGHT_UI = 7;

const COLOR_HEX: Record<PixelTextColor, string> = {
  ink: PALETTE_V2.ink,
  shadowSlate: PALETTE_V2.shadowSlate,
  woodDark: PALETTE_V2.woodDark,
  crimsonDeep: PALETTE_V2.crimsonDeep,
  cream: PALETTE_V2.cream,
  glowPale: PALETTE_V2.glowPale,
};

export type PixelTextOptions = {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly role: PixelTextRole;
  readonly color?: PixelTextColor;
  readonly parentRect: Rect;
  /** Explicit cap height for copy that must fit a fixed box (e.g. a card). */
  readonly capHeightUi?: number;
  readonly maxWidth?: number;
};

/** Live BitmapText objects by audit id, for e2e checks of drawn (not just
 * registry) text. The audit snapshot can legitimately change while the drawn
 * label stays stale; keeping both lets the tests tell the two apart. */
const drawn = new Map<string, Phaser.GameObjects.BitmapText>();
export const drawnText = (id: string): string | undefined => drawn.get(id)?.text;
export const drawnVisible = (id: string): boolean => drawn.get(id)?.visible === true;

/** Pure style resolution, shared by the renderer and the unit tests. */
export function resolvePixelTextStyle(role: PixelTextRole, color: PixelTextColor = 'ink') {
  const capHeightUi = CAP_HEIGHT_UI * ROLE_SCALE[role];
  return {
    capHeightUi,
    fontSize: capHeightUi,
    tint: Number.parseInt(COLOR_HEX[color].slice(1), 16),
  };
}

/**
 * Estimated UI-px text box. The base cell is 6 px advance and 11 px line
 * height at capHeightUi 7; title/hero scale both dimensions with the role.
 */
export function measurePixelText(text: string, capHeightUi: number): Rect {
  const scale = capHeightUi / CAP_HEIGHT_UI;
  const lines = text.split('\n');
  const width = Math.max(
    0,
    ...lines.map((line) => line.length * X_ADVANCE - (line.length ? 1 : 0)),
  );
  return {
    x: 0,
    y: 0,
    w: Math.max(1, Math.round(width * scale)),
    h: lines.length * Math.max(1, Math.round(LINE_HEIGHT * scale)),
  };
}

/** Word-wrap pixel text to fit `maxW` UI px; returns the input unchanged when it fits. */
export function wrapPixelText(
  text: string,
  maxW: number,
  capHeightUi: number = CAP_HEIGHT_UI,
): string {
  if (measurePixelText(text, capHeightUi).w <= maxW) return text;
  const wrapped: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      wrapped.push('');
      continue;
    }
    let line = words[0]!;
    for (const word of words.slice(1)) {
      const candidate = `${line} ${word}`;
      if (measurePixelText(candidate, capHeightUi).w <= maxW) {
        line = candidate;
      } else {
        wrapped.push(line);
        line = word;
      }
    }
    wrapped.push(line);
  }
  return wrapped.join('\n');
}

/** Preserve every glyph in a fixed-width field, without shrinking the cap height. */
function fitLine(
  label: Phaser.GameObjects.BitmapText,
  text: string,
  cap: number,
  maxWidth?: number,
): Rect {
  const box = measurePixelText(text, cap);
  if (maxWidth === undefined) return box;
  const w = Math.min(box.w, maxWidth);
  label.setScale(w / box.w, 1);
  return { ...box, w };
}

/**
 * Draw one audit-registered text box. `parentRect` must be in the same UI
 * screen space as x/y so U11 containment compares like for like.
 */
export function createPixelText(
  scene: Phaser.Scene,
  options: PixelTextOptions,
): Phaser.GameObjects.BitmapText {
  const { id, x, y, text, role, color = 'ink', parentRect, capHeightUi } = options;
  const { fontSize, tint } = resolvePixelTextStyle(role, color);
  const cap = capHeightUi ?? fontSize;
  const px = Math.round(x);
  const py = Math.round(y);
  const label = scene.add.bitmapText(px, py, V2_FONT_KEY, text, cap);
  label.setTint(tint).setOrigin(0, 0);
  const box = fitLine(label, text, cap, options.maxWidth);
  registerText(id, text, cap, { ...box, x: px, y: py }, parentRect);
  drawn.set(id, label);
  return label;
}

/** Move an existing text box (and its audit rect) after a viewport change. */
export function setPixelTextPosition(
  label: Phaser.GameObjects.BitmapText,
  id: string,
  x: number,
  y: number,
  parentRect: Rect,
  text: string,
  capHeightUi: number,
  maxWidth?: number,
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  label.setPosition(px, py);
  // Keep the drawn bitmap label in step with the audit registry: HUD figures
  // and the closing report reuse this widget with a new string on every sync.
  label.setText(text);
  const box = fitLine(label, text, capHeightUi, maxWidth);
  // registerText resets visibility; remember the old state before replacing it.
  const ui = (
    globalThis as unknown as { __nyanUi?: { snapshot: () => { texts: Array<{ id: string }> } } }
  ).__nyanUi;
  const wasHidden =
    drawn.get(id)?.visible === false ||
    (ui ? !ui.snapshot().texts.some((t) => t.id === id) : false);
  registerText(id, text, capHeightUi, { ...box, x: px, y: py }, parentRect);
  if (wasHidden) {
    label.setVisible(false);
    setTextVisible(id, false);
  }
}

/** Remove a text box from the audit registry when its widget is destroyed. */
export function destroyPixelText(id: string, label: Phaser.GameObjects.BitmapText): void {
  unregisterText(id);
  drawn.delete(id);
  label.destroy();
}
