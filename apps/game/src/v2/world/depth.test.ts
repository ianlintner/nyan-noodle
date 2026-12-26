import { describe, expect, it, vi } from 'vitest';
import { PALETTE_V2 } from '../../theme/paletteV2';
import { createCartStage, floorVariant } from './cartStage';
import { DEPTH, yDepth } from './depth';

vi.mock('phaser', () => ({
  default: { Loader: { Events: { COMPLETE: 'complete' } } },
}));

const FRAME_KEYS = new Set([
  'tile/cart_floor_0',
  'tile/cart_floor_1',
  'tile/cart_floor_2',
  'tile/cart_floor_3',
  'tile/cart_wall_0',
  'tile/cart_wall_1',
  'backdrop/alley_0',
  'backdrop/alley_1',
  'backdrop/alley_2',
  'backdrop/alley_3',
  'prop/stove',
  'prop/lantern_bracket',
  'prop/plant',
  'prop/counter',
  'prop/stool',
  'prop/table',
]);

type FakeObject = {
  kind: 'image' | 'tileSprite' | 'rectangle';
  x: number;
  y: number;
  w?: number;
  h?: number;
  colour?: number;
  texture?: string;
  frame?: string;
  ox: number;
  oy: number;
  depth: number;
  destroyed: boolean;
  setOrigin: ReturnType<typeof vi.fn>;
  setDepth: ReturnType<typeof vi.fn>;
  setSize: ReturnType<typeof vi.fn>;
  setPosition: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
};

function fakeScene(atlasLoaded: boolean) {
  const objects: FakeObject[] = [];
  const make = (kind: FakeObject['kind'], x: number, y: number, w?: number, h?: number) => {
    const object: FakeObject = {
      kind,
      x,
      y,
      w,
      h,
      ox: 0,
      oy: 0,
      depth: 0,
      destroyed: false,
      setOrigin: vi.fn((ox: number, oy?: number) => {
        object.ox = ox;
        object.oy = oy ?? ox;
        return object;
      }),
      setDepth: vi.fn((depth: number) => {
        object.depth = depth;
        return object;
      }),
      setSize: vi.fn((width: number, height: number) => {
        object.w = width;
        object.h = height;
        return object;
      }),
      setPosition: vi.fn((px: number, py: number) => {
        object.x = px;
        object.y = py;
        return object;
      }),
      destroy: vi.fn(() => {
        object.destroyed = true;
      }),
    };
    objects.push(object);
    return object;
  };
  const texture = {
    frameTotal: atlasLoaded ? 2 : 0,
    has: (key: string) => atlasLoaded && FRAME_KEYS.has(key),
  };
  return {
    objects,
    textures: {
      exists: (key: string) => atlasLoaded && key === 'world-0',
      get: () => texture,
    },
    load: { isLoading: () => false, once: vi.fn() },
    add: {
      rectangle: vi.fn((x: number, y: number, w: number, h: number, colour: number) => {
        const o = make('rectangle', x, y, w, h);
        o.colour = colour;
        return o;
      }),
      image: vi.fn((x: number, y: number, textureKey: string, frame: string) => {
        const o = make('image', x, y);
        o.texture = textureKey;
        o.frame = frame;
        return o;
      }),
      tileSprite: vi.fn(
        (x: number, y: number, w: number, h: number, textureKey: string, frame: string) => {
          const o = make('tileSprite', x, y, w, h);
          o.texture = textureKey;
          o.frame = frame;
          return o;
        },
      ),
    },
  };
}

describe('DEPTH', () => {
  it('orders the static bands monotonically', () => {
    expect(DEPTH.SKY).toBeLessThan(DEPTH.ALLEY_FAR);
    expect(DEPTH.ALLEY_FAR).toBeLessThan(DEPTH.ALLEY_MID);
    expect(DEPTH.ALLEY_MID).toBeLessThan(DEPTH.ALLEY_NEAR);
    expect(DEPTH.ALLEY_NEAR).toBeLessThan(DEPTH.FLOOR);
    expect(DEPTH.FLOOR).toBeLessThan(DEPTH.WALL);
    expect(DEPTH.WALL).toBeLessThan(DEPTH.WORLD_MAX);
    expect(DEPTH.WORLD_MAX).toBeLessThan(DEPTH.BUBBLE);
  });
});

describe('yDepth', () => {
  it('is monotonic across texel rows', () => {
    let previous = -Infinity;
    for (let y = 0; y <= 256; y++) {
      const depth = yDepth(y);
      expect(depth).toBeGreaterThanOrEqual(previous);
      previous = depth;
    }
    expect(yDepth(0)).toBe(0);
    expect(yDepth(128)).toBe(128);
  });

  it('rounds and applies a bias', () => {
    expect(yDepth(10.4)).toBe(10);
    expect(yDepth(10.6)).toBe(11);
    expect(yDepth(10, -2)).toBe(8);
  });

  it('clamps to the world band', () => {
    expect(yDepth(-9999)).toBe(0);
    expect(yDepth(99999)).toBe(DEPTH.WORLD_MAX);
  });
});

