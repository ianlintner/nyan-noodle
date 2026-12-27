import { describe, expect, it } from 'vitest';
import { createSimState } from '../state';
import type { SimState } from '../state';
import { createStaff, createStaffModel } from '../staff';
import { replayDay, startDay, step } from './index';
import { STATION_ROLES, PEP_DURATION_TICKS, TICKS_PER_SECOND } from './constants';
import { isGoldRimOrder, staffQuality, staffScore } from './stations';
import { makePolicy } from './policy';
import type { CatVisit, Command, LiveDay, MorningChoice, StationRole } from './types';

const choice: MorningChoice = { specialId: 'extra-chashu', weather: 'clear' };
const NAMES = ['Momo', 'Taro', 'Mochi', 'Kiki', 'Pudding'] as const;
const ROLES: readonly StationRole[] = STATION_ROLES;

function withHires(hires: number, level = 1): SimState {
  const base = createSimState(11, 'stall');
  const roster = NAMES.slice(0, hires).map((name, i) => createStaff(i + 1, name, level));
  return { ...base, staff: createStaffModel(roster), stock: 50 };
}

function fixture(
  hires: number,
  opts: {
    id?: number;
    regularIndex?: number | null;
    requiredToppings?: CatVisit['requiredToppings'];
    level?: number;
  } = {},
): { state: SimState; day: LiveDay } {
  const state = withHires(hires, opts.level);
  const day = startDay(state, choice);
  const cat: CatVisit = {
    id: opts.id ?? 101,
    seat: 0,
    state: 'waiting',
    stateSinceTick: 0,
    waitTicks: 0,
    petCooldownTicks: 0,
    recipeId: 'shoyu',
    firmness: 'regular',
    requiredToppings: opts.requiredToppings ?? ['chashu'],
    pendingTip: 0,
    served: false,
    regularIndex: opts.regularIndex ?? null,
  };
  return {
    state,
    day: { ...day, cats: [cat], seats: [1], nextArrivalTick: 5000, stockRemaining: 50 },
  };
}

const COOK: readonly Command[] = [
  { t: 'ladle', broth: 'shoyu', hold: 750 },
  { t: 'noodles', stop: 700 },
  { t: 'topping', id: 'chashu' },
];

/** Manual gestures only fire after staff have had a window to act. */
function serveWithStaff(hires: number, id = 101): { clicks: number; day: LiveDay } {
  const { state, day } = fixture(hires);
  let current = day;
  let clicks = 0;
  for (let t = 0; t < 200 && current.tally.served === 0; t++) {
    const cmds: Command[] = [];
    if (t === 0) cmds.push({ t: 'focus', cat: id });
    if (t >= 30) {
      const missing =
        current.counter.broth === null
          ? COOK[0]
          : current.counter.noodleScore === null
            ? COOK[1]
            : !current.counter.toppingsAdded.includes('chashu')
              ? COOK[2]
              : undefined;
      if (missing) {
        cmds.push(missing);
        clicks++;
      }
    }
    current = step(state, current, cmds).day;
  }
  return { clicks, day: current };
}

