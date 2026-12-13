import { describe, expect, it } from 'vitest';
import { createSimState } from '../state';
import type { SimState } from '../state';
import {
  EAT_TICKS,
  EAT_TICKS_FEVER,
  FEVER_DURATION_TICKS,
  PET_COOLDOWN_TICKS,
  PET_SOOTHE_TICKS,
} from './constants';
import { draftOf, sealedFrom } from './cats';
import { addFlow } from './flow';
import { startDay, step } from './index';
import type { Command, LiveDay, LiveEvent } from './types';

const choice = { specialId: 'extra-chashu' } as const;
type Cat = LiveDay['cats'][number];

function armedDay(
  overrides: Partial<Cat> = {},
  opts: { manualServe?: boolean } = {},
): { state: SimState; day: LiveDay } {
  const state = createSimState(1, 'stall');
  const day = startDay(state, choice, opts);
  const cat: Cat = {
    id: 1,
    seat: 0,
    state: 'waiting',
    stateSinceTick: 0,
    waitTicks: 0,
    petCooldownTicks: 0,
    recipeId: 'shoyu',
    firmness: 'regular',
    requiredToppings: ['chashu'],
    pendingTip: 0,
    served: false,
    regularIndex: null,
    ...overrides,
  };
  return { state, day: { ...day, cats: [cat], seats: [1], nextArrivalTick: 5000 } };
}

function run(
  day: LiveDay,
  state: SimState,
  tick: number,
  cmds: readonly Command[],
): { day: LiveDay; events: readonly LiveEvent[]; executed: readonly Command[] } {
  return step(state, { ...day, tick }, cmds);
}

/** Perfect bowl: broth/noodle/topping all perfect, waitTicks <= 60 -> Purr-fect. */
function serveCmds(): readonly Command[] {
  return [
    { t: 'focus', cat: 1 },
    { t: 'ladle', broth: 'shoyu', hold: 750 },
    { t: 'noodles', stop: 700 },
    { t: 'topping', id: 'chashu' },
  ];
}

function serveAt(
  day: LiveDay,
  state: SimState,
  tick = 20,
): { day: LiveDay; events: readonly LiveEvent[] } {
  const out = run(day, state, tick, serveCmds());
  expect(out.day.tally.served).toBe(1);
  return out;
}

