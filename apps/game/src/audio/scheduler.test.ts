import { describe, expect, it, vi } from 'vitest';
import { createScheduler } from './scheduler';
import type { AmbienceCycle, Cycle, Duck, MusicState, StemGain } from './scheduler';

// A sink sees successive ramp replacements, never the controller's private curves.
function lane() {
  let events: Array<Duck & { from: number }> = [];
  const sample = (t: number) => {
    const e = [...events].reverse().find((x) => x.atSeconds <= t);
    if (!e || t >= e.atSeconds + e.rampSeconds) return e?.gain ?? 1;
    return e.from + ((e.gain - e.from) * (t - e.atSeconds)) / e.rampSeconds;
  };
  const emit = (event: Duck) => {
    const from = sample(event.atSeconds);
    events = events.filter((e) => e.atSeconds < event.atSeconds);
    events.push({ ...event, from });
  };
  return { sample, emit, events: () => events };
}

function rig() {
  const clock = { now: 0 };
  const jobs = new Set<() => void>();
  const timer = {
    every(ms: number, cb: () => void) {
      expect(ms).toBe(100);
      jobs.add(cb);
      return () => void jobs.delete(cb);
    },
  };
  const cycles: Cycle[] = [],
    gains: StemGain[] = [],
    amb: AmbienceCycle[] = [];
  const fadeOut = vi.fn(),
    stopAll = vi.fn(),
    music = lane(),
    ambience = lane();
  const sink = {
    startCycle: (e: Cycle) => cycles.push(e),
    stemGain: (e: StemGain) => gains.push(e),
    startAmbience: (e: AmbienceCycle) => amb.push(e),
    fadeOutAmbience: fadeOut,
    stopAll,
    musicDuck: music.emit,
    ambienceDuck: ambience.emit,
  };
  const scheduler = createScheduler({ nowSeconds: () => clock.now, timer, sink });
  const pump = (time: number) => ((clock.now = time), scheduler.pump());
  return { scheduler, clock, cycles, gains, amb, fadeOut, jobs, music, ambience, stopAll, pump };
}

