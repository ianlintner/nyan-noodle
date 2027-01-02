/** Geometry assertions for the responsive phone scenarios. All bounds are in CSS pixels. */
import { expect, type Page } from '../browserTest';
import { overlap, type Rect } from './catalogHarness';
import { decodePixels } from './pngPixels';

export type FullSnapshot = {
  safe: { left: number; right: number; top: number; bottom: number };
  cssW: number;
  cssH: number;
  uiZoom: number;
  dpr: number;
  targets: Array<{ id: string; uiW: number; uiH: number; cssRect: Rect }>;
  copy: Array<{ id: string; kind: string; words: number; cssRect: Rect }>;
  texts: Array<{
    id: string;
    text: string;
    capHeightUi: number;
    capHeightCss: number;
    cssRect: Rect;
    parentRect: Rect;
  }>;
};

export const safeScreen = (s: FullSnapshot): Rect => ({
  x: s.safe.left,
  y: s.safe.top,
  w: s.cssW - s.safe.left - s.safe.right,
  h: s.cssH - s.safe.top - s.safe.bottom,
});

const edgeGap = (a: Rect, b: Rect): number =>
  Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);

export function expectInside(r: Rect, bounds: Rect, label: string, tol = 0.5): void {
  expect(r.x, `${label} left`).toBeGreaterThanOrEqual(bounds.x - tol);
  expect(r.y, `${label} top`).toBeGreaterThanOrEqual(bounds.y - tol);
  expect(r.x + r.w, `${label} right`).toBeLessThanOrEqual(bounds.x + bounds.w + tol);
  expect(r.y + r.h, `${label} bottom`).toBeLessThanOrEqual(bounds.y + bounds.h + tol);
}

export function expectHudClear(s: FullSnapshot, where: string): void {
  const screen = safeScreen(s);
  const scale = s.uiZoom / s.dpr;
  const gear = s.targets.find((t) => t.id === 'hud.gear');
  expect(gear, `${where}: hud.gear visible`).toBeDefined();
  expectInside(gear!.cssRect, screen, `${where}: hud.gear`);
  expect(gear!.uiW, `${where}: hud.gear uiW`).toBeGreaterThanOrEqual(32);
  expect(gear!.uiH, `${where}: hud.gear uiH`).toBeGreaterThanOrEqual(32);

  for (const id of ['hud.status', 'hud.day', 'hud.coins', 'hud.stars']) {
    const t = s.texts.find((item) => item.id === id);
    expect(t, `${where}: ${id} text`).toBeDefined();
    const ink: Rect = { ...t!.cssRect, h: t!.capHeightCss };
    expectInside(t!.parentRect, screen, `${where}: ${id} pill`);
    expectInside(ink, t!.parentRect, `${where}: "${t!.text}" (${id}) inside pill`);
    expect(overlap(t!.parentRect, gear!.cssRect), `${where}: ${id} pill vs gear`).toBe(false);
  }
  // Day clock + heat gauge sit between the stars pill and the gear button.
  const stars = s.texts.find((item) => item.id === 'hud.stars')!;
  const meterSpanUi = (gear!.cssRect.x - (stars.parentRect.x + stars.parentRect.w)) / scale;
  expect(
    meterSpanUi,
    `${where}: HUD room for day clock + heat gauge between stars and gear`,
  ).toBeGreaterThanOrEqual(s.cssW / scale < 178 ? 35 : 45);
}

