import { describe, expect, it, vi } from 'vitest';
import { computeViewport, type Insets, type ViewportOpts, type Rect } from '../../boot/viewport';
import {
  installAuditHook,
  registerCopy,
  registerText,
  setCopyVisible,
  setTextVisible,
  syncAuditViewport,
  unregisterCopy,
  unregisterText,
  type UiSnapshot,
} from '../audit';
import { registerTarget, unregisterTarget } from '../hit';
import type Phaser from 'phaser';
import { layout, type SlotId } from './table';

type Row = {
  label: string;
  w: number;
  h: number;
  dpr: number;
  safe?: Partial<Insets>;
  opts?: ViewportOpts;
  expected: Record<SlotId, [number, number, number, number]>;
};

const rect = (r: Rect): [number, number, number, number] => [r.x, r.y, r.w, r.h];
const vp = (row: Row): ReturnType<typeof computeViewport> => {
  const z = { top: 0, right: 0, bottom: 0, left: 0, ...row.safe };
  return computeViewport(row.w, row.h, row.dpr, z, row.opts ?? {});
};
const I = (
  hud: [number, number, number, number],
  pill: [number, number, number, number],
  gear: [number, number, number, number],
  counter: [number, number, number, number],
  primary: [number, number, number, number],
): Record<SlotId, [number, number, number, number]> => ({
  hudTop: hud,
  statusPill: pill,
  gearBtn: gear,
  counterDock: counter,
  primaryBtn: primary,
});

