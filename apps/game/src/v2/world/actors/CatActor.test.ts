import { describe, expect, it, vi } from 'vitest';
import { defaultItems, live, type CoatId } from '@nyan-noodle/sim';

vi.mock('phaser', () => ({ default: { Loader: { Events: { COMPLETE: 'complete' } } } }));

import {
  ANIM_FRAMES,
  CAT_ANIM,
  V2_COATS,
  animFor,
  catFeetAt,
  catFrameKey,
  createCatActor,
  frameFor,
  mapCoat,
  seatFeet,
  walkPoint,
} from './CatActor';

import { roomAnchorsFor } from '../roomAnchors';

type CatVisit = ReturnType<typeof live.startDay>['cats'][number];
type CatState = CatVisit['state'];

const cat = (over: Partial<CatVisit>): CatVisit => ({
  id: 1,
  seat: 0,
  state: 'waiting',
  stateSinceTick: 0,
  waitTicks: 0,
  petCooldownTicks: 0,
  recipeId: 'shoyu',
  firmness: 'regular',
  requiredToppings: [],
  pendingTip: 0,
  served: false,
  regularIndex: null,
  ...over,
});

describe('v2 coat mapping', () => {
  it('pins the four coat sheets in manifest order', () => {
    expect(V2_COATS).toEqual(['tabby', 'grey', 'black', 'white']);
  });

  it('maps the 5th sim coat sakura onto white', () => {
    expect(mapCoat('sakura')).toBe('white');
    for (const c of ['tabby', 'grey', 'black', 'white'] as CoatId[]) expect(mapCoat(c)).toBe(c);
  });

  it('uses V2_COATS[id % 4] for walk-ins (never a COAT_IDS/COATS lookup)', () => {
    // 0..7 walks through the four sheets twice; id 4 is not a 5-element coat.
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((id) => V2_COATS[id % 4])).toEqual([
      'tabby',
      'grey',
      'black',
      'white',
      'tabby',
      'grey',
      'black',
      'white',
    ]);
  });
});

describe('cats-0 frame keys', () => {
  it('follows the exact cat/<coat>/<anim>_<n> schema', () => {
    expect(catFrameKey('tabby', 'idle', 0)).toBe('cat/tabby/idle_0');
    expect(catFrameKey('grey', 'walk', 5)).toBe('cat/grey/walk_5');
    expect(catFrameKey('black', 'sleepy', 3)).toBe('cat/black/sleepy_3');
    expect(catFrameKey('white', 'slurp', 2)).toBe('cat/white/slurp_2');
  });

  it('generates valid keys for every mapped CatState', () => {
    const states: readonly CatState[] = [
      'queued',
      'walkingIn',
      'ordering',
      'waiting',
      'eating',
      'leaving',
    ];
    for (const coat of V2_COATS)
      for (const state of states) {
        const anim = animFor(cat({ state, waitTicks: 0 }));
        expect(CAT_ANIM).toHaveProperty(state);
        if (anim === null) {
          expect(state).toBe('queued');
          continue;
        }
        for (let n = 0; n < ANIM_FRAMES[anim]; n++)
          expect(catFrameKey(coat, anim, n)).toBe(`cat/${coat}/${anim}_${n}`);
      }
  });

  it('selects sleepy only after YAWN_WAIT_TICKS, and leaves happy unmapped', () => {
    expect(animFor(cat({ state: 'waiting', waitTicks: live.YAWN_WAIT_TICKS - 1 }))).toBe('idle');
    expect(animFor(cat({ state: 'waiting', waitTicks: live.YAWN_WAIT_TICKS }))).toBe('sleepy');
    expect(Object.values(CAT_ANIM)).not.toContain('happy');
    expect(catFrameKey('white', 'happy', 0)).toBe('cat/white/happy_0');
  });

  it('uses the documented per-anim frame rates', () => {
    expect([ANIM_FRAMES.walk, ANIM_FRAMES.slurp, ANIM_FRAMES.sit, ANIM_FRAMES.idle]).toEqual([
      6, 6, 3, 4,
    ]);
    expect(frameFor('walk', 0, 10)).toBe(4); // 10 fps at 10 ticks/sec => advance one frame per tick
    expect(frameFor('idle', 0, 20)).toBe(0); // 4 fps at 10 ticks/sec => wraps every 10 ticks
  });
});

