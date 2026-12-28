import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import {
  STAFF_COATS,
  createStaffPool,
  staffFrame,
  staffPepped,
  staffPip,
  staffVisual,
} from './StaffPool';
import { CART_ANCHORS } from '../roomAnchors';

type StubObj = {
  x: number;
  y: number;
  depth: number;
  visible: boolean;
  texture: string;
  frame: string;
  setPosition(x: number, y: number): StubObj;
  setDepth(d: number): StubObj;
  setVisible(v: boolean): StubObj;
  setTexture(t: string, f: string): StubObj;
  setOrigin(): StubObj;
  clear(): StubObj;
  lineStyle(): StubObj;
  strokeCircle(): StubObj;
  fillStyle(): StubObj;
  fillCircle(): StubObj;
  destroy(): void;
};
const stub = (): StubObj => {
  const o = {
    x: 0,
    y: 0,
    depth: 0,
    visible: false,
    texture: '',
    frame: '',
    setPosition(x: number, y: number) {
      o.x = x;
      o.y = y;
      return o;
    },
    setDepth(d: number) {
      o.depth = d;
      return o;
    },
    setVisible(v: boolean) {
      o.visible = v;
      return o;
    },
    setTexture(t: string, f: string) {
      o.texture = t;
      o.frame = f;
      return o;
    },
    setOrigin() {
      return o;
    },
    clear() {
      return o;
    },
    lineStyle() {
      return o;
    },
    strokeCircle() {
      return o;
    },
    fillStyle() {
      return o;
    },
    fillCircle() {
      return o;
    },
    destroy() {
      o.visible = false;
    },
  };
  return o;
};
const FRAMES = new Set([
  'cat/grey/idle_0',
  'cat/grey/cook_0',
  'cat/grey/carry_0',
  'cat/tabby/cook_0',
  'acc/apron',
  'acc/scarf',
  'acc/uniform_happi',
  'acc/uniform_master',
]);
const scene = (frames = FRAMES) => {
  const objects: StubObj[] = [];
  return {
    objects,
    textures: {
      exists: (key: string) => key === 'cats-0',
      get: () => ({ frameTotal: 2, frameNames: () => [], has: (k: string) => frames.has(k) }),
    },
    add: {
      sprite: () => {
        const o = stub();
        objects.push(o);
        return o;
      },
      graphics: () => {
        const o = stub();
        objects.push(o);
        return o;
      },
      rectangle: () => {
        const o = stub();
        objects.push(o);
        return o;
      },
    },
  };
};
const station = (over: Record<string, number | string> = {}) => ({
  staffId: 1,
  role: 'broth' as const,
  level: 1,
  pepUntilTick: -1,
  pepCooldownUntilTick: 0,
  busyUntilTick: -1,
  ...over,
});

describe('StaffPool visual contracts', () => {
  it('uses the five A1 coat colours in hire order', () => {
    expect(STAFF_COATS).toEqual(['grey', 'tabby', 'tabby', 'black', 'white']);
    expect(staffVisual(station({ level: 1 }), 3).coat).toBe('black');
  });

  it('layers an apron at L1-2, happi at L3-4 and master uniform at L5', () => {
    expect(staffVisual(station({ level: 1 }), 0).accessory).toBe('scarf');
    expect(staffVisual(station({ level: 1 }), 1).accessory).toBe('apron');
    expect(staffVisual(station({ level: 1 }), 0).uniform).toBeNull();
    expect(staffVisual(station({ level: 3 }), 0)).toMatchObject({
      uniform: 'uniform_happi',
      accessory: 'apron',
    });
    expect(staffVisual(station({ level: 5 }), 0).uniform).toBe('uniform_master');
  });

  it('selects cook/carry frames and falls back to idle, never replacing the coat', () => {
    const visual = staffVisual(station({ busyUntilTick: 20 }), 0);
    expect(visual.anim).toBe('cook');
    expect(staffFrame({ ...visual, frame: 0 }, (k) => FRAMES.has(k))).toBe('cat/grey/cook_0');
    expect(staffFrame({ ...visual, anim: 'carry', frame: 0 }, (k) => FRAMES.has(k))).toBe(
      'cat/grey/carry_0',
    );
    expect(staffFrame({ ...visual, anim: 'carry', frame: 1 }, (k) => k === 'cat/grey/idle_0')).toBe(
      'cat/grey/idle_0',
    );
    expect(staffVisual(station({ pepUntilTick: 20 }), 0).anim).toBe('cook');
  });

  it('draws the resolved uniform over the coat sprite', () => {
    const s = scene();
    const pool = createStaffPool(s as never, () => CART_ANCHORS);
    pool.sync([station({ level: 3, busyUntilTick: 20 })], 0, true);
    expect(s.objects[0]?.frame).toBe('cat/grey/cook_0');
    expect(s.objects[1]?.frame).toBe('acc/uniform_happi');
    expect(s.objects[1]?.visible).toBe(true);
    pool.destroy();
  });

  it('derives pep glow and gold ready pip from sim ticks', () => {
    expect(staffPepped(station({ pepUntilTick: 40 }), 20)).toBe(true);
    expect(staffPepped(station({ pepUntilTick: 40 }), 41)).toBe(false);
    expect(staffPip(station({ pepCooldownUntilTick: 30 }), 29)).toBe(false);
    expect(staffPip(station({ pepCooldownUntilTick: 30 }), 30)).toBe(true);
  });

  it('keys actors by persistent staff id and anchors them by station index', () => {
    const s = scene();
    const pool = createStaffPool(s as never, () => CART_ANCHORS);
    const first = station({ staffId: 4 });
    pool.sync([first], 0, true);
    expect(pool.size).toBe(1);
    expect(pool.feetOf(4)).toEqual(CART_ANCHORS.staffAnchor(0));
    pool.sync([first, station({ staffId: 2 })], 5, true);
    expect(pool.size).toBe(2);
    expect(pool.feetOf(2)).toEqual(CART_ANCHORS.staffAnchor(1));
    pool.sync([station({ staffId: 9 })], 6, true);
    expect(pool.size).toBe(1);
    expect(pool.feetOf(9)).toEqual(CART_ANCHORS.staffAnchor(0));
    pool.sync([], 6, true);
    expect(pool.size).toBe(0);
    expect(pool.feetOf(9)).toBeNull();
    pool.destroy();
  });

  it('hides staff outside service', () => {
    const s = scene();
    const pool = createStaffPool(s as never, () => CART_ANCHORS);
    pool.sync([station()], 0, false);
    expect(pool.feetOf(1)).toBeNull();
    expect(s.objects.every((o) => !o.visible)).toBe(true);
    pool.destroy();
  });
});
