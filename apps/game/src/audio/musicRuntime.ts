import { MusicSynth, type AudioBufferLike, type AudioContextLike } from './synth';
import type { BufferSourceLike, GainLike, MusicMode, SfxName } from './synth';
import { createScheduler, LOOKAHEAD, MUSIC_OVERLAP } from './scheduler';
import type { AmbienceCycle, AmbienceSpec, Cycle, MusicState } from './scheduler';
import type { StemGain, StemId, TimerAdapter } from './scheduler';
import type { AudioBuses } from './buses';
import { disconnectNodes, setOnEnded } from './runtimeTypes';

export type AudioSlice = { buffer: AudioBufferLike; startSeconds: number; durationSeconds: number };
export type StemCycleContext = Pick<Cycle, 'state' | 'barIndex' | 'barSeconds' | 'atSeconds'>;
type StemKey = `music/${MusicState}/${StemId}`;
export type StemLookup = (id: StemKey, cycle: StemCycleContext) => AudioSlice | null;
export type AmbienceLookup = (id: string) => AudioSlice | null;
export const modeForState = (state: MusicState): MusicMode =>
  state === 'service' || state === 'lastCall' || state === 'festival' ? 'service' : 'prep';
const intervals: TimerAdapter = {
  every(ms, tick) {
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  },
};
type CancelParam = GainLike['gain'] & { cancelScheduledValues?(t: number): void };
type TargetParam = GainLike['gain'] & { setTargetAtTime?(g: number, t: number, k: number): void };
type SlicePlayer = BufferSourceLike & { start(t: number, offset: number, duration: number): void };
type Timing = readonly [at: number, off: number, dur: number, fadeIn: number];
const FADE_STEPS = 8,
  SLICE_EPS = 1e-6,
  HALF_PI = Math.PI / 2;

