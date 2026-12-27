import { describe, expect, it } from 'vitest';
import { createSimState } from '../state';
import { createStaff, createStaffModel } from '../staff';
import { closeDayCats, draftOf, sealedFrom } from './cats';
import { stepBrothStation } from './stations';
import {
  bandOf,
  bowlQuality,
  brothScore,
  computeServe,
  noodleScore,
  toppingScore,
} from './counter';
import { PEP_COOLDOWN_TICKS, PEP_DURATION_TICKS, YAWN_WAIT_TICKS } from './constants';
import { replayDay, startDay, step } from './index';
import { makePolicy } from './policy';
import type { Command, LiveDay, LiveEvent, MorningChoice } from './types';

const choice: MorningChoice = { specialId: 'extra-chashu' };
const choicePlain: MorningChoice = { specialId: 'cozy-broth' };

type CatOverrides = Partial<LiveDay['cats'][number]>;

/** A day with one controllable waiting cat on seat 0 (no random arrivals before tick 40). */
function armedDay(
  overrides: CatOverrides = {},
  opts: { manualServe?: boolean } = {},
  withStaff = false,
): { state: ReturnType<typeof createSimState>; day: LiveDay } {
  const base = createSimState(1, 'stall');
  const state = withStaff
    ? { ...base, staff: createStaffModel([createStaff(1, 'Momo', 1)]) }
    : base;
  const day = startDay(state, choicePlain, opts);
  const cat = {
    id: 1,
    seat: 0,
    state: 'waiting' as const,
    stateSinceTick: 0,
    waitTicks: 0,
    petCooldownTicks: 0,
    recipeId: 'shoyu' as const,
    firmness: 'regular' as const,
    requiredToppings: ['chashu' as const],
    pendingTip: 0,
    served: false,
    regularIndex: null,
    ...overrides,
  };
  return { state, day: { ...day, cats: [cat], seats: [1], nextArrivalTick: 5000 } };
}

function run(
  day: LiveDay,
  state: ReturnType<typeof createSimState>,
  tick: number,
  cmds: readonly Command[],
): { day: LiveDay; events: readonly LiveEvent[]; executed: readonly Command[] } {
  return step(state, { ...day, tick }, cmds);
}

function serveCmds(recipe: 'shoyu' | 'miso' | 'tonkotsu' = 'shoyu') {
  return [
    { t: 'focus' as const, cat: 1 },
    { t: 'ladle' as const, broth: recipe, hold: 750 },
    { t: 'noodles' as const, stop: 700 },
    { t: 'topping' as const, id: 'chashu' as const },
  ];
}

describe('integer scoring formulas', () => {
  it('clamps ladle/noodle/topping scores to exact integers', () => {
    expect(brothScore('shoyu', 580)).toBe(1000);
    expect(brothScore('shoyu', 920)).toBe(1000);
    expect(brothScore('shoyu', 750)).toBe(1000);
    expect(brothScore('shoyu', 0)).toBe(0);
    expect(brothScore('shoyu', 180)).toBe(0);
    expect(brothScore('shoyu', 380)).toBe(500);
    expect(noodleScore('soft', 550)).toBe(1000);
    expect(noodleScore('regular', 700)).toBe(1000);
    expect(noodleScore('firm', 850)).toBe(1000);
    expect(noodleScore('soft', 700)).toBe(858);
    expect(noodleScore('regular', 0)).toBe(0);
    expect(toppingScore([], [])).toBe(1000);
    expect(toppingScore(['chashu', 'egg'], ['egg'])).toBe(500);
    expect(toppingScore(['chashu'], ['chashu', 'egg'])).toBe(1000);
  });

  it('hits the pinned 60/74/83/100 quality vectors and cozy bonus', () => {
    expect(bowlQuality(0, 0, 0, 'shoyu', 'extra-chashu')).toBe(60);
    expect(bowlQuality(300, 286, 500, 'shoyu', 'extra-chashu')).toBe(74);
    expect(bowlQuality(850, 429, 500, 'shoyu', 'extra-chashu')).toBe(83);
    expect(bowlQuality(1000, 1000, 1000, 'shoyu', 'extra-chashu')).toBe(100);
    expect(bowlQuality(300, 286, 500, 'miso', 'cozy-broth')).toBe(80);
    expect(bowlQuality(300, 286, 500, 'shoyu', 'cozy-broth')).toBe(74);
  });

  it('places quality into Warm, Tasty and Purr-fect bands', () => {
    expect([60, 74, 75, 89, 90, 100].map(bandOf)).toEqual([
      'warm',
      'warm',
      'tasty',
      'tasty',
      'purr-fect',
      'purr-fect',
    ]);
  });
});