describe('Lantern Heat and Golden Fever', () => {
  it('adds +40/+100/+160 heat for Warm, Tasty and Purr-fect bowls', () => {
    const cases = [
      { hold: 0, stop: 0, gain: 40, band: 'warm' },
      { hold: 750, stop: 0, gain: 100, band: 'tasty' },
      { hold: 750, stop: 700, gain: 160, band: 'purr-fect' },
    ] as const;
    for (const { hold, stop, gain, band } of cases) {
      const { state, day } = armedDay({ requiredToppings: [] });
      const out = run(day, state, 20, [
        { t: 'focus', cat: 1 },
        { t: 'ladle', broth: 'shoyu', hold },
        { t: 'noodles', stop },
      ]);
      expect(
        out.day.tally[band === 'warm' ? 'warmBowls' : band === 'tasty' ? 'tastyBowls' : 'perfects'],
      ).toBe(1);
      expect(out.day.flowTenths).toBe(gain);
      const flow = out.events.filter((e) => e.type === 'flow');
      expect(flow.at(-1)?.amount).toBe(gain);
    }
  });

  it('decays 15 heat every 10 ticks after 80 idle ticks and only when changed', () => {
    const { state, day } = armedDay();
    let current: LiveDay = { ...day, flowTenths: 100 };
    for (let t = 0; t < 79; t++) current = step(state, current, []).day;
    expect(current.idleTicks).toBe(79);
    expect(current.flowTenths).toBe(100);
    const at80 = step(state, current, []);
    expect(at80.day.idleTicks).toBe(80);
    expect(at80.day.flowTenths).toBe(85);
    expect(at80.events.filter((e) => e.type === 'flow')).toEqual([
      { type: 'flow', tick: current.tick, amount: 85 },
    ]);
    let next = at80.day;
    for (let t = 0; t < 9; t++) next = step(state, next, []).day;
    expect(next.flowTenths).toBe(85);
    const at90 = step(state, next, []);
    expect(at90.day.flowTenths).toBe(70);
    let drained = at90.day;
    for (let t = 0; t < 200; t++) drained = step(state, drained, []).day;
    expect(drained.flowTenths).toBe(0);
  });

  it('resets idle on any accepted command including focus and pet', () => {
    const { state, day: baseDay } = armedDay();
    let day = baseDay;
    for (let t = 0; t < 70; t++) day = step(state, day, []).day;
    const focused = run(day, state, day.tick, [{ t: 'focus', cat: 1 }]);
    expect(focused.day.idleTicks).toBe(0);
    const noop = run(focused.day, state, focused.day.tick, [{ t: 'collect', cat: 1 }]);
    expect(noop.executed).toEqual([]);
    expect(noop.day.idleTicks).toBe(1);
  });

  it('triggers Golden Fever at 1000 heat, zeroes heat and emits one fever event', () => {
    const { state, day } = armedDay();
    const draft = draftOf({ ...day, flowTenths: 950 });
    const events: LiveEvent[] = [];
    addFlow(draft, 100, events, 42);
    const fevered = sealedFrom(draft);
    expect(fevered.flowTenths).toBe(0);
    expect(fevered.feverTicks).toBe(FEVER_DURATION_TICKS);
    expect(events).toEqual([{ type: 'fever', tick: 42, amount: FEVER_DURATION_TICKS }]);
    const after = run(fevered, state, 43, [{ t: 'pet', cat: 1 }]);
    expect(after.day.flowTenths).toBe(0);
    expect(after.events.some((e) => e.type === 'flow' && e.tick === 43)).toBe(false);
  });

  it('expires fever after 150 ticks and resumes heat gain', () => {
    const { state, day } = armedDay();
    let current: LiveDay = { ...day, feverTicks: 2 };
    current = step(state, current, []).day;
    expect(current.feverTicks).toBe(1);
    current = step(state, current, []).day;
    expect(current.feverTicks).toBe(0);
    const pet = run(current, state, current.tick, [{ t: 'pet', cat: 1 }]);
    expect(pet.day.flowTenths).toBe(60);
  });

  it('applies +50% fever tip multiplier and speeds eating to 48 ticks', () => {
    const { state, day } = armedDay({ requiredToppings: [] });
    const normal = serveAt(day, state);
    const fevered = serveAt({ ...day, feverTicks: 100 }, state);
    expect(fevered.day.cats[0]?.pendingTip).toBeGreaterThan(normal.day.cats[0]?.pendingTip ?? 0);
    expect(fevered.day.flowTenths).toBe(0);
    // Eating cat transitions to leaving exactly at 48 ticks under fever.
    let current: LiveDay = { ...fevered.day, nextArrivalTick: 5000 };
    for (let t = 21; t < 20 + EAT_TICKS_FEVER; t++) {
      current = step(state, current, []).day;
    }
    expect(current.cats[0]?.state).toBe('eating');
    current = step(state, current, []).day;
    expect(current.cats[0]?.state).toBe('leaving');
    // Outside fever, the normal 60-tick duration applies.
    let slow: LiveDay = { ...normal.day, nextArrivalTick: 5000 };
    for (let t = 21; t < 20 + EAT_TICKS; t++) slow = step(state, slow, []).day;
    expect(slow.cats[0]?.state).toBe('eating');
  });
});

