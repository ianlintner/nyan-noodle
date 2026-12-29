import { describe, expect, it, vi } from 'vitest';
import type { AudioContextLike, GainLike, OscillatorLike, SfxName } from './synth';
import { createCueHandles } from './cueHandles';
import { playSfx, prepareSfx, shapeEnvelope } from './synth';

interface Call {
  readonly method: 'setValueAtTime' | 'linearRampToValueAtTime';
  readonly value: number;
  readonly when: number;
}

function recordingParam(): { param: GainLike['gain']; calls: Call[] } {
  const calls: Call[] = [];
  const param: GainLike['gain'] = {
    value: 1,
    setValueAtTime(value: number, when: number): void {
      calls.push({ method: 'setValueAtTime', value, when });
    },
    linearRampToValueAtTime(value: number, when: number): void {
      calls.push({ method: 'linearRampToValueAtTime', value, when });
    },
  };
  return { param, calls };
}

describe('shapeEnvelope', () => {
  it('ramps a full-length note with the standard attack and release', () => {
    const { param, calls } = recordingParam();
    shapeEnvelope(param, 0.1, 1, 1.55);
    expect(calls).toHaveLength(4);
    expect(calls[0]!.method).toBe('setValueAtTime');
    expect(calls[0]!.value).toBeCloseTo(0.0001);
    expect(calls[0]!.when).toBeCloseTo(1);
    expect(calls[1]!.method).toBe('linearRampToValueAtTime');
    expect(calls[1]!.value).toBeCloseTo(0.1);
    expect(calls[1]!.when).toBeCloseTo(1.006);
    expect(calls[2]!.method).toBe('setValueAtTime');
    expect(calls[2]!.value).toBeCloseTo(0.1);
    expect(calls[2]!.when).toBeCloseTo(1.51);
    expect(calls[3]!.method).toBe('linearRampToValueAtTime');
    expect(calls[3]!.value).toBeCloseTo(0.0001);
    expect(calls[3]!.when).toBeCloseTo(1.55);
  });

  it('shortens attack and release on a short note without crossing times', () => {
    const { param, calls } = recordingParam();
    shapeEnvelope(param, 0.08, 0, 0.035);
    expect(calls).toHaveLength(4);
    expect(calls[0]!.method).toBe('setValueAtTime');
    expect(calls[0]!.value).toBeCloseTo(0.0001);
    expect(calls[0]!.when).toBeCloseTo(0);
    expect(calls[1]!.method).toBe('linearRampToValueAtTime');
    expect(calls[1]!.value).toBeCloseTo(0.08);
    expect(calls[1]!.when).toBeCloseTo(0.006);
    expect(calls[2]!.method).toBe('setValueAtTime');
    expect(calls[2]!.value).toBeCloseTo(0.08);
    expect(calls[2]!.when).toBeCloseTo(0.0175);
    expect(calls[3]!.method).toBe('linearRampToValueAtTime');
    expect(calls[3]!.value).toBeCloseTo(0.0001);
    expect(calls[3]!.when).toBeCloseTo(0.035);
  });
});
function cueContext() {
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const gain = () => ({ ...node(), gain: recordingParam().param });
  const oscillator = () =>
    ({
      ...node(),
      type: 'sine' as OscillatorType,
      frequency: recordingParam().param,
      start: vi.fn(),
      stop: vi.fn(),
      onended: null as (() => void) | null,
    }) satisfies OscillatorLike & { onended: (() => void) | null };
  const gains: ReturnType<typeof gain>[] = [];
  const notes: ReturnType<typeof oscillator>[] = [];
  const ctx = {
    currentTime: 10,
    sampleRate: 44100,
    destination: node(),
    resume: async () => undefined,
    createBuffer: () => {
      throw new Error('unexpected buffer');
    },
    createBufferSource: () => {
      throw new Error('unexpected buffer source');
    },
    createGain() {
      const g = gain();
      gains.push(g);
      return g;
    },
    createOscillator() {
      const o = oscillator();
      notes.push(o);
      return o;
    },
  } satisfies AudioContextLike;
  return { ctx, bus: gain(), notes, gains };
}

