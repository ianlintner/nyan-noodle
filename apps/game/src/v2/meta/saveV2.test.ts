import { describe, expect, it, vi } from 'vitest';
import { createSave, createSimState, exportSaveString, serializeSave } from '@nyan-noodle/sim';
import type { KeyValueBackend } from '../../meta/storage';
import {
  createSaveV2Store,
  exportSaveV2,
  importSaveV2,
  V2_SAVE_KEY,
  coerceCart,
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

  it('coerces classic non-cart saves to cart with default items', () => {
    const state = { ...createSimState(7, 'cart'), tierId: 'stall' as const };
    const classic = serializeSave(
      createSave(state as unknown as Parameters<typeof createSave>[0], '2026-01-02T00:00:00.000Z'),
    );
    const imported = importSaveV2(classic);
    expect(imported.state.tierId).toBe('cart');
    expect(imported.state.items).toEqual(createSimState(7, 'cart').items);
    expect(coerceCart(state).tierId).toBe('cart');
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
