/**
 * Palette v2: the 24 classic tokens plus 24 ramp colours (48 total).
 * The classic palette in ./palette stays untouched; v2 art uses these tokens.
 * Never use pure black/white.
 */
import { PALETTE } from './palette';

export const PALETTE_RAMPS = {
  nightDeep: '#171b36',
  duskPeriwinkle: '#5c6db5',
  shadowSlate: '#3e4456',
  pebbleLight: '#c3cad4',
  woodUmber: '#4a2821',
  parchment: '#f2dfad',
  crimsonDeep: '#8f242c',
  glowPale: '#fff0a8',
  mossDeep: '#244c3c',
  bambooMid: '#64a15d',
  sproutLight: '#bfe394',
  plumRose: '#9e4b6b',
  rosewood: '#c46885',
  blossomPale: '#fbe0e5',
  shoyuDark: '#522d24',
  siameseSeal: '#4f362f',
  charcoalFur: '#45414f',
  caramelFur: '#b86e37',
  chashuCrust: '#a84b3a',
  warmIvory: '#dfd8cb',
  tealTile: '#387c8a',
  seafoamGlaze: '#6bb6b8',
  lavenderSleep: '#7d84b8',
  amberSky: '#e8a26b',
} as const;

export const PALETTE_V2 = { ...PALETTE, ...PALETTE_RAMPS } as const;

export type PaletteV2Token = keyof typeof PALETTE_V2;

/** Tokens that clear WCAG AA (4.5) as text on `cream`. `chiliRed` does not (3.99): never new text. */
export const TEXT_ON_CREAM = ['ink', 'shadowSlate', 'woodDark', 'crimsonDeep'] as const;
