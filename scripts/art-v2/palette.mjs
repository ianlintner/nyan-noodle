// Palette v2 loader: classic 24 (via the classic loader) + 24 ramp tokens parsed from paletteV2.ts.
import { readFileSync } from 'node:fs';
import { loadPalette } from '../art/core.mjs';

const PALETTE_V2_FILE = new URL('../../apps/game/src/theme/paletteV2.ts', import.meta.url);

/** @returns {Record<string,string>} token -> '#rrggbb', classic 24 first then the ramps */
export function loadPaletteV2() {
  const out = { ...loadPalette() };
  const src = readFileSync(PALETTE_V2_FILE, 'utf8');
  const start = src.indexOf('PALETTE_RAMPS = {');
  const body = src.slice(start, src.indexOf('} as const', start));
  for (const m of body.matchAll(/(\w+):\s*'(#[0-9a-fA-F]{6})'/g)) out[m[1]] = m[2].toLowerCase();
  return out;
}
