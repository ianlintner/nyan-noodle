import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({
  default: { Loader: { Events: { COMPLETE: 'complete' } } },
}));
import {
  FURNITURE,
  SHOP_TIERS,
  activeSeats,
  defaultItems,
  entryCell,
  getTier,
  validateLayout,
  type BuildItem,
  type FurnitureKind,
  type ShopTierId,
} from '@nyan-noodle/sim';
import world from '../assets/atlases/world-0.json';
import {
  CART_ANCHORS,
  STAFF_SPACING,
  roomAnchorsFor,
  roomLightsFor,
  type Point,
} from './roomAnchors';
import { PROP_FRAMES, createRoomStage } from './roomStage';

const TIERS: readonly ShopTierId[] = ['cart', 'stall', 'small-shop', 'ramen-bar', 'grand-hall'];
const INDOOR = TIERS.filter((t) => t !== 'cart');
const COOKS = [0, 1, 2, 4];
const stove = (id: number, x: number, y = 0): BuildItem => ({ id, kind: 'stove', x, y, rot: 0 });

describe('shared room anchors', () => {
  it('keeps Cart frozen anchors', () => {
    expect(CART_ANCHORS.seatFeet(0)).toEqual({ x: 80, y: 160 });
    expect(CART_ANCHORS.seatFeet(1)).toEqual({ x: 144, y: 160 });
    expect(CART_ANCHORS.doorFeet()).toEqual({ x: 112, y: 224 });
    expect(CART_ANCHORS.staffAnchor(3)).toEqual({ x: 112, y: 196 });
    expect(roomAnchorsFor('cart', defaultItems('cart'))).toBe(CART_ANCHORS);
  });

  it('derives door and clamped seat feet from the sim layout for every tier', () => {
    for (const tier of INDOOR) {
      const items = defaultItems(tier);
      const anchors = roomAnchorsFor(tier, items);
      const entry = entryCell(tier);
      expect(anchors.doorFeet()).toEqual({
        x: 32 + entry.x * 32 + 16,
        y: 32 + (entry.y + 1) * 32 + 16,
      });
      const seats = activeSeats(tier, items);
      expect(anchors.seatFeet(0)).toEqual({
        x: 32 + seats[0]!.x * 32 + 16,
        y: 32 + seats[0]!.y * 32 + 32,
      });
      // Out-of-range seats clamp to the last real stool instead of undefined
      expect(anchors.seatFeet(99)).toEqual(anchors.seatFeet(seats.length - 1));
    }
  });

  it('rests the camera on the middle of the stoves, wherever they stand', () => {
    expect(roomAnchorsFor('stall', [stove(0, 1), stove(1, 3)]).stoveCentre()).toEqual({
      x: 32 + 2 * 32 + 16,
      y: 48,
    });
    expect(roomAnchorsFor('grand-hall', [stove(0, 15, 6)]).stoveCentre()).toEqual({
      x: 32 + 15 * 32 + 16,
      y: 32 + 6 * 32 + 16,
    });
    // No stove yet: the middle of the back wall.
    expect(roomAnchorsFor('stall', []).stoveCentre()).toEqual({ x: 32 + 3 * 32 + 16, y: 48 });
  });
});

describe('staff spots', () => {
  /** Every cat stands inside the walls, clear of every other one. */
  const expectClear = (tier: ShopTierId, items: readonly BuildItem[], what: string): void => {
    const anchors = roomAnchorsFor(tier, items);
    const spots: Point[] = [...COOKS, 3].map((idx) => anchors.staffAnchor(idx));
    const maxX = 32 + getTier(tier).gridWidth * 32 - 16;
    spots.forEach((p, i) => {
      expect(p.x, what).toBeGreaterThanOrEqual(48);
      expect(p.x, what).toBeLessThanOrEqual(maxX);
      for (const q of spots.slice(i + 1))
        if (p.y === q.y) expect(Math.abs(p.x - q.x), what).toBeGreaterThanOrEqual(STAFF_SPACING);
    });
  };

  it('keeps five cats apart with one stove on any tile of any shop', () => {
    let edges = 0;
    for (const tier of INDOOR) {
      const { gridWidth, gridHeight } = getTier(tier);
      for (let y = 0; y < gridHeight; y++)
        for (let x = 0; x < gridWidth; x++) {
          const items = [stove(0, x, y)];
          if (validateLayout(tier, items).length > 0) continue;
          if (x === 0 || x === gridWidth - 1) edges++;
          expectClear(tier, items, `${tier} stove at ${x},${y}`);
        }
    }
    expect(edges).toBeGreaterThan(20);
  });

  it('keeps five cats apart with two or three stoves side by side at a wall', () => {
    for (const tier of INDOOR) {
      const last = getTier(tier).gridWidth - 1;
      expectClear(tier, [stove(0, 0), stove(1, 1)], `${tier} left pair`);
      expectClear(tier, [stove(0, last), stove(1, last - 1)], `${tier} right pair`);
      expectClear(tier, [stove(0, 0), stove(1, 1), stove(2, last)], `${tier} three`);
      expectClear(tier, defaultItems(tier), `${tier} standard`);
      expectClear(tier, [], `${tier} no stove`);
    }
  });

  it('leaves the first cook of each stove right in front of it', () => {
    const anchors = roomAnchorsFor('stall', [stove(0, 0), stove(1, 6)]);
    expect(anchors.staffAnchor(0)).toEqual({ x: 48, y: 80 });
    expect(anchors.staffAnchor(1)).toEqual({ x: 32 + 6 * 32 + 16, y: 80 });
  });
});