describe('counter commands', () => {
  it('auto-serves once all required toppings land, or right after noodles when none', () => {
    const { state, day } = armedDay();
    const cmds = serveCmds();
    const out = run(day, state, 20, cmds);
    expect(out.executed.map((c) => c.t)).toEqual(['focus', 'ladle', 'noodles', 'topping']);
    expect(out.day.tally.served).toBe(1);
    expect(out.day.cats[0]?.state).toBe('eating');
    expect(out.day.counter.focusCatId).toBeNull();
    expect(out.events.filter((e) => e.type === 'served')).toHaveLength(1);
    expect(out.events.filter((e) => e.type === 'step').map((e) => e.value)).toEqual([
      'ladle',
      'noodles',
      'topping',
    ]);
    const noToppings = armedDay({ requiredToppings: [] });
    const out2 = run(noToppings.day, noToppings.state, 20, cmds.slice(0, 3));
    expect(out2.day.tally.served).toBe(1);
  });

  it('requires an explicit serve under manualServe and preserves the toggle', () => {
    const { state, day } = armedDay({}, { manualServe: true });
    const cmds = serveCmds();
    const auto = run(day, state, 20, cmds);
    expect(auto.day.tally.served).toBe(0);
    expect(auto.day.counter.manualServe).toBe(true);
    expect(auto.day.counter.toppingsAdded).toEqual(['chashu']);
    const manual = run(auto.day, state, 21, [{ t: 'serve' }]);
    expect(manual.day.tally.served).toBe(1);
    expect(manual.day.counter.manualServe).toBe(true);
  });

  it('ignores mismatched broth, duplicate toppings and unreachable cats', () => {
    const { state, day } = armedDay();
    const out = run(day, state, 20, [
      { t: 'ladle', broth: 'miso', hold: 750 },
      { t: 'focus', cat: 99 },
      { t: 'focus', cat: 1 },
      { t: 'ladle', broth: 'shoyu', hold: 750 },
      { t: 'noodles', stop: 700 },
      { t: 'topping', id: 'egg' },
      { t: 'topping', id: 'chashu' },
      { t: 'topping', id: 'chashu' },
    ]);
    expect(out.executed.map((c) => c.t)).toEqual(['focus', 'ladle', 'noodles', 'topping']);
    expect(out.day.tally.served).toBe(1);
  });

  it('steps combo +5 for Hot & Fresh and -5 for warm bowls (C6)', () => {
    const good = armedDay({ requiredToppings: [] });
    const served = run(good.day, good.state, 20, serveCmds().slice(0, 3)).day;
    expect(served.comboPct).toBe(105);
    const serveWarm = (comboPct: number): LiveDay => {
      const setup = armedDay({ waitTicks: 61 }, { manualServe: true });
      const day: LiveDay = { ...setup.day, comboPct };
      const out = run(day, setup.state, 20, [
        { t: 'focus', cat: 1 },
        { t: 'ladle', broth: 'shoyu', hold: 0 },
        { t: 'noodles', stop: 0 },
        { t: 'serve' },
      ]);
      expect(out.day.tally.warmBowls).toBe(1);
      expect(out.day.tally.repMilli).toBe(10);
      return out.day;
    };
    expect(serveWarm(110).comboPct).toBe(105);
    expect(serveWarm(101).comboPct).toBe(100);
  });

  it('uses waitTicks <= 60 as the exact Hot & Fresh boundary', () => {
    for (const [wait, hot] of [
      [60, true],
      [61, false],
    ] as const) {
      const { day } = armedDay({ waitTicks: wait, requiredToppings: [] });
      const draft = draftOf(day);
      const result = computeServe(draft, 1, 83);
      expect(result.hotFresh).toBe(hot);
      expect(result.tipAmount).toBe(hot ? 4 : 2);
    }
  });

  it('keeps C1/C2/C8 invariants on clamped bowls, yawns and closeout', () => {
    const bad = armedDay({}, { manualServe: true });
    const out = run(bad.day, bad.state, 20, [
      { t: 'focus', cat: 1 },
      { t: 'ladle', broth: 'shoyu', hold: 0 },
      { t: 'noodles', stop: 0 },
      { t: 'serve' },
    ]);
    const served = out.events.find((e) => e.type === 'served');
    expect(served?.quality).toBe(60);
    expect(out.day.tally.repMilli).toBe(10);
    const yawnStart = armedDay({ waitTicks: YAWN_WAIT_TICKS - 1 });
    const yawn = run(yawnStart.day, yawnStart.state, 20, []);
    expect(yawn.day.tally.missed).toBe(1);
    expect(yawn.day.tally.repMilli).toBe(0);
    const draft = draftOf(out.day);
    closeDayCats(draft, []);
    expect(sealedFrom(draft).tally.missed).toBe(out.day.tally.missed);
  });

  it('sweeps last call with the same closeout as tick 1250, tips included', () => {
    const { state, day } = armedDay({
      waitTicks: 2,
      requiredToppings: [],
      pendingTip: 7,
    });
    const extra = {
      ...day.cats[0]!,
      id: 2,
      seat: null,
      state: 'walkingIn' as const,
      stateSinceTick: 900,
      pendingTip: 3,
    };
    const eating = {
      ...day.cats[0]!,
      id: 3,
      seat: null,
      state: 'eating' as const,
      stateSinceTick: 1240,
    };
    const start: LiveDay = {
      ...day,
      phase: 'lastCall',
      tick: 1200,
      cats: [day.cats[0]!, extra, eating],
    };
    const swept = step(state, start, [{ t: 'sweep' }]);
    expect(swept.executed).toEqual([{ t: 'sweep' }]);
    expect(swept.day.tick).toBe(1250);
    expect(swept.day.phase).toBe('closed');
    expect(swept.day.cats.every((c) => c.state === 'leaving' && c.seat === null)).toBe(true);
    expect(swept.day.cats.every((c) => c.pendingTip === 0)).toBe(true);
    expect(swept.day.tally.tips).toBe(17);
    expect(swept.day.tally.missed).toBe(0);
    expect(swept.events.filter((e) => e.type === 'phase').map((e) => e.value)).toEqual(['closed']);
    const natural = step(state, { ...start, tick: 1250 }, []);
    expect(natural.day.tick).toBe(1250);
    expect(natural.day.tally.tips).toBe(17);
    expect(natural.day.cats.map((c) => [c.id, c.state, c.seat])).toEqual(
      swept.day.cats.map((c) => [c.id, c.state, c.seat]),
    );
    expect(swept.events.some((e) => e.type === 'yawn')).toBe(false);
  });

  it('replays a logged sweep and stops the day loop early', () => {
    const state = createSimState(1, 'cart');
    const replay = replayDay(state, choice, [{ tick: 1001, cmd: { t: 'sweep' } }]);
    expect(replay.day.phase).toBe('closed');
    expect(replay.day.tick).toBe(1250);
    expect(replay.events.some((e) => e.type === 'phase' && e.value === 'closed')).toBe(true);
  });

  it('leaves arrival RNG untouched by focus/ladle commands', () => {
    const state = createSimState(1, 'cart');
    const base = replayDay(state, choice, []);
    const recipe = 'shoyu';
    const withCmds = replayDay(state, choice, [
      { tick: 35, cmd: { t: 'focus', cat: 1 } },
      { tick: 36, cmd: { t: 'ladle', broth: recipe, hold: 750 } },
    ]);
    expect(withCmds.day.rng.arrivals).toBe(base.day.rng.arrivals);
    expect(withCmds.day.nextArrivalTick).toBe(base.day.nextArrivalTick);
  });

  it('peps any station and arms a 6-tick broth auto-ladle', () => {
    const { state, day } = armedDay({}, {}, true);
    const out = run(day, state, 20, [{ t: 'pep', staff: 1 }]);
    expect(out.day.stations[0]?.pepUntilTick).toBe(20 + PEP_DURATION_TICKS);
    expect(out.day.stations[0]?.pepCooldownUntilTick).toBe(20 + PEP_COOLDOWN_TICKS);
    expect(out.day.stations[0]?.busyUntilTick).toBe(26);
    let next = out.day;
    for (let t = 21; t <= 26; t++) next = step(state, next, []).day;
    expect(next.counter.broth).toBe('shoyu');
    expect(next.counter.brothScore).toBe(800);
    expect(next.stations[0]?.busyUntilTick).toBe(-1);
    expect(next.counter.focusCatId).toBe(1);
  });

  it('ladles an un-pepped L1 Momo bowl at score 300', () => {
    const { state, day } = armedDay({}, {}, true);
    let next = run(day, state, 20, []).day;
    for (let t = 21; t <= 30; t++) next = step(state, next, []).day;
    expect(next.counter.broth).toBe('shoyu');
    expect(next.counter.brothScore).toBe(300);
  });
});

