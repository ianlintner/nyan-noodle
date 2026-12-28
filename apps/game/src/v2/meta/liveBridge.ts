/** G3.2 live sim bridge: accumulator, command queue, phase and notices. No Phaser import. */
import {
  SHOP_TIERS,
  createSimState,
  live,
  stockCap,
  type DayReport,
  type ShopTierId,
  type SimState,
} from '@nyan-noodle/sim';
import type { V2Flags } from '../boot/flag';
type Command = Parameters<typeof live.step>[2][number];
type LiveDay = ReturnType<typeof live.startDay>;
type Station = LiveDay['stations'][number];
type Stamped = { readonly tick: number; readonly cmd: Command };
type DayTally = LiveDay['tally'];
type LiveEvent = ReturnType<typeof live.step>['events'][number];
type LivePhase = LiveDay['phase'];
type MorningChoice = Parameters<typeof live.startDay>[1];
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
  | {
      readonly kind: 'phase';
      readonly phase: LiveBridgePhase;
      readonly day: LiveDay | null;
    }
  | {
      readonly kind: 'events';
      readonly events: readonly LiveEvent[];
      readonly userPets: readonly number[]; // accepted UI-gesture pets this tick
    }
  | { readonly kind: 'save'; readonly savedAt: string | null; readonly warning: string | null }
  | { readonly kind: 'settings'; readonly pace: '1x' | '1.5x'; readonly manualServe: boolean }
  | {
      /** The shop is a different one from now on; `tierUpgraded` means a bigger one. */
      readonly kind: 'shop';
      readonly tierId: ShopTierId;
      readonly tierUpgraded: boolean;
    };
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
  /** Which seats they sit on, in order. */
  readonly waitingSeats: readonly number[];
  readonly stations: readonly Pick<Station, 'staffId' | 'pepUntilTick' | 'pepCooldownUntilTick'>[];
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
export const V2_SAVE_KEY = 'nyan-noodle/save-v2';
/** Validation helpers live in saveV2Validate.ts; re-exported for compatibility. */
import { validateSaveV2 } from './saveV2Validate';
export { MAX_SAVE_CHARS, validateSaveV2 } from './saveV2Validate';
export { checkReport } from './saveV2Validate';
/** Backwards-compatible re-export: the implementation lives in saveV2.ts. */
export { createLocalSaveV2Store } from './saveV2';
export const DEFAULT_CHOICE: MorningChoice = { specialId: 'extra-chashu', weather: 'clear' };
export class LiveBridge {
  private readonly listeners = new Set<(notice: BridgeNotice) => void>();
  private readonly state: State;
  private store: SaveV2Store | null = null;
  private queuedCmds: Command[] = [];
  private readonly userCmds = new WeakSet<object>(); // enqueueUser() provenance
  private manualFocusCatId: number | null = null;
  private accMs = 0;
  private tickBudget = DEFAULT_TICK_BUDGET;
  private serviceStartMs = 0;
  private firstRewardAtMsLocal: number | null = null;
  private _paused = false;
  private paceOverride: '1x' | '1.5x' | undefined; // runtime-only URL override
  private readonly previewMode: boolean;
  constructor(
    private readonly flags: V2Flags = { v2: false } as V2Flags,
    opts?: { readonly previewRoom?: ShopTierId },
  ) {
    this.previewMode = !!opts?.previewRoom;
    const previewRoom = opts?.previewRoom;
    const seed = flags.seed ?? Date.now() >>> 0;
    const pace = flags.pace ?? '1x';
    this.paceOverride = flags.pace;
    const state = previewRoom
      ? (() => {
          const base = createSimState(seed, previewRoom);
          return { ...base, stock: stockCap(previewRoom) };
        })()
      : createSimState(seed, 'cart');
    this.state = {
      phase: 'title',
      save: { ...makeSave(seed, pace, false), state },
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
  getAccumulatedMs(): number {
    return this.accMs;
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
    const waiting = day?.cats.filter((c) => c.state === 'waiting') ?? [];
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
      waitingCats: waiting.length,
      waitingSeats: waiting.flatMap((c) => c.seat ?? []).sort((a, b) => a - b),
      stations: (day?.stations ?? []).map(({ staffId, pepUntilTick, pepCooldownUntilTick }) => ({
        staffId,
        pepUntilTick,
        pepCooldownUntilTick,
      })),
      sceneFlags: { seed: save.state.seed, pace: this.flags.pace ?? null },
    };
  }
  /** Test/UI escape hatch: swap in a persisted save before boot completes. */
  async attachStore(store: SaveV2Store): Promise<void> {
    if (this.previewMode) return; // ephemeral ?room= preview never touches storage
    this.store = store;
    const saved = await store.read();
    if (!saved) return;
    this.applySave(validateSaveV2(saved), store.lastWarning);
  }
  private persist(): Promise<void> {
    return this.store?.write(this.state.save).catch(() => undefined) ?? Promise.resolve();
  }
  private applySave(save: SaveV2File, warning: string | null): void {
    this.state.save = save;
    this.state.lastReport = save.state.lastReport;
    if (warning) this.emit({ kind: 'save', savedAt: save.savedAt, warning });
  }
  /**
   * Import a save. An import during service ends that day unsettled and lands on
   * the morning screen of the imported shop, unpaused: the old day can never be
   * settled over the new save, and the player picks the next special as usual.
   */
  replaceSave(save: SaveV2File): void {
    const checked = validateSaveV2(save);
    const from = this.state.save.state.tierId;
    const aborted = this.state.phase === 'service';
    this.state.save = checked;
    this.state.lastReport = checked.state.lastReport;
    if (aborted) {
      this.state.day = null;
      this.state.preDayState = checked.state;
      this.state.choice = null;
      this.state.commandLog = [];
      this.queuedCmds = [];
      this.manualFocusCatId = null;
      this.accMs = 0;
      this.state.phase = 'morning';
      this._paused = false;
    }
    void this.persist();
    this.emit({ kind: 'save', savedAt: checked.savedAt, warning: this.store?.lastWarning ?? null });
    if (aborted) this.emit({ kind: 'phase', phase: 'morning', day: null });
    this.announceShop(from);
  }
  updateSettings(
    patch: Partial<Pick<SaveV2File, 'pace' | 'manualServe' | 'ftueDone'>>,
  ): Promise<void> {
    const save = this.state.save;
    if (patch.pace !== undefined) this.paceOverride = undefined;
    this.state.save = {
      ...save,
      pace: patch.pace ?? save.pace,
      manualServe: patch.manualServe ?? save.manualServe,
      ftueDone: patch.ftueDone ?? save.ftueDone,
      savedAt: new Date().toISOString(),
    };
    const s = this.state.save;
    this.emit({ kind: 'settings', pace: s.pace, manualServe: s.manualServe });
    return this.persist();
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
    this.manualFocusCatId = null;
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
  enqueueUser(cmd: Command): void {
    if (this.state.phase !== 'service') return;
    // A player focus tap outranks autoFocus for as long as its cat waits.
    if (cmd.t === 'focus') this.manualFocusCatId = cmd.cat;
    this.userCmds.add(cmd);
    this.queuedCmds.push(cmd);
  }
  /** NN-G4.4: commit a shop purchase made from the morning or closing sheet. */
  commitShopState(nextState: SimState, meta?: { readonly tierUpgraded?: boolean }): boolean {
    const { phase, save } = this.state;
    if (phase !== 'morning' && phase !== 'closing') return false;
    const from = save.state.tierId;
    this.state.save = { ...save, savedAt: new Date().toISOString(), state: nextState };
    this.state.preDayState = nextState;
    this.writeSave();
    const rank = (id: ShopTierId): number => SHOP_TIERS.findIndex((t) => t.id === id);
    const upgraded = Boolean(meta?.tierUpgraded) || rank(nextState.tierId) > rank(from);
    this.emit({
      kind: 'shop',
      tierId: nextState.tierId,
      tierUpgraded: upgraded,
    });
    return true;
  }
  /** Persist the current save and announce the result. */
  private writeSave(): void {
    const savedAt = this.state.save.savedAt;
    void this.store?.write(this.state.save).then(
      () => this.emit({ kind: 'save', savedAt, warning: null }),
      () => this.emit({ kind: 'save', savedAt, warning: this.store?.lastWarning ?? 'save failed' }),
    );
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
    const userPets: readonly number[] = result.executed
      .filter((cmd: Command) => cmd.t === 'pet' && this.userCmds.has(cmd))
      .map((cmd: Command) => (cmd.t === 'pet' ? cmd.cat : -1))
      .filter((cat: number) => cat >= 0);
    if (
      this.firstRewardAtMsLocal === null &&
      result.events.some((e) => e.type === 'served' || e.type === 'tip' || e.type === 'heart')
    ) {
      this.firstRewardAtMsLocal = performance.now() - this.serviceStartMs;
    }
    if (result.events.length > 0 || userPets.length > 0)
      this.emit({ kind: 'events', events: result.events, userPets });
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
    this.writeSave();
    this.emit({ kind: 'phase', phase: 'closing', day });
    this.announceShop(preDayState.tierId);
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
  private autoFocus(): void {
    const day = this.state.day;
    if (!day) return;
    if (this.queuedCmds.some((c) => c.t === 'focus')) return;
    const f = day.cats.find((c) => c.id === day.counter.focusCatId);
    const staff = day.stations.length > 0;
    const writing = day.cats.filter((c) => c.state === 'waiting' && !c.served);
    const gold = staff ? writing.filter((c) => live.isGoldRimOrder(c, true)) : [];
    // A player tap holds focus; an auto routine focus yields to a gold-rim bowl.
    const keep = this.manualFocusCatId === f?.id || (!!f && live.isGoldRimOrder(f, staff));
    if (f && f.state === 'waiting' && !f.served && (keep || gold.length === 0)) return;
    const pool = gold.length > 0 ? gold : writing;
    const oldest = pool.sort((a, b) => a.stateSinceTick - b.stateSinceTick || a.id - b.id)[0];
    if (oldest) this.queuedCmds.unshift({ t: 'focus', cat: oldest.id });
  }
  private getPace(): '1x' | '1.5x' {
    return this.paceOverride ?? this.state.save.pace;
  }
  /** Called after every step that can move the player to another shop. */
  private announceShop(from: ShopTierId): void {
    const { tierId } = this.state.save.state;
    if (tierId === from) return;
    const rank = (id: ShopTierId): number => SHOP_TIERS.findIndex((t) => t.id === id);
    this.emit({ kind: 'shop', tierId, tierUpgraded: rank(tierId) > rank(from) });
  }
  private emit(notice: BridgeNotice): void {
    for (const listener of this.listeners) listener(notice);
  }
}
