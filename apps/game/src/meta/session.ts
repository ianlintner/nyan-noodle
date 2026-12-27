import { createSave, createSimState, exportSaveString, importSaveString } from '@nyan-noodle/sim';
import type { SaveFile, SimState } from '@nyan-noodle/sim';
import { type SaveStore, createDefaultStore } from './storage';
import { AudioSettingsStore } from '../audio/settings';
import { CoachStore, mergeSeenHints } from './coach';

export interface SaveSummary {
  readonly day: number;
  readonly tierId: SimState['tierId'];
  readonly fishCoins: number;
  readonly reputation: number;
  readonly savedAt: string;
}

/**
 * Result of asking the session to persist a change. `attempt` identifies the save (newer
 * attempts have larger numbers) so a caller can tell when a later attempt has superseded it.
 */
export type SaveOutcome =
  | { readonly ok: true; readonly attempt: number }
  | { readonly ok: false; readonly attempt: number };

export function summarize(save: SaveFile): SaveSummary {
  const s = save.state;
  return {
    day: s.clock.day,
    tierId: s.tierId,
    fishCoins: s.economy.fishCoins,
    reputation: s.economy.reputation,
    savedAt: save.savedAt,
  };
}

/** The player's current run: one SimState plus the save slot behind it. */
export class Session {
  private current: SimState | null = null;
  /** Last save-slot problem, shown on the title screen. */
  lastError: string | null = null;

  /** True while the live state has changes that have not reached storage yet. */
  savePending = false;
  /** True when the most recent save attempt failed (and no newer attempt has succeeded). */
  saveFailed = false;
  /** Incremented for every save attempt; lets callers ignore stale outcomes. */
  saveAttempts = 0;
  private lastSave: Promise<void> = Promise.resolve();

  /**
   * Secondary-corruption warning from the last read: a valid save was returned, but another
   * backend held an unparseable copy. Shown on the title screen separately from load errors
   * (it does not disable Continue); the next autosave repairs the secondary copy.
   */
  lastWarning: string | null = null;

  constructor(readonly store: SaveStore = createDefaultStore()) {}

  /** Audio preferences persist beside the save but are independent of save erase/import. */
  private readonly audioStore = new AudioSettingsStore(
    async (key) => {
      for (const backend of this.store.stores) {
        try {
          const value = await backend.get(key);
          if (value !== null) return value;
        } catch {
          // Try the next backend.
        }
      }
      return null;
    },
    async (key, value) => {
      for (const backend of this.store.stores) {
        try {
          await backend.set(key, value);
        } catch {
          // Best effort: a single working backend is enough for preferences.
        }
      }
    },
  );

  get audioSettings(): AudioSettingsStore {
    return this.audioStore;
  }

  /** Same backend as audio settings, but keyed separately so save erases do not reset tips. */
  private readonly coachStore = new CoachStore(
    async (key) => {
      const copies: (string | null)[] = [];
      for (const backend of this.store.stores) {
        try {
          copies.push(await backend.get(key));
        } catch {
          copies.push(null); // An unavailable backend just means "try the next".
        }
      }
      return mergeSeenHints(copies);
    },
    async (key, value) => {
      for (const backend of this.store.stores) {
        try {
          await backend.set(key, value);
        } catch {
          // Best effort: a single working backend is enough for preferences.
        }
      }
    },
    async (key) => {
      for (const backend of this.store.stores) {
        try {
          await backend.remove(key);
        } catch {
          // Best effort: the in-memory reset still takes effect.
        }
      }
    },
  );

  get coach(): CoachStore {
    return this.coachStore;
  }

  get state(): SimState {
    if (!this.current) throw new Error('No game in progress');
    return this.current;
  }

  get active(): boolean {
    return this.current !== null;
  }

  /** Peek at the stored save without loading it. */
  async peek(): Promise<SaveSummary | null> {
    try {
      const save = await this.store.read();
      this.lastError = null;
      this.lastWarning = this.store.lastWarning;
      return save ? summarize(save) : null;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.lastWarning = null;
      return null;
    }
  }

  async continueGame(): Promise<boolean> {
    const save = await this.store.read();
    if (!save) return false;
    this.current = save.state;
    return true;
  }

  newGame(seed: number = Date.now() % 2_147_483_647): SimState {
    this.current = createSimState(seed || 1, 'cart');
    return this.current;
  }

  /** Replace the live state (every action in a scene funnels through here). */
  update(next: SimState): void {
    this.current = next;
  }

  /**
   * Write the live state to the save slot. Saves are serialized so a slow, older write can
   * never land after (and overwrite) a newer one; the returned promise settles only when that
   * write has finished, with `ok: false` if no backend accepted it.
   */
  save(): Promise<SaveOutcome> {
    const attempt = ++this.saveAttempts;
    this.savePending = true;
    // Snapshot now: the write should store the state the caller asked for, not a later one.
    const save = createSave(this.state, new Date().toISOString());
    const write = this.lastSave.then(() => this.store.write(save));
    const settled = write
      .then(
        () => true,
        () => true,
      )
      .then(() => undefined);
    this.lastSave = settled;
    return write.then(
      (): SaveOutcome => {
        if (this.saveAttempts === attempt) {
          // Only the newest attempt decides `savePending`; an older one finishing first
          // leaves it set for the newer write that is still queued behind it.
          this.savePending = false;
          this.saveFailed = false;
        }
        return { ok: true, attempt };
      },
      (): SaveOutcome => {
        if (this.saveAttempts === attempt) {
          this.savePending = false;
          this.saveFailed = true;
        }
        return { ok: false, attempt };
      },
    );
  }

  exportString(): string {
    return exportSaveString(createSave(this.state, new Date().toISOString()));
  }

  /** Validate an export string and make it the live game (call save() to persist). */
  importString(text: string): SimState {
    this.current = importSaveString(text).state;
    return this.current;
  }

  async erase(): Promise<void> {
    await this.store.clear();
  }
}

export const session = new Session();
