/**
 * G3.2 live sim bridge. Owns the fixed-timestep accumulator, command queue,
 * phase state and coalesced notices between the sim and the Phaser scenes.
 * No Phaser import: unit tests run in jsdom with plain stubs.
 */
import { createSimState, live, type DayReport, type SimState } from '@nyan-noodle/sim';

type Command = Parameters<typeof live.step>[2][number];
type DayTally = LiveDay['tally'];
type Stamped = { readonly tick: number; readonly cmd: Command };
type LiveDay = ReturnType<typeof live.startDay>;
type LiveEvent = ReturnType<typeof live.step>['events'][number];
type LivePhase = LiveDay['phase'];
type MorningChoice = Parameters<typeof live.startDay>[1];
import type { V2Flags } from '../boot/flag';

export type LiveBridgePhase = 'title' | 'morning' | 'service' | 'closing';

export type SaveV2File = {
  readonly format: 'nyan-noodle-save-v2';
  readonly v2Version: 1;
  readonly savedAt: string;
  readonly ftueDone: boolean;
  readonly pace: '1x' | '1.5x';
  readonly manualServe: boolean;
  readonly state: SimState;
};

export type SaveV2Store = {
  read(): Promise<SaveV2File | null>;
  write(save: SaveV2File): Promise<void>;
  readonly lastWarning: string | null;
  readonly lastError: string | null;
};

export type BridgeNotice =
  | { readonly kind: 'phase'; readonly phase: LiveBridgePhase; readonly day: LiveDay | null }
  | { readonly kind: 'events'; readonly events: readonly LiveEvent[] }
  | { readonly kind: 'save'; readonly savedAt: string | null; readonly warning: string | null }
  | { readonly kind: 'settings'; readonly pace: '1x' | '1.5x'; readonly manualServe: boolean };

export type BridgeDebugState = {
  readonly phase: LiveBridgePhase;
  readonly day: number;
  readonly tick: number;
  readonly livePhase: LivePhase | null;
  readonly tally: DayTally | null;
  readonly served: number;
  readonly firstRewardAtMs: number | null;
  readonly ftueDone: boolean;
  readonly pace: '1x' | '1.5x';
  readonly manualServe: boolean;
  readonly waitingCats: number;
  readonly sceneFlags: { readonly seed: number; readonly pace: '1x' | '1.5x' | null };
};

export type RunSnapshot = {
  readonly preDayState: SimState | null;
  readonly choice: MorningChoice | null;
  readonly manualServe: boolean;
  readonly commandLog: readonly Stamped[];
};

type State = {
  phase: LiveBridgePhase;
  save: SaveV2File;
  day: LiveDay | null;
  preDayState: SimState | null;
  choice: MorningChoice | null;
  commandLog: Stamped[];
  lastReport: DayReport | null;
};

export const STEP_MS = 100;
export const MAX_DELTA_MS = 500;
export const DEFAULT_TICK_BUDGET = 5;

const makeSave = (seed: number, pace: '1x' | '1.5x', manualServe: boolean): SaveV2File => ({
  format: 'nyan-noodle-save-v2',
  v2Version: 1,
  savedAt: new Date(0).toISOString(),
  ftueDone: false,
  pace,
  manualServe,
  state: createSimState(seed, 'cart'),
});

/** Deterministic default choice used by the G3.2–G3.3 placeholder start button. */
export const DEFAULT_CHOICE: MorningChoice = { specialId: 'extra-chashu', weather: 'clear' };

export class LiveBridge {
  private readonly listeners = new Set<(notice: BridgeNotice) => void>();
  private readonly state: State;
  private store: SaveV2Store | null = null;
  private queuedCmds: Command[] = [];
  private accMs = 0;
  private tickBudget = DEFAULT_TICK_BUDGET;
  private serviceStartMs = 0;
  private firstRewardAtMsLocal: number | null = null;
  private _paused = false;

