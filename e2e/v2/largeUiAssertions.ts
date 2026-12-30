/** Geometry assertions for the responsive phone scenarios. All bounds are in CSS pixels. */
import { expect } from '../browserTest';
import { overlap, type Rect } from './catalogHarness';

export type FullSnapshot = {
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

const edgeGap = (a: Rect, b: Rect): number =>
  Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);

export function expectInside(r: Rect, bounds: Rect, label: string, tol = 0.5): void {
  expect(r.x, `${label} left`).toBeGreaterThanOrEqual(bounds.x - tol);
  expect(r.y, `${label} top`).toBeGreaterThanOrEqual(bounds.y - tol);
  expect(r.x + r.w, `${label} right`).toBeLessThanOrEqual(bounds.x + bounds.w + tol);
  expect(r.y + r.h, `${label} bottom`).toBeLessThanOrEqual(bounds.y + bounds.h + tol);
}

export function expectHudClear(s: FullSnapshot, where: string): void {
  const screen: Rect = { x: 0, y: 0, w: s.cssW, h: s.cssH };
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
  const screen: Rect = { x: 0, y: 0, w: s.cssW, h: s.cssH };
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
    const ink: Rect = { ...t.cssRect, h: t.capHeightCss };
    expectInside(t.parentRect, screen, `${where}: ${t.id} parent`);
    expectInside(ink, t.parentRect, `${where}: "${t.text}" (${t.id}) inside card`);
    expectInside(ink, screen, `${where}: "${t.text}" (${t.id}) on screen`);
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

export function expectSettingsClear(s: FullSnapshot, touch: boolean, where: string): void {
  const screen: Rect = { x: 0, y: 0, w: s.cssW, h: s.cssH };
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
  if (toast) {
    expectInside(toast.cssRect, screen, `${where}: settings.toast frame`);
    expect(overlap(toast.cssRect, status!.cssRect), `${where}: toast vs status`).toBe(false);
    for (const c of controls) {
      expect(overlap(toast.cssRect, c.cssRect), `${where}: toast vs ${c.id}`).toBe(false);
    }
    const body = s.texts.find((t) => t.id === 'settings.toast.body');
    expect(body, `${where}: settings.toast.body`).toBeDefined();
    expectInside(body!.cssRect, body!.parentRect, `${where}: settings.toast text in box`);
    expectInside(body!.cssRect, screen, `${where}: settings.toast text on screen`);
  }
}
