/**
 * Footer copy is derived from the active order, not a hardcoded maximum. Touch
 * layouts get short tap-first instructions; desktop keeps the key legend.
 */
export function hintCopy(portrait: boolean, required: number): string {
  const pads = `1-${required} toppings`;
  return portrait
    ? `Tap pot / Tap basket / Tap toppings (${pads}) / Tap Serve`
    : `click tickets   SPACE advance   W heat   ${pads}`;
}
