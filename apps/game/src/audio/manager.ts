import { channelGain } from './volume';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from './settings';
import { MusicSynth, playSfx } from './synth';
import type { AudioContextLike, GainLike, MusicMode, SfxName } from './synth';
import { createAudioBuses, type AudioBuses } from './buses';
import { hasCompressorSupport, readContextState } from './runtimeTypes';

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

/**
 * Owns the AudioContext, two gain buses, the music loop and one-shot SFX. Nothing is created
 * until `unlock()` is called from a real user gesture, which satisfies browser autoplay rules.
 * Volume/mute math is pure (`channelGain`) and works before the context exists.
 */
export class AudioManager {
  private settings: AudioSettings = DEFAULT_AUDIO_SETTINGS;
  private ctx: AudioContextLike | null = null;
  private masterGain: GainLike | null = null;
  private musicGain: GainLike | null = null;
  private sfxGain: GainLike | null = null;
  private music: MusicSynth | null = null;
  private mode: MusicMode = 'prep';
  private musicWanted = false;
  /** Opt-in intent for the five-bus live graph; classic callers never set it. */
  private liveRuntime = false;
  private buses: AudioBuses | null = null;

  constructor(private readonly createContext: ContextFactory = browserAudioContext) {}

  get state(): AudioSettings {
    return this.settings;
  }

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  /** True once the opt-in live activity has built the five-bus graph on this context. */
  get isLiveGraphRunning(): boolean {
    return this.buses !== null;
  }

  /**
   * Opt into the five-bus live runtime. This only records intent: no context is created and
   * nothing is built until `unlock()` succeeds. If the context is already unlocked the graph is
   * built once, replacing the classic buses; repeated calls are a no-op. Contexts without a
   * compressor keep the classic synth path so old mocks stay valid.
   */
  enableLiveRuntime(): boolean {
    if (this.liveRuntime) return false;
    this.liveRuntime = true;
    if (this.ctx) return this.attachLiveGraph();
    return false;
  }

  /** Call once from the first click/key; safe to call repeatedly. */
  async unlock(): Promise<void> {
    if (!this.ctx) {
      try {
        this.ctx = this.createContext();
      } catch {
        return; // Audio is optional: the game stays playable with sound unavailable.
      }
      this.buildGraph();
    }
    try {
      await this.ctx.resume();
    } catch {
      // A suspended context is not fatal; the next gesture can retry.
    }
    this.syncMusic();
  }

  /** Start or stop the synth to match `musicWanted` after graph builds and reconnects. */
  private syncMusic(): void {
    if (!this.music) return;
    if (this.musicWanted) this.music.start();
    else this.music.stop();
  }

  /**
   * Create the classic bus graph, or the live five-bus graph when opted in and supported.
   * Returns false when the live graph was intended but the context cannot host it (missing
   * compressor): the classic synth path is used instead, without another context.
   */
  private buildGraph(): boolean {
    const ctx = this.ctx;
    if (!ctx) return false;
    if (this.liveRuntime && hasCompressorSupport(ctx)) {
      return this.attachLiveGraph();
    }
    const unsupported = this.liveRuntime;
    this.masterGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.sfxGain = ctx.createGain();
    this.musicGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);
    this.applyGains();
    this.music = new MusicSynth(ctx, this.musicGain);
    this.music.setMode(this.mode);
    return !unsupported;
  }

  /** Build the five-bus graph on an unlocked context, at most once per context. */
  private attachLiveGraph(): boolean {
    const ctx = this.ctx;
    if (!ctx || this.buses !== null) return false;
    let buses: AudioBuses;
    try {
      buses = createAudioBuses(ctx);
    } catch {
      return false;
    }
    // Stop the classic synth before re-parenting so both graphs never play at once.
    this.music?.stop();
    this.music = null;
    this.disconnectClassic();
    this.buses = buses;
    this.applyLiveLevels();
    this.music = new MusicSynth(ctx, buses.music);
    this.music.setMode(this.mode);
    this.syncMusic();
    return true;
  }

  private disconnectClassic(): void {
    for (const node of [this.musicGain, this.sfxGain, this.masterGain]) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Already detached.
      }
    }
    this.musicGain = null;
    this.sfxGain = null;
    this.masterGain = null;
  }

  private applyLiveLevels(): void {
    if (!this.buses) return;
    this.buses.configure({
      master: this.settings.master,
      music: this.settings.music,
      sfx: this.settings.sfx,
      muted: this.settings.muted,
    });
  }

  /** Tear down the live graph and return to the classic buses on the same context. */
  disposeLiveRuntime(): void {
    if (!this.buses) return;
    this.music?.stop();
    this.music = null;
    this.buses.dispose();
    this.buses = null;
    this.liveRuntime = false;
    if (this.ctx) this.buildGraph();
  }

  /** Replace all settings (e.g. after a settings-store read). */
  configure(settings: AudioSettings): void {
    this.settings = settings;
    this.applyGains();
  }

  setVolume(channel: 'master' | 'music' | 'sfx', value: number): void {
    this.settings = { ...this.settings, [channel]: Math.min(1, Math.max(0, value)) };
    this.applyGains();
  }

  setMuted(muted: boolean): void {
    this.settings = { ...this.settings, muted };
    this.applyGains();
  }

  toggleMute(): boolean {
    this.setMuted(!this.settings.muted);
    return this.settings.muted;
  }

  /** Master gain is 0 while muted even though individual bus faders retain their positions. */
  effectiveGain(channel: 'music' | 'sfx'): number {
    return channelGain(this.settings, channel);
  }

  private applyGains(): void {
    if (this.buses) {
      this.applyLiveLevels();
      return;
    }
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setValueAtTime(this.settings.muted ? 0 : 1, t);
    this.musicGain.gain.setValueAtTime(channelGain(this.settings, 'music'), t);
    this.sfxGain.gain.setValueAtTime(channelGain(this.settings, 'sfx'), t);
  }

  setMusicMode(mode: MusicMode): void {
    this.mode = mode;
    this.music?.setMode(mode);
  }

  startMusic(): void {
    this.musicWanted = true;
    if (this.ctx) this.syncMusic();
  }

  stopMusic(): void {
    this.musicWanted = false;
    this.music?.stop();
  }

  play(name: SfxName): void {
    const bus = this.buses ? this.buses.sfx : this.sfxGain;
    if (!this.ctx || !bus || this.settings.muted) return;
    try {
      playSfx(this.ctx, bus, name);
    } catch {
      // A failed effect must never break gameplay.
    }
  }

  /** Debug/e2e surface; does not create a context or emit sound. */
  snapshot(): {
    unlocked: boolean;
    mode: MusicMode;
    musicWanted: boolean;
    settings: AudioSettings;
    liveRuntime: boolean;
    liveGraph: boolean;
    contextState: ReturnType<typeof readContextState>;
    buses: ReturnType<AudioBuses['snapshot']> | null;
  } {
    return {
      unlocked: this.unlocked,
      mode: this.mode,
      musicWanted: this.musicWanted,
      settings: this.settings,
      liveRuntime: this.liveRuntime,
      liveGraph: this.buses !== null,
      contextState: readContextState(this.ctx),
      buses: this.buses ? this.buses.snapshot() : null,
    };
  }
}

export const audio = new AudioManager();