describe('petting, events and tips', () => {
  it('pets unlimited cats with a 120-tick per-cat cooldown and soothes 80 waitTicks', () => {
    const cat2: Cat = {
      ...armedDay().day.cats[0]!,
      id: 2,
      seat: 1,
      waitTicks: 200,
    };
    const { state, day } = armedDay({ waitTicks: 100 });
    const withTwo: LiveDay = { ...day, cats: [day.cats[0]!, cat2], seats: [1, 2] };
    const first = run(withTwo, state, 20, [
      { t: 'pet', cat: 1 },
      { t: 'pet', cat: 2 },
    ]);
    expect(first.executed.map((c) => c.t)).toEqual(['pet', 'pet']);
    // step (7) increments waitTicks once after the soothe, and decrements cooldown once.
    expect(first.day.cats[0]?.waitTicks).toBe(100 - PET_SOOTHE_TICKS + 1);
    expect(first.day.cats[1]?.waitTicks).toBe(200 - PET_SOOTHE_TICKS + 1);
    expect(first.day.cats.every((c) => c.petCooldownTicks === PET_COOLDOWN_TICKS - 1)).toBe(true);
    expect(first.day.tally.hearts).toBe(2);
    expect(first.day.flowTenths).toBe(120);
    expect(first.events.filter((e) => e.type === 'heart')).toHaveLength(2);
    const again = run(first.day, state, 21, [
      { t: 'pet', cat: 1 },
      { t: 'pet', cat: 2 },
    ]);
    expect(again.executed).toEqual([]);
    expect(again.day.flowTenths).toBe(120); // no pet gain on cooldown; idle not yet 80
    expect(again.day.tally.hearts).toBe(2);
  });

  it('allows petting again once the 120-tick cooldown elapses', () => {
    const { state, day } = armedDay({ waitTicks: 10 });
    const first = run(day, state, 20, [{ t: 'pet', cat: 1 }]);
    let current = first.day;
    for (let t = 21; t < 20 + PET_COOLDOWN_TICKS; t++) current = step(state, current, []).day;
    expect(current.cats[0]?.petCooldownTicks).toBe(0);
    const second = step(state, current, [{ t: 'pet', cat: 1 }]);
    expect(second.executed).toEqual([{ t: 'pet', cat: 1 }]);
    expect(second.day.cats[0]?.petCooldownTicks).toBe(PET_COOLDOWN_TICKS - 1);
    expect(second.day.tally.hearts).toBe(2);
  });

  it('clears lantern-breeze and granny-basket events (+150 heat, +4 basket stock)', () => {
    const { state, day } = armedDay();
    const withEvent = (kind: 'lantern-breeze' | 'granny-basket'): LiveDay => ({
      ...day,
      events: [{ id: 'ev-450', kind, expiresAtTick: 600, resolved: false }],
    });
    const breeze = run(withEvent('lantern-breeze'), state, 450, [
      { t: 'event', id: 'ev-450', action: 'clear' },
    ]);
    expect(breeze.executed).toHaveLength(1);
    expect(breeze.day.events[0]?.resolved).toBe(true);
    expect(breeze.day.flowTenths).toBe(150);
    expect(breeze.day.stockRemaining).toBe(day.stockRemaining);
    const basket = run(withEvent('granny-basket'), state, 450, [
      { t: 'event', id: 'ev-450', action: 'clear' },
    ]);
    expect(basket.day.stockRemaining).toBe(day.stockRemaining + 4);
    expect(basket.day.flowTenths).toBe(150);
    expect(basket.events.some((e) => e.type === 'event' && e.value === 'granny-basket')).toBe(true);
    const again = run(basket.day, state, 451, [{ t: 'event', id: 'ev-450', action: 'clear' }]);
    expect(again.executed).toEqual([]);
  });

  it('collects tips immediately and ignores empty or wrong cats', () => {
    const { state, day } = armedDay({ pendingTip: 9 });
    const collected = run(day, state, 20, [
      { t: 'collect', cat: 2 },
      { t: 'collect', cat: 1 },
    ]);
    expect(collected.executed).toEqual([{ t: 'collect', cat: 1 }]);
    expect(collected.day.cats[0]?.pendingTip).toBe(0);
    expect(collected.day.tally.tips).toBe(9);
    expect(collected.events).toContainEqual({
      type: 'tip',
      tick: 20,
      catId: 1,
      amount: 9,
    });
  });
});