export function expectMorningClear(s: FullSnapshot, touch: boolean, where: string): void {
  const screen = safeScreen(s);
  const cards = [0, 1, 2].map((i) => {
    const t = s.targets.find((item) => item.id === `morning.card.${i}`);
    expect(t, `${where}: morning.card.${i}`).toBeDefined();
    return t!;
  });
  const shop = s.targets.find((t) => t.id === 'morning.catalog');
  expect(shop, `${where}: morning.catalog`).toBeDefined();
  const gear = s.targets.find((t) => t.id === 'hud.gear')!;

  const visible = [...cards, shop!, gear];
  for (const t of visible) {
    expectInside(t.cssRect, screen, `${where}: ${t.id}`);
    if (touch) {
      expect(t.uiW, `${where}: ${t.id} uiW`).toBeGreaterThanOrEqual(32);
      expect(t.uiH, `${where}: ${t.id} uiH`).toBeGreaterThanOrEqual(32);
      expect(t.cssRect.w, `${where}: ${t.id} cssW`).toBeGreaterThanOrEqual(45);
      expect(t.cssRect.h, `${where}: ${t.id} cssH`).toBeGreaterThanOrEqual(45);
    }
  }
  for (let i = 0; i < visible.length; i++) {
    for (const other of visible.slice(i + 1)) {
      expect(
        overlap(visible[i]!.cssRect, other.cssRect),
        `${where}: ${visible[i]!.id} / ${other.id}`,
      ).toBe(false);
      expect(
        edgeGap(visible[i]!.cssRect, other.cssRect),
        `${where}: ${visible[i]!.id} / ${other.id} gap`,
      ).toBeGreaterThanOrEqual(8 - 0.5);
    }
  }
  for (const c of s.copy.filter((item) => item.id.startsWith('morning.card.'))) {
    expectInside(c.cssRect, screen, `${where}: ${c.id} frame`);
  }
  for (const t of s.texts.filter((item) => item.id.startsWith('morning.card.'))) {
    // Use the full registered line box (cap + descenders), not just the cap
    // strip: ink can reach the bottom of the 11px line cell.
    const ink: Rect = { ...t.cssRect };
    expectInside(t.parentRect, screen, `${where}: ${t.id} parent`);
    expectInside(ink, t.parentRect, `${where}: "${t.text}" (${t.id}) inside card`);
    expectInside(ink, screen, `${where}: "${t.text}" (${t.id}) on screen`);
    // Teal rules sit at parentRight-9 and parentBottom-9 (nine-slice
    // bottom inset 10, rule at source h-10+1). Keep ink 2px inside each
    // rule: >=11 UI px from the card edges. The 1px left edge needs the
    // pad (6 UI px) minus that edge: >=5. Tolerance absorbs CSS projection
    // rounding at fractional DPR (e.g. 10.999999999999998).
    const scale = s.uiZoom / s.dpr;
    const tol = 1e-6;
    const rightGapUi = (t.parentRect.x + t.parentRect.w - ink.x - ink.w) / scale;
    expect(
      rightGapUi,
      `${where}: "${t.text}" (${t.id}) clears right teal rule`,
    ).toBeGreaterThanOrEqual(11 - tol);
    const bottomGapUi = (t.parentRect.y + t.parentRect.h - ink.y - ink.h) / scale;
    expect(
      bottomGapUi,
      `${where}: "${t.text}" (${t.id}) clears bottom teal rule`,
    ).toBeGreaterThanOrEqual(11 - tol);
    const leftGapUi = (ink.x - t.parentRect.x) / scale;
    expect(leftGapUi, `${where}: "${t.text}" (${t.id}) clears left edge`).toBeGreaterThanOrEqual(
      5 - tol,
    );
  }
  for (const [i, card] of cards.entries()) {
    const prefix = `morning.card.${i}.`;
    const copy = s.texts.filter((t) => t.id.startsWith(prefix));
    expect(copy).toHaveLength(3);
    expect(s.copy.find((c) => c.id === `${prefix}visual`)?.cssRect).toEqual(card.cssRect);
    for (const [j, t] of copy.entries()) {
      expectInside(t.cssRect, card.cssRect, `${where}: ${t.id} all lines`);
      for (const other of copy.slice(j + 1)) {
        expect(overlap(t.cssRect, other.cssRect), `${where}: ${t.id} / ${other.id}`).toBe(false);
      }
    }
  }
  const shopLabel = s.texts.find((item) => item.id === 'morning.catalog.label');
  expect(shopLabel, `${where}: Shop label`).toBeDefined();
  if (shopLabel) {
    const ink: Rect = { ...shopLabel.cssRect, h: shopLabel.capHeightCss };
    expectInside(ink, shopLabel.parentRect, `${where}: Shop label inside button`);
    const rightSpace = shopLabel.parentRect.x + shopLabel.parentRect.w - ink.x - ink.w;
    // The right accent occupies the last six UI pixels of the primary skin.
    expect(
      rightSpace / (s.uiZoom / s.dpr),
      `${where}: Shop clears its inset stripe`,
    ).toBeGreaterThanOrEqual(7);
  }
}

