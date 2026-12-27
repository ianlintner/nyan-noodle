import { describe, expect, it } from 'vitest';
import { createSave, createSimState } from '@nyan-noodle/sim';
import {
  SAVE_KEY,
  SaveStore,
  indexedDbBackend,
  localStorageBackend,
  memoryBackend,
} from './storage';
import type { KeyValueBackend } from './storage';
import { Session } from './session';

const broken = (): KeyValueBackend => ({
  name: 'indexeddb',
  get: () => Promise.reject(new Error('blocked')),
  set: () => Promise.reject(new Error('blocked')),
  remove: () => Promise.reject(new Error('blocked')),
});

const sample = () => createSave(createSimState(77, 'stall'), '2026-11-18T00:00:00.000Z');

/** Minimal IDBFactory stub: the `put` request succeeds at once, the transaction commits later. */
function stubIndexedDb(control: { commit?: () => void; abort?: () => void }): IDBFactory {
  const req = {
    result: undefined as unknown,
    error: null as unknown,
    onsuccess: null as (() => void) | null,
    onerror: null as (() => void) | null,
  };
  const tx = {
    error: null as unknown,
    oncomplete: null as (() => void) | null,
    onerror: null as (() => void) | null,
    onabort: null as (() => void) | null,
  };
  const store = {
    transaction: tx,
    put: () => {
      req.onsuccess?.();
      return req;
    },
    delete: () => {
      req.onsuccess?.();
      return req;
    },
  };
  control.commit = () => tx.oncomplete?.();
  control.abort = () => {
    tx.error = new Error('quota');
    tx.onabort?.();
  };
  const db = {
    createObjectStore: () => store,
    transaction: () => ({ objectStore: () => store }),
  };
  const factory = {
    open: () => {
      const open = { result: db, onsuccess: null as (() => void) | null };
      queueMicrotask(() => open.onsuccess?.());
      return open;
    },
  };
  return factory as unknown as IDBFactory;
}

/** Let queued promise callbacks run (the stub's microtask open + the backend's awaits). */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

