import {
  MusicSynth,
  type SfxName,
  type MusicMode,
  type AudioContextLike,
  type GainLike,
  type AudioBufferLike,
  type BufferSourceLike,
} from './synth';
import {
  createScheduler,
  LOOKAHEAD,
  type Cycle,
  type MusicState,
  type StemId,
  type StemGain,
  type TimerAdapter,
} from './scheduler';
import type { AudioBuses } from './buses';
import { disconnectNodes, setOnEnded } from './runtimeTypes';

export type StemLookup = (
  id: `music/${MusicState}/${StemId}`,
) => { buffer: AudioBufferLike; startSeconds: number; durationSeconds: number } | null;
export function modeForState(state: MusicState): MusicMode {
  return state === 'service' || state === 'lastCall' || state === 'festival' ? 'service' : 'prep';
}
const intervals: TimerAdapter = {
  every(ms, tick) {
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  },
};

type Layer = { id: StemId; cycle: Cycle; source: BufferSourceLike };
type Track = { node: GainLike; first: number; target?: number };
function createLayers(ctx: AudioContextLike, output: GainLike, lookup: StemLookup) {
  const layers = new Set<Layer>();
  // Adjacent slices share a fader: a late heat change must keep smoothing through
  // a bar boundary, including a bar that is already in the lookahead window.
  const tracks = new Map<StemId, Track>();
  let generation = 0;
  function dropIfIdle(id: StemId) {
    const track = tracks.get(id);
    if (!track || [...layers].some((layer) => layer.id === id)) return;
    tracks.delete(id);
    disconnectNodes([track.node]);
  }
  function release(layer: Layer, stop = true) {
    if (!layers.delete(layer)) return;
    setOnEnded(layer.source, null);
    if (stop) {
      try {
        layer.source.stop();
      } catch {
        /* Construction failed or playback already ended. */
      }
    }
    disconnectNodes([layer.source]);
    dropIfIdle(layer.id);
  }
  function start(cycle: Cycle) {
    const owner = generation;
    // Base owns the bar. Optional layers alone must not suppress the synth.
    for (const id of cycle.stemIds) {
      let layer: Layer | undefined;
      try {
        const slice = lookup(`music/${cycle.state}/${id}`);
        if (generation !== owner) return false;
        if (!slice) {
          if (id === 'base') return false;
          continue;
        }
        let track = tracks.get(id);
        if (!track) {
          track = { node: ctx.createGain(), first: cycle.atSeconds };
          tracks.set(id, track);
          track.node.connect(output);
        }
        const source = ctx.createBufferSource();
        layer = { id, source, cycle };
        layers.add(layer);
        source.buffer = slice.buffer;
        source.connect(track.node);
        setOnEnded(source, () => release(layer!, false));
        const player = source as BufferSourceLike & {
          start(time: number, offset: number, duration: number): void;
        };
        player.start(
          cycle.atSeconds,
          slice.startSeconds,
          Math.min(slice.durationSeconds, cycle.barSeconds),
        );
      } catch {
        if (layer) release(layer);
        else dropIfIdle(id);
        if (id === 'base') return false;
      }
    }
    return true;
  }
  function adjust({ id, atSeconds, gain, smoothingSeconds }: StemGain) {
    const track = tracks.get(id);
    if (!track || track.target === gain || atSeconds < track.first) return;
    const p = track.node.gain as GainLike['gain'] & {
      setTargetAtTime?(gain: number, at: number, tau: number): void;
    };
    if (atSeconds === track.first) p.setValueAtTime(gain, atSeconds);
    else if (p.setTargetAtTime) p.setTargetAtTime(gain, atSeconds, smoothingSeconds);
    else p.linearRampToValueAtTime(gain, atSeconds + smoothingSeconds);
    track.target = gain;
  }
  function prune(current?: Cycle) {
    generation++;
    for (const layer of layers) if (layer.cycle !== current) release(layer);
  }
  return { start, adjust, prune };
}

