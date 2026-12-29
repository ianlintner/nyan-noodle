/** Save import and shop changes on the live bridge (NN-G4.1). */
import { describe, expect, it } from 'vitest';
import { createSimState, defaultItems, live, type ShopTierId } from '@nyan-noodle/sim';
import {
  DEFAULT_CHOICE,
  LiveBridge,
  type BridgeNotice,
  type SaveV2File,
  type SaveV2Store,
} from './liveBridge';
import type { V2Flags } from '../boot/flag';

const bridge = (): LiveBridge => new LiveBridge({ v2: true, seed: 42 } as V2Flags);
const saveAt = (tierId: ShopTierId, over: Partial<SaveV2File> = {}): SaveV2File => ({
  ...bridge().getState().save,
  savedAt: '2026-02-01T00:00:00.000Z',
  state: createSimState(7, tierId),
  ...over,
});
const inService = (): LiveBridge => {
  const b = bridge();
  b.startDay(DEFAULT_CHOICE);
  for (let i = 0; i < 40; i++) b.advance(100);
  return b;
};
const listen = (b: LiveBridge): BridgeNotice[] => {
  const notices: BridgeNotice[] = [];
  b.subscribe((n) => notices.push(n));
  return notices;
};

describe('importing a save during service', () => {
  it('ends the day and lands on the morning of the imported shop, unpaused', () => {
    const b = inService();
    b.enqueue({ t: 'sweep' });
    b.setPaused(true); // the settings sheet is open when Apply runs
    const notices = listen(b);
    const imported = saveAt('ramen-bar');
    b.replaceSave(imported);
    const state = b.getState();
    expect(state.phase).toBe('morning');
    expect(state.day).toBeNull();
    expect(state.choice).toBeNull();
    expect(state.commandLog).toEqual([]);
    expect(state.preDayState).toBe(imported.state);
    expect(state.save.state.tierId).toBe('ramen-bar');
    expect(b.paused).toBe(false);
    expect(b.getAccumulatedMs()).toBe(0);
    expect(notices.map((n) => n.kind)).toEqual(['save', 'phase', 'shop']);
    expect(notices[1]).toEqual({ kind: 'phase', phase: 'morning', day: null });
  });

  it('waits for the player: no time passes and no day starts by itself', () => {
    const b = inService();
    b.replaceSave(saveAt('stall'));
    b.setPaused(false);
    b.advance(500);
    expect(b.getState().phase).toBe('morning');
    b.startDay({ specialId: 'cozy-broth', weather: 'clear' });
    expect(b.getState().phase).toBe('service');
    expect(b.getState().day!.special).toBe('cozy-broth');
    expect(b.getState().day!.seats).toHaveLength(4);
    expect(b.getState().day!.tick).toBe(0);
  });

  it('gives the same result however many saves are applied in a row', () => {
    const b = inService();
    b.setPaused(true);
    b.replaceSave(saveAt('stall'));
    b.replaceSave(saveAt('grand-hall'));
    expect(b.getState().phase).toBe('morning');
    expect(b.paused).toBe(false);
    expect(b.getState().save.state.tierId).toBe('grand-hall');
  });

  it('writes the imported save and never settles the old day over it', async () => {
    const writes: SaveV2File[] = [];
    const store: SaveV2Store = {
      lastWarning: null,
      lastError: null,
      read: async () => null,
      write: async (save) => void writes.push(save),
    };
    const b = inService();
    await b.attachStore(store);
    const imported = saveAt('small-shop');
    b.replaceSave(imported);
    for (let i = 0; i < 2000; i++) b.advance(500);
    expect(writes).toEqual([imported]);
    expect(b.getState().save).toBe(imported);
  });

  it('leaves a running day alone when the save is refused', () => {
    const b = inService();
    const tick = b.getState().day!.tick;
    const broken = saveAt('stall', {
      state: { ...createSimState(7, 'stall'), items: defaultItems('grand-hall') },
    });
    expect(() => b.replaceSave(broken)).toThrow(/layout/);
    expect(b.getState().phase).toBe('service');
    expect(b.getState().day!.tick).toBe(tick);
  });

  const playWithMasterPolicy = (b: LiveBridge): void => {
    const policy = live.makePolicy('master');
    for (let i = 0; i < 2000 && b.getState().phase === 'service'; i++) {
      const { preDayState, day } = b.getState();
      for (const cmd of policy(preDayState!, day!)) b.enqueue(cmd);
      b.advance(100);
    }
  };
  const recordImportCallbacks = (b: LiveBridge) => {
    const seen: Array<{
      kind: string;
      firstServedAtMs: number | null;
      firstRewardAtMs: number | null;
    }> = [];
    b.subscribe((notice) => {
      const debug = b.getDebugState();
      seen.push({
        kind: notice.kind,
        firstServedAtMs: debug.firstServedAtMs,
        firstRewardAtMs: debug.firstRewardAtMs,
      });
    });
    return seen;
  };
  const expectBothDiscardedInCallbacks = (
    seen: ReturnType<typeof recordImportCallbacks>,
    expectedKinds: string[],
  ): void => {
    expect(seen.map((s) => s.kind)).toEqual(expectedKinds);
    expect(seen.length).toBeGreaterThan(0);
    for (const entry of seen) {
      expect(entry.firstServedAtMs).toBeNull();
      expect(entry.firstRewardAtMs).toBeNull();
    }
  };

  it.each(['service', 'closing', 'morning'] as const)(
    'discards both timestamps during every callback and after return when importing in %s',
    (startingPhase) => {
      const b = inService();
      // Step until both debug timestamps are latched, staying in service for
      // the service case; then drive to closing / morning as needed.
      const policy = live.makePolicy('master');
      for (
        let i = 0;
        i < 2000 &&
        (b.getDebugState().firstServedAtMs === null || b.getDebugState().firstRewardAtMs === null);
        i++
      ) {
        if (b.getState().phase !== 'service') break;
        const { preDayState, day } = b.getState();
        for (const cmd of policy(preDayState!, day!)) b.enqueue(cmd);
        b.advance(100);
      }
      if (startingPhase !== 'service') playWithMasterPolicy(b);
      if (startingPhase === 'morning') {
        expect(b.getState().phase).toBe('closing');
        b.nextDay();
      }
      expect(b.getState().phase).toBe(startingPhase);
      expect(b.getDebugState().served).toBeGreaterThan(0);
      expect(b.getDebugState().firstServedAtMs).not.toBeNull();
      expect(b.getDebugState().firstRewardAtMs).not.toBeNull();
      const seen = recordImportCallbacks(b);
      b.replaceSave(saveAt('ramen-bar'));
      expectBothDiscardedInCallbacks(
        seen,
        startingPhase === 'service' ? ['save', 'phase', 'shop'] : ['save', 'shop'],
      );
      const debug = b.getDebugState();
      expect(debug.firstServedAtMs).toBeNull();
      expect(debug.firstRewardAtMs).toBeNull();
    },
  );

  it('keeps both timestamps when the imported save is refused', () => {
    const b = inService();
    const policy = live.makePolicy('master');
    for (let i = 0; i < 2000 && b.getState().phase === 'service'; i++) {
      const { preDayState, day } = b.getState();
      for (const cmd of policy(preDayState!, day!)) b.enqueue(cmd);
      b.advance(100);
    }
    const before = b.getDebugState();
    expect(before.firstServedAtMs).not.toBeNull();
    expect(before.firstRewardAtMs).not.toBeNull();
    const notices: BridgeNotice[] = [];
    b.subscribe((n) => notices.push(n));
    const broken = saveAt('stall', {
      state: { ...createSimState(7, 'stall'), items: defaultItems('grand-hall') },
    });
    expect(() => b.replaceSave(broken)).toThrow(/layout/);
    expect(notices).toEqual([]);
    expect(b.getState().phase).toBe(before.phase);
    expect(b.getDebugState().firstServedAtMs).toBe(before.firstServedAtMs);
    expect(b.getDebugState().firstRewardAtMs).toBe(before.firstRewardAtMs);
  });
});

