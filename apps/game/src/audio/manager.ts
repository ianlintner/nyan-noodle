import { channelGain } from './volume';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from './settings';
import { prepareSfx } from './synth';
import { createMusicRuntime, type LiveIntent } from './musicRuntime';
import { isMusicState, type MusicState, type TimerAdapter } from './scheduler';
import type { AudioContextLike, GainLike, MusicMode, SfxName } from './synth';
import { createCueHandles } from './cueHandles';
import { AMBIENCE_SCALE, createAudioBuses, type AudioBuses } from './buses';
import { disconnectNodes, readContextState, supportsDecode } from './runtimeTypes';
import { resolveLiveManifest } from './assets';
import { prepareAssetCue } from './assetPlayback';
import * as sprites from './sprites';

type ContextFactory = () => AudioContextLike;
type GlobalAudio = {
  AudioContext?: new () => AudioContextLike;
  webkitAudioContext?: new () => AudioContextLike;
};

/** Default browser factory; injected in tests so no real output device is touched. */
export function browserAudioContext(): AudioContextLike {
  const g = globalThis as unknown as GlobalAudio;
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) throw new Error('WebAudio is not available in this browser');
  return new Ctor();
}

type DuckParam = GainLike['gain'] & { cancelScheduledValues?(time: number): void };
type Ramp = { from: number; to: number; start: number; end: number };
const rampAt = (r: Ramp | undefined, t: number) =>
  !r
    ? 1
    : t >= r.end
      ? r.to
      : t <= r.start
        ? r.from
        : r.from + ((t - r.start) / (r.end - r.start)) * (r.to - r.from);

function scaledEnvelope(param: DuckParam) {
  const ramps: Ramp[] = [];
  function apply(now: number, start: number, end: number, to: number, scale: number) {
    while (ramps.length > 1 && ramps[1]!.start < now) ramps.shift();
    while (ramps.length && ramps.at(-1)!.start > start) ramps.pop();
    const from = rampAt(ramps.at(-1), start);
    if (ramps.at(-1)?.start === start) ramps.pop();
    param.cancelScheduledValues?.(start);
    const prior = ramps.at(-1);
    if (prior && prior.end >= start) {
      prior.to = rampAt(prior, start);
      prior.end = start;
      param.linearRampToValueAtTime(prior.to * scale, start);
    }
    if (end > start) {
      param.setValueAtTime(from * scale, start);
      param.linearRampToValueAtTime(to * scale, end);
    } else param.setValueAtTime(to * scale, start);
    ramps.push({ from, to, start, end });
  }
  function rescale(now: number, scale: number) {
    if (!ramps.length) return param.setValueAtTime(scale, now);
    while (ramps.length > 1 && ramps[1]!.start <= now) ramps.shift();
    param.cancelScheduledValues?.(now);
    param.setValueAtTime(rampAt(ramps[0], now) * scale, now);
    for (const r of ramps) {
      if (r.end <= now) continue;
      if (r.start > now) param.setValueAtTime(r.from * scale, r.start);
      param.linearRampToValueAtTime(r.to * scale, r.end);
    }
  }
  return { apply, rescale };
}

type ClassicBuses = Pick<AudioBuses, 'music' | 'sfx' | 'configure' | 'duck' | 'dispose'> & {
  readonly ambience: GainLike;
  ensureAmbience(): void;
};

function classicBuses(ctx: AudioContextLike, settings: AudioSettings): ClassicBuses {
  const master = ctx.createGain();
  const music = ctx.createGain();
  const sfx = ctx.createGain();
  music.connect(master);
  sfx.connect(master);
  master.connect(ctx.destination);
  let ambNode: GainLike | null = null;
  let ambEnv: ReturnType<typeof scaledEnvelope> | null = null;
  const musicEnv = scaledEnvelope(music.gain);
  let current = settings;
  let disposed = false;
  const now = () =>
    Number.isFinite(ctx.currentTime) && ctx.currentTime >= 0 ? ctx.currentTime : 0;
  function ensureAmbience(): GainLike {
    if (!ambNode) {
      ambNode = ctx.createGain();
      ambNode.connect(master);
      ambEnv = scaledEnvelope(ambNode.gain);
      ambNode.gain.setValueAtTime(channelGain(current, 'music') * AMBIENCE_SCALE, now());
    }
    return ambNode;
  }
  function configure(levels: AudioSettings): void {
    if (disposed) return;
    current = levels;
    const t = now();
    const mScale = channelGain(levels, 'music');
    master.gain.setValueAtTime(levels.muted ? 0 : 1, t);
    musicEnv.rescale(t, mScale);
    ambEnv?.rescale(t, mScale * AMBIENCE_SCALE);
    sfx.gain.setValueAtTime(channelGain(levels, 'sfx'), t);
  }
  const duck: AudioBuses['duck'] = (gain, atSeconds, rampSeconds = 0, target) => {
    if (disposed) return;
    const t = now();
    const start =
      atSeconds !== undefined && Number.isFinite(atSeconds) && atSeconds > t ? atSeconds : t;
    const end =
      rampSeconds > 0 && Number.isFinite(start + rampSeconds) ? start + rampSeconds : start;
    const to =
      typeof gain === 'number' && Number.isFinite(gain) ? Math.min(1, Math.max(0, gain)) : 1;
    const mScale = channelGain(current, 'music');
    if (target !== 'ambience') musicEnv.apply(t, start, end, to, mScale);
    if (target !== 'music') {
      ensureAmbience();
      ambEnv!.apply(t, start, end, to, mScale * AMBIENCE_SCALE);
    }
  };
  configure(settings);
  return {
    music,
    sfx,
    get ambience() {
      return ensureAmbience();
    },
    ensureAmbience,
    configure,
    duck,
    dispose() {
      if (disposed) return;
      disposed = true;
      disconnectNodes(ambNode ? [music, sfx, ambNode, master] : [music, sfx, master]);
    },
  };
}

