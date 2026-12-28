/** StaffPool visual contracts: coats, accents, anims, glow and station keying. */
import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import {
  STAFF_COATS,
  createStaffPool,
  staffAccentKeys,
  staffFrame,
  staffPepped,
  staffPip,
  staffVisual,
} from './StaffPool';
import { CART_ANCHORS } from '../roomAnchors';

type Snapshot = {
  readonly texture: string;
  readonly frame: string;
  readonly visible: boolean;
  readonly depth: number;
};
type Stub = {
  x: number;
  y: number;
  depth: number;
  visible: boolean;
  texture: string;
  frame: string;
  setPosition(x: number, y: number): Stub;
  setDepth(d: number): Stub;
  setVisible(v: boolean): Stub;
  setTexture(t: string, f: string): Stub;
  setOrigin(): Stub;
  clear(): Stub;
  lineStyle(): Stub;
  strokeCircle(): Stub;
  fillStyle(): Stub;
  fillCircle(): Stub;
  destroy(): void;
};
const makeStub = (): Stub => {
  const o: Stub = {
    x: 0,
    y: 0,
    depth: 0,
    visible: false,
    texture: '',
    frame: '',
    setPosition(x, y) {
      o.x = x;
      o.y = y;
      return o;
    },
    setDepth(d) {
      o.depth = d;
      return o;
    },
    setVisible(v) {
      o.visible = v;
      return o;
    },
    setTexture(t, f) {
      o.texture = t;
      o.frame = f;
      return o;
    },
    setOrigin: () => o,
    clear: () => o,
    lineStyle: () => o,
    strokeCircle: () => o,
    fillStyle: () => o,
    fillCircle: () => o,
    destroy() {
      o.visible = false;
    },
  };
  return o;
};
const snapOf = (o: Stub | undefined): Snapshot => ({
  texture: o?.texture ?? '',
  frame: o?.frame ?? '',
  visible: o?.visible ?? false,
  depth: o?.depth ?? 0,
});
/** The shipped cats-0 frames the staff renderer relies on. */
const SHIPPED = new Set([
  'cat/grey/idle_0',
  'cat/grey/cook_0',
  'cat/grey/carry_0',
  'cat/grey/carry_2',
  'cat/black/carry_2',
  'cat/tabby/cook_0',
  'acc/apron',
  'acc/bow',
  'acc/bell',
  'acc/scarf',
  'acc/uniform_happi',
  'acc/uniform_master',
]);
const scene = (frames = SHIPPED) => {
  const objects: Stub[] = [];
  const add = (): Stub => {
    const o = makeStub();
    objects.push(o);
    return o;
  };
  return {
    objects,
    textures: {
      exists: (key: string) => key === 'cats-0',
      get: () => ({ frameTotal: 2, frameNames: () => [], has: (k: string) => frames.has(k) }),
    },
    add: { sprite: add, graphics: add, rectangle: add },
  };
};
type Station = {
  staffId: number;
  role: 'broth' | 'noodles' | 'toppings' | 'floor' | 'all-round';
  level: number;
  pepUntilTick: number;
  pepCooldownUntilTick: number;
  busyUntilTick: number;
};
const station = (over: Partial<Station> = {}): Station => ({
  staffId: 1,
  role: 'broth',
  level: 1,
  pepUntilTick: -300,
  pepCooldownUntilTick: 0,
  busyUntilTick: -1,
  ...over,
});
/** Sprites after one sync: coat sprite, accent sprite, glow graphics. */
const synced = (frames: Set<string>, staff: Station, tick = 0) => {
  const s = scene(frames);
  const pool = createStaffPool(s as never, () => CART_ANCHORS);
  pool.sync([staff], tick, true);
  const out = {
    coat: snapOf(s.objects[0]),
    accent: snapOf(s.objects[1]),
    glow: snapOf(s.objects[2]),
  };
  pool.destroy();
  return out;
};