describe('four beats to the bar', () => {
  const rate = { title: 74, morning: 78, service: 88, lastCall: 88, closing: 74, evening: 76 };
  const bpms = Object.entries({ ...rate, festival: 96 }) as Array<[MusicState, number]>;
  it.each(bpms)('uses %s at %i BPM', (state, bpm) => {
    const { scheduler, cycles, pump, jobs } = rig();
    scheduler.setState('other' as MusicState);
    expect(jobs.size).toBe(0);
    scheduler.setState(state);
    scheduler.setState(state);
    pump(0);
    const stemIds = state === 'service' ? ['base', 'percussion', 'arpeggio', 'lead'] : ['base'];
    expect(cycles).toEqual([{ state, atSeconds: 0, barSeconds: 240 / bpm, barIndex: 0, stemIds }]);
    pump(240 / bpm - 0.351);
    expect(cycles).toHaveLength(1);
    pump(240 / bpm - 0.35);
    pump(240 / bpm - 0.35);
    expect(cycles).toHaveLength(2);
    expect(cycles[1]).toMatchObject({ atSeconds: 240 / bpm, barIndex: 1 });
    expect(jobs.size).toBe(1);
    scheduler.dispose();
    expect(jobs.size).toBe(0);
  });

  it('takes latest request at first unscheduled boundary and starts a new grid', () => {
    const { scheduler, cycles, pump, clock } = rig();
    scheduler.setState('morning');
    const first = 240 / 78;
    scheduler.setState('closing');
    scheduler.setState('service');
    pump(first - 0.2);
    expect(scheduler.snapshot()).toMatchObject({ state: 'morning', desiredState: 'service' });
    clock.now = first;
    scheduler.setState('festival');
    pump(first);
    expect(scheduler.snapshot().state).toBe('service');
    const second = first + 240 / 88;
    pump(second - 0.1);
    pump(second);
    expect(cycles.map((c) => [c.state, c.atSeconds, c.barIndex])).toEqual([
      ['morning', 0, 0],
      ['service', first, 0],
      ['festival', second, 0],
    ]);
    expect(scheduler.snapshot().nextAtSeconds).toBe(second + 2.5);
    clock.now = second + 2.5;
    scheduler.setState('closing');
    pump(clock.now);
    expect(cycles.at(-1)).toMatchObject({ state: 'closing', atSeconds: clock.now, barIndex: 0 });
  });

  it('lands on the multiplication grid after 10,000 bars without duplicate pumps', () => {
    const { clock, cycles, scheduler, pump, stopAll } = rig();
    clock.now = 7.125;
    scheduler.setState('service');
    for (let n = 1; n <= 10000; n++) {
      const at = 7.125 + n * (240 / 88);
      pump(at - 0.13);
      pump(at);
    }
    expect(cycles).toHaveLength(10001);
    expect(cycles.at(-1)!.atSeconds).toBe(7.125 + 10000 * (240 / 88));
    expect(cycles.at(-1)!.barIndex).toBe(10000);
    expect(stopAll).not.toHaveBeenCalled();
  });

  it('rebases once on late, skipped or backwards time and ignores unusable clocks', () => {
    const { cycles, pump, scheduler, stopAll, jobs } = rig();
    scheduler.setState('festival');
    pump(2.51);
    pump(2.51);
    scheduler.setState('service');
    pump(4.8); // reserved at 5.01
    scheduler.setState('evening');
    for (const t of [NaN, Infinity, -1, -Infinity, Number.MAX_VALUE]) pump(t);
    pump(64.8);
    pump(64.8);
    pump(1);
    pump(1);
    expect(cycles.map((c) => c.atSeconds)).toEqual([0, 2.51, 5.01, 64.8, 1]);
    expect(cycles.at(-1)!.state).toBe('evening');
    expect(stopAll).toHaveBeenCalledTimes(3);
    const stale = [...jobs][0]!;
    scheduler.dispose();
    scheduler.dispose();
    stale();
    pump(101);
    scheduler.setState('service');
    scheduler.setPaused(true);
    scheduler.setHeat(100);
    expect(cycles).toHaveLength(5);
    expect(jobs.size).toBe(0);
    expect(stopAll).toHaveBeenCalledTimes(4);
  });

  it('clamps heat, remembers both sides of each band and emits smoothed changes', () => {
    const { scheduler, gains } = rig();
    scheduler.setHeat(120);
    scheduler.setState('service');
    expect(scheduler.snapshot()).toMatchObject({ heat: 100, heatTier: 3 });
    expect(gains.map((g) => g.gain)).toEqual([1, 1, 1, 1]);
    gains.length = 0;
    const heats = [75, 74, 51, 50, 21, 20, 24, 25, 54, 55, 79, 80];
    const tiers = [3, 2, 2, 1, 1, 0, 0, 1, 1, 2, 2, 3];
    heats.forEach((h, i) => {
      scheduler.setHeat(h);
      expect(scheduler.snapshot().heatTier).toBe(tiers[i]);
    });
    for (const x of [Infinity, NaN, -Infinity]) scheduler.setHeat(x);
    expect(scheduler.snapshot().heat).toBe(80);
    expect(gains.map((g) => `${g.id}:${g.gain}`)).toEqual([
      'lead:0',
      'arpeggio:0',
      'percussion:0',
      'percussion:1',
      'arpeggio:1',
      'lead:1',
    ]);
    expect(gains.every((g) => g.atSeconds === 0 && g.smoothingSeconds === 0.35)).toBe(true);
    scheduler.setHeat(-1);
    expect(scheduler.snapshot().heat).toBe(0);
  });
});