// Planner-side reference rows, verbatim from G1.3 (ui px).
const rows: Row[] = [
  {
    label: '390x844@3',
    w: 390,
    h: 844,
    dpr: 3,
    expected: I(
      [0, 0, 234, 36],
      [8, 4, 96, 28],
      [194, 2, 32, 32],
      [0, 303, 234, 202],
      [47, 386, 140, 36],
    ),
  },
  {
    label: '360x640@3',
    w: 360,
    h: 640,
    dpr: 3,
    expected: I(
      [0, 0, 216, 36],
      [8, 4, 96, 28],
      [176, 2, 32, 32],
      [0, 230, 216, 153],
      [38, 288, 140, 36],
    ),
  },
  {
    label: '844x390@3',
    w: 844,
    h: 390,
    dpr: 3,
    expected: I(
      [0, 0, 506, 36],
      [8, 4, 96, 28],
      [466, 2, 32, 32],
      [253, 36, 253, 198],
      [309, 117, 140, 36],
    ),
  },
  {
    label: '820x1180@2',
    w: 820,
    h: 1180,
    dpr: 2,
    expected: I(
      [0, 0, 410, 36],
      [8, 4, 96, 28],
      [370, 2, 32, 32],
      [0, 354, 410, 236],
      [135, 454, 140, 36],
    ),
  },
  {
    label: '1366x768@1',
    w: 1366,
    h: 768,
    dpr: 1,
    expected: I(
      [0, 0, 683, 36],
      [8, 4, 96, 28],
      [643, 2, 32, 32],
      [443, 36, 240, 348],
      [493, 192, 140, 36],
    ),
  },
  {
    label: '1920x1080@1',
    w: 1920,
    h: 1080,
    dpr: 1,
    expected: I(
      [0, 0, 960, 36],
      [8, 4, 96, 28],
      [920, 2, 32, 32],
      [720, 36, 240, 504],
      [770, 270, 140, 36],
    ),
  },
  {
    label: '2560x1440@1',
    w: 2560,
    h: 1440,
    dpr: 1,
    expected: I(
      [0, 0, 853, 36],
      [8, 4, 96, 28],
      [813, 2, 32, 32],
      [613, 36, 240, 444],
      [663, 240, 140, 36],
    ),
  },
  {
    label: '3440x1440@1',
    w: 3440,
    h: 1440,
    dpr: 1,
    expected: I(
      [146, 0, 853, 36],
      [154, 4, 96, 28],
      [959, 2, 32, 32],
      [760, 36, 240, 444],
      [810, 240, 140, 36],
    ),
  },
  {
    label: '844x390@3 leftHanded',
    w: 844,
    h: 390,
    dpr: 3,
    opts: { leftHanded: true },
    expected: I(
      [0, 0, 506, 36],
      [8, 4, 96, 28],
      [466, 2, 32, 32],
      [0, 36, 253, 198],
      [56, 117, 140, 36],
    ),
  },
  {
    label: '1920x1080@1 leftHanded',
    w: 1920,
    h: 1080,
    dpr: 1,
    opts: { leftHanded: true },
    expected: I(
      [0, 0, 960, 36],
      [8, 4, 96, 28],
      [920, 2, 32, 32],
      [0, 36, 240, 504],
      [50, 270, 140, 36],
    ),
  },
  {
    label: '3440x1440@1 leftHanded',
    w: 3440,
    h: 1440,
    dpr: 1,
    opts: { leftHanded: true },
    expected: I(
      [146, 0, 853, 36],
      [154, 4, 96, 28],
      [959, 2, 32, 32],
      [146, 36, 240, 444],
      [196, 240, 140, 36],
    ),
  },
  {
    label: '390x844@3 safe top/bottom',
    w: 390,
    h: 844,
    dpr: 3,
    safe: { top: 59, bottom: 34 },
    expected: I(
      [0, 36, 234, 36],
      [8, 40, 96, 28],
      [194, 38, 32, 32],
      [0, 283, 234, 202],
      [47, 366, 140, 36],
    ),
  },
  {
    label: '844x390@3 safe top/bottom',
    w: 844,
    h: 390,
    dpr: 3,
    safe: { top: 59, bottom: 34 },
    expected: I(
      [0, 36, 506, 36],
      [8, 40, 96, 28],
      [466, 38, 32, 32],
      [253, 72, 253, 141],
      [309, 124, 140, 36],
    ),
  },
  {
    label: '844x390@3 safe sides',
    w: 844,
    h: 390,
    dpr: 3,
    safe: { left: 59, right: 59, bottom: 21 },
    expected: I(
      [36, 0, 434, 36],
      [44, 4, 96, 28],
      [430, 2, 32, 32],
      [217, 36, 253, 185],
      [273, 110, 140, 36],
    ),
  },
  {
    label: '844x390@3 leftHanded safe sides',
    w: 844,
    h: 390,
    dpr: 3,
    opts: { leftHanded: true },
    safe: { left: 59, right: 59, bottom: 21 },
    expected: I(
      [36, 0, 434, 36],
      [44, 4, 96, 28],
      [430, 2, 32, 32],
      [36, 36, 253, 185],
      [92, 110, 140, 36],
    ),
  },
];

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gap = (a: Rect, b: Rect): number =>
  Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));

describe('G1.3 layout(vp)', () => {
  it.each(rows)('$label matches the reference UI-px geometry', (row) => {
    const got = layout(vp(row));
    for (const id of Object.keys(row.expected) as SlotId[]) {
      expect(rect(got[id]), `${row.label} ${id}`).toEqual(row.expected[id]);
    }
  });

  it.each(rows)('$label has zero structural overlap and >= 8 CSS px target gaps', (row) => {
    const model = vp(row);
    const r = layout(model);
    expect(overlaps(r.hudTop, r.counterDock)).toBe(false);
    const leaves: SlotId[] = ['statusPill', 'gearBtn', 'primaryBtn'];
    for (let i = 0; i < leaves.length; i++) {
      for (let j = i + 1; j < leaves.length; j++) {
        expect(overlaps(r[leaves[i]!]!, r[leaves[j]!]!)).toBe(false);
      }
    }
    const targets = [r.gearBtn, r.primaryBtn];
    expect(overlaps(targets[0]!, targets[1]!)).toBe(false);
    expect(gap(targets[0]!, targets[1]!) * (model.uiZoom / model.effDpr)).toBeGreaterThanOrEqual(8);
  });

  it.each(rows)('$label contains interactive targets inside the CSS safe area', (row) => {
    const model = vp(row);
    const r = layout(model);
    const scale = model.uiZoom / model.effDpr;
    for (const id of ['gearBtn', 'primaryBtn'] as const) {
      const box = r[id];
      const x = box.x * scale;
      const y = box.y * scale;
      expect(x).toBeGreaterThanOrEqual(model.safe.left - 0.001);
      expect(y).toBeGreaterThanOrEqual(model.safe.top - 0.001);
      expect(x + box.w * scale).toBeLessThanOrEqual(model.cssW - model.safe.right + 0.001);
      expect(y + box.h * scale).toBeLessThanOrEqual(model.cssH - model.safe.bottom + 0.001);
    }
  });
});

