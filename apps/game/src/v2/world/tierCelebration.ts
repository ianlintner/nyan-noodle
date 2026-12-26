/** World-space celebration on a tier upgrade. No UI objects live here: the
 * toast is created by UiScene, keeping WorldScene free of interactive targets. */
import type { WorldLighting } from './lighting';

const EAVE_INSET = 48;
/** Coin and heart bursts along the room eaves; one pulse under reduced motion. */
export function triggerTierParticles(
  lighting: WorldLighting,
  room: { readonly w: number; readonly h: number },
  reducedMotion: boolean,
): number {
  const stops = reducedMotion
    ? [{ x: room.w / 2, y: EAVE_INSET }]
    : [
        { x: EAVE_INSET, y: EAVE_INSET },
        { x: room.w / 2, y: EAVE_INSET },
        { x: room.w - EAVE_INSET, y: EAVE_INSET },
      ];
  let emitted = 0;
  for (const stop of stops) {
    emitted += lighting.burstCoins(stop.x, stop.y, reducedMotion ? 3 : 8);
    emitted += lighting.burstHearts(stop.x, stop.y, reducedMotion ? 1 : 3);
  }
  return emitted;
}