describe('policies cooperate with staffed stations', () => {
  const NAMES = ['Momo', 'Taro', 'Mochi', 'Kiki', 'Pudding'] as const;
  function crew(hires: number, manualServe: boolean) {
    const staff = createStaffModel(NAMES.slice(0, hires).map((n, i) => createStaff(i + 1, n, 1)));
    const state = { ...createSimState(11, 'stall'), staff };
    const day = startDay(state, choice, { manualServe });
    const cat = {
      ...armedDay().day.cats[0]!,
      id: 101,
      requiredToppings: ['chashu', 'egg'] as const,
    };
    return { state, day: { ...day, cats: [cat], seats: [1], nextArrivalTick: 5000 } };
  }
  function runStyle(style: 'chill' | 'reference' | 'master', hires: number, manual = false) {
    const { state, day } = crew(hires, manual);
    const policy = makePolicy(style);
    let current = day;
    for (let t = 0; t < 200 && current.tally.served === 0; t++) {
      current = step(state, current, policy(state, current)).day;
    }
    return { day: current, state };
  }
  for (const style of ['chill', 'reference', 'master'] as const) {
    it(`${style} serves with partial, full and manual-serve kitchens`, () => {
      expect(runStyle(style, 0).day.tally.served).toBe(1);
      expect(runStyle(style, 1).day.tally.served).toBe(1);
      expect(runStyle(style, 2).day.tally.served).toBe(1);
      expect(runStyle(style, 3).day.tally.served).toBe(1);
      expect(runStyle(style, 3, true).day.tally.served).toBe(1);
    });
  }
  it('never issues a noodle command that overrides Taro’s armed timer', () => {
    for (const style of ['reference', 'master'] as const) {
      const { state, day } = crew(2, false);
      let current = step(state, day, [{ t: 'focus', cat: 101 }]).day;
      for (let t = 0; t < 40 && current.counter.noodleScore === null; t++) {
        expect(makePolicy(style)(state, current)).not.toContainEqual(
          expect.objectContaining({ t: 'noodles' }),
        );
        current = step(state, current, []).day;
      }
      expect(current.counter.noodleScore).not.toBeNull();
    }
  });

  it('keeps the legacy stepBrothStation wrapper broth-only', () => {
    const { day } = armedDay();
    const d = draftOf({ ...day, counter: { ...day.counter, focusCatId: 1 } });
    stepBrothStation(d);
    expect(d.events).toEqual([]);
    expect(d.flowTenths).toBe(day.flowTenths);
    expect(d.counter.focusCatId).toBe(1);
  });

  it('preserves the dedicated level ladder with a faster L5 all-round hire', () => {
    const base = createSimState(11, 'stall');
    const roster = ['Momo', 'Taro', 'Mochi', 'Kiki', 'Pudding'].map((n, i) =>
      createStaff(i + 1, n, i === 4 ? 5 : 1),
    );
    const state = { ...base, staff: createStaffModel(roster), stock: 50 };
    const day = startDay(state, choice);
    const cats = [{ ...armedDay().day.cats[0]!, id: 101 }];
    let current: LiveDay = { ...day, cats, seats: [1], nextArrivalTick: 5000 };
    let ladder: LiveDay['counter'] | undefined;
    let quality = -1;
    for (let t = 0; t < 60 && quality < 0; t++) {
      const out = step(state, current, t === 0 ? [{ t: 'focus', cat: 101 }] : []);
      if (out.day.counter.broth !== null && out.day.tally.served === 0) ladder = out.day.counter;
      quality = out.events.find((e) => e.type === 'served')?.quality ?? -1;
      current = out.day;
    }
    expect(ladder?.brothScore).toBe(300);
    expect(ladder?.noodleScore).toBe(300);
    // Final topping attaches and serves in one tick: three L1 scores of 300 -> 72.
    expect(quality).toBe(72);
  });

  it('clamps malformed imported equipment levels before live arithmetic', () => {
    const equipment = { knives: NaN, burner: 2.5, signboard: -1 };
    const state = { ...createSimState(11, 'stall'), equipment };
    const day = startDay(state, choice);
    expect(Number.isFinite(day.stockRemaining)).toBe(true);
    const next = step(state, day, [{ t: 'focus', cat: 101 }]).day;
    expect(Number.isFinite(next.nextArrivalTick)).toBe(true);
  });

  it('chill serves an unstaffed two-topping bowl after only the first topping', () => {
    const { state, day } = crew(0, false);
    let current = day;
    let tops = 0;
    for (let t = 0; t < 200 && current.tally.served === 0; t++) {
      const cmds = makePolicy('chill')(state, current);
      tops += cmds.filter((c) => c.t === 'topping').length;
      current = step(state, current, cmds).day;
    }
    expect([current.tally.served, tops]).toEqual([1, 1]);
  });
});
