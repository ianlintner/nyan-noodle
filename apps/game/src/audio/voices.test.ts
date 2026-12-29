import { describe, expect, it, vi } from 'vitest';
import type { SfxName } from './synth';
import { createVoiceController, type Priority, type VoiceRequest } from './voices';

function rig() {
  const clock = { ms: 0 };
  const pool = createVoiceController(() => clock.ms);
  function request(cue: SfxName, priority: Priority = 0, durationMs = 60000) {
    const stop = vi.fn();
    const token = pool.admit({
      cue,
      priority,
      category: cue === 'meow' ? 'voice' : 'sfx',
      durationMs,
      stop,
    });
    return { token, stop };
  }
  return { pool, clock, request };
}

describe('cue admission', () => {
  it.each([
    ['coins', 120],
    ['meow', 1200],
    ['click', 35],
    ['servePerfect', 35],
  ] as const)('accepts %s at zero and exactly %i ms, not one ms before', (cue, ms) => {
    const { clock, request, pool } = rig();
    const first = request(cue);
    expect(first.token).not.toBeNull();
    pool.ended(first.token!);
    clock.ms = ms - 1;
    expect(request(cue).token).toBeNull();
    clock.ms = ms;
    expect(request(cue).token).not.toBeNull();
    expect(first.stop).not.toHaveBeenCalled();
  });

  it.each([
    ['meow', 2, 1200],
    ['coins', 3, 120],
    ['topping', 3, 35],
  ] as const)(
    'enforces %s cap %i without stealing an equal priority or charging a refusal',
    (cue, cap, step) => {
      const { clock, request, pool } = rig();
      const accepted = Array.from({ length: cap }, () => {
        const r = request(cue, 1);
        clock.ms += step;
        return r;
      });
      expect(pool.snapshot().activeVoices).toBe(cap);
      expect(request(cue, 1).token).toBeNull();
      expect(accepted.every((r) => !r.stop.mock.calls.length)).toBe(true);
      pool.ended(accepted[0]!.token!);
      expect(request(cue, 1).token).not.toBeNull();
    },
  );

  it('steals only the oldest eligible handle across total and per-cue limits', () => {
    const { request, clock, pool } = rig();
    const outside = request('ticket', 3);
    const equal = request('coins', 1);
    clock.ms = 120;
    const oldest = request('coins', 2);
    clock.ms = 240;
    const newest = request('coins', 3);
    for (let i = 0; i < 8; i++) {
      clock.ms += 35;
      request('boil');
    }
    expect(pool.snapshot().activeVoices).toBe(12);
    expect(request('coins', 1).token).not.toBeNull();
    expect(oldest.stop).toHaveBeenCalledOnce();
    for (const r of [outside, equal, newest]) expect(r.stop).not.toHaveBeenCalled();
    pool.ended(oldest.token!);
    pool.ended(oldest.token!);
    expect(pool.snapshot().activeVoices).toBe(12);
    pool.stopAll();
    pool.stopAll();
    expect(oldest.stop).toHaveBeenCalledOnce();
    expect(pool.snapshot().activeVoices).toBe(0);
  });

  it('does not steal outside a full category; P2 and P3 cannot steal at all', () => {
    const { request, clock, pool } = rig();
    const lower = request('ticket', 3);
    request('meow');
    clock.ms = 1200;
    request('meow');
    clock.ms = 2400;
    for (let i = 0; i < 9; i++) {
      clock.ms += 35;
      request('click');
    }
    expect(pool.snapshot().voiceCounts).toEqual({ voice: 2, sfx: 10 });
    expect(request('meow', 0).token).toBeNull();
    expect(request('coins', 2).token).toBeNull();
    expect(request('coins', 3).token).toBeNull();
    expect(lower.stop).not.toHaveBeenCalled();
    expect(request('coins', 1).token).not.toBeNull();
    expect(lower.stop).toHaveBeenCalledOnce();
  });

  it('orders simultaneous candidates by admission, not weakest priority', () => {
    const { request, clock } = rig();
    const earlier = request('coins', 1);
    const later = request('ticket', 3);
    for (let i = 0; i < 10; i++) {
      clock.ms += 35;
      request('click');
    }
    request('sizzle', 0);
    expect(earlier.stop).toHaveBeenCalledOnce();
    expect(later.stop).not.toHaveBeenCalled();
  });

  it('does not book an end that arrives during preparation or activation', () => {
    for (const early of [true, false]) {
      const { pool, request } = rig();
      const result = pool.admit({
        cue: 'coins',
        priority: 1,
        category: 'sfx',
        start(token) {
          if (early) pool.ended(token);
          return { endMs: 200, stop: vi.fn(), activate: () => pool.ended(token) };
        },
      });
      expect(result).toBeNull();
      expect(pool.snapshot().activeVoices).toBe(0);
      expect(request('coins').token).not.toBeNull();
    }
  });

  it.each([
    null,
    () => ({ endMs: 2000 }),
    () => {
      throw new Error('device');
    },
  ])('rejects a broken scheduled start %s without stealing or charging', (start) => {
    const { pool, clock, request } = rig();
    const victim = request('meow', 2);
    for (let i = 0; i < 11; i++) {
      clock.ms += 35;
      request('click');
    }
    const input = { cue: 'coins', priority: 1, category: 'sfx', start };
    expect(pool.admit(input as unknown as Parameters<typeof pool.admit>[0])).toBeNull();
    expect(victim.stop).not.toHaveBeenCalled();
    expect(request('coins', 1).token).not.toBeNull();
    expect(victim.stop).toHaveBeenCalledOnce();
  });

  it('rejects malformed requests and overflow without a token or cooldown', () => {
    const { clock, pool, request } = rig();
    const stop = vi.fn();
    const good: VoiceRequest = {
      cue: 'coins',
      priority: 1,
      category: 'sfx',
      durationMs: 200,
      stop,
    };
    const invalid = [
      { category: 'voice' },
      { category: 'other' },
      { cue: 'toString' },
      { priority: -1 },
      { priority: 4 },
      { priority: 0.5 },
      { stop: null },
      ...[0, -1, NaN, Infinity, -Infinity].map((durationMs) => ({ durationMs })),
    ];
    for (const change of invalid)
      expect(pool.admit({ ...good, ...change } as VoiceRequest)).toBeNull();
    expect(request('coins').token).not.toBeNull();
    clock.ms = Number.MAX_VALUE;
    expect(request('ticket', 0, Number.MAX_VALUE).token).toBeNull();
    expect(stop).not.toHaveBeenCalled();
  });

  it('rejects bad clocks, keeps time and cooldowns, and recovers at the high-water mark', () => {
    const { request, clock, pool } = rig();
    clock.ms = 100;
    const first = request('coins', 1, 120);
    clock.ms = 219;
    expect(request('coins').token).toBeNull();
    for (const bad of [NaN, Infinity, -Infinity, -1, 218]) {
      clock.ms = bad;
      expect(request('click').token).toBeNull();
      expect(pool.snapshot().activeVoices).toBe(1);
      expect(first.stop).not.toHaveBeenCalled();
    }
    clock.ms = 219;
    expect(request('click').token).not.toBeNull();
    clock.ms = 220;
    expect(request('coins').token).not.toBeNull();
    expect(first.stop).toHaveBeenCalledOnce();
    pool.ended(first.token!);
    expect(pool.snapshot().activeVoices).toBe(2);
  });

  it('cannot acquire a new place from inside a stop during teardown', () => {
    const { request, pool } = rig();
    const current = request('coins');
    let reentrant: symbol | null = null;
    current.stop.mockImplementation(() => {
      reentrant = request('ticket').token;
    });
    pool.stopAll();
    expect(reentrant).toBeNull();
    expect(current.stop).toHaveBeenCalledOnce();
    expect(pool.snapshot().activeVoices).toBe(0);
  });

  it('rejects duration overflow and malformed clocks without damaging a healthy request', () => {
    const { request, pool, clock } = rig();
    const before = request('click');
    clock.ms = Number.MAX_VALUE;
    expect(request('coins', 1, Number.MAX_VALUE).token).toBeNull();
    clock.ms = 1;
    expect(request('coins', 1).token).not.toBeNull();
    expect(before.stop).not.toHaveBeenCalled();
    expect(pool.snapshot().activeVoices).toBe(2);
  });

  it('releases once on expiry, reentrant ends and throwing stops; snapshots are copies', () => {
    const { pool, clock, request } = rig();
    const first = request('click', 1, 35);
    first.stop.mockImplementation(() => {
      pool.ended(first.token!);
      throw new Error('already stopped');
    });
    const second = request('meow', 2);
    const before = pool.snapshot();
    before.voiceCounts.sfx = 99;
    expect(pool.snapshot().voiceCounts.sfx).toBe(1);
    clock.ms = 35;
    expect(pool.snapshot().activeVoices).toBe(1);
    pool.stopAll();
    expect(first.stop).toHaveBeenCalledOnce();
    expect(second.stop).toHaveBeenCalledOnce();
    expect(pool.snapshot().activeVoices).toBe(0);
  });
});

