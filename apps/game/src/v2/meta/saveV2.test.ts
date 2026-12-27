import { describe, expect, it, vi } from 'vitest';
import {
  createSave,
  createSimState,
  defaultItems,
  exportSaveString,
  serializeSave,
} from '@nyan-noodle/sim';
import type { KeyValueBackend } from '../../meta/storage';
import {
  createSaveV2Store,
  exportSaveV2,
  importSaveV2,
  V2_SAVE_KEY,
  type SaveV2File,
} from './saveV2';
import { LiveBridge, validateSaveV2, V2_SAVE_KEY as BRIDGE_KEY } from './liveBridge';

const backend = (name: string, map: Map<string, string>, fail = false): KeyValueBackend => ({
  name: name as KeyValueBackend['name'],
  async get(key) {
    if (fail) throw new Error(`${name} unavailable`);
    return map.get(key) ?? null;
  },
  async set(key, value) {
    if (fail) throw new Error(`${name} unavailable`);
    map.set(key, value);
  },
  async remove(key) {
    map.delete(key);
  },
});

const file = (at: string, day = 1): SaveV2File => {
  const state = createSimState(42, 'cart');
  return {
    format: 'nyan-noodle-save-v2',
    v2Version: 1,
    savedAt: at,
    ftueDone: false,
    pace: '1x',
    manualServe: false,
    state: { ...state, clock: { ...state.clock, day } },
  };
};

describe('createSaveV2Store', () => {
  it('uses the v2 key and never touches the classic key', async () => {
    expect(V2_SAVE_KEY).toBe('nyan-noodle/save-v2');
    expect(BRIDGE_KEY).toBe(V2_SAVE_KEY);
    const map = new Map<string, string>();
    const store = createSaveV2Store([backend('localstorage', map)]);
    await store.write(file('2026-01-01T00:00:00.000Z'));
    expect([...map.keys()]).toEqual(['nyan-noodle/save-v2']);
  });

  it('round-trips a v2 save through two backends', async () => {
    const a = new Map<string, string>();
    const b = new Map<string, string>();
    const store = createSaveV2Store([backend('indexeddb', a), backend('localstorage', b)]);
    const save = file('2026-02-01T00:00:00.000Z', 3);
    await store.write(save);
    expect(a.has(V2_SAVE_KEY) && b.has(V2_SAVE_KEY)).toBe(true);
    expect((await store.read())?.state.clock.day).toBe(3);
  });

  it('picks the newest savedAt across backends', async () => {
    const a = new Map<string, string>([
      [V2_SAVE_KEY, JSON.stringify(file('2026-01-01T00:00:00.000Z', 1))],
    ]);
    const b = new Map<string, string>([
      [V2_SAVE_KEY, JSON.stringify(file('2026-03-01T00:00:00.000Z', 7))],
    ]);
    const store = createSaveV2Store([backend('indexeddb', a), backend('localstorage', b)]);
    expect((await store.read())?.state.clock.day).toBe(7);
  });

  it('warns about a corrupt secondary copy and repairs it on the next write', async () => {
    const primary = new Map<string, string>([
      [V2_SAVE_KEY, JSON.stringify(file('2026-02-01T00:00:00.000Z', 2))],
    ]);
    const secondary = new Map<string, string>([[V2_SAVE_KEY, '{corrupt']]);
    const store = createSaveV2Store([
      backend('indexeddb', primary),
      backend('localstorage', secondary),
    ]);
    expect((await store.read())?.state.clock.day).toBe(2);
    expect(store.lastWarning).toMatch(/JSON|invalid v2 save/);
    await store.write(file('2026-02-02T00:00:00.000Z', 3));
    expect(store.lastWarning).toBeNull();
    expect(validateSaveV2(JSON.parse(secondary.get(V2_SAVE_KEY)!))).toBeDefined();
    expect((await store.read())?.state.clock.day).toBe(3);
    expect(store.lastWarning).toBeNull();
  });

  it('reports a transport failure but still reads the healthy backend', async () => {
    const good = new Map<string, string>([
      [V2_SAVE_KEY, JSON.stringify(file('2026-02-01T00:00:00.000Z'))],
    ]);
    const store = createSaveV2Store([
      backend('indexeddb', new Map(), true),
      backend('localstorage', good),
    ]);
    expect(await store.read()).not.toBeNull();
    expect(store.lastError).toMatch(/unavailable/);
  });

  it('throws if no backend accepts a write', async () => {
    const store = createSaveV2Store([backend('indexeddb', new Map(), true)]);
    await expect(store.write(file('2026-01-01T00:00:00.000Z'))).rejects.toThrow();
  });
});

