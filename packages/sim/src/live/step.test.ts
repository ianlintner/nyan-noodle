import { describe, expect, it } from 'vitest';
import { createSimState } from '../state';
import { replayDay, startDay, step, availableActions } from './index';
import { YAWN_WAIT_TICKS } from './constants';
import type { LiveDay } from './types';

const choice = { specialId: 'extra-chashu', weather: 'clear' } as const;

function assertIntegers(value: unknown, path = 'day'): void {
  if (typeof value === 'number') {
    expect(Number.isInteger(value), `${path} = ${value}`).toBe(true);
    expect(Number.isSafeInteger(value), `${path} = ${value}`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertIntegers(v, `${path}[${i}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) assertIntegers(v, `${path}.${k}`);
  }
}

describe('live core', () => {
  it('startDay seeds and initializes a clean integer-only day', () => {
    const day = startDay(createSimState(1, 'cart'), choice);
    expect(day.tick).toBe(0);
    expect(day.phase).toBe('lull');
    expect(day.nextArrivalTick).toBe(5);
    expect(day.stockRemaining).toBe(12);
    expect(day.pantryBasketUsed).toBe(0);
    expect(day.stations).toEqual([]);
    expect(day.counter.focusCatId).toBeNull();
    assertIntegers(day);
  });

  it('gives Obaa-nyan basket precedence over auto-refill', () => {
    const empty = {
      ...createSimState(1, 'cart'),
      stock: 0,
      economy: { ...createSimState(1, 'cart').economy, fishCoins: 0 },
    };
    const day = startDay(empty, choice);
    expect(day.stockRemaining).toBe(6);
    expect(day.pantryBasketUsed).toBe(1);
    assertIntegers(day);
  });

  it('has a stable canonical hash across 100 replay runs', () => {
    const hashes = new Set<string>();
    for (let i = 0; i < 100; i++) {
      hashes.add(replayDay(createSimState(1, 'cart'), choice, []).hash);
    }
    expect(hashes.size).toBe(1);
    expect([...hashes][0]).toBe('9effb93526a13ed3');
  });

  it('keeps arrival RNG identical with and without accepted commands', () => {
    const base = replayDay(createSimState(1, 'cart'), choice, []);
    let armed: LiveDay = startDay(createSimState(1, 'cart'), choice);
    for (let t = 0; t < 35; t++) armed = step(createSimState(1, 'cart'), armed, []).day;
    const recipe = armed.cats.find((c) => c.id === 1)?.recipeId ?? 'shoyu';
    const log = [
      { tick: 35, cmd: { t: 'focus' as const, cat: 1 } },
      { tick: 36, cmd: { t: 'ladle' as const, broth: recipe, hold: 750 } },
    ];
    const withCmds = replayDay(createSimState(1, 'cart'), choice, log);
    expect(withCmds.day.rng.arrivals).toBe(base.day.rng.arrivals);
    expect(withCmds.day.nextArrivalTick).toBe(base.day.nextArrivalTick);
    const result = step(
      createSimState(1, 'cart'),
      armed,
      log.map((entry) => entry.cmd),
    );
    // G2.1 validates commands but deliberately applies no effects (steps 5/6 land later).
    expect(result.executed.map((c) => c.t)).toEqual(['focus']);
  });

  it('never mutates the input day during a step', () => {
    let day: LiveDay = startDay(createSimState(1, 'cart'), choice);
    for (let t = 0; t < 300; t++) {
      const input = day;
      const before = JSON.stringify(input);
      day = step(createSimState(1, 'cart'), input, [
        { t: 'focus', cat: 1 },
        { t: 'pet', cat: 1 },
      ]).day;
      expect(JSON.stringify(input)).toBe(before);
    }
  });

  it('never gives a cat duplicate required toppings', () => {
    let day: LiveDay = startDay(createSimState(2, 'stall'), choice);
    let pairs = 0;
    for (let t = 0; t < 1250; t++) {
      const next = step(createSimState(2, 'stall'), day, []).day;
      for (const cat of next.cats.slice(day.cats.length)) {
        if (cat.requiredToppings.length !== 2) continue;
        pairs += 1;
        expect(new Set(cat.requiredToppings).size).toBe(2);
      }
      day = next;
    }
    expect(pairs).toBeGreaterThan(0);
  });

  it('yawns a waiting cat at 250 ticks with zero reputation loss', () => {
    const replay = replayDay(createSimState(1, 'cart'), choice, []);
    const cat = replay.day.cats.find((c) => c.id === 1);
    expect(cat?.state).toBe('leaving');
    expect(cat?.waitTicks).toBe(YAWN_WAIT_TICKS);
    expect(replay.day.tally.repMilli).toBe(0);
    expect(replay.day.tally.missed).toBeGreaterThanOrEqual(1);
    expect(replay.events.some((e) => e.type === 'yawn' && e.catId === 1)).toBe(true);
  });

  it('asserts integers on every number in a fully replayed day', () => {
    const { day } = replayDay(createSimState(1, 'cart'), choice, []);
    expect(day.phase).toBe('closed');
    expect(day.tick).toBe(1250);
    assertIntegers(day);
  });

  it('counts actionable commands and closes idempotently', () => {
    const state = createSimState(1, 'cart');
    let day: LiveDay = startDay(state, choice);
    expect(availableActions(day)).toBe(0);
    for (let t = 0; t < 40; t++) day = step(state, day, []).day;
    const closed: LiveDay = { ...day, phase: 'closed', tick: 1250 };
    const result = step(state, closed, [{ t: 'sweep' }]);
    expect(result.day).toBe(closed);
    expect(result.events).toEqual([]);
  });
});
