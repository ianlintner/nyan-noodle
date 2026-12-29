import { channelGain } from './volume';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from './settings';
import { prepareSfx } from './synth';
import { createMusicRuntime, type LiveIntent } from './musicRuntime';
import { isMusicState, type MusicState, type TimerAdapter } from './scheduler';
import type { AudioContextLike, MusicMode, SfxName } from './synth';
import { createCueHandles } from './cueHandles';
import { createAudioBuses, type AudioBuses } from './buses';
import { disconnectNodes, readContextState } from './runtimeTypes';

type ContextFactory = () => AudioContextLike;

/** Default browser factory; injected in tests so no real output device is touched. */
export function browserAudioContext(): AudioContextLike {
  const Ctor =
    (
      globalThis as unknown as {
        AudioContext?: new () => AudioContextLike;
        webkitAudioContext?: new () => AudioContextLike;
      }
    ).AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: new () => AudioContextLike })
      .webkitAudioContext;
  if (!Ctor) throw new Error('WebAudio is not available in this browser');
  return new Ctor();
}

type ClassicBuses = Pick<AudioBuses, 'music' | 'sfx' | 'configure' | 'dispose'>;

function classicBuses(ctx: AudioContextLike, settings: AudioSettings): ClassicBuses {
  const master = ctx.createGain();
  const music = ctx.createGain();
  const sfx = ctx.createGain();
  music.connect(master);
  sfx.connect(master);
  master.connect(ctx.destination);
  function configure(levels: AudioSettings): void {
    const t = ctx.currentTime;
    master.gain.setValueAtTime(levels.muted ? 0 : 1, t);
    music.gain.setValueAtTime(channelGain(levels, 'music'), t);
    sfx.gain.setValueAtTime(channelGain(levels, 'sfx'), t);
  }
  configure(settings);
  return { music, sfx, configure, dispose: () => disconnectNodes([music, sfx, master]) };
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
  private mode: MusicMode = 'prep';
  private musicWanted = false;

  constructor(
    private readonly createContext: ContextFactory = browserAudioContext,
    nowMs: () => number = () => performance.now(),
    private readonly timer?: TimerAdapter,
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
    return this.graph && 'duck' in this.graph ? this.graph : null;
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

  /**
   * Each gesture tries resume independently: an autoplay-blocked attempt may never settle.
   * Classic callers play synchronously. Opted-in callers await the graph and can catch a
   * failed gesture and retry; failure never consumes the live request.
   */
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
    // Intent may have changed while suspended. A second success sees the installed graph.
    this.syncGraph(ctx);
  }

  disposeLiveRuntime(): void {
    this.intent = null;
    this.cues.setLive(false);
    if (this.ctx && this.isLiveGraphRunning) this.syncGraph(this.ctx);
    else this.syncMusic();
  }

  private syncGraph(ctx: AudioContextLike): void {
    // Voice policy follows successful opt-in, even if we must keep the classic route.
    this.cues.setLive(this.liveRuntime && this.resumed);
    let next: ClassicBuses | AudioBuses | undefined;
    if (this.liveRuntime && this.resumed && !this.liveUnavailable) {
      if (this.isLiveGraphRunning) return;
      try {
        next = createAudioBuses(ctx, this.settings);
      } catch {
        // The builder has rolled back. Keep any playing classic graph, without retrying.
        this.liveUnavailable = true;
      }
    }
    if (!next) {
      if (this.graph && !this.isLiveGraphRunning) {
        this.syncMusic();
        return;
      }
      next = classicBuses(ctx, this.settings);
    }

    // Prepare the new route first, but stop every old source before starting a new one.
    this.music?.dispose();
    this.graph?.dispose();
    this.graph = next;
    this.music = createMusicRuntime({ ctx, buses: next, timer: this.timer });
    this.syncMusic();
  }

  private syncMusic(): void {
    this.music?.sync(this.musicWanted, this.mode, this.resumed ? this.intent : null);
  }

  /** The first explicit state gives the clock ownership. Keep classic mode writes for
   * teardown so they cannot switch the live fallback in the middle of a bar. */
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

  /** Replace all settings (e.g. after a settings-store read). */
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

  /** Master gain is 0 while muted even though individual bus faders retain their positions. */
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

  /** True only when playback started. Live duck owners must ignore rejected cues. */
  play(name: SfxName): boolean {
    const { ctx, graph } = this;
    if (!ctx || !graph || this.settings.muted) return false;
    let onset = ctx.currentTime;
    const admitted = this.cues.play(name, (category, atSeconds) => {
      onset = atSeconds;
      return prepareSfx(ctx, this.buses?.[category] ?? graph.sfx, name, atSeconds);
    });
    if (admitted) this.music?.cue(name, onset);
    return admitted;
  }

  /** Debug/e2e surface; does not create a context or emit sound. */
  snapshot(): {
    unlocked: boolean;
    mode: MusicMode;
    musicWanted: boolean;
    desiredState: MusicState;
    heatTier: number;
    paused: boolean;
    timerCount: number;
    playingMode: MusicMode | null;
    settings: AudioSettings;
    liveRuntime: boolean;
    liveGraph: boolean;
    activeCues: number;
    activeVoices: number;
    voiceCounts: { voice: number; sfx: number };
    contextState: ReturnType<typeof readContextState>;
    buses: ReturnType<AudioBuses['snapshot']> | null;
  } {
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
    };
  }
}

export const audio = new AudioManager();