// The synth has its own 500ms timer. If it wakes first after sleep, park it at
// zero (before any next loop) until the scheduler retires the obsolete sources.
// All nodes, buffers and normal time readings still come from the one context.
function synthView(ctx: AudioContextLike, last: () => number | null): AudioContextLike {
  return {
    get currentTime() {
      const now = ctx.currentTime,
        sample = last();
      return sample !== null && (!Number.isFinite(now) || now < sample || now > sample + LOOKAHEAD)
        ? 0
        : now;
    },
    get sampleRate() {
      return ctx.sampleRate;
    },
    get destination() {
      return ctx.destination;
    },
    resume: () => ctx.resume(),
    createGain: () => ctx.createGain(),
    createOscillator: () => ctx.createOscillator(),
    createBufferSource: () => ctx.createBufferSource(),
    createBuffer: (...args) => ctx.createBuffer(...args),
  };
}

interface Options {
  ctx: AudioContextLike;
  buses: Pick<AudioBuses, 'music'> & Partial<Pick<AudioBuses, 'duck'>>;
  timer?: TimerAdapter;
  lookup?: StemLookup;
}
export interface LiveIntent {
  state: MusicState | null;
  heat: number;
  paused: boolean;
}

/** One synth per installed graph. No clock, duck owner or interval until opted in. */
export function createMusicRuntime({ ctx, buses, timer = intervals, lookup }: Options) {
  let clock: ReturnType<typeof createScheduler> | null = null;
  let playing: MusicMode | null = null;
  let disposed = false;
  const layers = lookup ? createLayers(ctx, buses.music, lookup) : null;
  // Silence the fallback exactly when a decoded base starts, even if the due pump is late.
  const gate = lookup ? ctx.createGain() : null;
  gate?.connect(buses.music);
  const synth = new MusicSynth(
    synthView(ctx, () => clock?.snapshot().lastPump ?? null),
    gate ?? buses.music,
  );
  let loaded: Cycle | null = null;
  function fallback(mode: MusicMode | null) {
    if (playing === mode) return;
    if (mode === null) synth.stop();
    else {
      synth.setMode(mode);
      synth.start();
    }
    playing = mode;
  }
  function stopAll() {
    fallback(null);
    layers?.prune();
    loaded = null;
    if (gate && Number.isFinite(ctx.currentTime) && ctx.currentTime >= 0) {
      const param = gate.gain as GainLike['gain'] & { cancelScheduledValues?(t: number): void };
      param.cancelScheduledValues?.(ctx.currentTime);
      param.setValueAtTime(1, ctx.currentTime);
    }
  }
  function enable() {
    return createScheduler({
      nowSeconds: () => ctx.currentTime,
      timer,
      sink: {
        startCycle(cycle) {
          const ready = layers?.start(cycle);
          if (disposed || !clock) return;
          loaded = ready ? cycle : null;
          gate?.gain.setValueAtTime(loaded ? 0 : 1, cycle.atSeconds);
        },
        stemGain: (e) => layers?.adjust(e),
        musicDuck: (e) => buses.duck?.(e.gain, e.atSeconds, e.rampSeconds, 'music'),
        ambienceDuck: (e) => buses.duck?.(e.gain, e.atSeconds, e.rampSeconds, 'ambience'),
        stopAll,
      },
      onBoundary(cycle) {
        layers?.prune(cycle);
        fallback(loaded === cycle ? null : modeForState(cycle.state));
      },
    });
  }
  function sync(wanted: boolean, legacy: MusicMode, live: LiveIntent | null) {
    if (disposed) return;
    if (live) {
      clock ??= enable();
      clock.setHeat(live.heat);
      clock.setPaused(live.paused);
      if (wanted && live.state) {
        clock.setState(live.state);
        return;
      }
    } else if (clock) {
      clock.dispose();
      clock = null;
    }
    clock?.stop();
    fallback(wanted ? legacy : null);
  }
  function cue(name: SfxName, atSeconds: number) {
    if (name === 'servePerfect') clock?.stinger(0.45, atSeconds);
    if (name === 'meow') clock?.voice(0.3, atSeconds);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    clock?.dispose();
    clock = null;
    fallback(null);
    if (gate) disconnectNodes([gate]);
  }
  function snapshot() {
    const state = clock?.snapshot();
    return {
      playingMode: playing,
      heatTier: state?.heatTier ?? 0,
      timerCount: (state?.timerCount ?? 0) + (playing ? 1 : 0),
    };
  }
  return { sync, cue, dispose, snapshot };
}