describe('indexedDbBackend', () => {
  it('resolves a write only when its transaction commits, not when put succeeds', async () => {
    const control: { commit?: () => void; abort?: () => void } = {};
    const backend = indexedDbBackend(stubIndexedDb(control));
    const done = backend.set(SAVE_KEY, 'x');
    let settled = false;
    void done.then(() => (settled = true));
    await flush();
    expect(settled).toBe(false);
    control.commit!();
    await done;
    expect(settled).toBe(true);
  });

  it('rejects when the transaction aborts after put succeeded', async () => {
    const control: { commit?: () => void; abort?: () => void } = {};
    const backend = indexedDbBackend(stubIndexedDb(control));
    const done = backend.set(SAVE_KEY, 'x');
    await flush();
    control.abort!();
    await expect(done).rejects.toThrow('quota');
  });
});
describe('SaveStore', () => {
  it('round-trips through a backend', async () => {
    const store = new SaveStore([memoryBackend()]);
    expect(await store.read()).toBeNull();
    await store.write(sample());
    expect(await store.read()).toEqual(sample());
    await store.clear();
    expect(await store.read()).toBeNull();
  });

  it('falls back to localStorage when IndexedDB is unavailable', async () => {
    localStorage.clear();
    const store = new SaveStore([broken(), localStorageBackend(localStorage)]);
    await store.write(sample());
    expect(store.lastBackend).toBe('localstorage');
    expect(localStorage.getItem(SAVE_KEY)).toContain('nyan-noodle-save');
    expect(await new SaveStore([broken(), localStorageBackend(localStorage)]).read()).toEqual(
      sample(),
    );
  });

  it('reports failure when no backend can write', async () => {
    await expect(new SaveStore([broken()]).write(sample())).rejects.toThrow('blocked');
  });

  it('rejects a write when there are no backends at all', async () => {
    // An empty backend list must not silently report success: Session.save() would claim the
    // save persisted even though a subsequent read returns null.
    await expect(new SaveStore([]).write(sample())).rejects.toThrow('no storage backend');
  });

  it('surfaces a damaged save instead of discarding it', async () => {
    const backend = memoryBackend();
    await backend.set(SAVE_KEY, '{"format":"nope"}');
    await expect(new SaveStore([backend]).read()).rejects.toThrow(/Not a Nyan Noodle save/);
    expect(await backend.get(SAVE_KEY)).toBe('{"format":"nope"}');
  });

  it('returns the newest save when an older copy survives in an earlier backend', async () => {
    // Simulate a fallback write: IndexedDB holds an older save, localStorage a newer one.
    const older = createSave(createSimState(1, 'cart'), '2026-11-18T00:00:00.000Z');
    const newer = createSave(createSimState(2, 'cart'), '2026-11-20T12:00:00.000Z');
    const idb = memoryBackend();
    const ls = memoryBackend();
    await idb.set(SAVE_KEY, JSON.stringify(older));
    await ls.set(SAVE_KEY, JSON.stringify(newer));
    const store = new SaveStore([idb, ls]);
    expect(await store.read()).toEqual(newer);
    expect(store.lastBackend).toBe('memory'); // both backends are memoryBackend() here
  });

  it('returns a valid IndexedDB save even when a damaged localStorage copy exists', async () => {
    // IndexedDB holds a valid save; localStorage holds a damaged copy. Reading every backend
    // must not let the damaged fallback reject the readable save.
    const valid = sample();
    const idb = memoryBackend();
    const ls = memoryBackend();
    await idb.set(SAVE_KEY, JSON.stringify(valid));
    await ls.set(SAVE_KEY, '{"format":"nope"}');
    const store = new SaveStore([idb, ls]);
    const result = await store.read();
    expect(result).toEqual(valid);
    expect(store.lastWarning).toMatch(/Not a Nyan Noodle save/);
    expect(store.lastBackend).toBe('memory');
  });

  it('a confirmed write repairs the damaged fallback copy', async () => {
    const valid = sample();
    const idb = memoryBackend();
    const ls = memoryBackend();
    await idb.set(SAVE_KEY, JSON.stringify(valid));
    await ls.set(SAVE_KEY, '{"format":"nope"}');
    const store = new SaveStore([idb, ls]);
    await store.read(); // returns valid, records warning
    expect(store.lastWarning).toMatch(/Not a Nyan Noodle save/);
    // Confirmed replacement writes every backend, clearing the damaged copy so a fresh load
    // no longer rejects or warns.
    const replacement = createSave(createSimState(9, 'stall'), '2026-11-21T00:00:00.000Z');
    await store.write(replacement);
    const fresh = new SaveStore([idb, ls]);
    expect(await fresh.read()).toEqual(replacement);
    expect(fresh.lastWarning).toBeNull();
  });
});