describe('independent duck owners', () => {
  it('keeps the original attack, extends a hold and preserves a kink inside a release', () => {
    const { scheduler, clock, music, ambience } = rig();
    scheduler.stinger(0.45);
    scheduler.voice(0.3);
    clock.now = 0.01;
    scheduler.stinger(0.05);
    expect(music.sample(0.035)).toBeCloseTo(0.58, 9);
    expect(ambience.sample(0.3)).toBeCloseTo(0.82, 9);
    clock.now = 0.2;
    scheduler.stinger(0.45);
    expect(music.sample(0.65)).toBeCloseTo(0.58, 9);
    expect(music.sample(0.875)).toBeCloseTo(0.79, 9);
    expect(ambience.sample(0.75)).toBeCloseTo(1, 9);
    clock.now = 0.8;
    scheduler.setPaused(true);
    scheduler.setPaused(true);
    expect(music.sample(0.81)).toBeCloseTo(0.58 + (0.42 * 0.16) / 0.45, 9);
    expect(music.sample(0.83)).toBeCloseTo(1 - (0.62 * 0.03) / 0.035, 9);
    expect(music.sample(50)).toBeCloseTo(0.38, 9);
    expect(ambience.sample(50)).toBeCloseTo(0.25, 9);
    clock.now = 0.9;
    scheduler.setPaused(false);
    scheduler.setPaused(false);
    expect(music.sample(1.35)).toBeCloseTo(1, 9);
  });

  it('rejects invalid times and durations and never ducks after disposal', () => {
    const { scheduler, clock, music, ambience } = rig();
    for (const t of [NaN, -Infinity, Infinity, -5, 0, Number.MAX_VALUE]) {
      scheduler.voice(t);
      scheduler.stinger(t);
    }
    clock.now = NaN;
    scheduler.stinger(1);
    scheduler.setPaused(true);
    clock.now = 0;
    expect([...music.events(), ...ambience.events()]).toHaveLength(0);
    scheduler.dispose();
    scheduler.voice(1);
    scheduler.stinger(1);
    scheduler.setPaused(true);
    expect(music.sample(1)).toBe(1);
    expect(ambience.sample(1)).toBe(1);
  });

  it('matches the pointwise minimum through a seeded mix of attacks, releases and pauses', () => {
    const { scheduler, clock, music, ambience } = rig();
    let seed = 0xac1dcafe;
    const rand = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const [stinger, voice, pm, pa] = [0.58, 0.82, 0.38, 0.25].map(owner) as ReturnType<
      typeof owner
    >[];
    let paused = false;
    const deltas = [0.001, 0.017, 0.034, 0.035, 0.05, 0.11, 0.22, 0.31, 0.44, 0.51, 0.79, 1];
    for (let i = 0; i < 600; i++) {
      const now = (clock.now += rand() ** 2 * 0.42);
      const action = rand();
      const length = 0.05 + 0.45 * rand();
      const before = [music.sample(now), ambience.sample(now)];
      if (action < 0.35) {
        scheduler.stinger(length);
        stinger!.hit(now, length);
      } else if (action < 0.7) {
        scheduler.voice(length);
        voice!.hit(now, length);
      } else {
        paused = !paused;
        scheduler.setPaused(paused);
        pm!.toggle(now, paused);
        pa!.toggle(now, paused);
      }
      expect(music.sample(now)).toBeCloseTo(before[0]!, 8);
      expect(ambience.sample(now)).toBeCloseTo(before[1]!, 8);
      for (const delta of [...deltas, rand()]) {
        const t = now + delta;
        expect(music.sample(t), `m${i}`).toBeCloseTo(Math.min(stinger!.at(t), pm!.at(t)), 8);
        expect(ambience.sample(t), `a${i}`).toBeCloseTo(Math.min(voice!.at(t), pa!.at(t)), 8);
      }
    }
  });
});

// Reference: one attack and one release per owner. It never computes intersections.
function owner(floor: number) {
  let hold = -Infinity;
  let start = 0;
  let initial = 1;
  let releaseFrom = 1;
  const at = (t: number) =>
    t >= hold
      ? releaseFrom + (1 - releaseFrom) * Math.min(1, (t - hold) / 0.45)
      : initial + (floor - initial) * Math.min(1, (t - start) / 0.035);
  const hit = (t: number, d: number) => {
    if (t >= hold) {
      initial = at(t);
      start = t;
      releaseFrom = floor;
    }
    hold = Math.max(hold, t + d);
  };
  const toggle = (t: number, on: boolean) => {
    if (on) {
      initial = at(t);
      start = t;
      hold = Infinity;
    } else {
      releaseFrom = at(t);
      hold = t;
    }
  };
  return { at, hit, toggle };
}

it('does not latch a service stem across a non-service interval', () => {
  const { scheduler, pump, gains } = rig();
  scheduler.setHeat(80);
  scheduler.setState('service');
  scheduler.setHeat(75);
  scheduler.setState('title');
  pump(240 / 88);
  scheduler.setState('service');
  pump(240 / 88 + 240 / 74);
  expect(gains.at(-1)).toMatchObject({ id: 'lead', gain: 0 });
  expect(scheduler.snapshot().heatTier).toBe(2);
});

