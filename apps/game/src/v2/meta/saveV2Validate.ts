/** Save-v2 validation gate. Extracted from liveBridge.ts to keep both files
 * under the 400 LOC architecture cap. No Phaser/DOM imports. */
import { getTier, migrateState, validateLayout, type SimState } from '@nyan-noodle/sim';
import type { SaveV2File } from './liveBridge';
import { sanitizeState } from './saveV2Sanitize';

/** Bound untrusted JSON before parsing or walking it (settings export/import). */
export const MAX_SAVE_CHARS = 1_000_000;
const ENVELOPE_KEYS = new Set(
  'format v2Version savedAt ftueDone pace manualServe state'.split(' '),
);
const REPORT_NUMBERS =
  'day customersServed customersLost revenue tips costs profit complaints reputation reputationDelta stockLeft perfectBowls'.split(
    ' ',
  );
const REPORT_COMPLAINTS = 'queue sold-out too-slow pricey'.split(' ');
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const allStrings = (v: unknown): boolean =>
  Array.isArray(v) && v.every((x) => typeof x === 'string');
const goalOk = (v: unknown): boolean =>
  isRecord(v) &&
  ['id', 'title'].every((k) => typeof v[k] === 'string') &&
  ['coins', 'stars'].every((k) => Number.isFinite(v[k]));
const failSave = (what: string): never => {
  throw new Error(`invalid v2 save: ${what}`);
};
const chk = (ok: unknown, what: string): void => {
  if (!ok) failSave(what);
};
/** Reports are validated after migration, which fills legacy defaults. */
export const checkReport = (raw: unknown | null): void => {
  if (raw === null || raw === undefined) return;
  if (!isRecord(raw)) failSave('lastReport');
  const report = raw as Record<string, unknown>;
  for (const f of REPORT_NUMBERS) chk(Number.isFinite(report[f]), `lastReport.${f}`);
  const complaints = isRecord(report.complaintKinds)
    ? (report.complaintKinds as Record<string, unknown>)
    : failSave('lastReport shape');
  for (const f of REPORT_COMPLAINTS)
    chk(Number.isFinite(complaints[f]), `lastReport.complaintKinds.${f}`);
  chk(allStrings(report.unlocks), 'lastReport.unlocks');
  chk(
    Array.isArray(report.goalsCompleted) && report.goalsCompleted.every(goalOk),
    'lastReport.goalsCompleted',
  );
};
/**
 * The shop floor must be one the build rules allow for its own tier: every piece
 * inside the walls, one per tile, within the seat and stove limits, and with room
 * for the cooks. The renderer draws these items as they are, and the game itself
 * can never produce another kind of layout. The size check comes first so a huge
 * list is refused without walking it.
 */
export const checkLayout = ({ tierId, items }: Pick<SimState, 'tierId' | 'items'>): void => {
  const { gridWidth, gridHeight } = getTier(tierId);
  chk(items.length <= gridWidth * gridHeight, 'layout has too many items');
  const problem = validateLayout(tierId, items)[0];
  if (problem) failSave(`layout ${problem.reason} (item ${problem.itemId})`);
};
const ISO_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
/** One validation gate for store reads, attach/replace and JSON/NYAN1 import. */
export function validateSaveV2(raw: unknown): SaveV2File {
  chk(!(typeof raw === 'string' && raw.length > MAX_SAVE_CHARS), 'too large');
  const record = isRecord(raw) ? raw : failSave('envelope');
  chk(
    Object.keys(record).every((key) => ENVELOPE_KEYS.has(key)),
    'envelope keys',
  );
  const save = record as Partial<SaveV2File>;
  chk(save.format === 'nyan-noodle-save-v2', 'format');
  chk(save.v2Version === 1, 'version');
  chk(typeof save.savedAt === 'string', 'savedAt');
  const savedAt = save.savedAt as string;
  chk(ISO_MS.test(savedAt) && Number.isFinite(Date.parse(savedAt)), 'savedAt');
  chk(typeof save.ftueDone === 'boolean', 'ftueDone');
  chk(save.pace === '1x' || save.pace === '1.5x', 'pace');
  chk(typeof save.manualServe === 'boolean', 'manualServe');
  const rawState = isRecord(save.state) ? save.state : failSave('state');
  const clock = isRecord(rawState.clock) ? rawState.clock : failSave('clock.day');
  chk(Number.isInteger(clock.day) && (clock.day as number) >= 1, 'clock.day');
  chk(Number.isFinite(rawState.seed), 'seed');
  let state: SimState;
  try {
    state = migrateState(rawState);
    chk(Number.isFinite(state.economy.fishCoins), 'economy');
    state = sanitizeState(state);
  } catch (error) {
    return failSave(error instanceof Error ? error.message : String(error));
  }
  checkReport(state.lastReport); // migrations may have upgraded an older report
  checkLayout(state); // after migration too: it can fill in a missing layout
  chk(Number.isInteger(state.clock.day) && state.clock.day >= 1, 'clock.day');
  return state === save.state ? (save as SaveV2File) : ({ ...save, state } as SaveV2File);
}