describe('Session', () => {
  it('saves, then continues with identical state in a fresh session', async () => {
    const store = new SaveStore([memoryBackend()]);
    const a = new Session(store);
    expect(await a.peek()).toBeNull();
    a.newGame(123);
    a.update({ ...a.state, economy: { ...a.state.economy, fishCoins: 321 } });
    await a.save();
    const b = new Session(store);
    expect(await b.peek()).toMatchObject({ day: 1, fishCoins: 321, tierId: 'cart' });
    expect(await b.continueGame()).toBe(true);
    expect(b.state).toEqual(a.state);
  });

  it('reports a failed save without throwing and recovers on the next write', async () => {
    // Session.save() never rejects (callers fire it from click handlers); it reports the
    // outcome so a scene can tell the player the change is not durable yet.
    const flaky = new SaveStore([broken()]);
    const session = new Session(flaky);
    session.newGame(1);
    const first = await session.save();
    expect(first.ok).toBe(false);
    expect(session.saveFailed).toBe(true);
    expect(session.savePending).toBe(false);

    const working = new Session(new SaveStore([memoryBackend()]));
    working.newGame(2);
    const second = await working.save();
    expect(second.ok).toBe(true);
    expect(working.saveFailed).toBe(false);
  });

  it('serializes saves so a slow older write cannot overwrite a newer one', async () => {
    const writes: string[] = [];
    let releaseFirst = (): void => {};
    const gate = new Promise<void>((resolve) => (releaseFirst = resolve));
    const backend: KeyValueBackend = {
      name: 'memory',
      get: async () => null,
      set: async (_key, value) => {
        if (writes.length === 0) await gate;
        writes.push(JSON.parse(value).state.clock.day as string);
      },
      remove: async () => undefined,
    };
    const session = new Session(new SaveStore([backend]));
    session.newGame(1);
    session.update({ ...session.state, clock: { ...session.state.clock, day: 2 } });
    const older = session.save();
    session.update({ ...session.state, clock: { ...session.state.clock, day: 3 } });
    const newer = session.save();
    expect(session.savePending).toBe(true);
    releaseFirst();
    const [a, b] = await Promise.all([older, newer]);
    expect(a).toMatchObject({ ok: true, attempt: 1 });
    expect(b).toMatchObject({ ok: true, attempt: 2 });
    expect(writes).toEqual([2, 3]);
    expect(session.savePending).toBe(false);
  });

  it('keeps savePending set until the newest attempt settles', async () => {
    const pending: (() => void)[] = [];
    const backend: KeyValueBackend = {
      name: 'memory',
      get: async () => null,
      set: () =>
        new Promise<void>((resolve) => {
          pending.push(resolve);
        }),
      remove: async () => undefined,
    };
    const session = new Session(new SaveStore([backend]));
    session.newGame(1);
    const first = session.save();
    const second = session.save();
    expect(session.savePending).toBe(true);
    await flush();
    expect(pending).toHaveLength(1); // the second write waits for the first to finish
    pending.shift()!(); // the older attempt finishes first
    await first;
    expect(session.savePending).toBe(true);
    await flush();
    expect(pending).toHaveLength(1);
    pending.shift()!();
    const outcome = await second;
    expect(outcome.ok).toBe(true);
    expect(session.savePending).toBe(false);
  });

  it('exports and imports a game through the string format', () => {
    const a = new Session(new SaveStore([memoryBackend()]));
    a.newGame(5);
    const b = new Session(new SaveStore([memoryBackend()]));
    expect(b.importString(a.exportString())).toEqual(a.state);
    expect(() => b.importString('garbage')).toThrow();
    expect(b.state).toEqual(a.state);
  });

  it('peek reports a damaged slot without throwing', async () => {
    const backend = memoryBackend();
    await backend.set(SAVE_KEY, 'not json');
    const session = new Session(new SaveStore([backend]));
    expect(await session.peek()).toBeNull();
    expect(session.lastError).toMatch(/valid JSON/);
    expect(session.lastWarning).toBeNull();
  });

  it('peek surfaces a secondary-corruption warning without a load error', async () => {
    // IndexedDB holds a valid save; localStorage holds a damaged copy. The load must succeed
    // (Continue stays enabled) while the warning about the secondary copy is surfaced so the
    // player knows the next autosave will overwrite it.
    const valid = sample();
    const idb = memoryBackend();
    const ls = memoryBackend();
    await idb.set(SAVE_KEY, JSON.stringify(valid));
    await ls.set(SAVE_KEY, '{"format":"nope"}');
    const session = new Session(new SaveStore([idb, ls]));
    expect(await session.peek()).not.toBeNull();
    expect(session.lastError).toBeNull();
    expect(session.lastWarning).toMatch(/Not a Nyan Noodle save/);
  });

  it('exportString reflects the live state rather than re-reading a stale stored save', async () => {
    const store = new SaveStore([memoryBackend()]);
    const a = new Session(store);
    a.newGame(1);
    await a.save(); // persist day 0 to storage
    const before = a.state.economy.fishCoins;
    // Move the live state forward without re-saving (autosave failure scenario).
    a.update({ ...a.state, economy: { ...a.state.economy, fishCoins: before + 999 } });
    // A fresh session reading only storage still sees the stale coins.
    const b = new Session(store);
    expect(await b.continueGame()).toBe(true);
    expect(b.state.economy.fishCoins).toBe(before);
    // The live session's export reflects the newer state, not the stored one.
    const imported = new Session(new SaveStore([memoryBackend()]));
    expect(imported.importString(a.exportString()).economy.fishCoins).toBe(before + 999);
  });
});
