/**
 * G3.4 v2 save slot. Reads every backend (newest savedAt wins), repairs every
 * accepting backend on write, and converts classic/NYAN1 exports on import.
 * The classic `nyan-noodle/save` slot is never read, written or cleared.
 */
import {
  createSave,
  exportSaveString,
  importSaveString,
  parseSave,
  migrateState,
  type SimState,
} from '@nyan-noodle/sim';
import {
  indexedDbBackend,
  localStorageBackend,
  memoryBackend,
  type KeyValueBackend,
} from '../../meta/storage';
import {
  V2_SAVE_KEY,
  MAX_SAVE_CHARS,
  validateSaveV2,
  type SaveV2File,
  type SaveV2Store,
} from './liveBridge';

export { V2_SAVE_KEY };
export type { SaveV2File, SaveV2Store };

export const SAVE_V2_FORMAT = 'nyan-noodle-save-v2';

export type SaveV2Backends = readonly KeyValueBackend[];

const makeFile = (
  state: SimState,
  savedAt: string,
  extra: Partial<Pick<SaveV2File, 'ftueDone' | 'pace' | 'manualServe'>> = {},
): SaveV2File => ({
  format: SAVE_V2_FORMAT,
  v2Version: 1,
  savedAt,
  ftueDone: extra.ftueDone ?? false,
  pace: extra.pace ?? '1x',
  manualServe: extra.manualServe ?? false,
  state,
});

/**
 * Minimal localStorage-only store used by older bridge tests and hosts without
 * IndexedDB. Kept here (and re-exported by liveBridge) to keep both files under
 * the 400-LOC architecture cap.
 */
export function createLocalSaveV2Store(
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): SaveV2Store {
  let backend = storage;
  if (!backend)
    try {
      backend = typeof localStorage === 'undefined' ? undefined : localStorage;
    } catch {
      // Disabled/third-party storage: fall back to in-memory default state.
    }
  const store: SaveV2Store & { lastWarning: string | null; lastError: string | null } = {
    lastWarning: null,
    lastError: null,
    async read() {
      store.lastWarning = null;
      store.lastError = null;
      let text: string | null = null;
      try {
        text = backend?.getItem(V2_SAVE_KEY) ?? null;
      } catch (error) {
        store.lastError = String(error);
        return null;
      }
      if (text === null) return null;
      if (text.length > MAX_SAVE_CHARS) {
        store.lastWarning = 'invalid v2 save JSON: too large';
        return null;
      }
      try {
        return validateSaveV2(JSON.parse(text) as unknown);
      } catch (error) {
        store.lastWarning = `invalid v2 save JSON: ${error instanceof Error ? error.message : String(error)}`;
        return null;
      }
    },
    async write(save) {
      store.lastError = null;
      try {
        backend?.setItem(V2_SAVE_KEY, JSON.stringify(save));
      } catch (error) {
        store.lastError = error instanceof Error ? error.message : String(error);
        throw error;
      }
    },
  };
  return store;
}

/** Default backend order used by boot: IndexedDB, localStorage, memory fallback. */
export function defaultV2Backends(): SaveV2Backends {
  return [indexedDbBackend(), localStorageBackend(), memoryBackend()];
}

/** The save store used by `bootV2`. Backends are injectable for unit tests. */
export function createSaveV2Store(backends: SaveV2Backends = defaultV2Backends()): SaveV2Store {
  const list = backends.length > 0 ? backends : [memoryBackend()];
  const store: SaveV2Store & { lastWarning: string | null; lastError: string | null } = {
    lastWarning: null,
    lastError: null,
    async read() {
      store.lastWarning = null;
      store.lastError = null;
      let best: SaveV2File | null = null;
      let bestAt = Number.NEGATIVE_INFINITY;
      let damaged: string | null = null;
      for (const backend of list) {
        let text: string | null = null;
        try {
          text = await backend.get(V2_SAVE_KEY);
        } catch (error) {
          store.lastError ??= error instanceof Error ? error.message : String(error);
          continue;
        }
        if (text === null) continue;
        if (text.length > MAX_SAVE_CHARS) {
          damaged ??= 'v2 save exceeds size limit';
          continue;
        }
        try {
          // validateSaveV2 enforces shape and runs migrateState on load.
          const file = validateSaveV2(JSON.parse(text) as unknown);
          const at = Date.parse(file.savedAt);
          if (best === null || (Number.isFinite(at) && at >= bestAt)) {
            best = file;
            bestAt = Number.isFinite(at) ? at : bestAt;
          }
        } catch (error) {
          damaged ??= error instanceof Error ? error.message : String(error);
        }
      }
      if (best) {
        if (damaged) store.lastWarning = damaged;
        return best;
      }
      if (damaged) store.lastWarning = damaged;
      return null;
    },
    async write(save: SaveV2File) {
      store.lastError = null;
      const text = JSON.stringify(save);
      let wrote = false;
      let lastError: unknown = null;
      for (const backend of list) {
        try {
          await backend.set(V2_SAVE_KEY, text);
          wrote = true;
        } catch (error) {
          // Try the rest: a confirmed replacement also repairs damaged copies.
          lastError = error;
        }
      }
      store.lastWarning = null;
      if (!wrote) {
        store.lastError = lastError instanceof Error ? lastError.message : String(lastError);
        throw lastError ?? new Error('no v2 storage backend');
      }
    },
  };
  return store;
}

/** JSON or NYAN1 string -> v2 save. A classic save keeps its own tier and layout. */
export function importSaveV2(text: string): SaveV2File {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('empty save');
  if (trimmed.length > MAX_SAVE_CHARS) throw new Error('invalid save: too large');
  const refuse = (error: unknown): never => {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`invalid save: ${reason.replace(/^invalid (v2 )?save: /, '')}`);
  };
  // JSON may be a v2 file or a classic save; `NYAN1.*` is the export string.
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    // Not JSON: the classic parser below knows NYAN1 and explains anything else.
  }
  try {
    // A v2 file is judged as one, so the message names what is wrong with it.
    if ((parsed as { format?: unknown } | null)?.format === SAVE_V2_FORMAT)
      return validateSaveV2(parsed);
    const classic = trimmed.startsWith('NYAN1.') ? importSaveString(trimmed) : parseSave(trimmed);
    // Imported saves keep their real tier and layout; do not coerce to Cart.
    const state = migrateState(classic.state);
    const at = Date.parse(classic.savedAt);
    const savedAt = new Date(Number.isFinite(at) ? at : 0).toISOString();
    return validateSaveV2(makeFile(state, savedAt, { ftueDone: state.clock.day > 1 }));
  } catch (error) {
    return refuse(error);
  }
}

/** Export both formats: the JSON is the v2 file, the code is a classic NYAN1 string. */
export function exportSaveV2(save: SaveV2File): { json: string; nyan1: string } {
  const checked = validateSaveV2(save);
  return {
    json: JSON.stringify(checked),
    nyan1: exportSaveString(createSave(checked.state, checked.savedAt)),
  };
}
