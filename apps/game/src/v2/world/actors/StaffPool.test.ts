import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { STAFF_COATS, createStaffPool, staffPepped, staffPip, staffVisual } from './StaffPool';
import { CART_ANCHORS } from '../roomAnchors';

type StubObj = {
  x: number;
  y: number;
  depth: number;
  visible: boolean;
  setPosition(x: number, y: number): StubObj;
  setDepth(d: number): StubObj;
  setVisible(v: boolean): StubObj;
  setTexture(): StubObj;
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
    setTexture() {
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
const scene = () => {
  const objects: StubObj[] = [];
  return {
    objects,
    textures: {
      exists: () => false,
      get: () => ({ frameNames: () => [] }),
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
const station = (over: Record<string, number> = {}) => ({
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

  it('upgrades to happi then master uniform at L3 and L5', () => {
    expect(staffVisual(station({ level: 1 }), 0).uniform).toBeNull();
    expect(staffVisual(station({ level: 3 }), 0).uniform).toBe('uniform_happi');
    expect(staffVisual(station({ level: 5 }), 0).uniform).toBe('uniform_master');
    expect(staffVisual(station({ busyUntilTick: 20 }), 0).anim).toBe('cook');
  });

  it('derives pep glow and gold ready pip from sim ticks', () => {
    expect(staffPepped(station({ pepUntilTick: 40 }), 20)).toBe(true);
    expect(staffPepped(station({ pepUntilTick: 40 }), 41)).toBe(false);
    expect(staffPip(station({ pepCooldownUntilTick: 30 }), 29)).toBe(false);
    expect(staffPip(station({ pepCooldownUntilTick: 30 }), 30)).toBe(true);
  });

  it('creates one actor per station and recycles them as staff come and go', () => {
    const s = scene();
    const pool = createStaffPool(s as never, () => CART_ANCHORS);
    pool.sync([station()], 0, true);
    expect(pool.size).toBe(1);
    expect(pool.feetOf(0)).toEqual(CART_ANCHORS.staffAnchor(0));
    pool.sync([station(), station({ staffId: 2 })], 5, true);
    expect(pool.size).toBe(2);
    pool.sync([], 6, true);
    expect(pool.size).toBe(0);
    expect(pool.feetOf(0)).toBeNull();
    pool.destroy();
  });

  it('hides staff outside service', () => {
    const s = scene();
    const pool = createStaffPool(s as never, () => CART_ANCHORS);
    pool.sync([station()], 0, false);
    expect(pool.feetOf(0)).toBeNull();
    expect(s.objects.every((o) => !o.visible)).toBe(true);
    pool.destroy();
  });
});