  constructor(private readonly flags: V2Flags = { v2: false } as V2Flags) {
    const seed = flags.seed ?? Date.now() >>> 0;
    const pace = flags.pace ?? '1x';
    this.state = {
      phase: 'title',
      save: makeSave(seed, pace, false),
      day: null,
      preDayState: null,
      choice: null,
      commandLog: [],
      lastReport: null,
    };
  }

  get paused(): boolean {
    return this._paused;
  }

  setPaused(paused: boolean): void {
    this._paused = paused;
  }

  setTickBudget(n: number): void {
    if (Number.isFinite(n) && n >= 1) this.tickBudget = Math.floor(n);
  }

  getTickBudget(): number {
    return this.tickBudget;
  }

  subscribe(fn: (notice: BridgeNotice) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getState(): Readonly<State> {
    return this.state;
  }

  getRunSnapshot(): RunSnapshot {
    return {
      preDayState: this.state.preDayState,
      choice: this.state.choice,
      manualServe: this.state.save.manualServe,
      commandLog: [...this.state.commandLog],
    };
  }

  getDebugState(): BridgeDebugState {
    const { phase, day, save, lastReport } = this.state;
    return {
      phase,
      day: save.state.clock.day,
      tick: day?.tick ?? 0,
      livePhase: day?.phase ?? null,
      tally: day?.tally ?? null,
      served: day?.tally.served ?? lastReport?.customersServed ?? 0,
      firstRewardAtMs: this.firstRewardAtMsLocal,
      ftueDone: save.ftueDone,
      pace: this.getPace(),
      manualServe: save.manualServe,
      waitingCats: day?.cats.filter((c) => c.state === 'waiting').length ?? 0,
      sceneFlags: { seed: save.state.seed, pace: this.flags.pace ?? null },
    };
  }

  /** Test/UI escape hatch: swap in a persisted save before boot completes. */
  async attachStore(store: SaveV2Store): Promise<void> {
    this.store = store;
    const saved = await store.read();
    if (!saved) return;
    this.state.save = saved;
    this.state.lastReport = saved.state.lastReport;
  }

  replaceSave(save: SaveV2File): void {
    this.state.save = save;
    this.state.lastReport = save.state.lastReport;
    this.emit({
      kind: 'save',
      savedAt: save.savedAt,
      warning: this.store?.lastWarning ?? null,
    });
  }

  updateSettings(patch: Partial<Pick<SaveV2File, 'pace' | 'manualServe' | 'ftueDone'>>): void {
    const save = this.state.save;
    this.state.save = {
      ...save,
      pace: patch.pace ?? save.pace,
      manualServe: patch.manualServe ?? save.manualServe,
      ftueDone: patch.ftueDone ?? save.ftueDone,
    };
    this.emit({
      kind: 'settings',
      pace: this.state.save.pace,
      manualServe: this.state.save.manualServe,
    });
  }

  openMorning(): void {
    if (this.state.phase !== 'title') return;
    this.state.phase = 'morning';
    this.emit({ kind: 'phase', phase: 'morning', day: null });
  }

  startDay(choice: MorningChoice = DEFAULT_CHOICE): void {
    if (this.state.phase !== 'title' && this.state.phase !== 'morning') return;
    const pre = this.state.save.state;
    this.state.preDayState = pre;
    this.state.choice = choice;
    this.state.commandLog = [];
    this.state.day = live.startDay(pre, choice, { manualServe: this.state.save.manualServe });
    this.state.phase = 'service';
    this.queuedCmds = [];
    this.accMs = 0;
    this.firstRewardAtMsLocal = null;
    this.serviceStartMs = performance.now();
    this.emit({ kind: 'phase', phase: 'service', day: this.state.day });
  }

  nextDay(): void {
    if (this.state.phase !== 'closing') return;
    this.state.phase = 'morning';
    this.state.day = null;
    this.state.preDayState = this.state.save.state;
    this.state.choice = null;
    this.state.commandLog = [];
    this.state.lastReport = this.state.save.state.lastReport;
    this.emit({ kind: 'phase', phase: 'morning', day: null });
  }

  enqueue(cmd: Command): void {
    if (this.state.phase !== 'service') return;
    this.queuedCmds.push(cmd);
  }

  /** Execute one 100 ms sim tick, stamping commands with the PRE-step tick. */
  private tick(): void {
    const { day, preDayState } = this.state;
    if (!day || !preDayState) return;
    const tick = day.tick;
    const cmds = this.queuedCmds;
    this.queuedCmds = [];
    for (const cmd of cmds) this.state.commandLog.push({ tick, cmd });
    const result = live.step(preDayState, day, cmds);
    this.state.day = result.day;
    if (
      this.firstRewardAtMsLocal === null &&
      result.events.some((e) => e.type === 'served' || e.type === 'tip' || e.type === 'heart')
    ) {
      this.firstRewardAtMsLocal = performance.now() - this.serviceStartMs;
    }
    if (result.events.length > 0) this.emit({ kind: 'events', events: result.events });
    if (result.day.phase === 'closed') this.closeDay();
  }

  private closeDay(): void {
    const { day, preDayState } = this.state;
    if (!day || !preDayState) return;
    const settled = live.settle(preDayState, day);
    this.state.save = {
      ...this.state.save,
      savedAt: new Date().toISOString(),
      state: settled.state,
    };
    this.state.lastReport = settled.report;
    this.state.phase = 'closing';
    void this.store?.write(this.state.save).then(
      () => this.emit({ kind: 'save', savedAt: this.state.save.savedAt, warning: null }),
      () =>
        this.emit({
          kind: 'save',
          savedAt: this.state.save.savedAt,
          warning: this.store?.lastWarning ?? 'save failed',
        }),
    );
    this.emit({ kind: 'phase', phase: 'closing', day });
  }

  advance(deltaMs: number): void {
    const { phase, day } = this.state;
    if (!Number.isFinite(deltaMs) || deltaMs <= 0 || this._paused || phase !== 'service' || !day)
      return;
    const paceMult = this.getPace() === '1.5x' ? 1.5 : 1;
    this.accMs += Math.min(deltaMs, MAX_DELTA_MS) * paceMult;
    const rawTicks = Math.floor(this.accMs / STEP_MS);
    if (rawTicks === 0) return;
    this.autoFocus();
    if (rawTicks > this.tickBudget) {
      for (let i = 0; i < this.tickBudget; i++) {
        if (this.state.phase !== 'service') break;
        this.tick();
      }
      // Hitch/tab resume: drop overflow so no burst leaks into later frames.
      this.accMs = 0;
      return;
    }
    for (let i = 0; i < rawTicks; i++) {
      if (this.state.phase !== 'service') break;
      this.tick();
    }
    // Preserve the fractional remainder (< STEP_MS): no stall, no drift.
    this.accMs -= rawTicks * STEP_MS;
  }

  /** Exposed for focused tests of the accumulator's fractional remainder. */
  getAccumulatedMs(): number {
    return this.accMs;
  }

  private autoFocus(): void {
    const day = this.state.day;
    if (!day) return;
    if (this.queuedCmds.some((c) => c.t === 'focus')) return;
    const focused = day.cats.find((c) => c.id === day.counter.focusCatId);
    if (focused && focused.state === 'waiting' && !focused.served) return;
    const oldest = day.cats
      .filter((c) => c.state === 'waiting' && !c.served)
      .sort((a, b) => a.stateSinceTick - b.stateSinceTick || a.id - b.id)[0];
    if (!oldest) return;
    const cmd: Command = { t: 'focus', cat: oldest.id };
    this.queuedCmds.unshift(cmd);
    this.state.commandLog.push({ tick: day.tick, cmd });
  }

  private getPace(): '1x' | '1.5x' {
    return this.flags.pace ?? this.state.save.pace;
  }

  private emit(notice: BridgeNotice): void {
    for (const fn of this.listeners) fn(notice);
  }
}