describe('room lights', () => {
  it('puts one glow on every stove and lantern of the layout', () => {
    for (const tier of INDOOR) {
      const items = defaultItems(tier);
      const lit = items.filter((i) => i.kind === 'stove' || i.kind === 'lantern');
      expect(roomLightsFor(tier, items)).toHaveLength(lit.length);
      for (const i of lit)
        expect(roomLightsFor(tier, items)).toContainEqual({
          x: 32 + i.x * 32 + 16,
          y: 32 + i.y * 32 + 16,
          kind: i.kind,
        });
    }
  });

  it('moves with the furniture', () => {
    expect(roomLightsFor('stall', [stove(0, 5)])).toEqual([{ x: 208, y: 48, kind: 'stove' }]);
  });
});

type Drawn = { kind: string; x: number; y: number; frame?: string; depth: number; tint?: number };
type Stub = {
  y: number;
  setOrigin(): Stub;
  setDepth(d: number): Stub;
  setTint(t: number): Stub;
  setPosition: ReturnType<typeof vi.fn>;
  setSize: ReturnType<typeof vi.fn>;
  destroy(): void;
};
/** A scene that records what is drawn; `has` says which atlas frames exist. */
function fakeScene(has: (frame: string) => boolean) {
  const drawn: Drawn[] = [];
  const make = (kind: string, x: number, y: number, frame?: string): Stub => {
    const object: Drawn = { kind, x, y, frame, depth: 0 };
    drawn.push(object);
    const self: Stub = {
      setOrigin: () => self,
      setDepth: (d: number) => ((object.depth = d), self),
      setTint: (t: number) => ((object.tint = t), self),
      setPosition: vi.fn(),
      setSize: vi.fn(),
      destroy: () => void drawn.splice(drawn.indexOf(object), 1),
      y,
    };
    return self;
  };
  const tileSprites: Stub[] = [];
  const scene = {
    load: { isLoading: () => false },
    textures: { exists: () => true, get: () => ({ frameTotal: 9, has }) },
    add: {
      image: (x: number, y: number, _t: string, f: string) => make('image', x, y, f),
      rectangle: (x: number, y: number) => make('rectangle', x, y),
      tileSprite: (x: number, y: number, _w: number, _h: number, _t: string, f: string) => {
        const sprite = make('tileSprite', x, y, f);
        tileSprites.push(sprite);
        return sprite;
      },
    },
  };
  return { scene: scene as never, drawn, tileSprites };
}
const frames = new Set(Object.keys((world as { frames: object }).frames));
const item = (kind: FurnitureKind): BuildItem => ({ id: 1, kind, x: 2, y: 2, rot: 0 });

describe('room stage', () => {
  it('draws every sim furniture kind from art that ships in the atlas', () => {
    expect(Object.keys(PROP_FRAMES).sort()).toEqual(FURNITURE.map((f) => f.kind).sort());
    for (const { kind } of FURNITURE) {
      const { scene, drawn } = fakeScene((f) => frames.has(f));
      createRoomStage(scene, 'grand-hall', [item(kind)]);
      const props = drawn.filter((d) => d.frame?.startsWith('prop/'));
      expect(props, kind).toHaveLength(1);
      expect(props[0], kind).toMatchObject({ frame: PROP_FRAMES[kind][0], x: 112, y: 128 });
      expect(props[0]!.tint, kind).toBeUndefined();
      expect(drawn.filter((d) => d.kind === 'rectangle')).toEqual([]);
    }
  });

  it('uses the older piece, tinted, while a newer one has no art', () => {
    for (const { kind } of FURNITURE) {
      const [own, standIn] = PROP_FRAMES[kind];
      if (!standIn) continue;
      const { scene, drawn } = fakeScene((f) => f !== own && frames.has(f));
      createRoomStage(scene, 'stall', [item(kind)]);
      const props = drawn.filter((d) => d.frame?.startsWith('prop/'));
      expect(
        props.map((d) => d.frame),
        kind,
      ).toEqual([standIn]);
      expect(props[0]!.tint, kind).toBeDefined();
    }
  });

  it('still draws a whole room when the atlas failed to load', () => {
    for (const { id } of SHOP_TIERS.filter((t) => t.id !== 'cart')) {
      const { scene, drawn } = fakeScene(() => false);
      const stage = createRoomStage(scene, id);
      expect(drawn.length).toBeGreaterThan(defaultItems(id).length);
      expect(drawn.every((d) => d.kind === 'rectangle')).toBe(true);
      stage.destroy();
      expect(drawn).toEqual([]);
    }
  });

  it('sorts furniture by the row it stands on, behind the cat on that row', () => {
    const { scene, drawn } = fakeScene((f) => frames.has(f));
    createRoomStage(scene, 'stall', [item('stool'), { ...item('table'), id: 2, y: 3 }]);
    const depthOf = (frame: string): number => drawn.find((d) => d.frame === frame)!.depth;
    const catFeet = roomAnchorsFor('stall', [stove(0, 1), item('stool')]).seatFeet(0).y;
    expect(depthOf('prop/stool')).toBeLessThan(catFeet);
    expect(depthOf('prop/table')).toBeGreaterThan(catFeet);
  });

  it('keeps the Cart alley following the camera', () => {
    const { scene, tileSprites } = fakeScene((f) => frames.has(f));
    const stage = createRoomStage(scene, 'cart');
    stage.updateLayout({ scrollX: -100, scrollY: 0, width: 1200, zoom: 2 } as never);
    expect(tileSprites.some((t) => t.setPosition.mock.calls.length > 0)).toBe(true);
  });
});
