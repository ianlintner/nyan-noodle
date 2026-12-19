import type { ToppingId } from '@nyan-noodle/sim';

/** Deterministic ToppingId -> verified atlas frame + one-word label. */
export const TOPPING_ART: Record<ToppingId, { frame: string; label: string }> = {
  chashu: { frame: 'topping/chashu', label: 'Chashu' },
  egg: { frame: 'topping/egg', label: 'Egg' },
  nori: { frame: 'topping/nori', label: 'Nori' },
  scallion: { frame: 'topping/scallion', label: 'Scallion' },
  // Menma and corn have no dedicated frame: the settled mapping reuses these.
  menma: { frame: 'topping/naruto', label: 'Menma' },
  corn: { frame: 'ingredient/broth', label: 'Corn' },
};

const BOWL_FRAMES = new Set([
  'food/bowl_empty',
  'food/bowl_shoyu',
  'food/bowl_miso',
  'food/bowl_tonkotsu',
  'food/bowl_spicy',
]);

/** Falls back to shoyu for an unknown recipe id. */
export function bowlFrame(recipeId: string): string {
  const frame = `food/bowl_${recipeId}`;
  return BOWL_FRAMES.has(frame) ? frame : 'food/bowl_shoyu';
}