/** One gesture-created context. Only the current graph owns sources and a synth timer. */
export class AudioManager {
  private settings: AudioSettings = DEFAULT_AUDIO_SETTINGS;
  private ctx: AudioContextLike | null = null;
  private resumed = false;
  private liveUnavailable = false;
  private graph: ClassicBuses | AudioBuses | null = null;
  private readonly cues: ReturnType<typeof createCueHandles>;
  private music: ReturnType<typeof createMusicRuntime> | null = null;
  private intent: LiveIntent | null = null;
  private loader: sprites.AudioLoader | null = null;
  private synthFallbacks = 0;
  private mode: MusicMode = 'prep';
  private musicWanted = false;

  constructor(
    private readonly createContext: ContextFactory = browserAudioContext,
    nowMs: () => number = () => performance.now(),
    private readonly timer?: TimerAdapter,
    private readonly loaderOpts?: Partial<
      Pick<sprites.AudioLoaderOptions, 'baseUrl' | 'fetch' | 'manifest'>
    >,
  ) {
    this.cues = createCueHandles(nowMs, () => this.ctx?.currentTime ?? 0);
  }

  get state(): AudioSettings {
    return this.settings;
  }

  /** Legacy diagnostic: context allocated, not necessarily resumed. */
  get unlocked(): boolean {
    return this.ctx !== null;
  }

  private get liveRuntime(): boolean {
    return this.intent !== null;
  }

  private get buses(): AudioBuses | null {
    return this.graph && 'snapshot' in this.graph ? this.graph : null;
  }

  get isLiveGraphRunning(): boolean {
    return this.buses !== null;
  }

  /** Record intent even before a gesture. Return true only for an immediate switch. */
  enableLiveRuntime(): boolean {
    if (this.liveRuntime) return false;
    this.intent = { state: null, heat: 0, paused: false };
    if (this.ctx && this.resumed) this.syncGraph(this.ctx);
    return this.isLiveGraphRunning;
  }

  async unlock(): Promise<void> {
    const optedIn = this.liveRuntime;
    try {
      this.ctx ??= this.createContext();
    } catch (error) {
      if (optedIn) throw error;
      return; // Classic callers tolerate devices with no Web Audio.
    }
    const ctx = this.ctx;
    if (!optedIn) this.syncGraph(ctx);
    try {
      await ctx.resume();
    } catch (error) {
      if (optedIn) throw error;
      return;
    }
    this.resumed = true;
    this.syncGraph(ctx);
  }

  disposeLiveRuntime(): void {
    this.intent = null;
    this.loader?.dispose();
    this.loader = null;
    this.synthFallbacks = 0;
    this.cues.setLive(false);
    if (this.ctx && this.isLiveGraphRunning) this.syncGraph(this.ctx);
    else this.syncMusic();
  }

  private ensureLoader(ctx: AudioContextLike): sprites.AudioLoader | null {
    if (!this.liveRuntime || !this.resumed) return null;
    if (this.loader) return this.loader;
    this.synthFallbacks = 0;
    const loader = sprites.createAudioLoader({
      baseUrl: this.loaderOpts?.baseUrl ?? import.meta.env.BASE_URL ?? '/',
      fetch: this.loaderOpts?.fetch,
      manifest: this.loaderOpts?.manifest ?? resolveLiveManifest(),
      decode: supportsDecode(ctx) ? (data) => ctx.decodeAudioData(data) : null,
    });
    this.loader = loader;
    void loader.loadPhase(0);
    return loader;
  }

  loadAudioPhase(phase: sprites.AudioPhase): Promise<void> {
    return this.loader ? this.loader.loadPhase(phase) : Promise.resolve();
  }