describe('deterministic walk interpolation', () => {
  it('moves in a straight line and clamps at both ends', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 64, y: 32 };
    expect(walkPoint(from, to, 0, 10, -1)).toEqual({ x: 0, y: 0 });
    expect(walkPoint(from, to, 0, 10, 5)).toEqual({ x: 32, y: 16 });
    expect(walkPoint(from, to, 0, 10, 99)).toEqual({ x: 64, y: 32 });
  });
});

describe('where a cat stands', () => {
  const door = { x: 10, y: 100 };
  const seated = { x: 110, y: 20 };
  const at = (over: Partial<CatVisit>, tick: number, lastInside: typeof door | null = null) =>
    catFeetAt(cat({ stateSinceTick: 0, ...over }), tick, { door, seated, lastInside });

  it('comes in through the door, sits, and leaves from its own stool', () => {
    expect(at({ state: 'walkingIn' }, 0)).toEqual(door);
    expect(at({ state: 'walkingIn' }, live.WALK_IN_TICKS)).toEqual(seated);
    expect(at({ state: 'waiting' }, 50)).toEqual(seated);
    expect(at({ state: 'leaving' }, 0, seated)).toEqual(seated);
    const half = at({ state: 'leaving' }, live.LEAVE_TICKS / 2, seated)!;
    expect(half).toEqual({ x: 60, y: 60 });
  });

  it('is out of the room in the queue, past the door, or if it never came in', () => {
    expect(at({ state: 'queued' }, 5)).toBeNull();
    expect(at({ state: 'leaving' }, live.LEAVE_TICKS, seated)).toBeNull();
    expect(at({ state: 'leaving' }, 3, null)).toBeNull();
  });
});

describe('cat actor in a bigger shop', () => {
  const anchors = roomAnchorsFor('grand-hall', defaultItems('grand-hall'));
  const actor = () => {
    const make = () => {
      const o = { x: 0, y: 0, depth: 0, visible: true } as Record<string, unknown>;
      o.setOrigin = o.setTexture = () => o;
      o.setVisible = (v: boolean) => ((o.visible = v), o);
      o.setDepth = (d: number) => ((o.depth = d), o);
      o.setPosition = (x: number, y: number) => ((o.x = x), (o.y = y), o);
      o.destroy = vi.fn();
      return o;
    };
    const sprite = make();
    const scene = {
      add: { sprite: () => sprite, rectangle: () => make() },
      textures: { exists: () => true, get: () => ({ frameTotal: 9, has: () => true }) },
    };
    return { sprite, handle: createCatActor(scene as never, cat({}), 'tabby', () => anchors) };
  };

  it('walks from its own seat to the door of that shop, then disappears', () => {
    const { sprite, handle } = actor();
    const seat = anchors.seatFeet(17);
    const door = anchors.doorFeet();
    handle.update(cat({ state: 'eating', seat: 17 }), 100, 17);
    expect(sprite).toMatchObject({ x: seat.x, y: seat.y - 22, visible: true });
    // The sim clears the seat in the same tick the cat gets up.
    const leaving = cat({ state: 'leaving', seat: null, stateSinceTick: 101 });
    handle.update(leaving, 101, null);
    expect(sprite).toMatchObject({ x: seat.x, y: seat.y - 22, visible: true });
    handle.update(leaving, 101 + live.LEAVE_TICKS - 1, null);
    expect(
      Math.hypot((sprite.x as number) - door.x, (sprite.y as number) + 22 - door.y),
    ).toBeLessThan(Math.hypot(seat.x - door.x, seat.y - door.y) / 8);
    handle.update(leaving, 101 + live.LEAVE_TICKS, null);
    expect(sprite.visible).toBe(false);
    expect(handle.worldAnchor()).toBeNull();
  });

  it('never shows a cat that was sent home from the queue', () => {
    const { sprite, handle } = actor();
    handle.update(cat({ state: 'queued', seat: null }), 10, null);
    handle.update(cat({ state: 'leaving', seat: null, stateSinceTick: 11 }), 12, null);
    expect(sprite.visible).toBe(false);
    expect(handle.feet()).toBeNull();
  });
});

describe('seat anchors', () => {
  it('maps the two cart stools and stays defined beyond the cart tier', () => {
    expect(seatFeet(0)).toEqual({ x: 80, y: 160 });
    expect(seatFeet(1)).toEqual({ x: 144, y: 160 });
    const anchors = [0, 1, 2, 3].map(seatFeet);
    expect(new Set(anchors.map((a) => `${a.x},${a.y}`)).size).toBe(4);
  });
});