describe('StaffPool visual contracts', () => {
  it('uses the five A1 coat colours in hire order', () => {
    expect(STAFF_COATS).toEqual(['grey', 'tabby', 'tabby', 'black', 'white']);
    expect(staffVisual(station({ level: 1 }), 3).coat).toBe('black');
  });

  it('layers acc/apron at L1-2, happi at L3-4 and the master uniform at L5', () => {
    for (let i = 0; i < 5; i++) expect(staffVisual(station({ level: 1 }), i).uniform).toBe('apron');
    expect(staffVisual(station({ level: 2 }), 0).uniform).toBe('apron');
    expect(staffVisual(station({ level: 3 }), 0).uniform).toBe('uniform_happi');
    expect(staffVisual(station({ level: 4 }), 0).uniform).toBe('uniform_happi');
    expect(staffVisual(station({ level: 5 }), 0).uniform).toBe('uniform_master');
    // The A1 accessory stays as the fallback when the uniform frame is absent.
    expect(staffAccentKeys(staffVisual(station({ level: 1 }), 0))).toEqual([
      'acc/apron',
      'acc/scarf',
    ]);
  });

  it('draws acc/apron over every L1-2 hire in the shipped atlas', () => {
    for (let i = 0; i < 5; i++) {
      const { accent } = synced(SHIPPED, station({ staffId: i + 1, level: 1 }), 0);
      expect(accent.frame).toBe('acc/apron');
      expect(accent.visible).toBe(true);
    }
  });

  it('draws the uniform over the coat at L3+', () => {
    expect(synced(SHIPPED, station({ level: 3 }), 0).accent.frame).toBe('acc/uniform_happi');
    expect(synced(SHIPPED, station({ level: 5 }), 0).accent.frame).toBe('acc/uniform_master');
  });

  it('falls back to the A1 accessory when the uniform frame is missing', () => {
    const frames = new Set(['cat/grey/idle_0', 'acc/apron', 'acc/scarf']);
    const { accent } = synced(frames, station({ staffId: 1, level: 3 }), 0);
    expect(accent.frame).toBe('acc/scarf');
    expect(accent.visible).toBe(true);
  });

  it('cooks only while the station timer or Pep is still in the future', () => {
    // Pep ends at tick 40: cooking until then, idle after (no stuck cook pose).
    expect(staffVisual(station({ pepUntilTick: 40 }), 0, 20).anim).toBe('cook');
    expect(staffVisual(station({ pepUntilTick: 40 }), 0, 40).anim).toBe('idle');
    expect(staffVisual(station({ pepUntilTick: 40 }), 0, 120).anim).toBe('idle');
    expect(staffVisual(station({ busyUntilTick: 12 }), 0, 11).anim).toBe('cook');
    expect(staffVisual(station({ busyUntilTick: 12 }), 0, 12).anim).toBe('idle');
    expect(synced(SHIPPED, station({ staffId: 1, pepUntilTick: 40 }), 60).coat.frame).toBe(
      'cat/grey/idle_0',
    );
    expect(synced(SHIPPED, station({ staffId: 1, pepUntilTick: 40 }), 10).coat.frame).toMatch(
      /^cat\/grey\/cook_\d$/,
    );
  });

  it('plays carry for a floor or all-round hire resting between orders', () => {
    expect(staffVisual(station({ role: 'floor' }), 0, 0).anim).toBe('carry');
    expect(staffVisual(station({ role: 'all-round' }), 0, 0).anim).toBe('carry');
    expect(staffVisual(station({ role: 'broth' }), 0, 0).anim).toBe('idle');
    // Carrying a bowl and cooking: the cook pose wins.
    expect(staffVisual(station({ role: 'floor', busyUntilTick: 20 }), 0, 5).anim).toBe('cook');
    // Tick 4 of the carry cycle (6 fps) is frame 2; the synced sprite shows it.
    expect(synced(SHIPPED, station({ staffId: 1, role: 'floor' }), 4).coat.frame).toBe(
      'cat/grey/carry_2',
    );
    // A second hire stands at index 1 and wears the tabby coat.
    const s = scene();
    const pool = createStaffPool(s as never, () => CART_ANCHORS);
    pool.sync([station({ staffId: 1 }), station({ staffId: 2, role: 'floor' })], 0, true);
    expect(pool.feetOf(2)).toEqual(CART_ANCHORS.staffAnchor(1));
    pool.destroy();
  });

  it('falls back to idle when cook art is missing even if an idle coat exists', () => {
    const frames = new Set(['cat/grey/idle_0']);
    const visual = staffVisual(station({ busyUntilTick: 20 }), 0, 0);
    expect(staffFrame({ ...visual, frame: 1 }, (k) => frames.has(k))).toBe('cat/grey/idle_0');
    const { coat } = synced(frames, station({ busyUntilTick: 20 }), 0);
    expect(coat.frame).toBe('cat/grey/idle_0');
    expect(coat.visible).toBe(true);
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

  it('stops the cook pose on a closed day whose tick is frozen', () => {
    // Last call can leave a station timer and a Pep beyond the frozen tick.
    const open = station({ busyUntilTick: 1300, pepUntilTick: 1300 });
    expect(staffVisual(open, 0, 1250).anim).toBe('cook');
    expect(staffVisual(open, 0, 1250, true).anim).toBe('idle');
    // A carrier shows the carry pose instead of a stuck cook pose.
    expect(staffVisual({ ...open, role: 'floor' }, 0, 1250, true).anim).toBe('carry');
    // Through the pool: a closed day sync draws carry/idle, never cook.
    const frames = new Set([...SHIPPED, 'cat/grey/carry_0']);
    const s = scene(frames);
    const pool = createStaffPool(s as never, () => CART_ANCHORS);
    pool.sync([station({ staffId: 1, role: 'floor', busyUntilTick: 1300 })], 1250, true, true);
    expect(snapOf(s.objects[0]).frame).toMatch(/^cat\/grey\/carry_\d$/);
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