// Independent array model: try each possible removal and recount the complete result.
interface ModelCue {
  id: number;
  cue: SfxName;
  priority: Priority;
  until: number;
}
function fits(input: ModelCue[]) {
  const count = (name: SfxName) => input.filter((e) => e.cue === name).length;
  return input.length <= 12 && count('meow') <= 2 && count('coins') <= 3 && count('topping') <= 3;
}

it('matches a fixed-seed model through bursts, expiry, ends, stealing and teardown', () => {
  let seed = 0x5312cafe;
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  const cues: SfxName[] = [
    'click',
    'ticket',
    'coins',
    'topping',
    'meow',
    'boil',
    'sizzle',
    'serveFail',
    'serveOk',
    'servePerfect',
  ];
  const pool = createVoiceController(() => ms);
  const tokens = new Map<number, symbol>();
  let live: ModelCue[] = [];
  const recent = new Map<SfxName, number>();
  let ms = 0,
    stolen = 0,
    refused = 0;
  const stopped: number[] = [];
  for (let id = 0; id < 4000; id++) {
    ms += pick(41);
    const expected = live.filter((e) => e.until <= ms).map((e) => e.id);
    live = live.filter((e) => e.until > ms);
    pool.snapshot();
    if (pick(100) === 0) {
      pool.stopAll();
      recent.clear();
      expected.push(...live.map((e) => e.id));
      live = [];
    } else if (live.length && pick(6) === 0) {
      const [done] = live.splice(pick(live.length), 1);
      const token = tokens.get(done!.id)!;
      pool.ended(token);
      pool.ended(token);
    } else {
      const cue = cues[pick(cues.length)]!;
      const priority = pick(4) as Priority;
      const durationMs = 1 + pick(2500);
      const next = { id, cue, priority, until: ms + durationMs };
      const gap = cue === 'coins' ? 120 : cue === 'meow' ? 1200 : 35;
      let ok = ms - (recent.get(cue) ?? -Infinity) >= gap;
      if (ok && !fits([...live, next])) {
        const victim = live.find(
          (e) =>
            priority < 2 && e.priority > priority && fits([...live.filter((x) => x !== e), next]),
        );
        ok = !!victim;
        if (victim) {
          live.splice(live.indexOf(victim), 1);
          expected.push(victim.id);
          stolen++;
        }
      }
      const token = pool.admit({
        cue,
        priority,
        category: cue === 'meow' ? 'voice' : 'sfx',
        durationMs,
        stop: () => stopped.push(id),
      });
      expect(token !== null, `request ${id}`).toBe(ok);
      if (ok) {
        recent.set(cue, ms);
        live.push(next);
        tokens.set(id, token!);
      } else refused++;
    }
    expect(stopped.splice(0), `stops ${id}`).toEqual(expected);
    const voice = live.filter((e) => e.cue === 'meow').length;
    expect(pool.snapshot()).toEqual({
      activeVoices: live.length,
      voiceCounts: { voice, sfx: live.length - voice },
    });
    expect(fits(live)).toBe(true);
  }
  expect(stolen).toBeGreaterThan(100);
  expect(refused).toBeGreaterThan(100);
  pool.stopAll();
  for (const token of tokens.values()) pool.ended(token);
  expect(stopped).toEqual(live.map((e) => e.id));
  expect(pool.snapshot().activeVoices).toBe(0);
});