describe('G1.3 audit registry', () => {
  const model = computeViewport(1920, 1080, 1, { top: 0, right: 0, bottom: 0, left: 0 });
  const snap = (): UiSnapshot =>
    (window as unknown as { __nyanUi: { snapshot: () => UiSnapshot } }).__nyanUi.snapshot();

  it('projects copy and text rects lazily from UI to CSS and honours visibility', () => {
    const reduced = vi.fn(() => true);
    installAuditHook(reduced);
    syncAuditViewport(model);
    const uiRect: Rect = { x: 10, y: 20, w: 30, h: 40 };
    registerCopy('probe-copy', 'toast', 4, uiRect);
    registerText('probe-text', 'Press SPACE', 8, uiRect, { x: 0, y: 0, w: 100, h: 100 });
    const scale = model.uiZoom / model.effDpr;
    expect(snap().copy[0]).toEqual({
      id: 'probe-copy',
      kind: 'toast',
      words: 4,
      cssRect: { x: 10 * scale, y: 20 * scale, w: 30 * scale, h: 40 * scale },
    });
    expect(snap().texts[0]!.capHeightCss).toBeCloseTo(8 * scale, 5);
    expect(snap().texts[0]!.parentRect).toEqual({
      x: 0,
      y: 0,
      w: 100 * scale,
      h: 100 * scale,
    });
    expect(snap().reducedMotion).toBe(true);
    setCopyVisible('probe-copy', false);
    setTextVisible('probe-text', false);
    expect(snap().copy).toEqual([]);
    expect(snap().texts).toEqual([]);
    registerCopy('probe-copy', 'toast', 4, uiRect);
    registerText('probe-text', 'Press SPACE', 8, uiRect, uiRect);
    unregisterCopy('probe-copy');
    unregisterText('probe-text');
    expect(snap().copy).toEqual([]);
    expect(snap().texts).toEqual([]);
  });

  it('enforces the zone floor in all builds and resolves nested container origins', () => {
    installAuditHook(() => false);
    syncAuditViewport(model);
    const hitArea = { width: 0, height: 0 };
    const child = {
      x: 2,
      y: 3,
      parentContainer: null as unknown,
      setInteractive: () => undefined,
      input: { hitArea },
    };
    const inner = { x: 5, y: 7, parentContainer: null as unknown };
    const outer = { x: 11, y: 13, parentContainer: null as unknown };
    child.parentContainer = inner;
    inner.parentContainer = outer;
    const scene = {
      registry: { get: (key: string) => (key === 'v2Viewport' ? model : undefined) },
    } as unknown as Phaser.Scene;
    const spec = { id: 'probe', group: 'hud', zone: 'hud' as const, uiW: 30, uiH: 30, words: 1 };
    registerTarget(scene, child as unknown as Parameters<typeof registerTarget>[1], spec);
    expect(snap().targets[0]!.cssRect.x).toBeCloseTo(
      ((11 + 5 + 2) * model.uiZoom) / model.effDpr,
      5,
    );
    expect(hitArea).toEqual({ width: 30, height: 30 });
    unregisterTarget('probe');
    expect(snap().targets).toEqual([]);
    expect(() =>
      registerTarget(scene, child as unknown as Parameters<typeof registerTarget>[1], {
        ...spec,
        id: 'too-small',
        zone: 'counter',
        uiW: 20,
        uiH: 40,
      }),
    ).toThrow(/>= 32 UI px/);
  });
});
