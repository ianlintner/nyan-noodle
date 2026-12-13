/** v2 boot flags. Kept free of Phaser and classic modules: main.ts imports this statically. */
export type V2Flags = {
  v2: boolean;
  quality: 'high' | 'low';
  largeUi: boolean;
  leftHanded: boolean;
  reducedMotion: boolean;
  room: 'cart' | 'grand-hall';
  scene: 'world' | 'kit';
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

/** Exact query keys and defaults; unknown values fall back to defaults. */
export function readV2Flags(search = window.location.search): V2Flags {
  const q = new URLSearchParams(search);
  const quality = q.get('quality') === 'low' ? 'low' : 'high';
  return {
    v2: isV2Enabled(search),
    quality,
    largeUi: q.get('largeUi') === '1',
    leftHanded: q.get('leftHanded') === '1',
    reducedMotion: q.get('reducedMotion') === '1',
    room: q.get('room') === 'grand-hall' ? 'grand-hall' : 'cart',
    scene: q.get('scene') === 'kit' ? 'kit' : 'world',
  };
}
