/**
 * G3.4 v2 save slot. Reads every backend (newest savedAt wins), repairs every
 * accepting backend on write, and converts classic/NYAN1 exports on import.
 * The classic `nyan-noodle/save` slot is never read, written or cleared.
 */
import {
  createSave,
  defaultItems,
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
import { V2_SAVE_KEY, validateSaveV2, type SaveV2File, type SaveV2Store } from './liveBridge';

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

/** Coerce a classic import to the cart tier the v2 slice ships. */
export const coerceCart = (state: SimState): SimState =>
  state.tierId === 'cart' ? state : { ...state, tierId: 'cart', items: defaultItems('cart') };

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
        try {
          const parsed = validateSaveV2(JSON.parse(text) as unknown);
          // migrateState is idempotent; older in-band state versions keep loading.
          const file: SaveV2File = {
            ...parsed,
            state: migrateState(parsed.state),
          };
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

/** JSON or NYAN1 string -> v2 save. Classic saves map to a cart tier. */
export function importSaveV2(text: string): SaveV2File {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('empty save');
  // JSON may be a v2 file or a classic save; `NYAN1.*` is the export string.
  const asV2 = (() => {
    try {
      return validateSaveV2(JSON.parse(trimmed) as unknown);
    } catch {
      return null;
    }
  })();
  if (asV2) return asV2;
  let classic;
  try {
    classic = trimmed.startsWith('NYAN1.') ? importSaveString(trimmed) : parseSave(trimmed);
  } catch (error) {
    throw new Error(`invalid save: ${error instanceof Error ? error.message : String(error)}`);
  }
  const state = coerceCart(migrateState(classic.state));
  const savedAt = Number.isFinite(Date.parse(classic.savedAt))
    ? classic.savedAt
    : new Date(0).toISOString();
  return makeFile(state, savedAt, {
    ftueDone: state.clock.day > 1,
  });
}

/** Export both formats: the JSON is the v2 file, the code is a classic NYAN1 string. */
export function exportSaveV2(save: SaveV2File): { json: string; nyan1: string } {
  const checked = validateSaveV2(save);
  return {
    json: JSON.stringify(checked),
    nyan1: exportSaveString(createSave(checked.state, checked.savedAt)),
  };
}