describe('save import/export coercion', () => {
  it('exports NYAN1 and JSON that round-trip back to v2', () => {
    const save = file('2026-01-01T00:00:00.000Z', 4);
    const { json, nyan1 } = exportSaveV2(save);
    expect(nyan1.startsWith('NYAN1.')).toBe(true);
    expect(importSaveV2(json).state.clock.day).toBe(4);
    expect(importSaveV2(nyan1).state.clock.day).toBe(4);
    expect(exportSaveString(createSave(save.state, save.savedAt))).toBe(nyan1);
  });

  it('preserves a classic non-cart save tier and items on import', () => {
    const state = { ...createSimState(7, 'cart'), tierId: 'stall' as const };
    const classic = serializeSave(
      createSave(state as unknown as Parameters<typeof createSave>[0], '2026-01-02T00:00:00.000Z'),
    );
    const imported = importSaveV2(classic);
    expect(imported.state.tierId).toBe('stall');
    expect(imported.state.items).toEqual(state.items);
  });

  it('maps a classic day-1 save to ftueDone=false', () => {
    const state = createSimState(7, 'cart');
    const imported = importSaveV2(serializeSave(createSave(state, '2026-01-02T00:00:00.000Z')));
    expect(imported.ftueDone).toBe(false);
    const later = { ...state, clock: { ...state.clock, day: 3 } };
    expect(
      importSaveV2(
        serializeSave(
          createSave(
            later as unknown as Parameters<typeof createSave>[0],
            '2026-01-03T00:00:00.000Z',
          ),
        ),
      ).ftueDone,
    ).toBe(true);
  });

  it('rejects malformed text', () => {
    expect(() => importSaveV2('not a save')).toThrow(/invalid save/);
  });
});

