import { channelGain } from './volume';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from './settings';
import { MusicSynth, prepareSfx } from './synth';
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
  private liveRuntime = false;
  private liveUnavailable = false;
  private graph: ClassicBuses | AudioBuses | null = null;
  private readonly cues: ReturnType<typeof createCueHandles>;
  private music: MusicSynth | null = null;
  private mode: MusicMode = 'prep';
  private musicWanted = false;
  private playbackSpeed = 1;
  private playbackStalled = false;
  private observedRunning = false;

  constructor(
    private readonly createContext: ContextFactory = browserAudioContext,
    nowMs: () => number = () => performance.now(),
  ) {
    this.cues = createCueHandles(
      nowMs,
      () => this.ctx?.currentTime ?? 0,
      () => this.playbackSpeed >= 4,
      () => this.playbackStalled,
    );
  }

  get state(): AudioSettings {
    return this.settings;
  }

  /** Legacy diagnostic: context allocated, not necessarily resumed. */
  get unlocked(): boolean {
    return this.ctx !== null;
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
    this.liveRuntime = true;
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
    this.observeContextState();
    // Intent may have changed while suspended. A second success sees the installed graph.
    this.syncGraph(ctx);
  }

  private observeContextState(): void {
    const state = readContextState(this.ctx);
    if (state === 'running') {
      this.observedRunning = true;
      this.playbackStalled = false;
    } else if (this.observedRunning && (state === 'suspended' || state === 'interrupted')) {
      this.playbackStalled = true;
    }
  }

  disposeLiveRuntime(): void {
    this.liveRuntime = false;
    this.cues.setLive(false);
    if (this.ctx && this.isLiveGraphRunning) this.syncGraph(this.ctx);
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
      if (this.graph && !this.isLiveGraphRunning) return;
      next = classicBuses(ctx, this.settings);
    }

    // Prepare the new route first, but stop every old source before starting a new one.
    this.music?.stop();
    this.graph?.dispose();
    this.graph = next;
    this.music = new MusicSynth(ctx, next.music);
    this.syncMusic();
  }

  private syncMusic(): void {
    if (!this.music) return;
    if (!this.musicWanted) {
      this.music.stop();
      return;
    }
    // setMode starts the synth on a change. start is idempotent for the unchanged case.
    this.music.setMode(this.mode);
    this.music.start();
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

  /** Sim speed only tightens the meow throttle (>= 4 -> 2000 ms); never the audio clock. */
  setPlaybackSpeed(speed: number): void {
    this.playbackSpeed = Number.isFinite(speed) ? speed : 1;
  }

  /** True only when playback started. Live duck owners must ignore rejected cues. */
  play(name: SfxName): boolean {
    this.observeContextState();
    const { ctx, graph } = this;
    if (!ctx || !graph || this.settings.muted) return false;
    return this.cues.play(name, (category, atSeconds) =>
      prepareSfx(ctx, this.buses?.[category] ?? graph.sfx, name, atSeconds),
    );
  }

  /** Debug/e2e surface; does not create a context or emit sound. */
  snapshot(): {
    unlocked: boolean;
    mode: MusicMode;
    musicWanted: boolean;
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