describe('moving to another shop', () => {
  const shopNotices = (from: ShopTierId, to: ShopTierId): BridgeNotice[] => {
    const b = bridge();
    b.replaceSave(saveAt(from));
    const notices = listen(b);
    b.replaceSave(saveAt(to));
    return notices.filter((n) => n.kind === 'shop');
  };

  it('announces a bigger shop as an upgrade, after the save itself', () => {
    expect(shopNotices('cart', 'stall')).toEqual([
      { kind: 'shop', tierId: 'stall', tierUpgraded: true },
    ]);
    expect(shopNotices('ramen-bar', 'grand-hall')).toEqual([
      { kind: 'shop', tierId: 'grand-hall', tierUpgraded: true },
    ]);
  });

  it('announces a smaller shop without a celebration, and the same shop not at all', () => {
    expect(shopNotices('grand-hall', 'stall')).toEqual([
      { kind: 'shop', tierId: 'stall', tierUpgraded: false },
    ]);
    expect(shopNotices('stall', 'stall')).toEqual([]);
  });

  it('does not celebrate the shop a player already had when the game loads', async () => {
    const b = bridge();
    const notices = listen(b);
    await b.attachStore({
      lastWarning: null,
      lastError: null,
      read: async () => saveAt('ramen-bar'),
      write: async () => undefined,
    });
    expect(b.getState().save.state.tierId).toBe('ramen-bar');
    expect(notices.filter((n) => n.kind === 'shop')).toEqual([]);
  });
});