describe('shop layouts from saves', () => {
  const tiers = ['cart', 'stall', 'small-shop', 'ramen-bar', 'grand-hall'] as const;
  const withItems = (tierId: (typeof tiers)[number], items: readonly object[]): SaveV2File => {
    const base = file('2026-01-02T00:00:00.000Z', 2);
    return { ...base, state: { ...base.state, tierId, items } } as SaveV2File;
  };
  const [first, ...rest] = defaultItems('stall');
  const stool = { kind: 'stool', rot: 0 };
  const broken: readonly (readonly [string, readonly object[], RegExp])[] = [
    ['a piece outside the walls', [{ ...first, x: 7 }, ...rest], /out-of-bounds/],
    ['a negative tile', [{ ...first, y: -1 }, ...rest], /out-of-bounds/],
    ['a far-away tile', [{ ...first, x: 2 ** 40 }, ...rest], /out-of-bounds/],
    ['two pieces on one tile', [first!, ...rest, { ...first, id: 900 }], /occupied/],
    ['too many stools', [...defaultItems('stall'), { ...stool, id: 900, x: 6, y: 3 }], /seat-cap/],
    ['a stove with no room for the cook', [{ ...first, y: 4 }, ...rest], /stove-front/],
    [
      'more pieces than tiles',
      Array.from({ length: 5_000 }, (_, id) => ({ ...stool, id, x: 0, y: 0 })),
      /too many items/,
    ],
  ];

  it('accepts the standard layout of every shop on every entry point', async () => {
    for (const tier of tiers) {
      const save = withItems(tier, defaultItems(tier));
      expect(validateSaveV2(save)).toBe(save);
      const { json, nyan1 } = exportSaveV2(save);
      for (const text of [json, nyan1]) {
        const imported = importSaveV2(text).state;
        expect(imported.tierId).toBe(tier);
        expect(imported.items).toEqual(save.state.items);
      }
    }
  });

  it.each(broken)('refuses %s on every entry point', async (_what, items, reason) => {
    const save = withItems('stall', items);
    expect(() => validateSaveV2(save)).toThrow(reason);
    const classic = createSave(save.state, save.savedAt);
    for (const text of [JSON.stringify(save), serializeSave(classic), exportSaveString(classic)])
      expect(() => importSaveV2(text)).toThrow(reason);
    const stored = new Map([[V2_SAVE_KEY, JSON.stringify(save)]]);
    const store = createSaveV2Store([backend('localstorage', stored)]);
    expect(await store.read()).toBeNull();
    expect(store.lastWarning).toMatch(reason);
    const bridge = new LiveBridge({ v2: true } as never);
    const before = bridge.getState().save;
    expect(() => bridge.replaceSave(save)).toThrow(reason);
    expect(bridge.getState().save).toBe(before);
  });

  it('accepts a classic save whose date is not in the exact v2 format', () => {
    const state = createSimState(7, 'stall');
    const imported = importSaveV2(serializeSave(createSave(state, '2026-01-02')));
    expect(imported.savedAt).toBe('2026-01-02T00:00:00.000Z');
    expect(validateSaveV2(imported)).toBe(imported);
  });
});

