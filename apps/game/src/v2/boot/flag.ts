/** v2 boot flags. Kept free of Phaser and classic modules: main.ts imports this statically. */
import { isTierId, type ShopTierId } from '@nyan-noodle/sim';

export type V2Flags = {
  v2: boolean;
  quality: 'high' | 'low';
  largeUi: boolean;
  leftHanded: boolean;
  reducedMotion: boolean;
  room: ShopTierId;
  scene: 'world' | 'kit';
  /** Optional deterministic sim seed: `?seed=<nonnegative integer>`. */
  readonly seed?: number;
  /** Optional non-persisted pace override: `?pace=1x|1.5x`. */
  readonly pace?: '1x' | '1.5x';
};

/** `?v2=1` or the persisted `nyan-noodle/v2 === '1'` preference opts into the v2 shell. */
export function isV2Enabled(
  search = window.location.search,
  storage?: Pick<Storage, 'getItem'>,
): boolean {
  if (new URLSearchParams(search).get('v2') === '1') return true;
  try {
    const store = storage ?? window.localStorage;
    return store.getItem('nyan-noodle/v2') === '1';
  } catch {
    // Storage can be denied (private mode / third-party iframe); query param still works.
    return false;
  }
}

/** True when the URL explicitly carries ?room=, even if its value is invalid. */
export function hasExplicitRoomParam(search: string): boolean {
  return new URLSearchParams(search).has('room');
}

/** Exact query keys and defaults; unknown values fall back to defaults. */
export function readV2Flags(search = window.location.search): V2Flags {
  const q = new URLSearchParams(search);
  const quality = q.get('quality') === 'low' ? 'low' : 'high';
  const flags: V2Flags = {
    v2: isV2Enabled(search),
    quality,
    largeUi: q.get('largeUi') === '1',
    leftHanded: q.get('leftHanded') === '1',
    reducedMotion: q.get('reducedMotion') === '1',
    room: isTierId(q.get('room')) ? (q.get('room') as ShopTierId) : 'cart',
    scene: q.get('scene') === 'kit' ? 'kit' : 'world',
  };
  // Attach optional keys only when valid, so readV2Flags('') keeps its exact
  // pinned default shape (deep-equal tests rely on no extra undefined keys).
  const extra: { seed?: number; pace?: '1x' | '1.5x' } = {};
  const seedText = q.get('seed');
  if (seedText !== null && /^\d+$/.test(seedText)) {
    const seed = Number(seedText);
    if (Number.isSafeInteger(seed) && seed >= 0) extra.seed = seed;
  }
  const pace = q.get('pace');
  if (pace === '1x' || pace === '1.5x') extra.pace = pace;
  return { ...flags, ...extra };
}