describe('five staff stations (NN-G4.2)', () => {
  it('maps all five named roles and the gold-rim predicate', () => {
    expect(ROLES).toEqual(['broth', 'noodles', 'toppings', 'floor', 'all-round']);
    expect(withHires(5).staff.roster.map((m) => m.name)).toEqual([...NAMES]);
    expect(isGoldRimOrder({ id: 4, regularIndex: null }, true)).toBe(true);
    expect(isGoldRimOrder({ id: 5, regularIndex: 0 }, true)).toBe(true);
    expect(isGoldRimOrder({ id: 5, regularIndex: null }, true)).toBe(false);
    expect(isGoldRimOrder({ id: 4, regularIndex: null }, false)).toBe(false);
  });

  it('scales staff quality 72..92 and boosts scores to 800 under 10s Pep', () => {
    expect([1, 2, 3, 4, 5].map((l) => staffQuality(l, false))).toEqual([72, 77, 82, 87, 92]);
    expect([1, 2, 3, 4, 5].map((l) => staffScore(l, false))).toEqual([300, 425, 550, 675, 800]);
    expect([1, 2, 3, 4, 5].map((l) => staffQuality(l, true))).toEqual([92, 92, 92, 92, 92]);
    expect(staffScore(1, true)).toBe(800);
    expect(PEP_DURATION_TICKS / TICKS_PER_SECOND).toBe(10);
  });

  it('drops manual clicks per bowl monotonically across 0..5 hires', () => {
    const telemetry: number[] = [];
    for (let hires = 0; hires <= 5; hires++) {
      const result = serveWithStaff(hires);
      expect(result.day.tally.served, `hires=${hires}`).toBe(1);
      telemetry.push(result.clicks);
    }
    console.log('clicks by hires:', telemetry.join(' -> '));
    for (let i = 1; i < telemetry.length; i++) {
      expect(telemetry[i]!, `hires=${i}`).toBeLessThanOrEqual(telemetry[i - 1]!);
    }
    expect(telemetry[0]).toBe(3);
    expect(telemetry[3]).toBe(0);
    expect(telemetry[5]).toBe(0);
  });

  it('leaves gold-rim bowls broth === null for a player 95-100 craft', () => {
    for (const opts of [{ id: 4 }, { id: 101, regularIndex: 0 }]) {
      const { state, day } = fixture(5, opts);
      const id = opts.id ?? 101;
      let current = day;
      for (let t = 0; t < 100; t++) {
        current = step(state, current, []).day;
        expect(current.counter.broth).toBeNull();
        expect(current.counter.noodleScore).toBeNull();
        expect(current.counter.toppingsAdded).toEqual([]);
      }
      expect(current.cats[0]?.served).toBe(false);
      let crafted = current;
      let quality = 0;
      for (const cmd of [{ t: 'focus' as const, cat: id }, ...COOK]) {
        const out = step(state, crafted, [cmd]);
        crafted = out.day;
        quality = out.events.find((e) => e.type === 'served')?.quality ?? quality;
      }
      expect(crafted.tally.served).toBe(1);
      expect(quality).toBeGreaterThanOrEqual(95);
    }
  });

  it('Pep lifts staff score to 800 and halves the ladle timer', () => {
    const plain = serveWithStaff(1);
    expect(plain.day.counter.brothScore ?? 300).toBe(300);
    const { state, day } = fixture(1);
    const pepped = step(state, day, [
      { t: 'pep', staff: 1 },
      { t: 'focus', cat: 101 },
    ]);
    expect(pepped.day.stations[0]?.pepUntilTick).toBe(PEP_DURATION_TICKS);
    expect(pepped.day.stations[0]?.busyUntilTick).toBe(6);
    let current = pepped.day;
    for (let t = 1; t < 20 && current.counter.broth === null; t++) {
      current = step(state, current, []).day;
    }
    expect(current.counter.brothScore).toBe(800);
  });

  it('Kiki collects tips, and Mochi Pep adds a +3 tip bonus; Kiki Pep adds 20 Flow', () => {
    const { state, day } = fixture(5);
    const pepped = step(state, day, [{ t: 'pep', staff: 4 }]);
    expect(pepped.day.flowTenths).toBe(200);

    const compare = (mochiPep: boolean): number => {
      const s = withHires(3);
      const d = fixture(3).day;
      const cmds: Command[] = [{ t: 'focus', cat: 101 }, ...COOK];
      if (mochiPep) cmds.unshift({ t: 'pep', staff: 3 });
      const out = step(s, d, cmds).day;
      expect(out.tally.served).toBe(1);
      return out.cats[0]?.pendingTip ?? 0;
    };
    expect(compare(true)).toBe(compare(false) + 3);
  });

  it('knives, burner and signboard scale quality, stock and arrivals at L1-L3', () => {
    const base = createSimState(11, 'stall');
    const arrivalsInDay = (level: number, seed: number): number => {
      const s = {
        ...createSimState(seed, 'stall'),
        equipment: { knives: 0, burner: 0, signboard: level },
      };
      let d = startDay(s, choice);
      for (let t = 0; t < 1000; t++) d = step(s, d, []).day;
      return d.nextCatId - 1;
    };
    const totalArrivals = (level: number): number =>
      [1, 2, 3, 4, 5, 6].reduce((sum, seed) => sum + arrivalsInDay(level, seed), 0);
    const baseArrivals = totalArrivals(0);
    for (const level of [0, 1, 2, 3]) {
      const state = { ...base, equipment: { knives: level, burner: level, signboard: level } };
      const day = startDay(state, choice);
      expect(day.stockRemaining).toBe(Math.min(12 + level * 2, 12 + level * 2));
      const current = { ...day, cats: [fixture(0).day.cats[0]!] };
      const result = step(state, current, [
        { t: 'focus', cat: 101 },
        { t: 'ladle', broth: 'shoyu', hold: 380 },
        { t: 'noodles', stop: 350 },
        { t: 'topping', id: 'chashu' },
      ]);
      expect(result.day.tally.served).toBe(1);
      const quality = result.events.find((e) => e.type === 'served')?.quality ?? 0;
      expect(quality).toBe(81 + level * 3);
      if (level > 0) expect(totalArrivals(level)).toBeGreaterThan(baseArrivals);
    }
  });

  it('staff complete a whole bowl without commands once all cooking roles are hired', () => {
    const { state, day } = fixture(3);
    let current = day;
    let served = 0;
    let quality = 0;
    for (let t = 0; t < 200 && served === 0; t++) {
      const out = step(state, current, []);
      for (const e of out.events) {
        if (e.type === 'served') {
          served++;
          quality = e.quality ?? 0;
        }
      }
      current = out.day;
    }
    expect(served).toBe(1);
    // L1 staff ladder: broth 300, noodles 300, final topping 425 => quality 72.
    expect(quality).toBe(72);
    expect(Object.keys(current.counter)).not.toContain('toppingScoreOverride');
  });

  it('policy hand-crafts gold-rim orders even with a full kitchen', () => {
    // Master may spend a tick on Pep first; it still focuses the gold-rim cat
    // instead of cooking it with staff. Chill and reference focus immediately.
    for (const style of ['chill', 'reference'] as const) {
      const { state, day } = fixture(5, { id: 4, regularIndex: null });
      expect(makePolicy(style)(state, day)).toContainEqual({ t: 'focus', cat: 4 });
    }
    const { state, day } = fixture(5, { id: 4, regularIndex: null });
    const focused = step(state, day, makePolicy('reference')(state, day)).day;
    expect(focused.counter.broth).toBeNull();
    const cooked = step(state, focused, [{ t: 'ladle', broth: 'shoyu', hold: 750 }]).day;
    expect(cooked.counter.brothScore).toBeGreaterThanOrEqual(800);
  });

  it('a yawn reset never leaves an override own key on the counter', () => {
    const { state, day } = fixture(0);
    let current: LiveDay = {
      ...day,
      counter: { ...day.counter, focusCatId: 101, toppingScoreOverride: 500 },
      cats: [{ ...day.cats[0]!, waitTicks: 1000 }],
    };
    for (let t = 0; t < 20; t++) current = step(state, current, []).day;
    expect(current.cats.some((c) => c.served === false)).toBe(true);
    expect(Object.keys(current.counter)).not.toContain('toppingScoreOverride');
  });

  it('never overwrites a player-completed topping score with a staff score', () => {
    const { state, day } = fixture(3, { requiredToppings: ['chashu'] });
    let current = step(state, day, [
      { t: 'focus', cat: 101 },
      { t: 'ladle', broth: 'shoyu', hold: 750 },
      { t: 'noodles', stop: 700 },
    ]).day;
    let quality = 0;
    for (let t = 1; t < 60 && quality === 0; t++) {
      const out = step(state, current, [{ t: 'topping', id: 'chashu' }]);
      quality = out.events.find((e) => e.type === 'served')?.quality ?? 0;
      current = out.day;
      expect(Object.keys(current.counter)).not.toContain('toppingScoreOverride');
    }
    expect(current.tally.served).toBe(1);
    expect(quality).toBe(100);
  });

  it('focus and manual topping commands never leave an override own key', () => {
    const { state, day } = fixture(3, { requiredToppings: ['chashu', 'egg'] });
    const over = { ...day.counter, toppingScoreOverride: 500 };
    const focused = step(state, { ...day, counter: over }, [{ t: 'focus', cat: 101 }]).day;
    expect(Object.keys(focused.counter)).not.toContain('toppingScoreOverride');
    const cmd = [
      { t: 'ladle' as const, broth: 'shoyu' as const, hold: 750 },
      { t: 'noodles' as const, stop: 700 },
      { t: 'topping' as const, id: 'chashu' as const },
    ];
    const commanded = step(
      state,
      { ...focused, counter: { ...focused.counter, toppingScoreOverride: 500 } },
      cmd,
    ).day;
    expect(Object.keys(commanded.counter)).not.toContain('toppingScoreOverride');
  });

  it('switches focus to an urgent gold-rim cat past a half-cooked routine bowl', () => {
    const { state, day } = fixture(5, { id: 101, requiredToppings: ['chashu'] });
    const gold: CatVisit = { ...day.cats[0]!, id: 4, waitTicks: 45 };
    const partlyCooked: LiveDay = {
      ...day,
      cats: [day.cats[0]!, gold],
      counter: { ...day.counter, focusCatId: 101, broth: 'shoyu', brothScore: 750 },
      stations: day.stations.map((s) => ({ ...s, busyUntilTick: -1 })),
    };
    const cmds = makePolicy('reference')(state, partlyCooked);
    expect(cmds).toContainEqual({ t: 'focus', cat: 4 });
  });

  it('Pudding defers to an armed dedicated timer but covers idle gaps', () => {
    const full = withHires(5, 1);
    const run = (
      toppings: CatVisit['requiredToppings'],
      levels: (i: number) => number,
      busy: (i: number) => number,
      ticks: number,
    ): { day: LiveDay; armed: boolean } => {
      const f = fixture(5, { requiredToppings: toppings });
      let cur: LiveDay = {
        ...f.day,
        counter: { ...f.day.counter, focusCatId: 101 },
        stations: f.day.stations.map((st, i) => ({
          ...st,
          level: levels(i),
          busyUntilTick: busy(i),
        })),
      };
      let armed = false;
      for (let t = 0; t <= ticks; t++) {
        const before = cur.stations[4]!.busyUntilTick;
        cur = step(full, cur, []).day;
        if (cur.stations[4]!.busyUntilTick > before) armed = true;
      }
      return { day: cur, armed };
    };
    // Momo's L5 timer armed: Pudding must not race it and drops her own timer.
    const armed = run(
      ['chashu'],
      () => 5,
      (i) => (i === 0 ? 8 : -1),
      8,
    );
    expect(armed.day.counter.brothScore).toBe(800);
    expect(armed.day.stations[4]?.busyUntilTick).toBe(-1);
    // Idle dedicated station on a two-topping bowl: Pudding's faster 6-tick L5
    // timer fills the gap Mochi leaves between toppings and still serves.
    const gap = run(
      ['chashu', 'egg'],
      (i) => (i === 4 ? 5 : 1),
      () => -1,
      60,
    );
    expect(gap.armed).toBe(true);
    expect(gap.day.tally.served).toBe(1);
    // Direct completion: all dedicated stations idle, Pudding fires at tick 10
    // with an L5 score of 800 and clears her own timer.
    const fired = run(
      ['chashu'],
      () => 5,
      (i) => (i === 4 ? 10 : -1),
      10,
    );
    expect(fired.day.counter.broth).toBe('shoyu');
    expect(fired.day.counter.brothScore).toBe(800);
    expect(fired.day.stations[4]?.busyUntilTick).toBe(-1);
  });

  it('yawn and serve cancel in-flight cooking timers before a new focus', () => {
    const base = fixture(1).day;
    const timed = (focus: number | null, cats = [base.cats[0]!]): LiveDay => ({
      ...base,
      cats,
      counter: { ...base.counter, focusCatId: focus },
      stations: base.stations.map((s, i) => ({ ...s, busyUntilTick: i === 0 ? 20 : -1 })),
    });
    const next: CatVisit = { ...base.cats[0]!, id: 102 };
    const yawned = step(
      withHires(1),
      timed(101, [{ ...base.cats[0]!, waitTicks: 1000 }, next]),
      [],
    ).day;
    expect(yawned.counter.focusCatId).toBeNull();
    expect(yawned.stations[0]?.busyUntilTick).toBe(-1);
    // Re-focus starts a fresh timer and a fresh bowl (no stale work carried over).
    const refocused = step(withHires(1), yawned, []).day;
    expect(refocused.counter.focusCatId).toBe(102);
    expect(refocused.stations[0]?.busyUntilTick).toBeGreaterThan(refocused.tick);
    expect(refocused.counter.broth).toBeNull();
    expect(refocused.counter.brothScore).toBeNull();
    // Serving a complete bowl resets the counter and clears every cooking timer.
    const bowl = { ...base.counter, focusCatId: 101, broth: 'shoyu' as const, noodleScore: 1000 };
    const served = step(withHires(1), { ...timed(101, [base.cats[0]!, next]), counter: bowl }, [
      { t: 'serve' },
    ]).day;
    expect([null, 102]).toContain(served.counter.focusCatId);
    expect(served.counter.broth).toBeNull();
  });

  it('keeps the pinned replay hash bit-identical with all equipment at L0', () => {
    expect(replayDay(createSimState(1, 'cart'), choice, []).hash).toBe('9effb93526a13ed3');
    const a = replayDay(createSimState(3, 'stall'), choice, []);
    const b = replayDay(createSimState(3, 'stall'), choice, []);
    expect(a.hash).toBe(b.hash);
  });
});