const dist = (a: readonly number[], b: readonly number[]): number =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/**
 * Rendered-ink check (not the audit registry): every pixel of the teal
 * accent rules — right rule at cardW-9, bottom rule at cardH-9 — must be
 * the unblended seafoamGlaze accent, and the 1 UI px interior band next to
 * each rule must carry no ink. If a glyph overran the rule, the rule pixel
 * would be darkened/blended and this fails even if the registry box fits.
 */
export async function expectMorningRulePixels(
  page: Page,
  s: FullSnapshot,
  where: string,
): Promise<void> {
  const cards = s.copy.filter((c) => c.id.startsWith('morning.card.'));
  expect(cards, `${where}: morning card frames for pixel check`).toHaveLength(3);
  const img = decodePixels(await page.locator('canvas').first().screenshot());
  const scale = img.width / s.cssW;
  // Rule offsets (9 UI px) and the 1 UI px guard band project to CSS via
  // uiZoom/dpr, then to device pixels via the screenshot scale.
  const k = s.uiZoom / s.dpr;
  const ui = (v: number): number => Math.round(v * k * scale);
  const accent: readonly number[] = [0x6b, 0xb6, 0xb8]; // seafoamGlaze
  const ink: readonly number[] = [0x2b, 0x1d, 0x2e];
  const px = (x: number, y: number) =>
    img.pixel(Math.max(0, Math.min(img.width - 1, x)), Math.max(0, Math.min(img.height - 1, y)));
  for (const card of cards) {
    const r = card.cssRect;
    const band = Math.max(1, ui(1));
    const rightX = Math.round(r.x * scale) + Math.round((r.w / k - 9) * k * scale);
    const bottomY = Math.round(r.y * scale) + Math.round((r.h / k - 9) * k * scale);
    const y0 = Math.round(r.y * scale) + ui(10);
    const y1 = Math.round(r.y * scale) + Math.round((r.h / k - 10) * k * scale);
    const x0 = Math.round(r.x * scale) + ui(10);
    const x1 = Math.round(r.x * scale) + Math.round((r.w / k - 10) * k * scale);
    let rightChecked = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = rightX; x < rightX + band; x++) {
        expect(
          dist(px(x, y), accent),
          `${where}: ${card.id} right rule pixel (${x},${y}) unblended`,
        ).toBeLessThanOrEqual(40);
        rightChecked++;
      }
      expect(
        dist(px(rightX - band, y), ink),
        `${where}: ${card.id} interior band left of right rule (${y})`,
      ).toBeGreaterThan(60);
    }
    expect(rightChecked, `${where}: ${card.id} right rule sampled`).toBeGreaterThan(0);
    let bottomChecked = 0;
    for (let x = x0; x < x1; x++) {
      for (let y = bottomY; y < bottomY + band; y++) {
        expect(
          dist(px(x, y), accent),
          `${where}: ${card.id} bottom rule pixel (${x},${y}) unblended`,
        ).toBeLessThanOrEqual(40);
        bottomChecked++;
      }
      expect(
        dist(px(x, bottomY - band), ink),
        `${where}: ${card.id} interior band above bottom rule (${x})`,
      ).toBeGreaterThan(60);
    }
    expect(bottomChecked, `${where}: ${card.id} bottom rule sampled`).toBeGreaterThan(0);
  }
}