type Pt = readonly [t: number, v: number];
const sample = (pts: Pt[], t: number) => {
  let prev = pts[0];
  if (!prev || t <= prev[0]) return prev?.[1] ?? 1;
  for (const cur of pts) {
    if (cur[0] > t) return prev[1] + (cur[1] - prev[1]) * ((t - prev[0]) / (cur[0] - prev[0]));
    prev = cur;
  }
  return prev[1];
};
function fadeTo(g: GainLike, pts: Pt[], at: number, dur: number, to: number, from?: number) {
  const s = from ?? sample(pts, at);
  while (pts.length && pts.at(-1)![0] >= at) pts.pop();
  const prev = pts.at(-1),
    p = g.gain;
  if (from === undefined) (p as CancelParam).cancelScheduledValues?.(at);
  if (dur <= 0) {
    p.setValueAtTime(to, at);
    return void pts.push([at, to]);
  }
  if (from === undefined && prev && prev[0] < at && prev[1] !== s) p.linearRampToValueAtTime(s, at);
  else p.setValueAtTime(s, at);
  pts.push([at, s]);
  if (s === to) return;
  const up = to > s,
    base = up ? s : to,
    span = Math.abs(to - s),
    fn = up ? Math.sin : Math.cos;
  for (let i = 1; i <= FADE_STEPS; i++) {
    const u = i / FADE_STEPS,
      v = i === FADE_STEPS ? to : base + span * fn(u * HALF_PI);
    p.linearRampToValueAtTime(v, at + u * dur);
    pts.push([at + u * dur, v]);
  }
}
function resolveSlice(slice: AudioSlice | null, need: number, barIndex?: number) {
  if (!slice) return null;
  const { buffer, startSeconds: start, durationSeconds: span } = slice;
  const dur = buffer?.duration ?? NaN;
  if (![dur, start, span].every(Number.isFinite) || dur <= 0 || start < 0 || span <= 0) return null;
  const playable = Math.max(0, Math.min(span, dur - start));
  if (playable + SLICE_EPS < need) return null;
  if (barIndex === undefined) return { offset: start, duration: need, overhang: 0 };
  const bars = Math.max(1, Math.floor((playable + SLICE_EPS) / need));
  const offset = start + (((barIndex % bars) + bars) % bars) * need;
  const remaining = start + playable - offset;
  if (remaining + SLICE_EPS < need) return null;
  const overhang = Math.min(MUSIC_OVERLAP, Math.max(0, remaining - need));
  return { offset, duration: Math.min(remaining, need + overhang), overhang };
}
const stopSafe = (s: BufferSourceLike, t?: number) => {
  try {
    if (t === undefined) s.stop();
    else s.stop(t);
  } catch {
    /* Already ended or never started. */
  }
};
const releaseNodes = (s: BufferSourceLike, f: GainLike, stop: boolean) => {
  setOnEnded(s, null);
  if (stop) stopSafe(s);
  disconnectNodes([s, f]);
};
type Play = { c: AudioContextLike; out: GainLike; buf: AudioBufferLike; t: Timing };
function startSlice({ c, out, buf, t: [at, off, dur, fadeIn] }: Play, onEnd: () => void) {
  const fade = c.createGain();
  const source = c.createBufferSource();
  const curve: Pt[] = [];
  try {
    fade.connect(out);
    source.buffer = buf;
    source.connect(fade);
    fadeTo(fade, curve, at, fadeIn, 1, 0);
    setOnEnded(source, onEnd);
    (source as SlicePlayer).start(at, off, dur);
    return { source, fade, curve };
  } catch (err) {
    releaseNodes(source, fade, false);
    throw err;
  }
}
type Slice = { source: BufferSourceLike; fade: GainLike; curve: Pt[]; endAt: number };
type Layer = Slice & { id: StemId; cycle: Cycle };
type Track = { node: GainLike; first: number; target?: number };
function createLayers(ctx: AudioContextLike, output: GainLike, lookup: StemLookup) {
  const layers = new Set<Layer>();
  const tracks = new Map<StemId, Track>();
  let gen = 0;
  const dropIfIdle = (id: StemId) => {
    const track = tracks.get(id);
    if (!track || [...layers].some((l) => l.id === id)) return;
    tracks.delete(id);
    disconnectNodes([track.node]);
  };
  const release = (layer: Layer, stop = true) => {
    if (!layers.delete(layer)) return;
    releaseNodes(layer.source, layer.fade, stop);
    dropIfIdle(layer.id);
  };
  return {
    start(cycle: Cycle, fadeIn: number) {
      const owner = gen;
      let overhang = 0;
      for (const id of cycle.stemIds) {
        let layer: Layer | undefined;
        try {
          const slice = lookup(`music/${cycle.state}/${id}`, cycle);
          if (gen !== owner) return { ok: false, overhang: 0 };
          const res = resolveSlice(slice, cycle.barSeconds, cycle.barIndex);
          if (!res && id === 'base') return { ok: false, overhang: 0 };
          if (!res) continue;
          let track = tracks.get(id);
          if (!track) {
            track = { node: ctx.createGain(), first: cycle.atSeconds };
            tracks.set(id, track);
            track.node.connect(output);
          }
          const t: Timing = [cycle.atSeconds, res.offset, res.duration, fadeIn];
          const done = () => layer && release(layer, false);
          const n = startSlice({ c: ctx, out: track.node, buf: slice!.buffer, t }, done);
          layer = { id, cycle, ...n, endAt: cycle.atSeconds + res.duration };
          layers.add(layer);
          if (id === 'base') overhang = res.overhang;
        } catch {
          if (layer) release(layer);
          else dropIfIdle(id);
          if (id === 'base') return { ok: false, overhang: 0 };
        }
      }
      return { ok: true, overhang };
    },
    fadeOutCycle(cycle: Cycle, atSeconds: number, duration: number) {
      for (const l of layers) {
        if (l.cycle !== cycle) continue;
        const fade = Math.min(duration, Math.max(0, l.endAt - atSeconds));
        if (fade > 0) fadeTo(l.fade, l.curve, atSeconds, fade, 0);
        if (atSeconds + fade < l.endAt) stopSafe(l.source, (l.endAt = atSeconds + fade));
      }
    },
    adjust({ id, atSeconds, gain, smoothingSeconds }: StemGain) {
      const track = tracks.get(id);
      if (!track || track.target === gain || atSeconds < track.first) return;
      const p = track.node.gain as TargetParam;
      if (atSeconds === track.first) p.setValueAtTime(gain, atSeconds);
      else if (p.setTargetAtTime) p.setTargetAtTime(gain, atSeconds, smoothingSeconds);
      else p.linearRampToValueAtTime(gain, atSeconds + smoothingSeconds);
      track.target = gain;
    },
    sweep(now: number, keep?: Cycle | null) {
      for (const l of layers) if (l.cycle !== keep && l.endAt <= now) release(l);
    },
    prune() {
      gen++;
      for (const l of layers) release(l);
    },
  };
}
type AmbEntry = Slice & { c: AmbienceCycle };
function createAmbience(ctx: AudioContextLike, out: GainLike, lookup: AmbienceLookup) {
  const entries = new Set<AmbEntry>();
  let gen = 0;
  const release = (e: AmbEntry, stop = true) => {
    if (entries.delete(e)) releaseNodes(e.source, e.fade, stop);
  };
  return {
    start(c: AmbienceCycle) {
      const owner = gen;
      let entry: AmbEntry | undefined;
      try {
        const s = lookup(c.id);
        if (gen !== owner || !resolveSlice(s, c.durationSeconds)) return;
        const t: Timing = [c.atSeconds, s!.startSeconds, c.durationSeconds, c.fadeInSeconds];
        const end = () => entry && release(entry, false);
        const n = startSlice({ c: ctx, out, buf: s!.buffer, t }, end);
        if (c.fadeOutSeconds > 0)
          fadeTo(n.fade, n.curve, c.fadeOutAtSeconds, c.fadeOutSeconds, 0, 1);
        entries.add((entry = { ...n, c, endAt: c.atSeconds + c.durationSeconds }));
      } catch {
        if (entry) release(entry);
      }
    },
    fadeOut(at: number, fadeSeconds: number) {
      for (const e of entries) {
        if (e.c.atSeconds >= at || fadeSeconds <= 0) release(e);
        else if (e.endAt > at) {
          const fade = Math.min(fadeSeconds, e.endAt - at);
          fadeTo(e.fade, e.curve, at, fade, 0);
          if (at + fade < e.endAt) stopSafe(e.source, (e.endAt = at + fade));
        }
      }
    },
    sweep(now: number) {
      for (const e of entries) if (e.endAt <= now) release(e);
    },
    stopAll() {
      gen++;
      for (const e of entries) release(e);
    },
  };
}
function synthView(ctx: AudioContextLike, last: () => number | null, forced: () => number | null) {
  return new Proxy(ctx, {
    get(target, prop) {
      if (prop === 'currentTime') {
        const f = forced();
        if (f !== null) return f;
        const now = target.currentTime;
        const s = last();
        return s === null || (Number.isFinite(now) && now >= s && now <= s + LOOKAHEAD) ? now : 0;
      }
      const val = Reflect.get(target, prop);
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });
}

type Buses = Pick<AudioBuses, 'music'> & Partial<Pick<AudioBuses, 'ambience' | 'duck'>>;
interface Options {
  ctx: AudioContextLike;
  buses: Buses;
  timer?: TimerAdapter;
  lookup?: StemLookup;
  ambienceLookup?: AmbienceLookup;
}
export type LiveIntent = {
  state: MusicState | null;
  heat: number;
  paused: boolean;
  ambience?: AmbienceSpec | null;
};
/** One synth per installed graph. No clock, duck owner or interval until opted in. */
export function createMusicRuntime(opts: Options) {
  const { ctx, buses, timer = intervals, lookup, ambienceLookup } = opts;
  let clock: ReturnType<typeof createScheduler> | null = null;
  let playing: MusicMode | null = null;
  let disposed = false;
  let synthOverride: number | null = null;
  let loaded: Cycle | null = null;
  let activeCycle: Cycle | null = null;
  let activeOverhang = 0;
  let synthStopAt: number | null = null;
  const layers = lookup ? createLayers(ctx, buses.music, lookup) : null;
  const amb =
    ambienceLookup && buses.ambience ? createAmbience(ctx, buses.ambience, ambienceLookup) : null;
  const gate = lookup ? ctx.createGain() : null;
  const gateCurve: Pt[] = [];
  gate?.connect(buses.music);
  const lastPump = () => clock?.snapshot().lastPump ?? null;
  const synth = new MusicSynth(
    synthView(ctx, lastPump, () => synthOverride),
    gate ?? buses.music,
  );
  const fadeGate = (at: number, dur: number, fadeIn: boolean) =>
    gate && fadeTo(gate, gateCurve, at, dur, fadeIn ? 1 : 0);
  const fallback = (mode: MusicMode | null) => {
    if (playing === mode) return;
    playing = mode;
    if (!mode) return synth.stop();
    synth.setMode(mode);
    synth.start();
  };
  const clearCycle = () => {
    loaded = activeCycle = synthStopAt = null;
    activeOverhang = 0;
  };
  const stopSynthIfDue = (now: number) => {
    if (synthStopAt === null || now < synthStopAt) return;
    synthStopAt = null;
    fallback(null);
  };
  const stopAll = () => {
    fallback(null);
    layers?.prune();
    amb?.stopAll();
    clearCycle();
    if (Number.isFinite(ctx.currentTime) && ctx.currentTime >= 0)
      fadeGate(ctx.currentTime, 0, true);
  };
  function startCycle(cycle: Cycle) {
    const prev = activeCycle;
    const overlap = prev ? Math.min(MUSIC_OVERLAP, activeOverhang) : playing ? MUSIC_OVERLAP : 0;
    const res = layers?.start(cycle, overlap);
    if (disposed || !clock) return;
    if (res?.ok) {
      if (prev) layers?.fadeOutCycle(prev, cycle.atSeconds, overlap);
      else if (playing !== null) {
        fadeGate(cycle.atSeconds, overlap, false);
        synthStopAt = cycle.atSeconds + overlap;
      } else fadeGate(cycle.atSeconds, 0, false);
      loaded = activeCycle = cycle;
      activeOverhang = res.overhang;
      return;
    }
    if (prev) {
      layers?.fadeOutCycle(prev, cycle.atSeconds, overlap);
      synthOverride = Math.max(0, cycle.atSeconds - 0.08);
      try {
        fallback(modeForState(cycle.state));
      } finally {
        synthOverride = null;
      }
      fadeGate(cycle.atSeconds, overlap, true);
    } else fadeGate(cycle.atSeconds, 0, true);
    clearCycle();
  }
  const enable = () =>
    createScheduler({
      nowSeconds: () => ctx.currentTime,
      timer,
      sink: {
        startCycle,
        stemGain: (e) => layers?.adjust(e),
        musicDuck: (e) => buses.duck?.(e.gain, e.atSeconds, e.rampSeconds, 'music'),
        ambienceDuck: (e) => buses.duck?.(e.gain, e.atSeconds, e.rampSeconds, 'ambience'),
        startAmbience: (c) => amb?.start(c),
        fadeOutAmbience: (at, fade) => amb?.fadeOut(at, fade),
        stopAll,
      },
      onPump(now) {
        layers?.sweep(now, activeCycle);
        amb?.sweep(now);
        stopSynthIfDue(now);
      },
      onBoundary(cycle) {
        layers?.sweep(ctx.currentTime, activeCycle);
        if (loaded !== cycle) fallback(modeForState(cycle.state));
        else if (synthStopAt === null) fallback(null);
        else stopSynthIfDue(ctx.currentTime);
      },
    });
  return {
    sync(wanted: boolean, legacy: MusicMode, live: LiveIntent | null) {
      if (disposed) return;
      if (live) {
        clock ??= enable();
        clock.setHeat(live.heat);
        clock.setPaused(live.paused);
        if (wanted && live.state) {
          clock.setState(live.state);
          return clock?.setAmbience(live.ambience ?? null);
        }
      } else {
        clock?.dispose();
        clock = null;
      }
      clock?.stop();
      fallback(wanted ? legacy : null);
    },
    cue(name: SfxName, at: number) {
      if (name === 'servePerfect') return clock?.stinger(0.45, at) ?? null;
      return name === 'meow' ? (clock?.voice(0.3, at) ?? null) : null;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clock?.dispose();
      clock = null;
      fallback(null);
      amb?.stopAll();
      if (gate) disconnectNodes([gate]);
    },
    snapshot: () => ({
      playingMode: playing,
      heatTier: clock?.snapshot().heatTier ?? 0,
      timerCount: (clock?.snapshot().timerCount ?? 0) + (playing ? 1 : 0),
    }),
  };
}