describe('adversarial save inputs', () => {
  it('rejects type-confused clock.day and non-finite report fields on every entry point', async () => {
    const base = file('2026-01-01T00:00:00.000Z', 2);
    const report = {
      day: 1,
      customersServed: 1,
      customersLost: 0,
      revenue: 10,
      tips: 0,
      costs: 0,
      profit: 10,
      complaints: 0,
      reputation: 0,
      reputationDelta: 0,
      stockLeft: 1,
      perfectBowls: 0,
      complaintKinds: { queue: 0, 'sold-out': 0, 'too-slow': 0, pricey: 0 },
      unlocks: [],
      goalsCompleted: [],
    };
    const withReport = (extra: object): SaveV2File => ({
      ...base,
      state: { ...base.state, lastReport: { ...report, ...extra } },
    });
    const hostile = withReport({ customersServed: '<script>', extraKey: 'payload' });
    expect(() => validateSaveV2(hostile)).toThrow(/lastReport.customersServed/);
    expect(() => importSaveV2(JSON.stringify(hostile))).toThrow(/invalid save/);
    const map = new Map<string, string>([[V2_SAVE_KEY, JSON.stringify(hostile)]]);
    const store = createSaveV2Store([backend('localstorage', map)]);
    expect(await store.read()).toBeNull();
    expect(store.lastWarning).toMatch(/lastReport/);

    // A legal report round-trips through the hardened validator.
    expect(validateSaveV2(withReport({})).state.lastReport?.customersServed).toBe(1);

    const badClock = {
      ...base,
      state: { ...base.state, clock: { ...base.state.clock, day: '3' } },
    };
    expect(() => validateSaveV2(badClock)).toThrow(/clock.day/);
    expect(() => importSaveV2(JSON.stringify(badClock))).toThrow(/invalid save/);
  });

  it('rejects oversize input, extra envelope keys, and upgrades older states', () => {
    expect(() => importSaveV2('x'.repeat(1_000_001))).toThrow(/too large/);
    const base = file('2026-01-01T00:00:00.000Z');
    expect(() => validateSaveV2({ ...base, injected: true })).toThrow(/envelope keys/);
    const older = { ...base.state, version: 4, goals: undefined, pantryDay: undefined };
    const migrated = validateSaveV2({ ...base, state: older });
    expect(migrated.state.version).toBe(6);
    expect(validateSaveV2(migrated).state.version).toBe(6);
  });

  it('migrates a legacy report whose fields predate the current DayReport', () => {
    const base = file('2026-01-01T00:00:00.000Z', 4);
    // v4-era report: perfectBowls/goalsCompleted arrive in the v4->v5 step.
    const legacyReport = {
      day: 3,
      customersServed: 2,
      customersLost: 1,
      revenue: 20,
      tips: 3,
      costs: 5,
      profit: 18,
      complaints: 1,
      complaintKinds: { queue: 1, 'sold-out': 0, 'too-slow': 0, pricey: 0 },
      reputation: 1.5,
      reputationDelta: 0.5,
      unlocks: [],
      stockLeft: 4,
    };
    const legacy = {
      ...base,
      state: {
        ...base.state,
        version: 4,
        goals: undefined,
        pantryDay: undefined,
        lastReport: legacyReport,
      },
    };
    const migrated = validateSaveV2(legacy);
    expect(migrated.state.version).toBe(6);
    expect(migrated.state.lastReport?.perfectBowls).toBe(0);
    expect(migrated.state.lastReport?.goalsCompleted).toEqual([]);
    expect(validateSaveV2(migrated).state.lastReport?.customersServed).toBe(2);
    expect(importSaveV2(JSON.stringify(legacy)).state.lastReport?.stockLeft).toBe(4);
  });

  it('rejects type-confused report list elements', () => {
    const base = file('2026-01-01T00:00:00.000Z', 2);
    const report = {
      day: 1,
      customersServed: 1,
      customersLost: 0,
      revenue: 1,
      tips: 0,
      costs: 0,
      profit: 1,
      complaints: 0,
      complaintKinds: { queue: 0, 'sold-out': 0, 'too-slow': 0, pricey: 0 },
      reputation: 0,
      reputationDelta: 0,
      stockLeft: 1,
      perfectBowls: 0,
    };
    const hostile = (lastReport: unknown): SaveV2File =>
      ({ ...base, state: { ...base.state, lastReport } }) as SaveV2File;
    expect(() => validateSaveV2(hostile({ ...report, unlocks: [42] }))).toThrow(
      /lastReport.unlocks/,
    );
    expect(() =>
      validateSaveV2(hostile({ ...report, unlocks: [], goalsCompleted: [{ id: 7 }] })),
    ).toThrow(/lastReport.goalsCompleted/);
    expect(() =>
      validateSaveV2(
        hostile({
          ...report,
          unlocks: [],
          complaintKinds: { ...report.complaintKinds, queue: 'x' },
        }),
      ),
    ).toThrow(/complaintKinds/);
  });

  it('rejects type-confused save values through attachStore and replaceSave', async () => {
    const bridge = new LiveBridge({ v2: true } as never);
    const before = bridge.getState().save;
    const hostile = { ...file('2026-01-01T00:00:00.000Z'), manualServe: 'yes' };
    const store = {
      read: async () => hostile as unknown as SaveV2File,
      write: async () => {},
      lastWarning: null,
      lastError: null,
    };
    await expect(bridge.attachStore(store)).rejects.toThrow(/manualServe/);
    expect(bridge.getState().save).toBe(before);
    expect(() => bridge.replaceSave(hostile as unknown as SaveV2File)).toThrow(/manualServe/);
    expect(bridge.getState().save).toBe(before);
  });
});

describe('bridge store attach failure', () => {
  it('falls back cleanly to in-memory state when attachStore rejects', async () => {
    const bridge = new LiveBridge({ v2: true } as never);
    const before = bridge.getState().save;
    vi.spyOn(bridge, 'attachStore').mockRejectedValueOnce(new Error('denied'));
    try {
      await bridge.attachStore(createSaveV2Store());
    } catch {
      // bootV2 swallows this and leaves the default in-memory state intact.
    }
    expect(bridge.getState().save).toBe(before);
    expect(bridge.getDebugState().phase).toBe('title');
  });
});