describe('playSfx cue ownership', () => {
  it('ends once after the last oscillator and releases each note as it ends', async () => {
    const { ctx, bus, notes, gains } = cueContext();
    const cue = playSfx(ctx, bus, 'servePerfect');
    expect(notes).toHaveLength(3);
    expect(cue.endTime).toBeCloseTo(10.39);
    const done = vi.fn();
    void cue.ended.then(done);
    notes[0]!.onended!();
    notes[1]!.onended!();
    expect(gains[0]!.disconnect).toHaveBeenCalledOnce();
    expect(gains[2]!.disconnect).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    notes[2]!.onended!();
    await cue.ended;
    cue.stop();
    expect(done).toHaveBeenCalledOnce();
    for (const part of [...notes, ...gains]) expect(part.disconnect).toHaveBeenCalledOnce();
    for (const note of notes) {
      expect(note.onended).toBeNull();
      expect(note.stop).toHaveBeenCalledOnce();
    }
    expect(bus.disconnect).not.toHaveBeenCalled();
  });

  it('can steal a whole cue, including delayed notes, even without end events', async () => {
    const { ctx, bus, notes, gains } = cueContext();
    const cue = playSfx(ctx, bus, 'coins');
    ctx.currentTime += 0.02;
    expect(notes[1]!.start).toHaveBeenCalledWith(10.06);
    const stop = cue.stop;
    stop();
    stop();
    await cue.ended;
    for (const note of notes) {
      expect(note.stop).toHaveBeenCalledTimes(2);
      expect(note.stop).toHaveBeenLastCalledWith(ctx.currentTime);
    }
    for (const part of [...notes, ...gains]) expect(part.disconnect).toHaveBeenCalledOnce();
  });

  it('spaces first notes on a frozen audio clock even when wall time has moved on', () => {
    const names: SfxName[] = [
      'meow',
      'coins',
      'ticket',
      'topping',
      'click',
      'boil',
      'sizzle',
      'serveOk',
      'servePerfect',
      'serveFail',
    ];
    for (const cue of names) {
      const { ctx, bus, notes } = cueContext();
      let ms = 0;
      const cues = createCueHandles(
        () => ms,
        () => ctx.currentTime,
      );
      cues.setLive(true);
      const play = () => cues.play(cue, (_category, at) => prepareSfx(ctx, bus, cue, at));
      expect(play()).toBe(true);
      const n = notes.length;
      ms = cue === 'meow' ? 1200 : cue === 'coins' ? 120 : 35;
      expect(play()).toBe(true);
      expect(notes[n]!.start.mock.calls[0]![0], cue).toBeCloseTo(10 + ms / 1000, 8);
      cues.stopAll();
      expect(play()).toBe(true);
      expect(notes[2 * n]!.start.mock.calls[0]![0]).toBe(10);
    }
  });

  it('steals the two-note ticket, not one note or the older P0 click', async () => {
    const { ctx, bus, notes, gains } = cueContext();
    let ms = 0;
    const cues = createCueHandles(
      () => ms,
      () => ctx.currentTime,
    );
    cues.setLive(true);
    const play = (name: SfxName) => cues.play(name, (_, at) => prepareSfx(ctx, bus, name, at));
    play('click');
    play('ticket');
    const ticket = notes.slice(1);
    const envelopes = gains.slice(1);
    expect(ticket[1]!.start).toHaveBeenCalledWith(10.08);
    for (let i = 0; i < 10; i++) {
      ms += 35;
      play('click');
    }
    expect(play('servePerfect')).toBe(true);
    // Not even briefly 13 playing handles: retire BOTH notes before the first new start.
    const firstStart = notes.at(-3)!.start.mock.invocationCallOrder[0]!;
    for (const note of ticket)
      expect(note.disconnect.mock.invocationCallOrder[0]).toBeLessThan(firstStart);
    for (const note of ticket) expect(note.stop).toHaveBeenLastCalledWith(10);
    for (const node of [...ticket, ...envelopes]) expect(node.disconnect).toHaveBeenCalledOnce();
    expect(notes[0]!.disconnect).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(cues.snapshot().activeCues).toBe(12);
    expect(play('boil')).toBe(false);
    expect(notes).toHaveLength(16);
    cues.stopAll();
    for (const part of [...notes, ...gains]) expect(part.disconnect).toHaveBeenCalledOnce();
  });

  it('prepares silently, starts once, and unwinds a failure partway through activation', async () => {
    const { ctx, bus, notes, gains } = cueContext();
    const next = prepareSfx(ctx, bus, 'coins');
    for (const note of notes) expect(note.start).not.toHaveBeenCalled();
    notes[1]!.start.mockImplementationOnce(() => {
      throw new Error('busy');
    });
    expect(next.activate).toThrow('busy');
    await next.ended;
    next.activate();
    for (const note of notes) expect(note.start).toHaveBeenCalledOnce();
    for (const part of [...notes, ...gains]) expect(part.disconnect).toHaveBeenCalledOnce();
  });

  it('rolls back failed synth construction without charging the next attempt', () => {
    const { ctx, bus, notes } = cueContext();
    const cues = createCueHandles(
      () => 0,
      () => ctx.currentTime,
    );
    cues.setLive(true);
    const make = ctx.createOscillator;
    vi.spyOn(ctx, 'createOscillator')
      .mockImplementationOnce(make)
      .mockImplementationOnce(() => {
        throw new Error('device busy');
      });
    const play = () => cues.play('coins', () => prepareSfx(ctx, bus, 'coins'));
    expect(play()).toBe(false);
    expect(cues.snapshot().activeCues).toBe(0);
    expect(notes[0]!.disconnect).toHaveBeenCalledOnce();
    expect(play()).toBe(true);
    expect(play()).toBe(false);
    expect(notes).toHaveLength(3);
  });

  it('rolls back a partially scheduled cue on failure', () => {
    const { ctx, bus, notes, gains } = cueContext();
    const original = ctx.createOscillator;
    vi.spyOn(ctx, 'createOscillator')
      .mockImplementationOnce(original)
      .mockImplementationOnce(() => {
        throw new Error('no oscillator');
      });
    expect(() => playSfx(ctx, bus, 'ticket')).toThrow('no oscillator');
    expect(notes[0]!.stop).toHaveBeenLastCalledWith(ctx.currentTime);
    expect(notes[0]!.disconnect).toHaveBeenCalledOnce();
    expect(gains[0]!.disconnect).toHaveBeenCalledOnce();
  });
});