describe('fast-forward throttle and stall gate', () => {
  function throttleRig(fastForward = () => false, stalled = () => false) {
    const clock = { ms: 0 };
    const pool = createVoiceController(() => clock.ms, undefined, fastForward, stalled);
    function request(cue: SfxName) {
      const stop = vi.fn();
      const token = pool.admit({
        cue,
        priority: cue === 'meow' ? 2 : 1,
        category: cue === 'meow' ? 'voice' : 'sfx',
        durationMs: 60000,
        stop,
      });
      return { token, stop };
    }
    return { pool, clock, request };
  }

  it('widens meow to 2000 ms only while fast-forward is set', () => {
    let ff = false;
    const { clock, request } = throttleRig(() => ff);
    expect(request('meow').token).not.toBeNull();
    ff = true;
    clock.ms = 1500;
    expect(request('meow').token).toBeNull();
    clock.ms = 2000;
    expect(request('meow').token).not.toBeNull();
    ff = false;
    clock.ms = 3200;
    expect(request('meow').token).toBeNull(); // equal-priority voice cap
  });

  it('rejects every cue while stalled, then resumes admission', () => {
    let isStalled = false;
    const { clock, request } = throttleRig(
      () => false,
      () => isStalled,
    );
    expect(request('coins').token).not.toBeNull();
    isStalled = true;
    clock.ms = 60000;
    expect(request('coins').token).toBeNull();
    expect(request('click').token).toBeNull();
    isStalled = false;
    expect(request('coins').token).not.toBeNull();
  });
});
