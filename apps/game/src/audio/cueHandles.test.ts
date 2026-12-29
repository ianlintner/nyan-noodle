import { describe, expect, it, vi } from 'vitest';
import { createCueHandles } from './cueHandles';
import { cuePolicy } from './voices';
import type { PreparedCue, SfxName } from './synth';

function rig() {
  const clock = { ms: 0, audio: 5 };
  const cues = createCueHandles(
    () => clock.ms,
    () => clock.audio,
  );
  cues.setLive(true);
  function build(endTime = clock.audio + 10) {
    let end!: () => void;
    const ended = new Promise<void>((resolve) => {
      end = resolve;
    });
    const stop = vi.fn(() => end());
    const handle: PreparedCue = { stop, ended, endTime, activate: vi.fn() };
    const start = vi.fn(() => handle);
    return { start, stop, end };
  }
  return { clock, cues, build };
}

describe('whole-cue ownership', () => {
  it('discards a classic build interrupted even by a same-route teardown', () => {
    const { cues, build } = rig();
    cues.setLive(false);
    const late = build();
    expect(
      cues.play('coins', () => {
        cues.stopAll();
        return late.start();
      }),
    ).toBe(false);
    expect(late.stop).toHaveBeenCalledOnce();
    expect(cues.snapshot().activeCues).toBe(0);
  });

  it('drains every classic cue despite a throwing stop or attempted restart', () => {
    const { cues, build } = rig();
    cues.setLive(false);
    const first = build(),
      second = build(),
      extra = build();
    first.stop.mockImplementation(() => {
      cues.play('coins', extra.start);
      throw new Error('source already ended');
    });
    cues.play('coins', first.start);
    cues.play('coins', second.start);
    cues.stopAll();
    expect(second.stop).toHaveBeenCalledOnce();
    expect(extra.start).not.toHaveBeenCalled();
    expect(cues.snapshot().activeCues).toBe(0);
  });

  it('releases classic ownership before a reentrant expiry callback', () => {
    const { cues, clock, build } = rig();
    cues.setLive(false);
    const first = build(6);
    first.stop.mockImplementationOnce(() => {
      cues.play('click', build().start);
    });
    cues.play('coins', first.start);
    clock.audio = 7;
    cues.play('ticket', build().start);
    expect(first.stop).toHaveBeenCalledOnce();
    cues.stopAll();
  });

  it.each([false, true])(
    'consumes a rejected end and forgets its owner (live=%s)',
    async (live) => {
      const { cues, build } = rig();
      cues.setLive(live);
      const failed = build();
      expect(
        cues.play('click', () => ({ ...failed.start(), ended: Promise.reject(new Error('end')) })),
      ).toBe(true);
      await Promise.resolve();
      expect(cues.snapshot().activeCues).toBe(0);
      cues.stopAll();
      expect(failed.stop).toHaveBeenCalledOnce();
    },
  );

  it('uses the contract defaults for every synth cue', () => {
    const priorities: Record<SfxName, number> = {
      click: 0,
      boil: 0,
      sizzle: 0,
      topping: 0,
      servePerfect: 0,
      serveOk: 0,
      serveFail: 0,
      ticket: 1,
      coins: 1,
      meow: 2,
    };
    for (const cue of Object.keys(priorities) as SfxName[]) {
      const { cues, build } = rig();
      const { start } = build();
      expect(cuePolicy(cue)).toEqual({
        cue,
        priority: priorities[cue],
        category: cue === 'meow' ? 'voice' : 'sfx',
      });
      expect(cues.play(cue, start)).toBe(true);
      expect(start).toHaveBeenCalledWith(cue === 'meow' ? 'voice' : 'sfx', 5);
    }
  });

  it('releases a finished voice once, without resetting its rate limit or stopping it again', async () => {
    const { clock, cues, build } = rig();
    const first = build();
    cues.play('meow', first.start);
    first.end();
    first.end();
    await Promise.resolve();
    expect(cues.snapshot().activeVoices).toBe(0);
    const next = build();
    clock.ms = 1199;
    expect(cues.play('meow', next.start)).toBe(false);
    expect(next.start).not.toHaveBeenCalled();
    clock.ms = 1200;
    expect(cues.play('meow', next.start)).toBe(true);
    cues.stopAll();
    cues.stopAll();
    expect(first.stop).not.toHaveBeenCalled();
    expect(next.stop).toHaveBeenCalledOnce();
    expect(cues.snapshot().activeVoices).toBe(0);
  });

  it('ignores stale ends after a runtime switch, without clearing a current cooldown', async () => {
    const { cues, build } = rig();
    const old = build();
    cues.play('coins', old.start);
    cues.setLive(true);
    expect(cues.play('coins', build().start)).toBe(false);
    cues.setLive(false);
    cues.setLive(false);
    expect(old.stop).toHaveBeenCalledOnce();
    const classic = build();
    cues.play('coins', classic.start);
    cues.setLive(true);
    expect(classic.stop).toHaveBeenCalledOnce();
    const current = build();
    expect(cues.play('coins', current.start)).toBe(true);
    old.end();
    await Promise.resolve();
    expect(cues.snapshot().activeVoices).toBe(1);
    expect(cues.play('coins', build().start)).toBe(false);
    cues.stopAll();
    expect(current.stop).toHaveBeenCalledOnce();
  });

  it('preserves the would-be victim and cooldown on a failed start at capacity', () => {
    const { cues, clock, build } = rig();
    const victim = build();
    cues.play('coins', victim.start);
    for (let i = 0; i < 11; i++) {
      clock.ms += 35;
      cues.play('click', build().start);
    }
    const broken = build(NaN);
    expect(cues.play('servePerfect', broken.start)).toBe(false);
    expect(broken.stop).toHaveBeenCalledOnce();
    expect(
      cues.play('servePerfect', () => {
        throw new Error('failed to start');
      }),
    ).toBe(false);
    expect(cues.snapshot().activeVoices).toBe(12);
    expect(victim.stop).not.toHaveBeenCalled();
    expect(cues.play('servePerfect', build().start)).toBe(true);
    expect(victim.stop).toHaveBeenCalledOnce();
    expect(cues.snapshot().activeVoices).toBe(12);
  });

  it('does not leave a late handle running if its own start tears down the runtime', () => {
    const { cues, build } = rig();
    const interrupted = build();
    const result = cues.play('coins', () => {
      cues.setLive(false);
      return interrupted.start();
    });
    expect(result).toBe(false);
    expect(interrupted.stop).toHaveBeenCalledOnce();
    expect(cues.snapshot().activeCues).toBe(0);
    cues.setLive(true);
    expect(cues.play('coins', build().start)).toBe(true);
  });

  it('keeps peak playback at twelve even as a replacement starts', () => {
    const { cues, clock, build } = rig();
    let playing = 0,
      peak = 0;
    function source() {
      const next = build();
      return {
        ...next.start(),
        stop: () => {
          playing--;
          next.stop();
        },
        activate: () => {
          peak = Math.max(peak, ++playing);
        },
      };
    }
    cues.play('meow', source);
    for (let i = 0; i < 11; i++) {
      clock.ms += 35;
      cues.play('click', source);
    }
    expect(cues.play('sizzle', source)).toBe(true);
    expect(playing).toBe(12);
    expect(peak).toBe(12);
    cues.stopAll();
    expect(playing).toBe(0);
  });

  it.each([false, true])(
    'cleans up a failed activation once without a cooldown (live=%s)',
    (live) => {
      const { cues, build } = rig();
      cues.setLive(live);
      const bad = build();
      expect(
        cues.play('coins', () => ({
          ...bad.start(),
          activate: () => {
            throw new Error('busy');
          },
        })),
      ).toBe(false);
      expect(bad.stop).toHaveBeenCalledOnce();
      expect(cues.snapshot().activeCues).toBe(0);
      expect(cues.play('coins', build().start)).toBe(true);
    },
  );

  it('does not lose a still-scheduled cue to a frozen, invalid or reversed playback clock', () => {
    const { cues, clock, build } = rig();
    const old = build(5.5);
    cues.play('coins', old.start);
    clock.ms += 60000;
    const next = build();
    for (clock.audio of [NaN, Infinity, 4.99]) {
      expect(cues.play('click', next.start)).toBe(false);
      expect(cues.snapshot().activeVoices).toBe(1);
    }
    expect(next.start).not.toHaveBeenCalled();
    clock.audio = 5;
    expect(cues.play('coins', next.start)).toBe(true);
    expect(cues.snapshot().activeVoices).toBe(2);
    clock.audio = 5.5;
    expect(cues.snapshot().activeVoices).toBe(1);
    expect(old.stop).toHaveBeenCalledOnce();
    expect(next.stop).not.toHaveBeenCalled();
  });

  it('threads fast-forward and stall gates into the live controller', () => {
    const clock = { ms: 0, audio: 5 };
    let ff = false;
    let isStalled = false;
    const cues = createCueHandles(
      () => clock.ms,
      () => clock.audio,
      () => ff,
      () => isStalled,
    );
    cues.setLive(true);
    function localBuild(endTime = clock.audio + 10) {
      let end!: () => void;
      const ended = new Promise<void>((resolve) => {
        end = resolve;
      });
      const stop = vi.fn(() => end());
      const handle: PreparedCue = { stop, ended, endTime, activate: vi.fn() };
      const start = vi.fn(() => handle);
      return { start, stop, end };
    }
    const first = localBuild();
    expect(cues.play('meow', first.start)).toBe(true);
    ff = true;
    clock.ms = 1500;
    const blocked = localBuild();
    expect(cues.play('meow', blocked.start)).toBe(false);
    expect(blocked.start).not.toHaveBeenCalled();
    clock.ms = 2000;
    const second = localBuild();
    expect(cues.play('meow', second.start)).toBe(true);
    isStalled = true;
    clock.ms = 10000;
    const stalledBuild = localBuild();
    expect(cues.play('click', stalledBuild.start)).toBe(false);
    expect(stalledBuild.start).not.toHaveBeenCalled();
  });
});