describe('createCartStage (NN-G3.1 geometry and depth)', () => {
  it('lays the 5x4 floor, wall row, alley bands and 9 default props', () => {
    const s = fakeScene(true);
    const handle = createCartStage(s as never);

    const images = s.objects.filter((o) => o.kind === 'image');
    const floors = images.filter((o) => o.frame?.startsWith('tile/cart_floor_'));
    const walls = images.filter((o) => o.frame?.startsWith('tile/cart_wall_'));
    const props = images.filter((o) => o.frame?.startsWith('prop/'));
    const bands = s.objects.filter((o) => o.kind === 'tileSprite' && o.w === 1024);
    const floorPlate = s.objects.find((o) => o.kind === 'tileSprite' && o.w === 224);

    expect(floors).toHaveLength(20);
    expect(walls).toHaveLength(5);
    expect(props).toHaveLength(9);
    expect(bands).toHaveLength(4);

    for (let ty = 0; ty < 4; ty++)
      for (let tx = 0; tx < 5; tx++) {
        const tile = floors.find((o) => o.x === tx * 32 && o.y === ty * 32);
        expect(tile?.frame).toBe(`tile/cart_floor_${floorVariant(tx, ty)}`);
        expect(tile?.depth).toBe(DEPTH.FLOOR);
        expect([tile?.ox, tile?.oy]).toEqual([0, 0]);
      }
    for (const wall of walls) {
      expect(wall.y).toBe(0);
      expect(wall.frame).toBe(`tile/cart_wall_${(wall.x / 32) & 1}`);
      expect(wall.depth).toBe(DEPTH.WALL);
    }

    // Full-room tiled floor plate sits strictly below the sim grid; it is a
    // tileSprite, not the old flat slate rectangle, so no grey block remains.
    expect(floorPlate?.depth).toBe(DEPTH.FLOOR - 1);
    expect([floorPlate?.w, floorPlate?.h]).toEqual([224, 256]);
    expect(s.objects.some((o) => o.kind === 'rectangle' && o.w === 224 && o.h === 256)).toBe(false);

    // Alley covers both room bands at the four ordered sky/far/mid/near depths.
    expect(bands.map((o) => o.y)).toEqual([0, 0, 0, 128]);
    expect(bands.map((o) => o.depth)).toEqual([
      DEPTH.SKY,
      DEPTH.ALLEY_FAR,
      DEPTH.ALLEY_MID,
      DEPTH.ALLEY_NEAR,
    ]);
    expect(bands.every((o) => o.ox === 0 && o.oy === 0 && o.w === 1024 && o.h === 128)).toBe(true);

    // Furniture uses the sim grid anchors and Y-sorted depth; atlas and
    // fallback share the same (0.5, 1) bottom-centre origin.
    for (const prop of props) {
      expect(prop.x % 32).toBe(16);
      expect(prop.y % 32).toBe(0);
      expect(prop.y).toBeGreaterThanOrEqual(32);
      expect(prop.y).toBeLessThanOrEqual(96);
      expect(prop.depth).toBe(yDepth(prop.y));
      expect([prop.ox, prop.oy]).toEqual([0.5, 1]);
    }
    expect(props.map((o) => o.frame).sort()).toEqual([
      'prop/counter',
      'prop/counter',
      'prop/counter',
      'prop/counter',
      'prop/lantern_bracket',
      'prop/plant',
      'prop/stool',
      'prop/stool',
      'prop/stove',
    ]);
    expect(DEPTH.SKY).toBeLessThan(DEPTH.FLOOR - 1);
    expect(DEPTH.FLOOR - 1).toBeLessThan(DEPTH.FLOOR);
    expect(DEPTH.FLOOR).toBeLessThan(DEPTH.WALL);
    expect(DEPTH.WALL).toBeLessThan(yDepth(32));

    handle.destroy();
    expect(s.objects.every((o) => o.destroyed)).toBe(true);
  });

  it('uses solid nightDeep sky top and keeps geometry in fallback mode', () => {
    const s = fakeScene(false);
    const handle = createCartStage(s as never);
    const rectangles = s.objects.filter((o) => o.kind === 'rectangle');

    // Four 16-high nightDeep sky strips above the dusk bands.
    const sky = rectangles.filter((o) => o.h === 16);
    expect(sky).toHaveLength(4);
    expect(sky.every((o) => o.y === 0 || o.y === 128)).toBe(true);
    expect(sky.every((o) => o.colour === Number.parseInt(PALETTE_V2.nightDeep.slice(1), 16))).toBe(
      true,
    );
    // Props/floor still render as fallback rectangles, never dropped.
    expect(s.objects.filter((o) => o.kind === 'image')).toHaveLength(0);
    expect(rectangles.length).toBeGreaterThan(30);

    handle.destroy();
    expect(s.objects.every((o) => o.destroyed)).toBe(true);
  });

  it('extends the backdrop past a 3440x1440 viewport without gaps', () => {
    const s = fakeScene(true);
    const handle = createCartStage(s as never);
    const camera = { scrollX: 1234, width: 3440, zoom: 1 };
    handle.updateLayout(camera as never);
    const bands = s.objects.filter((o) => o.kind === 'tileSprite' && o.w === 1024);
    for (const band of bands) {
      expect(band.x).toBe(1234 - 256);
      expect(band.w).toBeGreaterThanOrEqual(3440 + 512);
    }
    handle.destroy();
  });
});