it('preserves service heat hysteresis between audio boundary and next JS pump', () => {
  const bands = [
    ['percussion', 25, 24, 20, 1],
    ['arpeggio', 55, 54, 50, 2],
    ['lead', 80, 75, 74, 3],
  ] as const;
  for (const [stem, enter, hold, exit, tier] of bands) {
    const { scheduler, pump, clock, gains } = rig();
    scheduler.setHeat(enter);
    scheduler.setState('title');
    scheduler.setState('service');
    const boundary = 240 / 74;
    pump(boundary - 0.2);
    gains.length = 0;
    clock.now = boundary + 0.05;
    scheduler.setHeat(hold);
    expect(scheduler.snapshot().heatTier, stem).toBe(tier);
    expect(gains).toHaveLength(0);
    scheduler.setHeat(exit);
    expect(scheduler.snapshot().heatTier, stem).toBe(tier - 1);
    expect(gains).toEqual([
      { id: stem, gain: 0, atSeconds: boundary + 0.05, smoothingSeconds: 0.35 },
    ]);
    scheduler.dispose();
  }
});

it('schedules twin-source ambience overlaps, crossfades A->B and clears timers on null', () => {
  const { scheduler, amb, fadeOut, pump, clock, jobs } = rig();
  scheduler.setAmbience({ id: '', loopSeconds: 2.5 });
  scheduler.setAmbience({ id: 'a', loopSeconds: 0 });
  expect(amb).toHaveLength(0);
  const sp = (id: string, loopSeconds = 3) => ({ id, loopSeconds, overlapSeconds: 0.5 });
  const row = (c: AmbienceCycle) => [c.id, c.slot, c.atSeconds, c.durationSeconds, c.fadeInSeconds];
  scheduler.setAmbience(sp('a', 2.5));
  expect(row(amb[0]!)).toEqual(['a', 0, 0, 2.5, 0]);
  expect(amb[0]).toMatchObject({ fadeOutAtSeconds: 2, fadeOutSeconds: 0.5 });
  pump(1.7);
  expect(row(amb[1]!)).toEqual(['a', 1, 2, 2.5, 0.5]);
  expect(amb[1]).toMatchObject({ fadeOutAtSeconds: 4, fadeOutSeconds: 0.5 });
  clock.now = 2.6;
  scheduler.setAmbience(sp('b'));
  expect(fadeOut).toHaveBeenCalledWith(2.6, 0.5);
  expect(amb[2]).toMatchObject({ id: 'b', slot: 0, atSeconds: 2.6, fadeInSeconds: 0.5 });
  scheduler.setAmbience(null);
  expect(fadeOut).toHaveBeenCalledWith(2.6, 0.5);
  expect(jobs.size).toBe(0);
  clock.now = 2.8;
  scheduler.setAmbience(sp('c'));
  expect(fadeOut).toHaveBeenLastCalledWith(2.8, 0.5);
  expect(amb[3]).toMatchObject({ id: 'c', slot: 1, atSeconds: 2.8, fadeInSeconds: 0.5 });
  scheduler.setAmbience(null);
  clock.now = 3.5;
  scheduler.setAmbience(sp('d'));
  expect(amb[4]).toMatchObject({ id: 'd', slot: 0, atSeconds: 3.5, fadeInSeconds: 0 });
  scheduler.setAmbience(null);
  clock.now = 2.0; // backwards while musicActive=false must not match old fade window
  scheduler.setAmbience(sp('f'));
  expect(amb[5]).toMatchObject({ id: 'f', slot: 0, atSeconds: 2, fadeInSeconds: 0 });
  scheduler.setAmbience(null);
  scheduler.setState('title');
  pump(0);
  scheduler.setAmbience(sp('e'));
  expect(amb[6]).toMatchObject({ id: 'e', slot: 0, atSeconds: 0, fadeInSeconds: 0 });
});

it('does not backdate a future meow on pause and cancels a queued future duck cleanly', () => {
  const { scheduler, ambience, clock } = rig();
  scheduler.voice(0.3, 0);
  const cancel = scheduler.voice(0.3, 1.2);
  clock.now = 0.51;
  scheduler.setPaused(true);
  clock.now = 0.71;
  scheduler.setPaused(false);
  expect(ambience.sample(1.19)).toBeCloseTo(1, 8);
  expect(ambience.sample(1.2175)).toBeCloseTo(0.91, 8);
  expect(ambience.sample(1.5)).toBeCloseTo(0.82, 8);
  clock.now = 0.8;
  cancel();
  expect(ambience.sample(1.3)).toBeCloseTo(1, 8);
  const cancelLate = scheduler.voice(0.3, 2.0);
  clock.now = 2.05;
  cancelLate();
  expect(ambience.sample(2.1)).toBeCloseTo(0.82, 8);
});
