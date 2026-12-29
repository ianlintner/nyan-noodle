import { beforeEach, describe, expect, it, vi } from 'vitest';
import { live, stockCap } from '@nyan-noodle/sim';
import {
  DEFAULT_CHOICE,
  DEFAULT_TICK_BUDGET,
  LiveBridge,
  MAX_DELTA_MS,
  STEP_MS,
  V2_SAVE_KEY,
  createLocalSaveV2Store,
  validateSaveV2,
  type BridgeNotice,
  type SaveV2File,
  type SaveV2Store,
} from './liveBridge';
import type { V2Flags } from '../boot/flag';
type LiveDay = ReturnType<typeof live.startDay>;
type DayMut = { cats: unknown[]; stations: unknown[]; counter: { focusCatId: number | null } };
type MorningChoice = Parameters<typeof live.startDay>[1];
const flags = (extra: Pick<V2Flags, 'seed' | 'pace'> | Record<string, never> = {}): V2Flags =>
  ({ v2: true, ...extra }) as V2Flags;
const choice: MorningChoice = DEFAULT_CHOICE;
function inService(extra: Pick<V2Flags, 'seed' | 'pace'> | Record<string, never> = {}): LiveBridge {
  const b = new LiveBridge(flags(extra));
  b.startDay(choice);
  return b;
}
function store(): SaveV2Store & { writes: SaveV2File[] } {
  const writes: SaveV2File[] = [];
  return {
    writes,
    lastWarning: null,
    lastError: null,
    read: async () => null,
    write: async (save) => void writes.push(save),
  };
}
describe('LiveBridge accumulator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  it('exposes pinned step/delta/budget constants', () => {
    expect([STEP_MS, MAX_DELTA_MS, DEFAULT_TICK_BUDGET]).toEqual([100, 500, 5]);
  });
  it('preserves the fractional remainder across 60 fps without stall or drift', () => {
    const b = inService();
    let ticks = 0;
    const before = b.getState().day!.tick;
    for (let i = 0; i < 600; i++) {
      b.advance(1000 / 60);
      if (b.getState().day!.tick > before + ticks) ticks = b.getState().day!.tick - before;
    }
    expect(ticks).toBe(100);
    expect(b.getAccumulatedMs()).toBeLessThan(STEP_MS);
  });
  it('does nothing on a zero-tick frame', () => {
    const b = inService();
    const notices: BridgeNotice[] = [];
    b.subscribe((n) => notices.push(n));
    b.advance(10);
    expect(b.getState().day!.tick).toBe(0);
    expect(b.getAccumulatedMs()).toBe(10);
    expect(notices).toEqual([]);
  });
  it('drops overflow when clamped at deltaMs = 750', () => {
    const b = inService();
    b.advance(750); // min(750, 500) = 500 => 5 ticks exactly at budget
    expect(b.getState().day!.tick).toBe(5);
    expect(b.getAccumulatedMs()).toBe(0);
    b.advance(100); // next frame starts from zero, no burst
    expect(b.getState().day!.tick).toBe(6);
  });
  it('scales ticks by 1.5x without scaling real-time timers', () => {
    const b = inService({ pace: '1.5x' });
    b.advance(200);
    expect(b.getState().day!.tick).toBe(3); // 200 * 1.5 = 300 ms => 3 ticks
    expect(b.getAccumulatedMs()).toBeCloseTo(0);
  });
  it('gates advancement while paused', () => {
    const b = inService();
    b.setPaused(true);
    expect(b.paused).toBe(true);
    b.advance(500);
    expect(b.getState().day!.tick).toBe(0);
    b.setPaused(false);
    b.advance(500);
    expect(b.getState().day!.tick).toBe(5);
  });
  it('honours a reduced tick budget (kill switch) without changing step size', () => {
    const b = inService();
    b.setTickBudget(2);
    b.advance(500);
    expect(b.getState().day!.tick).toBe(2);
    expect(b.getAccumulatedMs()).toBe(0);
    expect(b.getTickBudget()).toBe(2);
  });
});
describe('LiveBridge commands, focus and settle', () => {
  beforeEach(() => vi.useFakeTimers());
  it('auto-focuses a waiting cat once per advancing frame', () => {
    const b = inService();
    for (let i = 0; i < 35; i++) b.advance(100);
    const focuses = b.getRunSnapshot().commandLog.filter((s) => s.cmd.t === 'focus');
    expect(focuses.length).toBeGreaterThan(0);
    expect(typeof (focuses[0]!.cmd as { cat: number }).cat).toBe('number');
    const stamped = focuses.map((s) => `${s.tick}:${JSON.stringify(s.cmd)}`);
    expect(new Set(stamped).size).toBe(stamped.length);
  });
  it('does not prepend a focus when one is already queued', () => {
    const b = inService();
    b.enqueue({ t: 'focus', cat: 1 });
    b.advance(100);
    const focuses = b.getRunSnapshot().commandLog.filter((s) => s.cmd.t === 'focus');
    expect(focuses).toHaveLength(1);
  });
  it('marks only accepted UI-gesture pets for the FTUE latch', () => {
    const b = inService();
    const notices: BridgeNotice[] = [];
    b.subscribe((n) => notices.push(n));
    for (let i = 0; i < 60; i++) b.advance(100);
    const day = b.getState().day!;
    const cat = day.cats.find((c) => c.state === 'waiting' && c.petCooldownTicks === 0);
    expect(cat, 'a waiting pettable cat exists').toBeDefined();
    const catId = cat!.id;
    b.enqueue({ t: 'pet', cat: catId });
    b.advance(100);
    expect(notices.filter((n) => n.kind === 'events').at(-1)).toMatchObject({ userPets: [] });
    for (let i = 0; i < 130; i++) b.advance(100);
    const next = b
      .getState()
      .day!.cats.find((c) => c.state === 'waiting' && c.petCooldownTicks === 0);
    const nextId = next?.id ?? catId;
    b.enqueueUser({ t: 'pet', cat: nextId });
    b.advance(100);
    expect(notices.filter((n) => n.kind === 'events').at(-1)).toMatchObject({ userPets: [nextId] });
  });
  it('switches routine -> gold-rim -> routine focus and cancels station timers', () => {
    const b = inService();
    const day = () => b.getState().day!;
    const d = (): DayMut => day() as unknown as DayMut;
    const c0 = day().cats[0]!;
    const w = { ...c0, seat: 0, state: 'waiting' as const, served: false };
    const plain = { ...w, regularIndex: null, requiredToppings: [] };
    const routine = { ...plain, id: 101, stateSinceTick: 10 };
    const gold = { ...plain, id: 102, seat: 1, stateSinceTick: 11, regularIndex: 3 };
    const st0 = { staffId: 1, role: 'broth' as const, level: 1, pepUntilTick: -1 };
    const station = { ...st0, pepCooldownUntilTick: 0, busyUntilTick: -1 };
    const arm = (tick: number) => (d().stations = [{ ...station, busyUntilTick: tick + 50 }]);
    const focusPick = () =>
      b
        .getRunSnapshot()
        .commandLog.filter((s) => s.cmd.t === 'focus')
        .map((s) => (s.cmd as { cat: number }).cat);
    const run = () => (b.advance(100), focusPick());
    d().stations = [station];
    d().cats = [routine];
    d().counter.focusCatId = null;
    expect(run()).toEqual([101]);
    expect(day().counter.focusCatId).toBe(101);
    expect(day().stations[0]!.busyUntilTick).toBeGreaterThan(day().tick);
    // A gold-rim bowl takes focus, cancelling the armed station timer.
    arm(day().tick);
    d().cats = [{ ...routine, stateSinceTick: 20 }, gold];
    expect(run()).toEqual([101, 102]);
    expect(day().counter.focusCatId).toBe(102);
    expect(day().counter.broth).toBeNull();
    expect(day().stations[0]!.busyUntilTick).toBe(-1);
    // Gold-rim served: focus returns to routine and the timer re-arms.
    arm(day().tick);
    d().cats = [routine, { ...gold, state: 'eating', served: true }];
    expect(run()).toEqual([101, 102, 101]);
    expect(day().counter.focusCatId).toBe(101);
    expect(day().counter.broth).toBeNull();
    expect(day().stations[0]!.busyUntilTick).toBeGreaterThan(day().tick);
    // A manual focus tap is never stolen while its cat waits.
    d().cats = [{ ...routine, id: 104, stateSinceTick: 1 }, gold];
    b.enqueueUser({ t: 'focus', cat: 104 });
    expect(run()).toEqual([101, 102, 101, 104]);
    expect(day().counter.focusCatId).toBe(104);
    expect(run()).toEqual([101, 102, 101, 104]);
    expect(day().counter.focusCatId).toBe(104);
  });
  it('projects station timers on the debug surface instead of live Day objects', () => {
    const b = inService();
    const d = b.getState().day! as unknown as DayMut;
    d.stations = [
      { staffId: 7, pepUntilTick: 5, pepCooldownUntilTick: 9, busyUntilTick: 9 } as never,
    ];
    const [station] = b.getDebugState().stations;
    expect(station).toEqual({ staffId: 7, pepUntilTick: 5, pepCooldownUntilTick: 9 });
  });
  it('coalesces events into one notice per advance', () => {
    const b = inService();
    const notices: BridgeNotice[] = [];
    b.subscribe((n) => notices.push(n));
    b.advance(500);
    const eventNotices = notices.filter((n) => n.kind === 'events');
    expect(eventNotices.length).toBeLessThanOrEqual(1);
  });
  it('latches firstRewardAtMs on the first reward event', () => {
    const b = inService();
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    const policy = live.makePolicy('master');
    for (let i = 0; i < 1250 && b.getDebugState().firstRewardAtMs === null; i++) {
      const snapshot = b.getState();
      if (snapshot.day && snapshot.preDayState)
        for (const cmd of policy(snapshot.preDayState, snapshot.day)) b.enqueue(cmd);
      t += 100;
      b.advance(100);
    }
    expect(b.getDebugState().firstRewardAtMs).not.toBeNull();
    expect(b.getDebugState().firstRewardAtMs!).toBeGreaterThanOrEqual(0);
    vi.restoreAllMocks();
  });
  it('settles into closing and writes save.state.lastReport', async () => {
    const b = inService();
    const st = store();
    await b.attachStore(st);
    let day: LiveDay | null = b.getState().day;
    let guard = 0;
    while (day && day.phase !== 'closed' && guard++ < 2000) {
      b.advance(100);
      day = b.getState().day;
    }
    expect(day?.phase).toBe('closed');
    expect(b.getState().phase).toBe('closing');
    expect(b.getState().lastReport).not.toBeNull();
    expect(b.getState().save.state.lastReport).toEqual(b.getState().lastReport);
    expect(st.writes).toHaveLength(1);
    expect(st.writes[0]!.savedAt).toBeTruthy();
  });
  it('nextDay reads save.state.lastReport and resets the run', async () => {
    const b = inService();
    let day: LiveDay | null = b.getState().day;
    let guard = 0;
    while (day && day.phase !== 'closed' && guard++ < 2000) {
      b.advance(100);
      day = b.getState().day;
    }
    const report = b.getState().save.state.lastReport;
    b.nextDay();
    expect(b.getDebugState().phase).toBe('morning');
    expect(b.getState().day).toBeNull();
    expect(b.getState().lastReport).toEqual(report);
    expect(b.getRunSnapshot().commandLog).toEqual([]);
  });
});
describe('LiveBridge phases and settings', () => {
  it('starts in title and ignores start/nextDay from a wrong phase', () => {
    const b = new LiveBridge(flags());
    expect(b.getDebugState().phase).toBe('title');
    b.nextDay();
    expect(b.getDebugState().phase).toBe('title');
    b.openMorning();
    expect(b.getDebugState().phase).toBe('morning');
    b.openMorning(); // no-op
    b.startDay(choice);
    expect(b.getDebugState().phase).toBe('service');
    b.startDay(choice); // no-op
    expect(b.getDebugState().tick).toBe(0);
  });
  it('derives a nonnegative integer seed from flags', () => {
    expect(new LiveBridge(flags({ seed: 42 })).getDebugState().sceneFlags.seed).toBe(42);
    expect(new LiveBridge(flags()).getDebugState().sceneFlags.seed).toBeGreaterThanOrEqual(0);
  });
  it('emits coalesced settings notices on updateSettings', () => {
    const b = new LiveBridge(flags());
    const notices: BridgeNotice[] = [];
    b.subscribe((n) => notices.push(n));
    b.updateSettings({ manualServe: true });
    expect(notices).toEqual([{ kind: 'settings', pace: '1x', manualServe: true }]);
  });
  it('lets a settings pace change override an active URL pace flag', () => {
    const b = new LiveBridge(flags({ pace: '1.5x' }));
    expect(b.getDebugState().pace).toBe('1.5x');
    b.updateSettings({ pace: '1x' });
    expect(b.getDebugState().pace).toBe('1x');
    expect(b.getState().save.pace).toBe('1x');
  });
});
describe('v2 save validation and persistence', () => {
  it('accepts a well-formed v2 save and rejects bad envelopes/versions/states', () => {
    const good = new LiveBridge(flags({ seed: 42 })).getState().save;
    expect(validateSaveV2(good)).toBe(good);
    for (const bad of [
      null,
      { ...good, format: 'other' },
      { ...good, v2Version: 2 },
      { ...good, pace: '2x' },
      { ...good, savedAt: 'not-a-date' },
      { ...good, state: { ...good.state, seed: 'x' } },
    ]) {
      expect(() => validateSaveV2(bad)).toThrow(/invalid v2 save/);
    }
  });
  it('never applies an invalid save from attachStore or replaceSave', async () => {
    const b = new LiveBridge(flags({ seed: 42 }));
    const before = b.getState().save;
    const bad = { ...before, v2Version: 99 } as unknown as SaveV2File;
    const st = store();
    st.read = async () => bad;
    await expect(b.attachStore(st)).rejects.toThrow(/invalid v2 save/);
    expect(b.getState().save).toBe(before);
    expect(() => b.replaceSave(bad)).toThrow(/invalid v2 save/);
    expect(b.getState().save).toBe(before);
  });
  it('localStorage store round-trips a settled day end-to-end', async () => {
    const cells = new Map<string, string>();
    const storage = {
      getItem: (key: string) => cells.get(key) ?? null,
      setItem: (key: string, value: string) => void cells.set(key, value),
    };
    const st = createLocalSaveV2Store(storage);
    const b = new LiveBridge(flags({ seed: 42 }));
    await b.attachStore(st);
    b.startDay(choice);
    let guard = 0;
    while (b.getState().day && b.getState().day!.phase !== 'closed' && guard++ < 2000)
      b.advance(100);
    expect(b.getState().phase).toBe('closing');
    await Promise.resolve(); // let the store write promise settle
    const text = cells.get(V2_SAVE_KEY);
    expect(text).toBeTruthy();
    expect(validateSaveV2(JSON.parse(text!) as unknown).state.lastReport).toEqual(
      b.getState().lastReport,
    );
    const restored = new LiveBridge(flags());
    await restored.attachStore(createLocalSaveV2Store(storage));
    expect(restored.getState().save.state.lastReport).toEqual(b.getState().lastReport);
  });
  it('localStorage store ignores malformed JSON and records a warning', async () => {
    const cells = new Map<string, string>([[V2_SAVE_KEY, '{broken']]);
    const st = createLocalSaveV2Store({
      getItem: (key: string) => cells.get(key) ?? null,
      setItem: (key: string, v: string) => void cells.set(key, v),
    });
    expect(await st.read()).toBeNull();
    expect(st.lastWarning).toMatch(/invalid v2 save/);
  });
  it('rejects parseable but non-canonical savedAt strings', () => {
    const good = new LiveBridge(flags({ seed: 42 })).getState().save;
    expect(() => validateSaveV2({ ...good, savedAt: 'yesterday' })).toThrow(/savedAt/);
    expect(() => validateSaveV2({ ...good, savedAt: '2026-12-31' })).toThrow(/savedAt/);
    expect(() => validateSaveV2({ ...good, savedAt: good.savedAt })).not.toThrow();
  });
  it('creates a no-op store when localStorage is absent or throws', async () => {
    vi.stubGlobal('localStorage', undefined);
    try {
      const st = createLocalSaveV2Store();
      expect(await st.read()).toBeNull();
      await expect(st.write(new LiveBridge(flags()).getState().save)).resolves.toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('storage denied');
      },
    });
    try {
      expect(await createLocalSaveV2Store().read()).toBeNull();
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
      else vi.unstubAllGlobals();
    }
  });
});
describe('preview room & save import', () => {
  it('seeds an ephemeral tier preview with full stock', () => {
    const b = new LiveBridge(flags(), { previewRoom: 'grand-hall' });
    const st = b.getState().save.state;
    expect(st.tierId).toBe('grand-hall');
    expect(st.stock).toBe(stockCap('grand-hall'));
  });
  it('no-ops attachStore in preview mode', async () => {
    const b = new LiveBridge(flags(), { previewRoom: 'grand-hall' });
    const stub = store();
    await b.attachStore(stub);
    expect(stub.writes).toEqual([]);
    expect(b.getState().save.state.stock).toBe(stockCap('grand-hall'));
  });
});
describe('shop state commit (NN-G4.4)', () => {
  it('commits only in morning/closing and emits a shop notice', async () => {
    const b = new LiveBridge(flags());
    await b.attachStore(store());
    const notices: BridgeNotice[] = [];
    b.subscribe((n) => notices.push(n));
    expect(b.commitShopState(b.getState().save.state)).toBe(false); // title
    b.openMorning();
    const s = b.getState().save.state;
    expect(b.commitShopState({ ...s, economy: { ...s.economy, fishCoins: 7 } })).toBe(true);
    expect(notices).toContainEqual({ kind: 'shop', tierId: 'cart', tierUpgraded: false });
    b.startDay();
    expect(b.commitShopState(s)).toBe(false); // service
  });
});