  private syncGraph(ctx: AudioContextLike): void {
    this.cues.setLive(this.liveRuntime && this.resumed);
    let next: ClassicBuses | AudioBuses | undefined;
    if (this.liveRuntime && this.resumed && !this.liveUnavailable) {
      if (this.isLiveGraphRunning) return;
      try {
        next = createAudioBuses(ctx, this.settings);
      } catch {
        this.liveUnavailable = true;
      }
    }
    if (!next) {
      if (this.graph && !this.isLiveGraphRunning) {
        if (this.liveRuntime && this.resumed) {
          (this.graph as ClassicBuses).ensureAmbience();
          this.ensureLoader(ctx);
        }
        this.syncMusic();
        return;
      }
      const classic = classicBuses(ctx, this.settings);
      if (this.liveRuntime && this.resumed) classic.ensureAmbience();
      next = classic;
    }
    this.music?.dispose();
    this.graph?.dispose();
    const loader = this.ensureLoader(ctx);
    this.graph = next;
    const lookup = loader?.hasMusicEntries() ? (id: string) => loader.get(id) : undefined;
    this.music = createMusicRuntime({ ctx, buses: next, timer: this.timer, lookup });
    this.syncMusic();
  }

  private syncMusic(): void {
    this.music?.sync(this.musicWanted, this.mode, this.resumed ? this.intent : null);
  }

  setMusicState(state: MusicState): void {
    if (!this.intent || !isMusicState(state)) return;
    this.intent.state = state;
    this.syncMusic();
  }

  setHeat(heat: number): void {
    if (!this.intent || !Number.isFinite(heat)) return;
    this.intent.heat = Math.max(0, Math.min(100, heat));
    this.syncMusic();
  }

  setPaused(paused: boolean): void {
    if (!this.intent) return;
    this.intent.paused = paused;
    this.syncMusic();
  }

  configure(settings: AudioSettings): void {
    this.settings = settings;
    this.graph?.configure(this.settings);
  }

  setVolume(channel: 'master' | 'music' | 'sfx', value: number): void {
    this.settings = { ...this.settings, [channel]: Math.min(1, Math.max(0, value)) };
    this.graph?.configure(this.settings);
  }

  setMuted(muted: boolean): void {
    this.settings = { ...this.settings, muted };
    this.graph?.configure(this.settings);
  }

  toggleMute(): boolean {
    this.setMuted(!this.settings.muted);
    return this.settings.muted;
  }

  effectiveGain(channel: 'music' | 'sfx'): number {
    return channelGain(this.settings, channel);
  }

  setMusicMode(mode: MusicMode): void {
    this.mode = mode;
    this.syncMusic();
  }

  startMusic(): void {
    this.musicWanted = true;
    this.syncMusic();
  }

  stopMusic(): void {
    this.musicWanted = false;
    this.syncMusic();
  }

  /** True only when playback started; live duck owners ignore refusals and cancel stolen cues. */
  play(name: SfxName): boolean {
    const { ctx, graph } = this;
    if (!ctx || !graph || this.settings.muted) return false;
    let onset = ctx.currentTime;
    let cancelDuck: (() => void) | null = null;
    let cancelled = false;
    const admitted = this.cues.play(name, (category, atSeconds) => {
      onset = atSeconds;
      const bus = this.buses?.[category] ?? graph.sfx;
      const onFb = (cue: SfxName) => this.loader?.hasEntry(cue) && this.synthFallbacks++;
      const prepared = this.loader
        ? prepareAssetCue(ctx, bus, name, this.loader, atSeconds, onFb)
        : prepareSfx(ctx, bus, name, atSeconds);
      return {
        ...prepared,
        stop: () => {
          cancelled = true;
          prepared.stop();
          const cancel = cancelDuck;
          cancelDuck = null;
          cancel?.();
        },
      };
    });
    if (admitted && !cancelled) cancelDuck = this.music?.cue(name, onset) ?? null;
    return admitted;
  }

  /** Debug/e2e surface; does not create a context or emit sound. */
  snapshot() {
    return {
      unlocked: this.unlocked,
      mode: this.mode,
      musicWanted: this.musicWanted,
      desiredState: this.intent?.state ?? 'title',
      paused: this.intent?.paused ?? false,
      ...(this.music?.snapshot() ?? { timerCount: 0, heatTier: 0, playingMode: null }),
      settings: this.settings,
      liveRuntime: this.liveRuntime,
      liveGraph: this.isLiveGraphRunning,
      ...this.cues.snapshot(),
      contextState: readContextState(this.ctx),
      buses: this.buses?.snapshot() ?? null,
      loader: {
        ...(this.loader?.snapshot() ?? sprites.emptyLoaderSnapshot()),
        synthFallbacks: this.synthFallbacks,
      },
    };
  }
}

export const audio = new AudioManager();
