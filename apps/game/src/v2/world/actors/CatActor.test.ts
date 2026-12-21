import { describe, expect, it, vi } from 'vitest';
import { live, type CoatId } from '@nyan-noodle/sim';

vi.mock('phaser', () => ({ default: { Loader: { Events: { COMPLETE: 'complete' } } } }));

import {
  ANIM_FRAMES,
  CAT_ANIM,
  V2_COATS,
  animFor,
  catFrameKey,
  frameFor,
  mapCoat,
  seatFeet,
  walkPoint,
} from './CatActor';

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

describe('seat anchors', () => {
  it('maps the two cart stools and stays defined beyond the cart tier', () => {
    expect(seatFeet(0)).toEqual({ x: 80, y: 160 });
    expect(seatFeet(1)).toEqual({ x: 144, y: 160 });
    const anchors = [0, 1, 2, 3].map(seatFeet);
    expect(new Set(anchors.map((a) => `${a.x},${a.y}`)).size).toBe(4);
  });
});