export function expectSettingsClear(
  s: FullSnapshot,
  touch: boolean,
  where: string,
  confirmed: boolean,
): void {
  const screen = safeScreen(s);
  const controls = s.targets.filter((t) => t.id.startsWith('settings.'));
  expect(controls, `${where}: all 10 settings controls`).toHaveLength(10);
  const gear = s.targets.find((t) => t.id === 'hud.gear');
  expect(gear, `${where}: hud.gear`).toBeDefined();
  const foreign = s.targets.filter((t) => !t.id.startsWith('settings.') && t.id !== 'hud.gear');
  expect(foreign, `${where}: background targets hidden`).toEqual([]);

  const active = [...controls, gear!];
  for (const t of active) {
    expectInside(t.cssRect, screen, `${where}: ${t.id}`);
    if (touch) {
      expect(t.uiW, `${where}: ${t.id} uiW`).toBeGreaterThanOrEqual(32);
      expect(t.uiH, `${where}: ${t.id} uiH`).toBeGreaterThanOrEqual(32);
      expect(t.cssRect.w, `${where}: ${t.id} cssW`).toBeGreaterThanOrEqual(45);
      expect(t.cssRect.h, `${where}: ${t.id} cssH`).toBeGreaterThanOrEqual(45);
    }
  }
  for (let i = 0; i < active.length; i++) {
    for (const other of active.slice(i + 1)) {
      expect(
        overlap(active[i]!.cssRect, other.cssRect),
        `${where}: ${active[i]!.id} / ${other.id}`,
      ).toBe(false);
      expect(
        edgeGap(active[i]!.cssRect, other.cssRect),
        `${where}: ${active[i]!.id} / ${other.id} gap`,
      ).toBeGreaterThanOrEqual(8 - 0.5);
    }
  }

  const status = s.texts.find((t) => t.id === 'settings.status');
  expect(status, `${where}: settings.status visible`).toBeDefined();
  expectInside(status!.parentRect, screen, `${where}: settings.status box`);
  expectInside(status!.cssRect, status!.parentRect, `${where}: settings.status text in box`);
  expectInside(status!.cssRect, screen, `${where}: settings.status text on screen`);
  for (const c of controls) {
    expect(overlap(status!.cssRect, c.cssRect), `${where}: status vs ${c.id}`).toBe(false);
  }

  const toast = s.copy.find((c) => c.id === 'settings.toast');
  expect(!!toast, `${where}: confirmation frame`).toBe(confirmed);
  if (confirmed && toast) {
    expectInside(toast.cssRect, screen, `${where}: settings.toast frame`);
    expect(overlap(toast.cssRect, status!.cssRect), `${where}: toast vs status`).toBe(false);
    for (const c of controls) {
      expect(overlap(toast.cssRect, c.cssRect), `${where}: toast vs ${c.id}`).toBe(false);
    }
    const body = s.texts.find((t) => t.id === 'settings.toast.body');
    expect(body, `${where}: settings.toast.body`).toBeDefined();
    expect(body!.text.replace(/\n/g, ' ')).toBe('Takes effect tomorrow');
    expectInside(body!.cssRect, body!.parentRect, `${where}: settings.toast text in box`);
    expectInside(body!.cssRect, screen, `${where}: settings.toast text on screen`);
  }
}

export type V2Window = {
  __nyanUi: { snapshot: () => FullSnapshot };
  __nyanV2: {
    drawnSlices: () => Array<Rect & { skin: string; scaleX: number; scaleY: number }>;
    bridgeState: () => { special: string; pace: string; manualServe: boolean };
    sceneStarts: number;
    viewport: () => { uiZoom: number; effDpr: number; uiW: number; uiH: number; largeUi: boolean };
  };
};

/** Assert the Phaser objects, not just the audit rectangles. setDisplaySize
 * can look correct in a bounds test while stretching every painted border. */
export async function expectFrames(page: Page, s: FullSnapshot) {
  const frames = await page.evaluate(() => (window as unknown as V2Window).__nyanV2.drawnSlices());
  const k = s.uiZoom / s.dpr;
  const rects = (skin: string) =>
    frames
      .filter((f) => f.skin === skin)
      .map((f) => {
        expect([f.scaleX, f.scaleY], `${skin} native borders`).toEqual([1, 1]);
        return { x: f.x * k, y: f.y * k, w: f.w * k, h: f.h * k };
      });
  const pills = rects('ui/pill_hud');
  expect(pills).toHaveLength(5);
  for (const [i, pill] of pills.entries()) {
    expectInside(pill, safeScreen(s), 'HUD frame');
    for (const other of pills.slice(i + 1)) expect(overlap(pill, other)).toBe(false);
    for (const target of s.targets)
      expect(overlap(pill, target.cssRect), `HUD / ${target.id}`).toBe(false);
  }
  const cards = rects('ui/card_parchment');
  const toast = rects('ui/toast_lantern');
  for (const copy of s.copy) {
    if (copy.id.startsWith('morning.card.')) expect(cards).toContainEqual(copy.cssRect);
    if (copy.id === 'settings.toast') expect(toast).toContainEqual(copy.cssRect);
  }
  if (s.targets.some((t) => t.id === 'settings.close')) {
    const panels = rects('ui/sheet_oak');
    expect(panels).toHaveLength(1);
    expectInside(panels[0]!, safeScreen(s), 'settings panel');
  }
}
