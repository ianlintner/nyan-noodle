import { isTouchDevice } from '../theme/hud';
import type { CookStage } from './touch';

/** Portrait and touch screens get the on-screen button names instead of keys. */
export function usesTouchWords(portrait: boolean): boolean {
  return portrait || isTouchDevice();
}

/** The first line shown before a ticket is picked, in the current wording. */
export function introCopy(inSession: boolean, touch: boolean, day: () => number): string {
  if (inSession)
    return `Day ${day()}: cook the first cats'\nbowls by hand, or just\nopen the doors.`;
  return touch ? 'Tap a ticket on the rail.' : 'Click a ticket on the rail.';
}

/** The instruction above the gauge for the step the player is on. */
export function stageCopy(stage: CookStage, touch: boolean, required: number): string {
  switch (stage) {
    case 'broth':
      return `Broth: ${touch ? 'hold the HOLD button.' : 'hold SPACE to heat.'}\nKeep the needle in the green band.`;
    case 'noodles':
      return `Noodles: ${touch ? 'tap STOP' : 'press SPACE'} when the\nbar hits the green band.`;
    case 'toppings':
      return `Toppings: tap 1..${required} in order.`;
    case 'serve':
      return `Bowl ready.\n${touch ? 'Tap SERVE.' : 'Press SPACE to serve to the seat.'}`;
  }
}

/**
 * Footer copy is derived from the active order, not a hardcoded maximum. Touch
 * layouts name the on-screen buttons; desktop keeps the key legend.
 */
export function hintCopy(touch: boolean, required: number): string {
  const pads = `1-${required} toppings`;
  return touch
    ? `Tap a ticket / HOLD the heat / STOP the noodles / ${pads} / SERVE`
    : `click tickets   SPACE advance   W heat   ${pads}`;
}
